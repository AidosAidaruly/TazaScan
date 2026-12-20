import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { captureBundle, prepareBatch } from '../collection/batch.mjs';
import { correctedSoy, syntheticDisclosures, syntheticProposals, syntheticWorkflowBatch } from '../fixtures/annotation-workflow.mjs';
import { assistedNote, exposedFamilyNote } from '../scripts/assistance-markers.mjs';
import { buildInventory } from '../scripts/inventory.mjs';
import { readJsonl, validateDataset } from '../scripts/validate.mjs';
import { setAssessment } from './model.mjs';
import { openWorkspace, schema } from './workspace.mjs';

const date = '2026-01-01';
const first = { reviewer: 'ann-01', date };

async function setup(t, { classification = 'synthetic_demo', sharedFamily = false, enabled = true, initialCount = 2 } = {}) {
  const parent = tmpdir();
  const path = await mkdtemp(join(parent, 'tazascan-proposals-test-'));
  const datasetVersion = classification === 'synthetic_demo' ? '0.0.0' : '0.1.0';
  const options = { path, mode: 'research', datasetVersion, developmentImport: classification,
    ...(enabled ? { developmentAssistance: classification } : {}) };
  let workspace = await openWorkspace(options);
  t.after(async () => {
    await workspace.close();
    assert.equal(dirname(path), parent);
    assert.match(basename(path), /^tazascan-proposals-test-[A-Za-z0-9]+$/u);
    await rm(path, { recursive: true });
  });
  const act = (action, body = {}) => workspace.action({ action, revision: workspace.summary().revision, ...body });
  const batch = syntheticWorkflowBatch({ classification, sharedFamily, datasetVersion });
  const firstBatch = { ...batch, entries: batch.entries.slice(0, initialCount) };
  const preview = await act('preview-import', { batch: firstBatch });
  assert.equal(preview.summary.ready, true, JSON.stringify(preview.summary));
  await act('apply-import', { batch: firstBatch, previewToken: preview.previewToken, confirm: true });
  const ids = batch.entries.map(entry => entry.record.sample_id);
  return {
    path, ids, act, batch, get workspace() { return workspace; },
    record: index => structuredClone(workspace.display(ids[index]).record),
    bundle: index => syntheticProposals(classification, workspace.display(ids[index]).proposalContext, index),
    async restart(overrides = {}) { await workspace.close(); workspace = await openWorkspace({ ...options, ...overrides }); },
  };
}

async function imported(ctx, index) {
  const id = ctx.ids[index];
  const bundle = ctx.bundle(index);
  assert.equal((await ctx.act('import-proposals', { id, bundle })).bundle, undefined);
  return bundle;
}

async function open(ctx, index) {
  return ctx.act('view-proposals', { id: ctx.ids[index], confirm: true });
}

function fillRemaining(record) {
  for (const category of schema.definitions.category.enum) for (const statement of schema.definitions.statement.enum) {
    if (!record.ground_truth.assessments.some(cell => cell.category_id === category && cell.statement === statement)) {
      setAssessment(record, category, statement, 'not_assessable');
    }
  }
  return record;
}

const close = (ctx, view) => ctx.act('close-proposals', { viewToken: view.viewToken });
const decision = (ctx, index, view, proposalId, type, edited) =>
  ctx.act('resolve-proposal', { id: ctx.ids[index], viewToken: view.viewToken, proposalId, decision: type, edited });
const sign = (ctx, index, record = fillRemaining(ctx.record(index))) =>
  ctx.act('finish-first', { id: ctx.ids[index], record, name: 'Fictional label', ...first });
const rows = values => values.map(value => ({ value, origin: value.sample_id ?? value.source_id ?? 'exposure' }));

for (const [index, disclosure] of syntheticDisclosures.entries()) {
  test(`synthetic ${disclosure.language} accepts, rejects, corrects, validates and explicitly signs`, async t => {
    const ctx = await setup(t);
    const id = ctx.ids[index];
    const bundle = await imported(ctx, index);
    assert.equal(ctx.record(index).input.ingredientsTextOriginal, disclosure.text);
    assert.equal(ctx.record(index).ground_truth.assessments.length, 0);
    assert.equal(ctx.workspace.display(id).assistance, null);
    const viewed = await open(ctx, index);
    assert.deepEqual(viewed.bundle, bundle);
    assert.equal(ctx.workspace.display(id).assistance, assistedNote);
    assert.equal(viewed.bundle.proposals[0].evidence[0].start, disclosure.text.lastIndexOf(disclosure.milk));
    await decision(ctx, index, viewed, 'accept-milk', 'accept');
    await decision(ctx, index, viewed, 'reject-egg', 'reject');
    const corrected = await decision(ctx, index, viewed, 'correct-soy', 'accept', correctedSoy(bundle, index));
    assert.deepEqual(corrected.decisions, { 'accept-milk': 'accepted', 'reject-egg': 'rejected', 'correct-soy': 'corrected' });
    assert.equal(corrected.record.annotation.status, 'draft');
    assert.equal(corrected.record.ground_truth.findings.length, 2);
    for (const finding of corrected.record.ground_truth.findings) {
      for (const span of finding.evidence) assert.equal(disclosure.text.slice(span.start, span.end), span.quote);
    }
    await close(ctx, viewed);
    const record = fillRemaining(ctx.record(index));
    const result = await ctx.act('validate', { id, record, name: 'Fictional label' });
    assert.deepEqual(result.issues, []);
    await sign(ctx, index, record);
    await ctx.restart();
    assert.equal(ctx.workspace.display(id).phase, 'first pass saved');
    assert.ok(ctx.record(index).annotation.notes.includes(assistedNote));
    assert.equal(ctx.record(index).ground_truth.assessments.length, 15);
    assert.equal(ctx.record(index).quality.warnings, 'unknown');
    await assert.rejects(sign(ctx, index), /First pass already exists/u);
    await assert.rejects(ctx.act('view-proposals', { id, confirm: true }), /unsigned/u);
    await assert.rejects(ctx.act('export'), /Synthetic import workspaces/u);
  });
}

test('requires explicit workspace authorization and a development-only envelope', async t => {
  const ctx = await setup(t, { enabled: false });
  assert.equal(ctx.workspace.display(ctx.ids[0]).proposalContext, undefined);
  await assert.rejects(ctx.act('import-proposals', { id: ctx.ids[0] }), /unavailable/u);
  const enabled = await setup(t);
  for (const extra of [
    { authorization: undefined }, { partition: 'test' }, { partition: ['development', 'test'] },
    { classification: 'development_only' }, { origin: 'ai_assistant' }, { other_records: [] },
  ]) {
    await assert.rejects(enabled.act('import-proposals', { id: enabled.ids[0], bundle: { ...enabled.bundle(0), ...extra } }),
      /authorized development-only/u);
  }
});

test('rejects invalid identity, quote, grapheme boundary and non-mention positive proposal', async t => {
  const ctx = await setup(t);
  const id = ctx.ids[1];
  for (const extra of [{ record_id: ctx.ids[0] }, { source_id: 'wrong-source' }, { disclosure_hash: '1'.repeat(64) }]) {
    await assert.rejects(ctx.act('import-proposals', { id, bundle: { ...ctx.bundle(1), ...extra } }),
      { code: 'stale_proposals' });
  }
  const bundle = ctx.bundle(1);
  const span = bundle.proposals[0].evidence[0];
  for (const extra of [{ category_id: 'unsupported' }, { statement: 'unsupported' }, { assessment: 'unsupported' }]) {
    await assert.rejects(ctx.act('import-proposals', { id,
      bundle: { ...bundle, proposals: [{ ...bundle.proposals[0], ...extra }] } }), /Invalid proposal fields/u);
  }
  for (const invalid of [{ ...span, quote: 'invalid' }, { ...span, start: 0, end: 1, quote: '\ud83e' },
    { ...span, start: span.start + 2, quote: span.quote.slice(2) }, { ...span, index: 0 }, { ...span, role: 'context' }]) {
    const [proposal] = bundle.proposals;
    await assert.rejects(ctx.act('import-proposals', { id, bundle: { ...bundle, proposals: [{ ...proposal, evidence: [invalid] }] } }),
      /proposal evidence|required|require a mention/iu);
  }
  assert.equal(ctx.workspace.display(id).assistance, null);
  assert.equal(ctx.workspace.display(id).hasProposals, false);
});

test('changing a captured revision or disclosure invalidates active proposals, without erasing exposure', async t => {
  const ctx = await setup(t);
  const id = ctx.ids[0];
  await imported(ctx, 0);
  const view = await open(ctx, 0);
  const current = ctx.workspace.summary().sources[0];
  await ctx.act('save-source', { editId: current.source.source_id,
    source: { ...current.source, source_revision: 'changed' }, notes: current.notes });
  await assert.rejects(decision(ctx, 0, view, 'accept-milk', 'accept'), { code: 'stale_proposals' });
  await close(ctx, view);
  await imported(ctx, 0);
  const draft = ctx.record(0);
  draft.input.ingredientsTextOriginal += ' Changed.';
  draft.group_id = 'fictional-short-lived-group';
  await ctx.act('save-draft', { id, name: 'Fictional label', record: draft });
  await assert.rejects(open(ctx, 0), { code: 'stale_proposals' });
  draft.group_id = 'fictional-new-group';
  await ctx.act('save-draft', { id, name: 'Fictional label', record: draft });
  await ctx.restart();
  assert.equal(ctx.workspace.display(id).assistance, assistedNote);
  const saved = readJsonl(join(ctx.path, 'workspace.jsonl')).find(row => row.value.id === id).value;
  assert.deepEqual(saved.assistance.exposures[0].group_ids,
    ['fictional-workflow-family-0', 'fictional-short-lived-group', 'fictional-new-group']);
});

test('rejects unsupported negative and defective corrections without writing or altering manual decisions', async t => {
  const ctx = await setup(t);
  const bundle = ctx.bundle(0);
  bundle.proposals.push({ id: 'negative', category_id: 'egg', statement: 'precautionary', assessment: 'absent_in_text', evidence: [], notes: '' });
  await ctx.act('import-proposals', { id: ctx.ids[0], bundle });
  const view = await open(ctx, 0);
  const revision = ctx.workspace.summary().revision;
  await assert.rejects(decision(ctx, 0, view, 'negative', 'accept'), /source quality/u);
  const edit = correctedSoy(bundle, 0);
  edit.evidence.pop();
  edit.evidence[0].role = 'mention';
  await assert.rejects(decision(ctx, 0, view, edit.id, 'accept', edit), /qualifier/u);
  assert.equal(ctx.workspace.summary().revision, revision);
  assert.equal(ctx.record(0).ground_truth.assessments.length, 0);
  const draft = ctx.record(0);
  setAssessment(draft, 'milk', 'direct', 'uncertain');
  await ctx.act('save-draft', { id: ctx.ids[0], name: 'Fictional label', record: draft });
  await assert.rejects(decision(ctx, 0, view, 'accept-milk', 'accept'), /existing human assessment/u);
});

test('rejecting every proposal still excludes the record and family after restart, signing and export', async t => {
  const ctx = await setup(t, { classification: 'development_only', sharedFamily: true });
  const id = ctx.ids[0];
  const bundle = await imported(ctx, 0);
  const view = await open(ctx, 0);
  for (const proposal of bundle.proposals) await decision(ctx, 0, view, proposal.id, 'reject');
  await close(ctx, view);
  await ctx.restart();
  const reloaded = await open(ctx, 0);
  assert.ok(Object.values(reloaded.decisions).every(status => status === 'rejected'));
  await close(ctx, reloaded);
  for (const index of [0, 1]) {
    const record = fillRemaining(ctx.record(index));
    record.annotation.notes = ['Ordinary note'];
    setAssessment(record, 'egg', 'direct', 'absent_in_text');
    await sign(ctx, index, record);
    const review = { id: ctx.ids[index], reviewer: 'rev-02', kind: 'independent' };
    await assert.rejects(ctx.act('begin-review', review), /ineligible for independent review/u);
    await ctx.act('begin-review', { ...review, ...first, kind: 'second' });
    await ctx.act('finish-review', { id: ctx.ids[index], name: 'Fictional label', record, ...first });
    await ctx.act('begin-adjudication', { id: ctx.ids[index] });
    await ctx.act('adjudicate', { id: ctx.ids[index], name: 'Fictional label', record, ...first, decision: 'Fictional check.' });
  }
  const exported = await ctx.act('export');
  const read = file => readJsonl(join(ctx.path, exported.directory, file)).map(row => row.value);
  const records = read('records.jsonl');
  assert.ok(records.find(record => record.sample_id === id).annotation.notes.includes(assistedNote));
  assert.ok(records.find(record => record.sample_id === ctx.ids[1]).annotation.notes.includes(exposedFamilyNote));
  const sources = read('source-manifest.jsonl');
  const exposure = read('exposure-register.jsonl');
  assert.equal(exposure.length, 1);
  assert.ok(exposure[0].provenance.includes('method:fictional-workflow'));
  assert.ok(exposure[0].provenance.includes(`record:${id}`));
  assert.deepEqual(exposure[0].ingredients_texts, []);
  const input = { schema_version: 'tazascan-development-inventory-v1', classification: 'development_only',
    authorization: 'owner_confirmed_development_only', sources, exposure,
    records: records.map(record => ({ partition: 'development', record, exposure_status: 'development_exposed',
      ai_assistance: record.sample_id === id ? 'assisted' : 'none' })) };
  assert.equal(buildInventory(input).totals.aiAssistedRecords, 1);
  assert.equal(buildInventory(input).totals.pilotEligibleFamilies, 0);
  const misdeclared = structuredClone(input);
  misdeclared.records.find(({ record }) => record.sample_id === id).ai_assistance = 'none';
  assert.throws(() => buildInventory(misdeclared), /AI assistance conflicts/u);
  const missing = structuredClone(input);
  const stripped = missing.records.find(({ record }) => record.sample_id === id);
  stripped.record.annotation.notes = [];
  assert.equal(buildInventory(missing).validationCodes.missing_assistance_marker, 1);
  stripped.ai_assistance = 'none';
  assert.throws(() => buildInventory(missing), /AI assistance conflicts/u);
  const malformed = structuredClone(input);
  malformed.records.find(({ record }) => record.sample_id === id).record.annotation.notes = ['tazascan:ai-assisted-development-v99'];
  assert.equal(buildInventory(malformed).validationCodes.invalid_assistance_marker, 1);
  assert.equal(buildInventory(malformed).totals.pilotEligibleFamilies, 0);
  for (const sidecar of [exposure, []]) {
    const testRows = records.map(record => ({ ...record, split: 'test' }));
    const issues = validateDataset({ records: rows(testRows), sources: rows(sources), exposure: rows(sidecar), mode: 'working' });
    assert.equal(issues.filter(issue => issue.code === 'exposed_test_group').length, 2);
    const validationRows = records.map(record => ({ ...record, split: 'validation' }));
    const validationIssues = validateDataset({ records: rows(validationRows), sources: rows(sources), exposure: rows(sidecar), mode: 'working' });
    assert.equal(validationIssues.filter(issue => issue.code === 'assisted_non_development_group').length, 2);
  }
});

test('blind review cannot retrieve proposal text, notes, previous decisions or context', async t => {
  const ctx = await setup(t);
  const bundle = await imported(ctx, 0);
  const view = await open(ctx, 0);
  await sign(ctx, 1);
  const review = { id: ctx.ids[1], kind: 'independent', reviewer: 'rev-02' };
  await assert.rejects(ctx.act('begin-review', review), /Close the proposal view/u);
  await ctx.restart();
  await ctx.act('close-proposals', { viewToken: 'unrelated' });
  await assert.rejects(ctx.act('begin-review', review), /Close the proposal view/u);
  await close(ctx, view);
  await ctx.act('begin-review', review);
  assert.throws(() => ctx.workspace.display(ctx.ids[0]), /active blind draft/u);
  const blind = ctx.workspace.display(ctx.ids[1]);
  assert.deepEqual(blind.history, []);
  assert.equal(blind.reviewKind, 'independent');
  assert.equal(blind.assistance, undefined);
  assert.equal(blind.proposalContext, undefined);
  assert.ok(ctx.workspace.summary().sources.every(source => !source.notes));
  assert.equal(ctx.workspace.summary().records.length, 1);
  const result = await ctx.act('validate', { id: blind.id, name: 'Fictional label', record: blind.record });
  for (const payload of [ctx.workspace.summary(), blind, result]) {
    assert.doesNotMatch(JSON.stringify(payload), /deliberately incorrect|disclosure_hash|accept-milk|annotation-assistance/u);
  }
  await assert.rejects(open(ctx, 0), /unavailable/u);
  await assert.rejects(ctx.act('import-proposals', { id: ctx.ids[1], bundle }), /unavailable/u);
  await assert.rejects(ctx.act('resolve-proposal', { id: ctx.ids[0], proposalId: 'accept-milk',
    viewToken: view.viewToken, decision: 'accept' }), /unavailable/u);
});

test('a signing-time identity change stays exposed and a later collection batch must account for that family', async t => {
  const ctx = await setup(t, { initialCount: 1 });
  await imported(ctx, 0);
  const view = await open(ctx, 0);
  await ctx.restart({ clearClosedProposalView: true });
  assert.equal(ctx.workspace.display(ctx.ids[0]).assistance, assistedNote);
  await close(ctx, view);
  const draft = fillRemaining(ctx.record(0));
  draft.group_id = 'fictional-late-family';
  draft.product.id = 'fictional-id-changed-at-signing';
  await sign(ctx, 0, draft);
  const saved = readJsonl(join(ctx.path, 'workspace.jsonl')).find(row => row.value.id === ctx.ids[0]).value;
  assert.ok(saved.assistance.exposures[0].group_ids.includes(draft.group_id));
  assert.ok(saved.assistance.exposures[0].product_ids.includes(draft.product.id));
  const { capture } = ctx.batch.entries[1];
  const prepare = exposure_status => prepareBatch(captureBundle('synthetic_demo', [capture]), {
    dataset_version: '0.0.0', decisions: [{ index: 1, family_id: draft.group_id, exposure_status, confirm_review_flags: true }],
  }).batch;
  const screened = await ctx.act('preview-import', { batch: prepare('screened_no_known_exposure') });
  assert.equal(screened.summary.ready, false);
  const batch = prepare('development_exposed');
  const ready = await ctx.act('preview-import', { batch });
  assert.equal(ready.summary.ready, true, JSON.stringify(ready.summary));
  await ctx.act('apply-import', { batch, previewToken: ready.previewToken, confirm: true });
  assert.equal(ctx.workspace.display(ctx.ids[1]).assistance, exposedFamilyNote);
  await sign(ctx, 1);
  await assert.rejects(ctx.act('begin-review', { id: ctx.ids[1], kind: 'independent', reviewer: 'rev-02' }),
    /ineligible for independent review/u);
});

test('stale revisions and failed atomic exposure persistence disclose no proposals', async t => {
  const ctx = await setup(t);
  const id = ctx.ids[0];
  const old = ctx.workspace.summary().revision;
  await imported(ctx, 0);
  await assert.rejects(ctx.act('view-proposals', { id, confirm: true, revision: old }), { code: 'stale_revision' });
  await assert.rejects(ctx.act('view-proposals', { id }), /Confirm development exposure/u);
  const filename = join(ctx.path, 'workspace.previous.jsonl');
  const moved = join(ctx.path, 'backup-test.jsonl');
  const before = await readFile(join(ctx.path, 'workspace.jsonl'), 'utf8');
  const revision = ctx.workspace.summary().revision;
  await rename(filename, moved);
  await mkdir(filename);
  try {
    await assert.rejects(open(ctx, 0), /ordinary private file/u);
    assert.equal(ctx.workspace.summary().revision, revision);
    assert.equal(ctx.workspace.display(id).assistance, null);
    assert.equal(await readFile(join(ctx.path, 'workspace.jsonl'), 'utf8'), before);
  } finally {
    await rmdir(filename);
    await rename(moved, filename);
  }
  assert.ok((await open(ctx, 0)).bundle);
});
