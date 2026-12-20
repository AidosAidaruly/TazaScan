import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { checkRecord, fields } from './record-checks.mjs';
import { assistedRecordKey, hasAssistanceMarker, hasDirectAssistance, invalidAssistanceMarker,
  isAssistanceExposure } from './assistance-markers.mjs';

// Use the Draft 7 validator already locked by the backend ESLint toolchain.
const requireBackend = createRequire(new URL('../../../../backend/api/package.json', import.meta.url));
const Ajv = requireBackend('ajv');
const schema = JSON.parse(readFileSync(new URL('../schema/record.v1.schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv({ allErrors: true, jsonPointers: true, format: 'full' });
const validateRecord = ajv.compile(schema);
const validateSource = ajv.getSchema(`${schema.$id}#/definitions/source`);
const validateExposure = ajv.getSchema(`${schema.$id}#/definitions/exposure`);
const modes = ['working', 'illustrative', 'release'];

export const barcodeKey = barcode => `barcode:${barcode.padStart(14, '0')}`;

export function labelKeys(texts, arrays) {
  const normalize = text => text.normalize('NFC').toLowerCase().replace(/[\s\p{White_Space}]+/gu, ' ').trim();
  return [
    ...texts.filter(text => text !== null).map(text => [text]),
    ...arrays,
  ].map(values => values.map(normalize))
    .filter(values => values.some(text => /\p{L}/u.test(text)))
    .map(values => `label:${createHash('sha256').update(JSON.stringify(values)).digest('hex')}`);
}

export function exposureKeys(entry) {
  return [
    ...entry.barcodes.map(barcodeKey),
    ...entry.product_ids.map(id => `product:${id}`),
    ...entry.source_ids.map(id => `source:${id}`),
    ...entry.group_ids.map(id => `group:${id}`),
    ...labelKeys(entry.ingredients_texts, entry.ingredient_arrays),
  ];
}

export function validateDataset({ records, sources, exposure, mode, observeIdentity }) {
  if (!modes.includes(mode)) throw new Error('Unknown validation mode.');
  const issues = [];
  const add = (origin, code, at = '') => issues.push({ origin, code, at });
  function structurallyValid(rows, validate, fallbackOrigin) {
    return rows.filter(row => {
      if (validate(row.value)) return true;
      for (const error of validate.errors) {
        const property = error.params.missingProperty ?? error.params.additionalProperty;
        add(row.origin ?? fallbackOrigin, 'schema', `${error.dataPath}${property ? `/${property}` : ''} (${error.keyword})`);
      }
      return false;
    });
  }

  const bySourceId = new Map();
  for (const { value: source, origin } of structurallyValid(sources, validateSource, 'source')) {
    if (bySourceId.has(source.source_id)) add(origin, 'duplicate_source_id');
    bySourceId.set(source.source_id, source);
    if ((source.kind === 'illustrative') !== (source.origin === 'synthetic') ||
        (source.kind === 'illustrative') !== (source.rights.status === 'illustrative_only')) {
      add(origin, 'inconsistent_source_kind');
    }
    if (source.kind !== 'illustrative' &&
        ((source.representation === 'no_ingredient_text') !== (source.origin === 'unavailable'))) {
      add(origin, 'inconsistent_source_representation');
    }
    if (source.rights.status === 'redistributable' && !source.rights.attribution) {
      add(origin, 'missing_attribution');
    }
    if (mode === 'release' && (source.rights.status !== 'redistributable' || !source.rights.attribution)) {
      add(origin, 'restricted_release_source', '/rights');
    }
  }

  const exposed = new Set();
  const assistanceExposed = new Set();
  const assistedSamples = new Set();
  const exposureIds = new Set();
  for (const { value: entry, origin } of structurallyValid(exposure, validateExposure, 'exposure')) {
    if (exposureIds.has(entry.exposure_id)) add(origin, 'duplicate_exposure_id');
    exposureIds.add(entry.exposure_id);
    const keys = exposureKeys(entry);
    if (entry.kind === 'product' && keys.length === 0) add(origin, 'missing_exposure_identity');
    // Verified and candidate matches both require clearance before holdout use.
    for (const key of keys) exposed.add(key);
    if (isAssistanceExposure(entry)) {
      for (const key of keys) assistanceExposed.add(key);
      for (const item of entry.provenance) if (item.startsWith('record:')) assistedSamples.add(item);
    }
  }

  if (records.length === 0) add('dataset', 'empty_dataset');
  const sampleIds = new Set();
  const groupSplits = new Map();
  const byIdentity = new Map();
  const exposedGroups = new Set();
  const assistedGroups = new Set();
  const versions = new Set();
  const tests = [];
  const validations = [];
  for (const { value: record, origin } of structurallyValid(records, validateRecord, 'record')) {
    const issue = (code, at) => add(origin, code, at);
    versions.add(record.dataset_version);
    if (sampleIds.has(record.sample_id)) issue('duplicate_sample_id', '/sample_id');
    sampleIds.add(record.sample_id);
    checkMode(record, mode, issue);
    checkRecord(record, schema.definitions.category.enum, issue);

    const { group_id: group, split } = record;
    if (split !== null) {
      if (groupSplits.has(group) && groupSplits.get(group) !== split) issue('group_leakage', '/split');
      groupSplits.set(group, split);
    }
    if (split === 'test') tests.push({ group, issue });
    if (split === 'validation') validations.push({ group, issue });
    const identities = recordKeys(record, bySourceId, issue);
    const registeredAssistance = assistedSamples.has(assistedRecordKey(record.sample_id));
    const malformedMarker = invalidAssistanceMarker(record);
    if (malformedMarker) issue('invalid_assistance_marker', '/annotation/notes');
    if (registeredAssistance && !hasDirectAssistance(record)) issue('missing_assistance_marker', '/annotation/notes');
    const assisted = registeredAssistance || malformedMarker || hasAssistanceMarker(record) || assistanceExposed.has(`group:${group}`) ||
      identities.some(key => assistanceExposed.has(key));
    if (assisted) assistedGroups.add(group);
    const matchesExposure = assisted || exposed.has(`group:${group}`) || identities.some(key => exposed.has(key));
    if (matchesExposure) {
      exposedGroups.add(group);
    }
    observeIdentity?.({ origin, group, identities, matchesExposure, assisted, registeredAssistance });
    for (const key of identities) {
      if (byIdentity.has(key) && byIdentity.get(key) !== group) issue('identity_group_conflict', '/group_id');
      byIdentity.set(key, group);
    }
  }
  if (versions.size > 1) add('dataset', 'mixed_dataset_versions');
  for (const { group, issue } of tests) {
    if (exposedGroups.has(group)) issue('exposed_test_group', '/split');
  }
  for (const { group, issue } of validations) {
    if (assistedGroups.has(group)) issue('assisted_non_development_group', '/split');
  }
  return issues;
}

function checkMode(record, mode, issue) {
  const illustrative = record.record_kind === 'illustrative';
  if (illustrative !== (record.annotation.status === 'example_only') ||
      illustrative !== (record.dataset_version === 'example-only')) {
    issue('inconsistent_fixture_markers', '/record_kind');
  }
  if (illustrative !== (mode === 'illustrative')) issue('record_kind_for_mode', '/record_kind');
  if (mode !== 'release') return;
  if (!record.split) issue('unassigned_release_split', '/split');
  if (!['reviewed', 'adjudicated'].includes(record.annotation.status)) {
    issue('unreviewed_release_record', '/annotation/status');
  }
}

function recordKeys(record, sources, issue) {
  const { product, provenance, input } = record;
  const { primary_source_id: primary, representation_source_ids: linked } = provenance;
  const keys = labelKeys([input.ingredientsTextOriginal, input.ingredientsTextRu], [input.ingredients]);
  if (product.id) keys.push(`product:${product.id}`);
  if (product.barcode) keys.push(barcodeKey(product.barcode));

  const seen = new Set();
  function checkSource(id, expectedField, at) {
    const source = sources.get(id);
    if (!source) {
      issue('unknown_source', at);
      return;
    }
    if (expectedField && source.representation !== expectedField) issue('source_field_mismatch', at);
    if (seen.has(id)) return;
    seen.add(id);
    keys.push(`source:${id}`, `source-locator:${source.kind}:${source.locator}`);
    if (source.barcode) {
      const barcode = barcodeKey(source.barcode);
      keys.push(barcode);
      if (product.barcode && barcode !== barcodeKey(product.barcode)) issue('source_barcode_mismatch', at);
    }
    if ((source.kind === 'illustrative') !== (record.record_kind === 'illustrative')) {
      issue('source_record_kind_mismatch', at);
    }
  }
  const sourceFields = fields.filter(field => field === 'ingredients' ? input.ingredients.length : input[field] !== null);
  if (sourceFields.length && !sourceFields.some(field => linked[field] === primary)) {
    issue('unlinked_primary_source', '/provenance/primary_source_id');
  }
  for (const field of fields) {
    const at = `/provenance/representation_source_ids/${field}`;
    if (sourceFields.includes(field) !== (linked[field] !== null)) issue('inconsistent_source_link', at);
    if (linked[field] !== null) checkSource(linked[field], field, at);
    if (!sourceFields.includes(field) && input.representation_languages[field] !== null) {
      issue('language_without_representation', `/input/representation_languages/${field}`);
    }
  }
  if (input.ingredientsTextOriginal === null && input.ingredientsTextOriginalLanguage !== null) {
    issue('language_without_representation', '/input/ingredientsTextOriginalLanguage');
  }
  if (!seen.has(primary)) checkSource(primary, sourceFields.length ? null : 'no_ingredient_text', '/provenance/primary_source_id');
  return keys;
}

export function readJsonl(path) {
  const source = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
  const rows = [];
  for (const [index, line] of source.split(/\r?\n/u).entries()) {
    if (!line.trim()) continue;
    const origin = `${path}:${index + 1}`;
    try {
      rows.push({ value: JSON.parse(line), origin });
    } catch {
      throw new Error(`Invalid JSON at ${origin}`);
    }
  }
  return rows;
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      mode: { type: 'string', default: 'working' },
      manifest: { type: 'string' },
      exposure: { type: 'string' },
    },
  });
  if (!positionals.length) throw new Error('Specify one or more record JSONL paths.');
  const manifest = values.manifest ?? fileURLToPath(new URL('../sources/manifest.jsonl', import.meta.url));
  const registered = fileURLToPath(new URL('../sources/exposure-register.jsonl', import.meta.url));
  const records = positionals.flatMap(readJsonl);
  const issues = validateDataset({
    records,
    sources: readJsonl(manifest),
    exposure: [...readJsonl(registered), ...(values.exposure ? readJsonl(values.exposure) : [])],
    mode: values.mode,
  });
  for (const { origin, code, at } of issues) console.error(`${origin} ${code}${at ? ` ${at}` : ''}`);
  if (issues.length) {
    console.error(`${issues.length} validation issue(s).`);
    process.exitCode = 1;
  } else {
    console.log(`Validated ${records.length} record(s) in ${values.mode} mode.`);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
