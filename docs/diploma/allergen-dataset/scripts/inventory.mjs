import { lstat, readFile, realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { fields } from './record-checks.mjs';
import { readJsonl, validateDataset } from './validate.mjs';
import { hasAssistanceMarker, hasDirectAssistance } from './assistance-markers.mjs';

const schema = 'tazascan-development-inventory-v1';
const languages = ['en', 'ru', 'kk', 'mul', 'und'];
const sourceKinds = ['open_food_facts', 'manufacturer', 'physical_label', 'tazascan', 'other_approved', 'illustrative'];
const exposureStatuses = ['screened_no_known_exposure', 'development_exposed'];
const assistanceStatuses = ['none', 'assisted'];
const provenanceIssues = new Set(['unknown_source', 'unlinked_primary_source', 'inconsistent_source_link',
  'source_field_mismatch', 'source_barcode_mismatch', 'source_record_kind_mismatch']);
export class InventoryInputError extends Error {}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value, keys) => object(value) && Object.keys(value).every(key => keys.includes(key));
const present = value => typeof value === 'string' && value.trim() !== '';
const array = value => Array.isArray(value) ? value : [];
const bucket = (value, allowed) => allowed.includes(value) ? value : 'unknown';
const counts = values => {
  const result = new Map();
  for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
  return Object.fromEntries([...result].sort(([a], [b]) => a.localeCompare(b)));
};
const asRows = (values, prefix) => values.map((value, index) => ({ value, origin: `${prefix}${index}` }));

function preflight(bundle) {
  if (!onlyKeys(bundle, ['schema_version', 'classification', 'authorization', 'records', 'sources', 'exposure']) ||
      bundle.schema_version !== schema ||
      !['development_only', 'synthetic_demo'].includes(bundle.classification) ||
      bundle.authorization !== 'owner_confirmed_development_only' ||
      !['records', 'sources', 'exposure'].every(key => Array.isArray(bundle[key]))) {
    throw new InventoryInputError('Expected an authorized development inventory bundle.');
  }
  for (const entry of bundle.records) {
    if (!onlyKeys(entry, ['partition', 'exposure_status', 'ai_assistance', 'record']) ||
        !object(entry.record) || entry.partition !== 'development' ||
        !Object.hasOwn(entry.record, 'split') || ![null, 'development'].includes(entry.record.split) ||
        entry.record.record_kind !== 'research') {
      throw new InventoryInputError('All inventory records must have an explicit development partition.');
    }
    if (!exposureStatuses.includes(entry.exposure_status) || !assistanceStatuses.includes(entry.ai_assistance) ||
        (entry.ai_assistance === 'assisted' && entry.exposure_status !== 'development_exposed')) {
      throw new InventoryInputError('Every record requires compatible, reviewed exposure and AI-assistance metadata.');
    }
  }
  if (bundle.exposure.some(entry => entry?.status !== 'verified')) {
    throw new InventoryInputError('Resolve unknown or candidate exposure entries before preparing the inventory.');
  }
}

const linkedIds = record => [record.provenance?.primary_source_id,
  ...fields.map(field => record.provenance?.representation_source_ids?.[field])].filter(present);

function missingCaptureProvenance(source) {
  return !source || !present(source.locator) || !present(source.captured_on) ||
    !present(source.rights?.basis) || !sourceKinds.includes(source.kind) ||
    (['open_food_facts', 'manufacturer'].includes(source.kind) && !present(source.url));
}

export function buildInventory(bundle, registered = []) {
  preflight(bundle);
  const records = asRows(bundle.records.map(entry => entry.record), 'record-');
  const sources = new Map(bundle.sources.map(source => [source?.source_id, source]));
  const identities = new Map();
  const issues = validateDataset({
    records, sources: asRows(bundle.sources, 'source-'),
    exposure: [...asRows(registered, 'registered-'), ...asRows(bundle.exposure, 'exposure-')], mode: 'working',
    observeIdentity({ origin, group, identities: keys, matchesExposure, assisted, registeredAssistance }) {
      identities.set(origin, { group, keys, matchesExposure, assisted, registeredAssistance });
    },
  }).filter(issue => issue.code !== 'empty_dataset');
  if (issues.some(issue => /^(exposure-|registered-)/u.test(issue.origin))) {
    throw new InventoryInputError('Exposure register validation failed. Resolve the register before generating an inventory.');
  }
  const exposedFamilies = new Set([...identities.values()].filter(row => row.matchesExposure).map(row => row.group));
  const assistedFamilies = new Set(bundle.records.filter(entry => entry.ai_assistance === 'assisted' ||
    hasAssistanceMarker(entry.record)).map(entry => entry.record.group_id));
  for (const { group, assisted } of identities.values()) if (assisted) assistedFamilies.add(group);
  const exposedKeys = new Set([...identities.values()].filter(row => row.matchesExposure).flatMap(row => row.keys));
  const issuesByOrigin = new Map();
  for (const issue of issues) {
    const list = issuesByOrigin.get(issue.origin) ?? [];
    list.push(issue);
    issuesByOrigin.set(issue.origin, list);
  }
  const invalidSources = new Set(bundle.sources.filter((_, index) => issuesByOrigin.has(`source-${index}`)).map(source => source?.source_id));
  const groupCounts = new Map();
  const keyGroups = new Map();
  const reviewedFamilies = new Set();
  const synthetic = bundle.classification === 'synthetic_demo';
  const totals = {
    totalRecords: records.length, unsignedDrafts: 0, signedFirstPassAnnotations: 0, humanReviewedDevelopment: 0,
    adjudicatedRecords: 0, aiAssistedRecords: 0, declaredProductFamilies: 0, missingProvenance: 0,
    incompleteWarningCoverage: 0, recordsWithUnassessedCells: 0, validationFailures: issues.length,
    recordsWithValidationFailures: 0, potentialDuplicateGroups: 0, pilotEligibleFamilies: 0, remainingFor50Reviewed: 50,
  };
  const originalLanguages = [], reviewedLanguages = [], sourceTypes = [];

  for (const [index, { value: record, origin }] of records.entries()) {
    const entry = bundle.records[index];
    const identity = identities.get(origin);
    if (entry.exposure_status === 'screened_no_known_exposure' && identity &&
        (exposedFamilies.has(identity.group) || identity.keys.some(key => exposedKeys.has(key)))) {
      throw new InventoryInputError('Declared exposure conflicts with registered development exposure.');
    }
    const group = record.group_id;
    if (present(group)) groupCounts.set(group, (groupCounts.get(group) ?? 0) + 1);
    for (const key of identity?.keys ?? []) {
      if (!present(group)) break;
      const groups = keyGroups.get(key) ?? new Set();
      groups.add(group);
      keyGroups.set(key, groups);
    }

    const primary = sources.get(record.provenance?.primary_source_id);
    const ids = linkedIds(record);
    const rowIssues = issuesByOrigin.get(origin) ?? [];
    const lacksProvenance = missingCaptureProvenance(primary) ||
      ids.some(id => invalidSources.has(id) || missingCaptureProvenance(sources.get(id))) ||
      rowIssues.some(issue => provenanceIssues.has(issue.code) || issue.at?.startsWith('/provenance'));
    const invalid = rowIssues.length > 0 || ids.some(id => invalidSources.has(id));
    const completeCells = new Set(array(record.ground_truth?.assessments).map(cell => `${cell?.category_id}/${cell?.statement}`)).size === 15;
    const status = record.annotation?.status;
    const first = array(record.annotation?.passes).some(pass => pass?.kind === 'first');
    if ((hasDirectAssistance(record) || identity?.registeredAssistance) && entry.ai_assistance !== 'assisted') {
      throw new InventoryInputError('Declared AI assistance conflicts with persisted annotation provenance.');
    }
    const aiAssisted = entry.ai_assistance === 'assisted';
    const humanReviewed = ['reviewed', 'adjudicated'].includes(status) && !invalid && !lacksProvenance && completeCells && !aiAssisted;
    if (status === 'draft' && !first) totals.unsignedDrafts++;
    if (status === 'annotated' && first && !invalid) totals.signedFirstPassAnnotations++;
    if (status === 'adjudicated' && !invalid) totals.adjudicatedRecords++;
    if (humanReviewed && !synthetic) totals.humanReviewedDevelopment++;
    if (aiAssisted) totals.aiAssistedRecords++;
    if (lacksProvenance) totals.missingProvenance++;
    if (record.quality?.warnings !== 'complete' || !ids.length ||
        ids.some(id => sources.get(id)?.completeness?.warnings !== 'complete')) totals.incompleteWarningCoverage++;
    if (!completeCells) totals.recordsWithUnassessedCells++;
    if (invalid) totals.recordsWithValidationFailures++;
    if (humanReviewed && !synthetic && present(group) && !assistedFamilies.has(group) && array(record.ground_truth?.assessments).some(cell =>
      ['direct', 'precautionary'].includes(cell.statement) && ['present', 'absent_in_text'].includes(cell.status))) {
      reviewedFamilies.add(group);
    }

    const hint = record.input?.ingredientsTextOriginalLanguage;
    originalLanguages.push(bucket(typeof hint === 'string' ? hint.trim().toLowerCase().split('-')[0] : null, languages));
    reviewedLanguages.push(bucket(record.input?.reviewed_language, languages));
    sourceTypes.push(bucket(primary?.kind, sourceKinds));
  }
  const duplicateGroups = new Set([...groupCounts].filter(([, size]) => size > 1).map(([group]) => group));
  for (const groups of keyGroups.values()) {
    if (groups.size > 1) for (const group of groups) {
      duplicateGroups.add(group);
      reviewedFamilies.delete(group);
    }
  }
  totals.declaredProductFamilies = groupCounts.size;
  totals.potentialDuplicateGroups = duplicateGroups.size;
  totals.pilotEligibleFamilies = reviewedFamilies.size;
  totals.remainingFor50Reviewed = Math.max(0, 50 - totals.pilotEligibleFamilies);

  return { schema_version: 'tazascan-development-inventory-report-v1', classification: bundle.classification,
    totals, originalLanguages: counts(originalLanguages), reviewedLanguages: counts(reviewedLanguages),
    sourceTypes: counts(sourceTypes), validationCodes: counts(issues.map(issue => issue.code)) };
}

const inDirectory = (parent, candidate) => {
  const path = relative(parent, candidate);
  return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
};

export async function readAuthorizedInventory(input) {
  if (!isAbsolute(input ?? '') || extname(input).toLowerCase() !== '.json') {
    throw new InventoryInputError('Choose an absolute path to a separately prepared authorized JSON bundle.');
  }
  const blocked = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'TazaScanResearch', 'TAZA-13-pilot');
  if (blocked && inDirectory(blocked, resolve(input))) throw new InventoryInputError('The protected pilot workspace is outside inventory scope.');
  let bundle;
  try {
    const info = await lstat(input);
    const canonical = await realpath(input);
    if (!info.isFile() || info.nlink !== 1 || extname(canonical).toLowerCase() !== '.json' ||
        (blocked && inDirectory(blocked, canonical)) || info.size > 16 * 1024 * 1024) {
      throw new Error('Invalid inventory file');
    }
    bundle = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readFile(canonical)));
  } catch {
    throw new InventoryInputError('Could not read a permitted inventory JSON bundle.');
  }
  try {
    const registered = readJsonl(fileURLToPath(new URL('../sources/exposure-register.jsonl', import.meta.url))).map(row => row.value);
    return buildInventory(bundle, registered);
  } catch (error) {
    if (error instanceof InventoryInputError) throw error;
    throw new InventoryInputError('Inventory rejected.');
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let input;
  try {
    const { values } = parseArgs({ options: { 'authorized-development-input': { type: 'string' } } });
    input = values['authorized-development-input'];
  } catch {
    console.error('Use --authorized-development-input with an absolute path to an approved development bundle.');
    process.exitCode = 1;
  }
  if (!process.exitCode) {
    try {
      const report = await readAuthorizedInventory(input);
      console.log(JSON.stringify(report, null, 2));
      if (report.totals.validationFailures) process.exitCode = 1;
    } catch (error) {
      // Validator and filesystem internals must never leak private paths or values.
      console.error(error instanceof InventoryInputError ? error.message : 'Inventory rejected.');
      process.exitCode = 1;
    }
  }
}
