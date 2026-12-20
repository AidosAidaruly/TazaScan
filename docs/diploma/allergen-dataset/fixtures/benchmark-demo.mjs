import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assistanceProvenance, assistedNote, assistedRecordKey } from '../scripts/assistance-markers.mjs';
import { json, jsonl, publishBenchmark, sha256 } from '../scripts/benchmark-package.mjs';
import { newRecord, setAssessment } from '../tool/model.mjs';

const categories = ['milk', 'soy', 'egg', 'gluten_cereals', 'peanut'];
const statements = ['direct', 'precautionary', 'ambiguous'];
const date = '2026-01-01';

function example(index) {
  const id = String(index).padStart(3, '0');
  const record = newRecord(`fictional-${id}`, 'research', '0.0.0');
  const family = index === 5 ? '000' : id;
  record.group_id = `fictional-family-${family}`;
  const language = ['ru', 'kk', 'mul'][index % 3];
  const field = language === 'kk' ? 'ingredients' : 'ingredientsTextOriginal';
  const source = {
    source_id: `fictional-source-${id}`, kind: 'physical_label', locator: `synthetic:${id}`, url: null,
    origin: 'transcription', representation: field, barcode: null, market: null, package_variant: null,
    captured_on: date, source_revision: null, original_language: language,
    completeness: { ingredients: 'complete', warnings: 'unknown' },
    rights: { status: 'pending', basis: 'Entirely fictional fixture.', attribution: null },
  };
  record.provenance.primary_source_id = source.source_id;
  record.provenance.representation_source_ids[field] = source.source_id;
  record.input.reviewed_language = language;
  record.input.representation_languages[field] = language;
  if (field === 'ingredients') record.input.ingredients = [`🥣 Құрамы: сү\u0301т, мысал ${id}`, 'Болуы мүмкін:', 'соя'];
  else {
    record.input.ingredientsTextOriginalLanguage = language;
    record.input[field] = language === 'ru' ? `🥣 молоко, пример ${id}, молоко.\r\nМожет содержать сою.` :
      `🥣 Сүт, milk, example ${id}; oat or wheat.`;
  }
  record.quality = { status: 'partial', ingredients: 'complete', warnings: 'unknown',
    source_conflict: index === 2 ? 'unverified' : 'none', notes: [] };

  if (index === 3) return { record, source };
  const first = { kind: 'first', reviewer_id: 'ann-01', date };
  if (index === 4) {
    record.annotation = { status: 'annotated', passes: [first], adjudication: null, notes: [] };
    return { record, source };
  }
  for (const category of categories) for (const statement of statements) setAssessment(record, category, statement, 'not_assessable');
  const span = (quote, role, index, last = false) => {
    const raw = index === undefined ? record.input[field] : record.input.ingredients[index];
    const start = last ? raw.lastIndexOf(quote) : raw.indexOf(quote);
    return { field, ...(index === undefined ? {} : { index }), start, end: start + quote.length, quote, role };
  };
  const finding = (category_id, statement, evidence) => {
    setAssessment(record, category_id, statement, 'present');
    record.ground_truth.findings.push({ category_id, statement, scope: 'accepted', evidence });
  };
  if (language === 'ru') {
    finding('milk', 'direct', [span('молоко', 'mention'), span('молоко', 'mention', undefined, true)]);
    finding('soy', 'precautionary', [span('Может содержать', 'qualifier'), span('сою', 'mention')]);
  } else if (language === 'kk') {
    finding('milk', 'direct', [span('сү\u0301т', 'mention', 0)]);
    finding('soy', 'precautionary', [span('Болуы мүмкін:', 'qualifier', 1), span('соя', 'mention', 2)]);
  } else {
    finding('milk', 'direct', [span('milk', 'mention')]);
    finding('gluten_cereals', 'ambiguous', [span('oat or wheat', 'mention')]);
  }
  if (record.quality.source_conflict === 'none') setAssessment(record, 'egg', 'direct', 'absent_in_text');
  setAssessment(record, 'egg', 'precautionary', 'uncertain');
  const assisted = index === 1;
  record.annotation = { status: 'reviewed', passes: [first, { date, kind: assisted ? 'second' : 'independent',
    reviewer_id: assisted ? 'ann-01' : 'rev-02' }], adjudication: null, notes: assisted ? [assistedNote] : [] };
  const exposure = assisted ? {
    exposure_id: 'fictional-assistance', status: 'verified', kind: 'product',
    provenance: [assistanceProvenance, assistedRecordKey(record.sample_id), 'method:synthetic-fixture', 'version:1.0.0'],
    description: 'Entirely fictional record demonstrating the assisted cohort.',
    barcodes: [], product_ids: [], source_ids: [source.source_id], group_ids: [record.group_id],
    ingredients_texts: [], ingredient_arrays: [], notes: null,
  } : undefined;
  return { record, source, exposure };
}

export function syntheticBenchmarkInput(count = 6) {
  const examples = Array.from({ length: count }, (_, index) => example(index));
  const input = {
    'records.jsonl': examples.map(row => row.record),
    'source-manifest.jsonl': examples.map(row => row.source),
    'exposure-register.jsonl': examples.flatMap(row => row.exposure ? [row.exposure] : []),
  };
  const files = new Map(Object.entries(input).map(([name, rows]) => [name, jsonl(rows)]));
  const authorization = { schema_version: 'tazascan-benchmark-authorization-v1', classification: 'synthetic_demo',
    partition: 'development', authorization: 'owner_confirmed_development_only', dataset_id: 'fictional-benchmark',
    dataset_version: '0.0.0', exposure_review: 'verified', ai_assistance_review: 'verified_markers_and_register',
    cohorts: ['unassisted', 'assisted'], selections: count > 5 ? [{ family_id: 'fictional-family-000', sample_id: 'fictional-000' }] : [],
    input_hashes: Object.fromEntries([...files].map(([name, bytes]) => [name, sha256(bytes)])) };
  files.set('authorization.json', json(authorization));
  return { input, authorization, files };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { files } = syntheticBenchmarkInput(process.argv[3] === '--large' ? 85 : 6);
    await publishBenchmark(process.argv[2], files, { schema_version: 'tazascan-synthetic-benchmark-demo-v1' });
  } catch {
    console.error('Could not create the synthetic input files. Supply a new absolute directory outside Git.');
    process.exitCode = 1;
  }
}
