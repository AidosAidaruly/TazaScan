import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { developmentShardLimit, parseDevelopmentDataset } from '../../../../backend/api/research/allergen-nlp/diagnostics/development-input.ts';
import { categories, statements } from '../../../../backend/api/research/allergen-nlp/contracts.ts';
import { assistanceProvenance, assistedRecordKey, hasAssistanceMarker, hasDirectAssistance,
  isAssistanceExposure } from './assistance-markers.mjs';
import { supportsNegative } from './assessment-policy.mjs';
import { BenchmarkExportError, inputNames, json, jsonl, publishBenchmark, readAuthorization, readInputs, sha256 } from './benchmark-package.mjs';
import { exposureKeys, readJsonl, validateDataset } from './validate.mjs';

const authorizationVersion = 'tazascan-benchmark-authorization-v1';
const exportVersion = 'tazascan-development-benchmark-export-v1';
const permission = 'owner_confirmed_development_only';
const classifications = ['development_only', 'synthetic_demo'];
const benchmarkClasses = { unassisted: 'human_reviewed_development', assisted: 'assistance_exposed_reviewed_development' };
const sourceTypes = { physical_label: 'package', manufacturer: 'manufacturer', open_food_facts: 'open_food_facts',
  tazascan: 'tazascan', other_approved: 'other_approved' };
const cells = categories.flatMap(category => statements.map(statement => ({ category, statement })));
const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._:-]{0,127}$/u.test(value);
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const tally = values => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Object.fromEntries([...counts].sort(([a], [b]) => compare(a, b)));
};
const indexed = (values, kind) => values.map((value, i) => ({ value, origin: `${kind}-${i}` }));
const languageOf = tag => tag.toLowerCase().split('-')[0].replace(/^mul$/u, 'mixed');
const fail = (message, report) => { throw new BenchmarkExportError(message, report); };

export function checkAuthorization(plan) {
  if (!exact(plan, ['schema_version', 'classification', 'partition', 'authorization', 'dataset_id', 'dataset_version',
    'exposure_review', 'ai_assistance_review', 'cohorts', 'selections', 'input_hashes']) ||
      plan.schema_version !== authorizationVersion || plan.partition !== 'development' ||
      plan.authorization !== permission || !classifications.includes(plan.classification) ||
      !id(plan.dataset_id) || plan.dataset_id.length > 100 || typeof plan.dataset_version !== 'string' ||
      !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u.test(plan.dataset_version) ||
      (plan.classification === 'synthetic_demo') !== (plan.dataset_version === '0.0.0') ||
      plan.exposure_review !== 'verified' || plan.ai_assistance_review !== 'verified_markers_and_register' ||
      !Array.isArray(plan.cohorts) || !plan.cohorts.length || new Set(plan.cohorts).size !== plan.cohorts.length ||
      plan.cohorts.some(cohort => !['assisted', 'unassisted'].includes(cohort)) ||
      !Array.isArray(plan.selections) || plan.selections.some(row => !exact(row, ['family_id', 'sample_id']) ||
        !id(row.family_id) || !id(row.sample_id)) ||
      new Set(plan.selections.map(row => row.family_id)).size !== plan.selections.length ||
      !exact(plan.input_hashes, inputNames) || Object.values(plan.input_hashes).some(hash =>
        typeof hash !== 'string' || !/^[a-f0-9]{64}$/u.test(hash))) fail('Invalid development benchmark authorization.');
}

function eligibility(record) {
  const { annotation, ground_truth } = record;
  if (annotation.status === 'draft') return annotation.passes.length ? 'inconsistent_review_history' : 'unsigned_draft';
  if (annotation.status === 'annotated') return annotation.passes.length === 1 ? 'first_pass_only' : 'inconsistent_review_history';
  if (!['reviewed', 'adjudicated'].includes(annotation.status) || annotation.passes.length !== 2) return 'inconsistent_review_history';
  if (ground_truth.assessments.length !== cells.length) return 'incomplete_reviewed_matrix';
  if (!ground_truth.assessments.some(cell => ['present', 'absent_in_text'].includes(cell.status))) return 'no_assessable_cells';
  if (!['en', 'ru', 'kk', 'mixed'].includes(languageOf(record.input.reviewed_language))) return 'unsupported_reviewed_language';
  return null;
}

function buildRecord(record, primary, synthetic, cohort, report) {
  const { sample_id, group_id, input, quality, ground_truth: truth } = record;
  const statuses = new Map(truth.assessments.map(cell => [`${cell.category_id}/${cell.statement}`, cell.status]));
  const assessable = cells.filter(cell => {
    const [category, statement] = [cell.category, cell.statement];
    const status = statuses.get(`${category}/${statement}`);
    if (status === 'absent_in_text' && (!supportsNegative(quality, statement) ||
        !supportsNegative({ ...primary.completeness, source_conflict: quality.source_conflict }, statement))) {
      fail('A reviewed negative conflicts with source completeness. Resolve the annotation or source manifest.',
        { ...report, integrityErrors: { source_coverage_conflict: 1 } });
    }
    return status === 'present' || status === 'absent_in_text';
  });
  const expected = [];
  const span = ({ field, index, start, end, quote }) => ({ field, ...(index === undefined ? {} : { index }), start, end, quote });
  for (const finding of truth.findings.filter(finding => finding.scope === 'accepted')) {
    const qualifiers = finding.evidence.filter(evidence => evidence.role === 'qualifier');
    if (qualifiers.length > 1) fail('The execution format cannot associate several qualifiers with a grouped finding.',
      { ...report, integrityErrors: { ambiguous_qualifier_mapping: 1 } });
    for (const mention of finding.evidence.filter(evidence => evidence.role === 'mention')) {
      expected.push({ category: finding.category_id, statement: finding.statement, mention: span(mention),
        ...(qualifiers.length ? { qualifier: span(qualifiers[0]) } : {}) });
    }
  }
  return {
    id: sample_id, language: languageOf(input.reviewed_language), scenarios: [],
    input: { productId: sample_id, ingredients: input.ingredients, ingredientsTextOriginal: input.ingredientsTextOriginal,
      ingredientsTextOriginalLanguage: input.ingredientsTextOriginalLanguage, ingredientsTextRu: input.ingredientsTextRu,
      ingredientsTextTranslatedRu: null, source: synthetic ? 'synthetic' : primary.kind, dataStatus: 'unverified', lastVerifiedAt: null },
    provenance: { sourceId: primary.source_id, familyId: group_id, sourceType: synthetic ? 'synthetic' : sourceTypes[primary.kind] },
    reviewStatus: synthetic ? 'synthetic_unreviewed' : benchmarkClasses[cohort], exposureStatus: 'development_exposed',
    sourceQuality: { ingredients: quality.ingredients, warnings: quality.warnings, sourceConflict: quality.source_conflict },
    assessable, expected,
  };
}

function coverage(rows) {
  const assessable = Object.fromEntries(statements.map(statement => [statement, 0]));
  for (const row of rows) for (const cell of row.assessable) assessable[cell.statement]++;
  const masked = Object.fromEntries(statements.map(statement => [statement, categories.length * rows.length - assessable[statement]]));
  return { assessable, masked, primaryTypedAssessable: assessable.direct + assessable.precautionary };
}

function provenance(row, sources) {
  const { record, assistance } = row;
  const { status, ingredients, warnings, source_conflict } = record.quality;
  const ids = [...new Set([record.provenance.primary_source_id, ...Object.values(record.provenance.representation_source_ids)].filter(Boolean))];
  return {
    sample_id: record.sample_id, group_id: record.group_id, reviewed_language: record.input.reviewed_language,
    representation_languages: record.input.representation_languages, annotation_guideline_version: record.annotation_guideline_version,
    taxonomy_version: record.taxonomy_version, quality: { status, ingredients, warnings, source_conflict }, assistance,
    annotation_status: record.annotation.status,
    review_pass_kinds: record.annotation.passes.map(pass => pass.kind), links: record.provenance,
    sources: ids.sort(compare).map(id => sources.get(id)),
    exposure_links: row.matching.map(({ event }) => event.exposure_id).sort(compare),
    ground_truth: { ...record.ground_truth, uncertainties: record.ground_truth.uncertainties.map(({ category_id, evidence }) =>
      ({ category_id, evidence })) },
  };
}

function newExposure(plan, row) {
  const record = row.record;
  const sourceIds = [...new Set([record.provenance.primary_source_id,
    ...Object.values(record.provenance.representation_source_ids)].filter(Boolean))].sort(compare);
  const ingredients = [...new Set([record.input.ingredientsTextOriginal, record.input.ingredientsTextRu]
    .filter(text => typeof text === 'string' && /\S/u.test(text)))];
  const ingredientArrays = record.input.ingredients.length ? [record.input.ingredients] : [];
  const familyAssistance = row.assistance === 'family_exposed';
  return {
    exposure_id: 'benchmark-' + sha256(json([plan.dataset_id, plan.dataset_version, record.sample_id,
      record.group_id, record.product, sourceIds, ingredients, ingredientArrays, row.assistance])),
    status: 'verified', kind: 'product', description: 'Selected for a development benchmark export.',
    provenance: [exportVersion, `dataset:${plan.dataset_id}`, `cohort:${row.cohort}`, ...(familyAssistance
      ? [assistanceProvenance, `related-record:${record.sample_id}`]
      : [`record:${record.sample_id}`])],
    barcodes: [record.product.barcode].filter(Boolean), product_ids: [record.product.id].filter(Boolean),
    source_ids: sourceIds, group_ids: [record.group_id],
    ingredients_texts: ingredients, ingredient_arrays: ingredientArrays, notes: null,
  };
}

export function buildBenchmarkExport(plan, input, { registered = [], authorizationHash = sha256(json(plan)) } = {}) {
  checkAuthorization(plan);
  const [records, sources, privateExposure] = inputNames.map(name => input[name]);
  if (![records, sources, privateExposure].every(Array.isArray) || records.some(row => !row ||
      ![null, 'development'].includes(row.split) || row.record_kind !== 'research' || row.dataset_version !== plan.dataset_version) ||
      privateExposure.some(row => row?.status !== 'verified')) {
    fail('Input contains prohibited partitions, mismatched dataset versions, or unresolved private exposure metadata.');
  }
  const report = { classification: plan.classification, inputRecords: records.length,
    syntheticRecords: plan.classification === 'synthetic_demo' ? records.length : 0 };
  const identities = new Map();
  const exposures = [...registered, ...privateExposure];
  const diagnostics = validateDataset({ records: indexed(records, 'record'), sources: indexed(sources, 'source'),
    exposure: indexed(exposures, 'exposure'), mode: 'working', observeIdentity(info) { identities.set(info.origin, info); } });
  const familiesByKey = new Map();
  for (const row of identities.values()) for (const key of row.identities) {
    const groups = familiesByKey.get(key) ?? [];
    groups.push(row.group);
    familiesByKey.set(key, groups);
  }
  const duplicateKeys = [...familiesByKey].filter(([, groups]) => groups.length > 1);
  const repeatedGroups = Object.entries(tally([...identities.values()].map(row => row.group))).filter(([, n]) => n > 1);
  report.duplicateFamilies = new Set([...repeatedGroups.map(([group]) => group), ...duplicateKeys.flatMap(([, groups]) => groups)]).size;
  report.conflictingFamilies = new Set(duplicateKeys.filter(([, groups]) => new Set(groups).size > 1).flatMap(([, groups]) => groups)).size;
  report.duplicateIdentityKeys = tally(duplicateKeys.map(([key]) => key.split(':')[0]));
  if (diagnostics.length) fail('Dataset integrity checks failed. Resolve the reported diagnostics before export.',
    { ...report, integrityErrors: tally(diagnostics.map(issue => issue.code)) });

  const sourceMap = new Map(sources.map(source => [source.source_id, source]));
  const keysFor = row => new Set([...row.identities, `group:${row.group}`]);
  const registeredKeys = exposures.map(event => ({ event, keys: exposureKeys(event) }));
  const assistedFamilies = new Set([...identities.values()].filter(row => row.assisted).map(row => row.group));
  const eligible = [];
  const excluded = [];
  const reasons = [];
  const cohorts = new Map();
  for (const [index, record] of records.entries()) {
    const keys = keysFor(identities.get(`record-${index}`));
    const matching = registeredKeys.filter(({ event, keys: candidates }) =>
      candidates.some(key => keys.has(key)) || (isAssistanceExposure(event) && event.provenance.includes(assistedRecordKey(record.sample_id))));
    const registeredAssistance = matching.filter(({ event }) => isAssistanceExposure(event) && event.status === 'verified');
    const directEvents = registeredAssistance.filter(({ event }) => event.provenance.includes(assistedRecordKey(record.sample_id)));
    const direct = directEvents.some(({ event }) => event.group_ids.includes(record.group_id) &&
      event.source_ids.includes(record.provenance.primary_source_id));
    if (matching.some(({ event }) => event.status !== 'verified')) reasons.push('unresolved_exposure_match');
    if (directEvents.length && !direct) reasons.push('assistance_source_or_family_mismatch');
    else if ((hasDirectAssistance(record) && !direct) || (hasAssistanceMarker(record) && !registeredAssistance.length)) {
      reasons.push('missing_verified_assistance_exposure');
    }
    if (Object.entries(record.provenance.representation_source_ids).some(([field, sourceId]) =>
      field === 'ingredientsTextRu' && sourceId && sourceMap.get(sourceId).origin !== 'source_provided')) {
      reasons.push('non_original_russian_representation');
    }
    const primary = sourceMap.get(record.provenance.primary_source_id);
    if (['open_food_facts', 'manufacturer'].includes(primary.kind) && !primary.url) reasons.push('missing_capture_url');
    const assistance = direct ? 'direct' : assistedFamilies.has(record.group_id) ? 'family_exposed' : 'unassisted';
    const reason = eligibility(record);
    if (reason === 'inconsistent_review_history') reasons.push(reason);
    else if (reason) excluded.push(reason);
    else {
      const cohort = assistance === 'unassisted' ? 'unassisted' : 'assisted';
      cohorts.set(cohort, (cohorts.get(cohort) ?? 0) + 1);
      if (!plan.cohorts.includes(cohort)) excluded.push('cohort_not_requested');
      else eligible.push({ record, assistance, primary, cohort, matching });
    }
  }
  Object.assign(report, { eligibleRecords: eligible.length, excludedRecords: excluded.length,
    eligibleFamilies: new Set(eligible.map(row => row.record.group_id)).size, exclusionReasons: tally(excluded),
    unassistedReviewed: cohorts.get('unassisted') ?? 0, assistedReviewed: cohorts.get('assisted') ?? 0,
    inputLanguages: tally(records.map(row => ['en', 'ru', 'kk', 'mixed'].includes(languageOf(row.input.reviewed_language))
      ? languageOf(row.input.reviewed_language) : 'unsupported')),
    inputSourceTypes: tally(records.map(row => sourceMap.get(row.provenance.primary_source_id).kind)),
    inputUnknownWarningCoverage: records.filter(row => row.quality.warnings === 'unknown').length });
  if (reasons.length) fail('Exposure, provenance, or review integrity checks failed.', { ...report, integrityErrors: tally(reasons) });

  const byFamily = new Map();
  for (const row of eligible) {
    const family = row.record.group_id;
    const group = byFamily.get(family) ?? [];
    group.push(row);
    byFamily.set(family, group);
  }
  const selectors = new Map(plan.selections.map(row => [row.family_id, row.sample_id]));
  const selected = [];
  for (const [family, group] of [...byFamily].sort(([a], [b]) => compare(a, b))) {
    const wanted = selectors.get(family);
    const chosen = wanted ? group.find(row => row.record.sample_id === wanted) : group.length === 1 ? group[0] : null;
    if (!chosen) fail('Provide a reviewed sample selection for every family with multiple eligible records.',
      { ...report, integrityErrors: { unresolved_family_selection: 1 } });
    selected.push(chosen);
    for (let count = 1; count < group.length; count++) excluded.push('family_alternate_not_selected');
    selectors.delete(family);
  }
  if (selectors.size) fail('A reviewed selection does not identify a family in the eligible cohort.',
    { ...report, integrityErrors: { unknown_selected_family: selectors.size } });
  report.excludedRecords = excluded.length;
  report.exclusionReasons = tally(excluded);

  const synthetic = plan.classification === 'synthetic_demo';
  const converted = selected.map(row => ({ ...row, execution: buildRecord(row.record, row.primary, synthetic, row.cohort, report) }));
  const files = new Map();
  const shards = [];
  for (const cohort of Object.keys(benchmarkClasses)) {
    const classification = synthetic ? 'synthetic_smoke' : benchmarkClasses[cohort];
    const group = converted.filter(row => row.cohort === cohort);
    for (let start = 0; start < group.length; start += developmentShardLimit) {
      const shard = String(start / developmentShardLimit + 1).padStart(3, '0');
      const name = `${cohort}-${shard}.json`;
      const rows = group.slice(start, start + developmentShardLimit).map(row => row.execution);
      const dataset = { schemaVersion: 'multilingual-development-input-v1', classification,
        datasetId: `${plan.dataset_id}:${cohort}:${shard}`, records: rows };
      const bytes = json(dataset);
      try { parseDevelopmentDataset(JSON.parse(bytes)); }
      catch { fail('An eligible shard exceeds or cannot be represented by the benchmark parser.',
        { ...report, integrityErrors: { incompatible_benchmark_shard: 1 } }); }
      files.set(name, bytes);
      shards.push({ file: name, cohort, classification, records: rows.length, families: rows.length, coverage: coverage(rows) });
    }
  }

  const execution = converted.map(row => row.execution);
  Object.assign(report, { selectedRecords: selected.length, familyCount: selected.length, expectedShards: shards.length,
    languages: tally(execution.map(row => row.language)), sourceTypes: tally(converted.map(row => row.primary.kind)),
    cohorts: tally(converted.map(row => row.cohort)), assistance: tally(converted.map(row => row.assistance)), coverage: coverage(execution),
    registeredExposure: converted.filter(row => row.matching.length).length,
    unknownWarningCoverage: execution.filter(row => row.sourceQuality.warnings === 'unknown').length });
  const privateIds = new Set(privateExposure.map(event => event.exposure_id));
  const previouslyExposed = [...new Map(converted.flatMap(row => row.matching).filter(({ event }) => privateIds.has(event.exposure_id))
    .map(({ event }) => [event.exposure_id, { ...event, notes: null }])).values()].sort((a, b) => compare(a.exposure_id, b.exposure_id));
  files.set('provenance.jsonl', jsonl(converted.map(row => provenance(row, sourceMap))));
  files.set('existing-exposure.jsonl', jsonl(previouslyExposed));
  files.set('benchmark-exposure.jsonl', jsonl(converted.map(row => newExposure(plan, row))));
  const manifest = { schema_version: exportVersion, dataset_id: plan.dataset_id, dataset_version: plan.dataset_version,
    partition: 'development', classification: plan.classification, cohorts: [...plan.cohorts].sort(compare),
    selection_policy: 'reviewed-one-per-family-otherwise-unique', shard_limit: developmentShardLimit, report, shards,
    input_hashes: { authorization: authorizationHash, tracked_register_canonical_jsonl: sha256(jsonl(registered)), ...plan.input_hashes },
    outputs: Object.fromEntries([...files].map(([name, bytes]) => [name, { sha256: sha256(bytes), bytes: Buffer.byteLength(bytes) }])) };
  return { files, manifest, report };
}

async function main() {
  const { values } = parseArgs({ options: {
    authorization: { type: 'string' }, 'input-dir': { type: 'string' }, preview: { type: 'boolean' }, output: { type: 'string' },
  } });
  if (!values.authorization || !values['input-dir'] || Boolean(values.preview) === Boolean(values.output)) {
    fail('Use --authorization, --input-dir, and exactly one of --preview or --output.');
  }
  const { authorization, authorizationHash } = await readAuthorization(values.authorization, checkAuthorization);
  const input = await readInputs(values['input-dir'], authorization.input_hashes);
  const registered = readJsonl(fileURLToPath(new URL('../sources/exposure-register.jsonl', import.meta.url))).map(row => row.value);
  const { files, manifest, report } = buildBenchmarkExport(authorization, input, { registered, authorizationHash });
  if (values.output) {
    if (!report.selectedRecords) fail('No eligible records were selected for export.', report);
    await publishBenchmark(values.output, files, manifest);
  }
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { await main(); }
  catch (error) {
    if (error instanceof BenchmarkExportError) {
      console.error(error.message);
      if (error.report) console.error(JSON.stringify(error.report, null, 2));
    } else console.error('Benchmark export failed. Check the supplied arguments and private input files.');
    process.exitCode = 1;
  }
}
