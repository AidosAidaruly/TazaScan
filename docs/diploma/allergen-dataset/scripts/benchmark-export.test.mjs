import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { link, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseDevelopmentDataset } from '../../../../backend/api/research/allergen-nlp/diagnostics/development-input.ts';
import { collectContexts } from '../../../../backend/api/research/allergen-nlp/contexts/config.ts';
import { compareHybrid } from '../../../../backend/api/research/allergen-nlp/hybrid/comparative.ts';
import { preserveReferenceProjection } from '../../../../backend/api/research/allergen-nlp/hybrid/controlled.ts';
import { createHybridSnapshot } from '../../../../backend/api/research/allergen-nlp/hybrid/snapshot.ts';
import { syntheticBenchmarkInput } from '../fixtures/benchmark-demo.mjs';
import { syntheticProposals, syntheticWorkflowBatch } from '../fixtures/annotation-workflow.mjs';
import { openWorkspace, schema } from '../tool/workspace.mjs';
import { setAssessment } from '../tool/model.mjs';
import { buildBenchmarkExport, checkAuthorization } from './benchmark-export.mjs';
import { inputNames, json, jsonl, publishBenchmark, readAuthorization, readInputs, sha256 } from './benchmark-package.mjs';
import { readJsonl, validateDataset } from './validate.mjs';

const decode = bytes => bytes.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const allShards = result => result.manifest.shards.map(shard => parseDevelopmentDataset(JSON.parse(result.files.get(shard.file))));
const data = () => syntheticBenchmarkInput();
const inputs = fixture => fixture.input['records.jsonl'];
const authorize = (plan, input) => ({ ...plan,
  input_hashes: Object.fromEntries(inputNames.map(name => [name, sha256(jsonl(input[name]))])) });

async function scratch(t) {
  const parent = tmpdir();
  const root = await mkdtemp(join(parent, 'tazascan-benchmark-test-'));
  t.after(async () => {
    assert.equal(dirname(root), parent);
    assert.match(basename(root), /^tazascan-benchmark-test-[A-Za-z0-9]+$/u);
    await rm(root, { recursive: true });
  });
  return root;
}

test('requires explicit authorization and rejects mixed partitions and unresolved private exposure', () => {
  const { authorization, input } = data();
  for (const change of [{ partition: 'validation' }, { authorization: undefined }, { exposure_review: 'unknown' },
    { ai_assistance_review: undefined }, { classification: 'development_only' }, { cohorts: ['independent'] }]) {
    assert.throws(() => checkAuthorization({ ...authorization, ...change }), /Invalid development benchmark authorization/u);
  }
  for (const split of ['test', 'validation', undefined]) {
    const mixed = structuredClone(input);
    mixed['records.jsonl'][3].split = split;
    assert.throws(() => buildBenchmarkExport(authorization, mixed), /prohibited partitions/u);
  }
  input['exposure-register.jsonl'][0].status = 'candidate';
  assert.throws(() => buildBenchmarkExport(authorization, input), /unresolved private exposure/u);
});

test('reports draft, first-pass and alternate exclusions and keeps fictional cohorts separate', () => {
  const { authorization, input } = data();
  const result = buildBenchmarkExport(authorization, input);
  assert.deepEqual(result.report.exclusionReasons, { family_alternate_not_selected: 1, first_pass_only: 1, unsigned_draft: 1 });
  assert.equal(result.report.inputRecords, 6);
  assert.equal(result.report.selectedRecords, 3);
  assert.equal(result.report.assistedReviewed, 1);
  assert.equal(result.report.unassistedReviewed, 3);
  assert.deepEqual(result.report.languages, { kk: 1, mixed: 1, ru: 1 });
  const [unassisted, assisted] = allShards(result);
  assert.equal(unassisted.data.records.length, 2);
  assert.equal(assisted.data.records.length, 1);
  for (const { data } of [unassisted, assisted]) {
    assert.equal(data.classification, 'synthetic_smoke');
    assert.ok(data.records.every(row => row.reviewStatus === 'synthetic_unreviewed' && row.exposureStatus === 'development_exposed'));
  }
  const unassistedOnly = buildBenchmarkExport({ ...authorization, cohorts: ['unassisted'] }, input);
  assert.equal(unassistedOnly.report.exclusionReasons.cohort_not_requested, 1);
  assert.equal(unassistedOnly.manifest.shards.length, 1);
});

test('maps simulated research-format cohorts to distinct parser classifications', () => {
  const fixture = data();
  const { input, authorization } = fixture;
  for (const record of inputs(fixture)) record.dataset_version = '0.1.0';
  const [unassisted, assisted] = allShards(buildBenchmarkExport({ ...authorization,
    dataset_version: '0.1.0', classification: 'development_only' }, input));
  assert.equal(unassisted.data.classification, 'human_reviewed_development');
  assert.equal(assisted.data.classification, 'assistance_exposed_reviewed_development');
  assert.throws(() => parseDevelopmentDataset({ ...assisted.data, classification: unassisted.data.classification }), /must agree/u);
});

test('preserves exactly selected original occurrences, qualifier offsets, arrays, and assessment masks', () => {
  const fixture = data();
  const result = buildBenchmarkExport(fixture.authorization, fixture.input);
  const parsed = allShards(result).flatMap(shard => shard.fixtures);
  const original = inputs(fixture);
  for (const row of parsed) {
    const record = original.find(candidate => candidate.sample_id === row.id);
    assert.equal(row.input.ingredientsTextOriginal, record.input.ingredientsTextOriginal);
    assert.deepEqual(row.input.ingredients, record.input.ingredients);
    assert.equal(row.input.ingredientsTextRu, record.input.ingredientsTextRu);
    assert.equal(row.input.ingredientsTextTranslatedRu, null);
    for (const finding of row.expected) for (const span of [finding.mention, finding.qualifier].filter(Boolean)) {
      const raw = span.field === 'ingredients' ? record.input.ingredients[span.index] : record.input[span.field];
      assert.equal(raw.slice(span.start, span.end), span.quote);
    }
    const mask = new Set(row.assessable.map(cell => `${cell.category}/${cell.statement}`));
    assert.equal(mask.has('egg/precautionary'), false);
    assert.equal(mask.has('egg/direct'), row.language !== 'mixed');
    assert.equal(mask.has('peanut/direct'), false);
    assert.equal(row.quality.warnings, 'unknown');
  }
  const ru = parsed.find(row => row.language === 'ru');
  assert.deepEqual(ru.expected.filter(finding => finding.statement === 'direct').map(finding => finding.mention.start),
    [ru.input.ingredientsTextOriginal.indexOf('молоко'), ru.input.ingredientsTextOriginal.lastIndexOf('молоко')]);
  const kk = parsed.find(row => row.language === 'kk');
  assert.equal(kk.expected.find(finding => finding.qualifier).qualifier.index, 1);
  assert.equal(kk.expected.find(finding => finding.qualifier).mention.index, 2);
  const mixed = parsed.find(row => row.language === 'mixed');
  assert.equal(mixed.quality.sourceConflict, 'unverified');
  assert.ok(mixed.expected.some(finding => finding.statement === 'ambiguous'));
  assert.deepEqual(result.report.coverage, { assessable: { direct: 5, precautionary: 2, ambiguous: 1 },
    masked: { direct: 10, precautionary: 13, ambiguous: 14 }, primaryTypedAssessable: 7 });
  assert.equal(result.report.unknownWarningCoverage, 3);
  const metadata = decode(result.files.get('provenance.jsonl'));
  assert.deepEqual(metadata.find(row => row.assistance === 'direct').review_pass_kinds, ['first', 'second']);
  assert.ok(metadata.some(row => row.review_pass_kinds.includes('independent')));
  for (const shard of result.manifest.shards) {
    assert.doesNotMatch(result.files.get(shard.file), /ann-01|rev-02|source_revision|locator|rights/u);
  }
});

test('fails closed on invalid provenance, missing markers, exposure conflicts and unrepresentable qualifiers', () => {
  for (const [alter, code] of [
    [fixture => { inputs(fixture)[0].provenance.primary_source_id = 'missing-source'; }, 'unknown_source'],
    [fixture => { inputs(fixture)[1].annotation.notes = []; }, 'missing_assistance_marker'],
    [fixture => { fixture.input['exposure-register.jsonl'] = []; }, 'missing_verified_assistance_exposure'],
    [fixture => { fixture.input['exposure-register.jsonl'][0].group_ids = ['other-fictional-family']; },
      'assistance_source_or_family_mismatch'],
    [fixture => { fixture.input['source-manifest.jsonl'][0].completeness.ingredients = 'partial'; }, 'source_coverage_conflict'],
    [fixture => { inputs(fixture)[0].ground_truth.findings[0].evidence[0].start = 1; }, 'invalid_utf16_span'],
    [fixture => {
      const evidence = inputs(fixture)[0].ground_truth.findings[1].evidence;
      const qualifier = evidence[0];
      evidence.push({ ...qualifier, end: qualifier.start + 'Может'.length, quote: 'Может' });
    }, 'ambiguous_qualifier_mapping'],
  ]) {
    const fixture = data();
    alter(fixture);
    assert.throws(() => buildBenchmarkExport(fixture.authorization, fixture.input),
      error => error.report?.integrityErrors[code] === 1, code);
  }
  const { authorization, input } = data();
  const candidate = { ...input['exposure-register.jsonl'][0], exposure_id: 'unresolved-match', status: 'candidate' };
  assert.throws(() => buildBenchmarkExport(authorization, input, { registered: [candidate] }),
    error => error.report?.integrityErrors.unresolved_exposure_match === 1);
});

test('routes related family records to the assisted cohort and preserves that link in the new register', () => {
  const fixture = data();
  const [, direct, , , , relative] = inputs(fixture);
  relative.group_id = direct.group_id;
  const selected = { family_id: direct.group_id, sample_id: relative.sample_id };
  const plan = { ...fixture.authorization, selections: [selected] };
  const result = buildBenchmarkExport(plan, fixture.input);
  const [unassisted, assisted] = allShards(result);
  assert.ok(unassisted.data.records.every(row => row.provenance.familyId !== direct.group_id));
  assert.deepEqual(assisted.data.records.map(row => row.id), [relative.sample_id]);
  assert.equal(result.report.assistance.family_exposed, 1);
  const exposure = decode(result.files.get('benchmark-exposure.jsonl'))
    .filter(row => row.group_ids.includes(relative.group_id)).map(value => ({ value, origin: 'exported-exposure' }));
  assert.equal(exposure.length, 1);
  assert.ok(exposure[0].value.provenance.includes('tazascan:annotation-assistance-v1'));
  const issues = validateDataset({ records: [{ value: { ...relative, split: 'validation' }, origin: 'relative' }],
    sources: fixture.input['source-manifest.jsonl'].map(value => ({ value, origin: value.source_id })), exposure, mode: 'working' });
  assert.deepEqual(issues.map(issue => issue.code), ['assisted_non_development_group']);
  assert.throws(() => buildBenchmarkExport({ ...plan, selections: [{ ...selected, sample_id: 'fictional-003' }] }, fixture.input),
    error => error.report?.integrityErrors.unresolved_family_selection === 1);
});

test('missing disclosure coverage maps to unknown without expanding masks or clearing a conflict', () => {
  const fixture = data();
  const record = inputs(fixture)[2];
  record.quality.ingredients = 'missing';
  record.quality.warnings = 'missing';
  fixture.input['source-manifest.jsonl'][2].completeness = { ingredients: 'missing', warnings: 'missing' };
  const result = buildBenchmarkExport(fixture.authorization, fixture.input);
  const shard = allShards(result)[0];
  const raw = shard.data.records.find(row => row.id === record.sample_id);
  const parsed = shard.fixtures.find(row => row.id === record.sample_id);
  assert.deepEqual(raw.sourceQuality, { ingredients: 'missing', warnings: 'missing', sourceConflict: 'unverified' });
  assert.deepEqual(parsed.quality, { ingredients: 'unknown', warnings: 'unknown', sourceConflict: 'unverified' });
  assert.deepEqual(parsed.assessable, raw.assessable);
  const widened = { ...raw, assessable: [...raw.assessable, { category: 'egg', statement: 'direct' }] };
  assert.throws(() => parseDevelopmentDataset({ ...shard.data, records: [widened] }), /negative unsupported/u);
  widened.sourceQuality = { ingredients: 'complete', warnings: 'complete', sourceConflict: 'unverified' };
  assert.throws(() => parseDevelopmentDataset({ ...shard.data, records: [widened] }), /negative unsupported/u);
  const { sourceQuality: discarded, ...legacy } = widened;
  assert.equal(discarded.sourceConflict, 'unverified');
  assert.equal(parseDevelopmentDataset({ ...shard.data, records: [legacy] }).fixtures[0].assessable.length, raw.assessable.length + 1);
});

test('requires reviewed family selection and detects normalized labels and barcode identities across families', () => {
  const fixture = data();
  assert.throws(() => buildBenchmarkExport({ ...fixture.authorization, selections: [] }, fixture.input),
    error => error.report?.integrityErrors.unresolved_family_selection === 1);
  const [left, , , draft] = inputs(fixture);
  left.product.barcode = '0000000000017';
  draft.product.barcode = '00000000000017';
  draft.input.ingredientsTextOriginal = left.input.ingredientsTextOriginal.toUpperCase().replaceAll(' ', '  ');
  assert.throws(() => buildBenchmarkExport(fixture.authorization, fixture.input), error =>
    error.report?.conflictingFamilies === 2 && error.report.duplicateIdentityKeys.barcode === 1 &&
    error.report.duplicateIdentityKeys.label === 1);
});

test('over-80 export has stable, complete, family-disjoint shards and reusable exposure entries', () => {
  const fixture = syntheticBenchmarkInput(85);
  const build = () => buildBenchmarkExport(fixture.authorization, fixture.input);
  const result = build();
  assert.deepEqual(result, build());
  assert.deepEqual(result.manifest.shards.map(shard => shard.records), [80, 1, 1]);
  const families = allShards(result).flatMap(shard => shard.data.records.map(row => row.provenance.familyId));
  assert.equal(families.length, 82);
  assert.equal(new Set(families).size, families.length);
  for (const [name, bytes] of result.files) assert.equal(result.manifest.outputs[name].sha256, sha256(bytes));
  const exposure = decode(result.files.get('benchmark-exposure.jsonl'));
  assert.equal(exposure.length, families.length);
  const records = inputs(fixture).filter(row => families.includes(row.group_id) && row.sample_id !== 'fictional-005')
    .map(row => ({ ...row, split: 'test' }));
  const issues = validateDataset({ records: records.map(value => ({ value, origin: value.sample_id })),
    sources: fixture.input['source-manifest.jsonl'].map(value => ({ value, origin: value.source_id })),
    exposure: exposure.map(value => ({ value, origin: value.exposure_id })), mode: 'working' });
  assert.equal(issues.filter(issue => issue.code === 'exposed_test_group').length, families.length);
});

test('sharding covers empty, single, exact-boundary, overflow and multiple full shards', () => {
  for (const [count, sizes] of [[84, [80]], [85, [80, 1]], [165, [80, 80, 1]]]) {
    const fixture = syntheticBenchmarkInput(count);
    const result = buildBenchmarkExport({ ...fixture.authorization, cohorts: ['unassisted'] }, fixture.input);
    assert.deepEqual(result.manifest.shards.map(shard => shard.records), sizes);
    assert.equal(new Set(allShards(result).flatMap(shard => shard.data.records.map(row => row.provenance.familyId))).size,
      sizes.reduce((total, size) => total + size, 0));
  }
  const demo = data();
  for (const [index, count] of [[3, 0], [0, 1]]) {
    const record = inputs(demo)[index];
    const input = { 'records.jsonl': [record],
      'source-manifest.jsonl': [demo.input['source-manifest.jsonl'][index]], 'exposure-register.jsonl': [] };
    const result = buildBenchmarkExport(authorize({ ...demo.authorization, selections: [] }, input), input);
    assert.equal(result.report.selectedRecords, count);
    assert.equal(result.manifest.shards.length, count);
  }
});

test('reordering input rows affects raw hashes but leaves all generated file bytes unchanged', () => {
  const fixture = syntheticBenchmarkInput(85);
  const before = buildBenchmarkExport(fixture.authorization, fixture.input);
  const reordered = Object.fromEntries(Object.entries(fixture.input).map(([name, rows]) => [name, [...rows].reverse()]));
  const after = buildBenchmarkExport(authorize(fixture.authorization, reordered), reordered);
  assert.notEqual(before.manifest.input_hashes.authorization, after.manifest.input_hashes.authorization);
  assert.notEqual(before.manifest.input_hashes['records.jsonl'], after.manifest.input_hashes['records.jsonl']);
  assert.deepEqual(before.files, after.files);
  assert.deepEqual(before.manifest.outputs, after.manifest.outputs);
  assert.deepEqual(before.report, after.report);
});

test('parser output reaches existing comparative, context and controlled projection code without a model', async () => {
  const fixture = data();
  const parsed = allShards(buildBenchmarkExport(fixture.authorization, fixture.input));
  for (const shard of parsed) {
    for (const row of shard.fixtures) {
      const snapshot = createHybridSnapshot(row.input, row.quality);
      assert.equal(snapshot.status, 'valid');
      assert.equal(typeof collectContexts(snapshot.snapshot), 'function');
    }
    const projected = [];
    const result = await compareHybrid(shard.fixtures, async () => { throw new Error('Model disabled in this test'); },
      undefined, (row, historical) => {
        assert.equal(historical.foundation.input.status, 'valid');
        assert.deepEqual(historical.foundation.input.snapshot.quality, row.quality);
        projected.push(preserveReferenceProjection(historical));
      });
    assert.equal(result.results.length, shard.fixtures.length);
    assert.equal(projected.length, shard.fixtures.length);
  }
});

test('prepares parser-ready cohorts from completed annotations in an isolated synthetic workspace', async t => {
  const parent = tmpdir();
  const path = await mkdtemp(join(parent, 'tazascan-export-workspace-'));
  const workspace = await openWorkspace({ path, mode: 'research', datasetVersion: '0.0.0',
    developmentImport: 'synthetic_demo', developmentAssistance: 'synthetic_demo' });
  t.after(async () => {
    await workspace.close();
    assert.equal(dirname(path), parent);
    assert.match(basename(path), /^tazascan-export-workspace-[A-Za-z0-9]+$/u);
    await rm(path, { recursive: true });
  });
  const act = (action, data = {}) => workspace.action({ action, revision: workspace.summary().revision, ...data });
  const batch = syntheticWorkflowBatch();
  const preview = await act('preview-import', { batch });
  await act('apply-import', { batch, previewToken: preview.previewToken, confirm: true });
  const date = '2026-01-01';
  for (const [index, item] of batch.entries.entries()) {
    const id = item.record.sample_id;
    const entry = workspace.display(id);
    const bundle = syntheticProposals('synthetic_demo', entry.proposalContext, index);
    if (index === 1) {
      await act('import-proposals', { id, bundle });
      const view = await act('view-proposals', { id, confirm: true });
      await act('resolve-proposal', { id, viewToken: view.viewToken, proposalId: 'accept-milk', decision: 'accept' });
      await act('close-proposals', { viewToken: view.viewToken });
    }
    const record = structuredClone(workspace.display(id).record);
    record.input.reviewed_language = index === 0 ? 'ru' : 'kk';
    if (index === 0) record.ground_truth.findings.push({ category_id: 'milk', statement: 'direct',
      scope: 'accepted', evidence: bundle.proposals[0].evidence });
    for (const category of schema.definitions.category.enum) for (const statement of schema.definitions.statement.enum) {
      setAssessment(record, category, statement,
        category === 'milk' && statement === 'direct' ? 'present' : 'not_assessable');
    }
    await act('finish-first', { id, name: entry.name, reviewer: 'ann-01', date, record: structuredClone(record) });
    await act('begin-review', { id, reviewer: 'ann-01', kind: 'second' });
    await act('finish-review', { id, name: entry.name, date, record });
    assert.equal(workspace.display(id).record.annotation.status, 'reviewed');
  }
  // Synthetic workspaces retain their research-export guard. Only this disposable test reads the exposure fixture.
  await assert.rejects(act('export'), /Synthetic import workspaces/u);
  const input = {
    'records.jsonl': workspace.summary().records.map(({ id }) => workspace.display(id).record),
    'source-manifest.jsonl': workspace.summary().sources.map(row => row.source),
    'exposure-register.jsonl': readJsonl(join(path, 'workspace.jsonl')).flatMap(row => row.value.assistance?.exposures ?? []),
  };
  const authorization = { ...data().authorization, selections: [],
    input_hashes: Object.fromEntries(Object.entries(input).map(([name, rows]) => [name, sha256(rows.map(json).join(''))])) };
  const result = buildBenchmarkExport(authorization, input);
  assert.deepEqual(result.report.assistance, { direct: 1, unassisted: 1 });
  assert.deepEqual(result.report.languages, { kk: 1, ru: 1 });
  assert.ok(allShards(result).every(shard => shard.data.classification === 'synthetic_smoke'));
});

test('authorization and fixed input readers refuse linked, protected and traversing paths', async t => {
  const root = await scratch(t);
  const { files, authorization } = data();
  const input = join(root, 'inputs');
  await publishBenchmark(input, files, { classification: 'synthetic_demo' });
  await writeFile(join(input, 'unrelated.jsonl'), 'this is not JSON and must not be read', { mode: 0o600 });
  assert.equal((await readInputs(input, authorization.input_hashes))['records.jsonl'].length, 6);
  const alias = join(root, 'junction');
  await symlink(input, alias, 'junction');
  await assert.rejects(readInputs(alias, authorization.input_hashes), /Could not read/u);
  const linked = join(root, 'linked.json');
  await link(join(input, 'authorization.json'), linked);
  await assert.rejects(readAuthorization(linked, checkAuthorization), /valid, explicitly authorized/u);
  await link(join(input, 'records.jsonl'), join(root, 'second-record-link'));
  await assert.rejects(readInputs(input, authorization.input_hashes), /Could not read/u);
  const env = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  try {
    const blocked = join(root, 'TazaScanResearch', 'TAZA-13-pilot');
    const traversal = `${root}/TazaScanResearch/other/../TAZA-13-pilot/authorization.json`;
    await assert.rejects(readAuthorization(traversal, checkAuthorization), /valid, explicitly authorized/u);
    await assert.rejects(readInputs(blocked, authorization.input_hashes), /Could not read/u);
    await assert.rejects(readFile(join(blocked, 'workspace.lock')), { code: 'ENOENT' });
  } finally {
    if (env === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = env;
  }
});

test('a write failure cannot publish a manifest or leave a completed package', async t => {
  const root = await scratch(t);
  const output = join(root, 'export');
  await assert.rejects(publishBenchmark(output, new Map([['first.json', '{}\n'], ['broken.json', Symbol()]]),
    { schema_version: 'tazascan-development-benchmark-export-v1' }), /Could not publish/u);
  await assert.rejects(readFile(join(output, 'manifest.json')), { code: 'ENOENT' });
  await publishBenchmark(output, new Map([['first.json', '{}\n']]), { complete: true });
  assert.deepEqual(JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8')), { complete: true });
});

test('CLI preview and publish verify raw hashes and hide private values; collisions leave an existing package intact', async t => {
  const root = await scratch(t);
  const { files } = data();
  const input = join(root, 'inputs');
  const output = join(root, 'benchmark');
  await publishBenchmark(input, files, { classification: 'synthetic_demo' });
  const loader = new URL('../../../../backend/api/node_modules/tsx/dist/loader.mjs', import.meta.url).href;
  const cli = fileURLToPath(new URL('./benchmark-export.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, ['--import', loader, cli, '--authorization',
    join(input, 'authorization.json'), '--input-dir', input, ...args], { encoding: 'utf8' });
  const preview = run('--preview');
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(JSON.parse(preview.stdout).selectedRecords, 3);
  assert.doesNotMatch(preview.stdout + preview.stderr, /fictional-000|ann-01|молоко|synthetic:001/u);
  const written = run('--output', output);
  assert.equal(written.status, 0, written.stderr);
  const manifestPath = join(output, 'manifest.json');
  const before = await readFile(manifestPath, 'utf8');
  for (const [name, checksum] of Object.entries(JSON.parse(before).outputs)) {
    assert.equal(sha256(await readFile(join(output, name))), checksum.sha256);
  }
  assert.equal(run('--output', output).status, 1);
  assert.equal(await readFile(manifestPath, 'utf8'), before);
  const empty = join(root, 'existing-empty');
  await mkdir(empty);
  assert.equal(run('--output', empty).status, 1);
  await assert.rejects(readFile(join(empty, 'manifest.json')), { code: 'ENOENT' });
  await writeFile(join(input, 'records.jsonl'), json({ private_value: 'DO-NOT-LOG' }));
  const invalid = run('--preview');
  assert.equal(invalid.status, 1);
  assert.doesNotMatch(invalid.stderr, /DO-NOT-LOG|fictional-000|ann-01/u);
});
