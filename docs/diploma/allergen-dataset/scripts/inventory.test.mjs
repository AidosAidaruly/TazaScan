import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildInventory, readAuthorizedInventory } from './inventory.mjs';

const demoPath = fileURLToPath(new URL('../fixtures/inventory-demo.json', import.meta.url));
const cli = fileURLToPath(new URL('./inventory.mjs', import.meta.url));
const demo = JSON.parse(await readFile(demoPath, 'utf8'));
const example = () => structuredClone(demo);

function addCapture(bundle, index, group = `synthetic-family-${index}`) {
  const next = structuredClone(demo.records[0]);
  const record = next.record;
  record.sample_id = `synthetic-secret-sample-${index}`;
  record.group_id = group;
  record.split = 'development';
  record.input.ingredientsTextOriginal = `Private synthetic ingredient text ${index}`;
  const source = structuredClone(demo.sources[0]);
  source.source_id = `synthetic-secret-source-${index}`;
  source.locator = `synthetic:secret-capture-${index}`;
  source.url = `https://example.invalid/private-capture-${index}`;
  record.provenance.primary_source_id = source.source_id;
  record.provenance.representation_source_ids.ingredientsTextOriginal = source.source_id;
  bundle.records.push(next);
  bundle.sources.push(source);
  return next;
}

function sign(record, status) {
  record.annotation.status = status;
  record.annotation.passes = [{ kind: 'first', reviewer_id: 'ann-97', date: '2026-01-01' }];
  if (status !== 'annotated') record.annotation.passes.push({ kind: 'independent', reviewer_id: 'rev-98', date: '2026-01-02' });
  if (status === 'adjudicated') record.annotation.adjudication = {
    reviewer_id: 'rev-98', date: '2026-01-03', decision: 'Synthetic reconciliation.',
  };
  record.ground_truth.assessments = ['milk', 'soy', 'egg', 'gluten_cereals', 'peanut'].flatMap(category =>
    ['direct', 'precautionary', 'ambiguous'].map(statement => ({ category_id: category, statement,
      status: statement === 'direct' ? 'absent_in_text' : 'not_assessable' })));
}

async function temporary(t) {
  const parent = tmpdir();
  const path = await mkdtemp(join(parent, 'tazascan-inventory-test-'));
  t.after(async () => {
    assert.equal(dirname(path), parent);
    assert.match(basename(path), /^tazascan-inventory-test-[A-Za-z0-9]+$/u);
    assert.ok((await lstat(path)).isDirectory());
    await rm(path, { recursive: true });
  });
  return path;
}

test('the CLI emits only aggregates from an explicitly authorized synthetic development bundle', () => {
  const output = execFileSync(process.execPath, [cli, '--authorized-development-input', demoPath], { encoding: 'utf8' });
  const report = JSON.parse(output);
  assert.equal(report.classification, 'synthetic_demo');
  assert.equal(report.totals.totalRecords, 1);
  assert.equal(report.totals.unsignedDrafts, 1);
  assert.equal(report.totals.recordsWithUnassessedCells, 1);
  assert.equal(report.totals.humanReviewedDevelopment, 0);
  assert.equal(report.totals.pilotEligibleFamilies, 0);
  assert.equal(report.totals.remainingFor50Reviewed, 50);
  assert.equal(report.totals.validationFailures, 0);
  assert.deepEqual(report.sourceTypes, { physical_label: 1 });
  assert.doesNotMatch(output, /Invented test flakes|synthetic-inventory-(draft|source|family)/u);
});

test('requires manifest authorization and per-record partition and split metadata', () => {
  for (const mutate of [
    bundle => { delete bundle.authorization; },
    bundle => { delete bundle.records[0].partition; },
    bundle => { delete bundle.records[0].record.split; },
    bundle => { bundle.records[0].partition = 'unknown'; },
  ]) {
    const bundle = example();
    mutate(bundle);
    assert.throws(() => buildInventory(bundle), /authorized development|explicit development/u);
  }
});

test('rejects the whole bundle if a later entry is validation, test, or an incompatible record kind', () => {
  for (const modify of [
    entry => { entry.partition = 'validation'; },
    entry => { entry.record.split = 'test'; },
    entry => { entry.record.split = 'validation'; },
    entry => { entry.record.record_kind = 'illustrative'; },
  ]) {
    const bundle = example();
    modify(addCapture(bundle, 2));
    assert.throws(() => buildInventory(bundle), /explicit development partition/u);
  }
});

test('refuses unknown record containers in the bundle or its record wrapper', () => {
  const bundle = example();
  bundle.holdout = [{ private_text: 'Synthetic holdout sentinel' }];
  assert.throws(() => buildInventory(bundle), /authorized development/u);
  delete bundle.holdout;
  bundle.records[0].holdout = bundle.records[0].record;
  assert.throws(() => buildInventory(bundle), /explicit development/u);
});

test('rejects unknown exposure or AI assistance, incompatible metadata and unresolved register candidates', () => {
  for (const mutate of [
    bundle => { delete bundle.records[0].exposure_status; },
    bundle => { bundle.records[0].exposure_status = 'unknown'; },
    bundle => { bundle.records[0].ai_assistance = 'unknown'; },
    bundle => { bundle.records[0].ai_assistance = 'assisted'; },
    bundle => { bundle.exposure = [{ status: 'candidate' }]; },
    bundle => { bundle.exposure = [{ status: 'verified' }]; },
  ]) {
    const bundle = example();
    mutate(bundle);
    assert.throws(() => buildInventory(bundle), /exposure/iu);
  }
});

test('rejects a no-known-exposure claim for another record in a registered exposed family', () => {
  const bundle = example();
  const exposed = bundle.records[0];
  exposed.exposure_status = 'development_exposed';
  addCapture(bundle, 2, exposed.record.group_id);
  const sourceId = exposed.record.provenance.primary_source_id;
  bundle.exposure = [{ exposure_id: 'synthetic-exposure', status: 'verified', kind: 'product', description: 'Synthetic exercise',
    provenance: ['synthetic'], barcodes: [], product_ids: [], source_ids: [sourceId], group_ids: [],
    ingredients_texts: [], ingredient_arrays: [], notes: null }];
  assert.throws(() => buildInventory(bundle), /conflicts with registered development exposure/u);
  bundle.records[1].exposure_status = 'development_exposed';
  assert.equal(buildInventory(bundle).totals.totalRecords, 2);
});

test('counts signed, reviewed, adjudicated and AI-assisted states, with one eligible slot per family', () => {
  const bundle = example();
  bundle.classification = 'development_only'; // Only simulated metadata, never used as a real inventory.
  sign(addCapture(bundle, 2).record, 'annotated');
  const reviewed = addCapture(bundle, 3, 'synthetic-combined-family');
  sign(reviewed.record, 'reviewed');
  const adjudicated = addCapture(bundle, 4, 'synthetic-combined-family');
  sign(adjudicated.record, 'adjudicated');
  const assisted = addCapture(bundle, 5);
  sign(assisted.record, 'reviewed');
  assisted.exposure_status = 'development_exposed';
  assisted.ai_assistance = 'assisted';
  reviewed.record.input.reviewed_language = 'kk';
  reviewed.record.input.ingredientsTextOriginalLanguage = 'kk-KZ';
  const report = buildInventory(bundle);
  const { totals } = report;
  assert.deepEqual([totals.totalRecords, totals.unsignedDrafts, totals.signedFirstPassAnnotations,
    totals.humanReviewedDevelopment, totals.adjudicatedRecords, totals.aiAssistedRecords], [5, 1, 1, 2, 1, 1]);
  assert.deepEqual([totals.declaredProductFamilies, totals.potentialDuplicateGroups,
    totals.pilotEligibleFamilies, totals.remainingFor50Reviewed], [4, 1, 1, 49]);
  assert.deepEqual(report.originalLanguages, { en: 4, kk: 1 });
  assert.deepEqual(report.reviewedLanguages, { kk: 1, und: 4 });
  assert.doesNotMatch(JSON.stringify(report), /Private synthetic|ann-97|rev-98|example\.invalid|secret-|combined-family/u);
});

test('counts normalized duplicates across families and withholds those family slots', () => {
  const bundle = example();
  bundle.classification = 'development_only';
  sign(bundle.records[0].record, 'reviewed');
  const next = addCapture(bundle, 2);
  sign(next.record, 'reviewed');
  next.record.input.ingredientsTextOriginal = '  INVENTED  test flakes  ';
  const report = buildInventory(bundle);
  assert.equal(report.totals.potentialDuplicateGroups, 2);
  assert.equal(report.totals.pilotEligibleFamilies, 0);
  assert.equal(report.validationCodes.identity_group_conflict, 1);
});

test('counts missing provenance, warnings and sanitized validator failures without suppressing totals', () => {
  const bundle = example();
  bundle.sources = [];
  bundle.records[0].record.quality.warnings = 'complete';
  const report = buildInventory(bundle);
  assert.equal(report.totals.totalRecords, 1);
  assert.equal(report.totals.missingProvenance, 1);
  assert.equal(report.totals.incompleteWarningCoverage, 1);
  assert.equal(report.totals.recordsWithValidationFailures, 1);
  assert.deepEqual(report.validationCodes, { unknown_source: 2 });
});

test('reports a genuinely empty authorized inventory without a validation failure', () => {
  const report = buildInventory({ ...example(), records: [], sources: [] });
  assert.equal(report.totals.remainingFor50Reviewed, 50);
  assert.equal(report.totals.totalRecords, 0);
  assert.equal(report.totals.validationFailures, 0);
  assert.deepEqual(report.sourceTypes, {});
});

test('rejects workspace filenames and sanitizes CLI failures and invalid-record output', async t => {
  const path = await temporary(t);
  const raw = join(path, 'workspace.jsonl');
  await writeFile(raw, 'SYNTHETIC-MUST-NOT-LEAK');
  await assert.rejects(readAuthorizedInventory(raw), /separately prepared authorized JSON/u);
  const malformed = join(path, 'sensitive-test.json');
  await writeFile(malformed, 'SYNTHETIC-MUST-NOT-LEAK');
  const call = input => spawnSync(process.execPath, [cli, '--authorized-development-input', input], { encoding: 'utf8' });
  const missing = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, '');
  const failed = call(malformed);
  assert.equal(failed.status, 1);
  assert.equal(failed.stdout, '');
  assert.doesNotMatch(failed.stderr, /sensitive-test|SYNTHETIC-MUST-NOT-LEAK/u);
  const invalid = example();
  invalid.sources = [];
  await writeFile(malformed, JSON.stringify(invalid));
  const result = call(malformed);
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).validationCodes.unknown_source, 2);
  assert.equal(result.stderr, '');
});
