import assert from 'node:assert/strict';
import { link, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { once } from 'node:events';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { readJsonl, validateDataset } from '../scripts/validate.mjs';
import { captureBundle, prepareBatch } from '../collection/batch.mjs';
import { digest, manualCapture } from '../collection/candidates.mjs';
import { applyTextareaEdit, evidenceFromSelection, invalidateEvidence, newRecord, replaceSelection, setAssessment } from './model.mjs';
import { startServer } from './server.mjs';
import { workspacePath } from './storage.mjs';
import { openWorkspace, schema } from './workspace.mjs';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const original = 'ingredientsTextOriginal';
const sampleId = 'test-synthetic-001';
const reviewer = 'ann-01';
const date = '2026-01-01';
const source = {
  source_id: 'sample-source', kind: 'other_approved', locator: 'synthetic:for-tool-test', url: null,
  barcode: null, market: null, package_variant: null, captured_on: date, source_revision: null,
  representation: original, origin: 'source_provided', original_language: 'en',
  completeness: { ingredients: 'complete', warnings: 'complete' },
  rights: { status: 'pending', basis: 'Unknown', attribution: null },
};

async function temporary(t, beforeCleanup = async () => {}) {
  const parent = tmpdir();
  const path = await mkdtemp(join(parent, 'tazascan-tool-test-'));
  t.after(async () => {
    await beforeCleanup();
    assert.equal(dirname(path), parent);
    assert.match(basename(path), /^tazascan-tool-test-[A-Za-z0-9]+$/u);
    assert.ok((await lstat(path)).isDirectory());
    await rm(path, { recursive: true });
  });
  return path;
}

async function setup(t, mode = 'research', options = {}) {
  let workspace;
  const path = await temporary(t, async () => { if (workspace) await workspace.close(); });
  workspace = await openWorkspace({ path, mode, datasetVersion: '0.1.0', ...options });
  return {
    get workspace() { return workspace; }, path,
    async close() {
      await workspace.close();
      workspace = null;
    },
    act(action, data = {}) { return workspace.action({ action, revision: workspace.summary().revision, ...data }); },
    draft() { return structuredClone(workspace.display(sampleId).record); },
  };
}

async function create(ctx, capture = source) {
  await ctx.act('save-source', { source: capture, notes: 'Private source note' });
  await ctx.act('create', { id: sampleId, name: 'Synthetic sample used only by the test' });
}

function complete(record, absenceOnly = false) {
  record.group_id = 'synthetic-group';
  record.provenance.primary_source_id = source.source_id;
  record.provenance.representation_source_ids[original] = source.source_id;
  record.input[original] = 'Milk. May contain milk.';
  record.input.reviewed_language = 'en';
  record.input.representation_languages[original] = 'en';
  record.quality = { status: 'assessable', ingredients: 'complete', warnings: 'complete', source_conflict: 'none', notes: [] };
  for (const category of schema.definitions.category.enum) {
    for (const statement of schema.definitions.statement.enum) {
      setAssessment(record, category, statement, 'absent_in_text');
    }
  }
  if (!absenceOnly) {
    setAssessment(record, 'milk', 'direct', 'present');
    setAssessment(record, 'milk', 'precautionary', 'present');
    record.ground_truth.findings = [
      { category_id: 'milk', statement: 'direct', scope: 'accepted',
        evidence: [evidenceFromSelection(record.input, original, 0, 0, 4, 'mention')] },
      { category_id: 'milk', statement: 'precautionary', scope: 'accepted', evidence: [
        evidenceFromSelection(record.input, original, 0, 6, 17, 'qualifier'),
        evidenceFromSelection(record.input, original, 0, 18, 22, 'mention'),
      ] },
    ];
  }
  return record;
}

function recordBody(record, extra = {}) {
  return { id: sampleId, name: 'Synthetic test sample', record, reviewer, date, ...extra };
}

test('captures the selected occurrence, preserving UTF-16 and exact repeated quotations', () => {
  const text = '🥛 milk, milk';
  const span = evidenceFromSelection({ [original]: text }, original, 0, 9, 13, 'mention');
  assert.deepEqual(span, { field: original, start: 9, end: 13, quote: 'milk', role: 'mention' });
});

test('maps CRLF and CR and preserves Cyrillic, Kazakh, and combining marks', () => {
  const raw = 'Қант\r\nсү\u0301т\rmilk';
  assert.deepEqual(evidenceFromSelection({ [original]: raw }, original, 0, 3, 9, 'context'), {
    field: original, start: 3, end: 10, quote: 'т\r\nсү\u0301т', role: 'context',
  });
  assert.equal(applyTextareaEdit(raw, 'Қант\nсү\u0301т\nsoy'), 'Қант\r\nсү\u0301т\rsoy');
  assert.equal(replaceSelection(raw, 0, 0, 'egg\r\n'), `egg\r\n${raw}`);
});

test('rejects half-surrogates, split combining sequences, and empty selections', () => {
  const raw = { [original]: '🥛e\u0301 ' };
  assert.throws(() => evidenceFromSelection(raw, original, 0, 0, 1, 'mention'), /whole characters/u);
  assert.throws(() => evidenceFromSelection(raw, original, 0, 2, 3, 'mention'), /whole characters/u);
  assert.throws(() => evidenceFromSelection(raw, original, 0, 4, 5, 'mention'), /nonempty/u);
});

test('preserves the unedited line ending when indistinguishable displayed line breaks repeat', () => {
  const text = 'a\r\n\nb';
  assert.equal(applyTextareaEdit(text, 'a\nb', { start: 2, end: 2, type: 'deleteContentBackward' }), 'a\nb');
  assert.equal(applyTextareaEdit(text, 'a\nb', { start: 2, end: 2, type: 'deleteContentForward' }), 'a\r\nb');
});

test('retains blank array indexes and invalidates selected field or entry evidence', () => {
  const record = newRecord(sampleId, 'research', '0.1.0');
  record.input.ingredients = ['May contain:', '', 'сүт'];
  const evidence = [evidenceFromSelection(record.input, 'ingredients', 0, 0, 11, 'qualifier'),
    evidenceFromSelection(record.input, 'ingredients', 2, 0, 3, 'mention')];
  record.ground_truth.findings.push({ category_id: 'milk', statement: 'precautionary', scope: 'accepted', evidence });
  assert.equal(evidence[1].index, 2);
  assert.equal(invalidateEvidence(record, 'ingredients', 2), 1);
  assert.equal(record.ground_truth.findings[0].evidence[0].index, 0);
  assert.equal(invalidateEvidence(record, 'ingredients'), 1);
});

test('assessment cells remain independent and can return to unassessed', () => {
  const record = newRecord(sampleId, 'research', '0.1.0');
  setAssessment(record, 'milk', 'direct', 'present');
  setAssessment(record, 'milk', 'precautionary', 'uncertain');
  setAssessment(record, 'milk', 'direct', '');
  assert.deepEqual(record.ground_truth.assessments, [{ category_id: 'milk', statement: 'precautionary', status: 'uncertain' }]);
  assert.equal(record.ground_truth.default_assessment, 'not_assessable');
});

test('saves and reloads incomplete drafts with unassessed cells and unfinished events', async t => {
  const ctx = await setup(t);
  await create(ctx);
  const record = ctx.draft();
  record.ground_truth.findings.push({ category_id: null, statement: null, scope: null, evidence: [] });
  await ctx.act('save-draft', recordBody(record));
  await ctx.close();
  const reopened = await openWorkspace({ path: ctx.path, mode: 'research' });
  try {
    const result = reopened.display(sampleId);
    assert.deepEqual(result.record, record);
    assert.equal(result.phase, 'draft');
    const exported = reopened.action({ action: 'export', revision: reopened.summary().revision });
    await assert.rejects(exported, error => error.issues.some(issue => issue.code === 'empty_dataset'));
  } finally {
    await reopened.close();
  }
});

test('rejects signing unassessed cells and requires valid source links and qualifiers', async t => {
  const ctx = await setup(t);
  await create(ctx);
  let record = complete(ctx.draft());
  setAssessment(record, 'soy', 'direct', '');
  record.provenance.primary_source_id = 'missing';
  record.ground_truth.findings[1].evidence.shift();
  await assert.rejects(ctx.act('finish-first', recordBody(record)), error => {
    const codes = error.issues.map(issue => issue.code);
    return ['unassessed_cell', 'unlinked_primary_source', 'unknown_source', 'missing_qualifier'].every(code => codes.includes(code));
  });
  record = complete(ctx.draft());
  await ctx.act('finish-first', recordBody(record));
  assert.equal(ctx.workspace.display(sampleId).record.annotation.status, 'annotated');
});

test('rejects duplicate source and sample IDs and preserves existing entries', async t => {
  const ctx = await setup(t);
  await create(ctx);
  await assert.rejects(ctx.act('create', { id: sampleId, name: 'Duplicate' }), /already exists/u);
  await assert.rejects(ctx.act('save-source', { source, notes: 'Overwrite' }), /already exists/u);
  assert.equal(ctx.workspace.summary().sources[0].notes, 'Private source note');
  assert.equal(ctx.workspace.summary().records.length, 1);
});

test('blocks generated Russian source text and mismatched source representations', async t => {
  const ctx = await setup(t);
  const russian = { ...source, source_id: 'russian-source', representation: 'ingredientsTextRu' };
  await assert.rejects(ctx.act('save-source', { source: { ...russian, origin: 'transcription' }, notes: '' }), /Generated translations/u);
  await create(ctx, russian);
  const record = complete(ctx.draft());
  record.provenance.primary_source_id = russian.source_id;
  record.provenance.representation_source_ids[original] = russian.source_id;
  await assert.rejects(ctx.act('finish-first', recordBody(record)), error => error.issues.some(issue => issue.code === 'source_field_mismatch'));
});

test('exports validator-compatible JSONL and only linked sources, with release restrictions visible', async t => {
  const ctx = await setup(t);
  await create(ctx);
  await ctx.act('save-source', { source: { ...source, source_id: 'unused-source' }, notes: '' });
  const record = complete(ctx.draft());
  await ctx.act('finish-first', recordBody(record));
  const { directory } = await ctx.act('export');
  const records = readJsonl(join(ctx.path, directory, 'records.jsonl'));
  const sources = readJsonl(join(ctx.path, directory, 'source-manifest.jsonl'));
  assert.equal(sources.length, 1);
  assert.equal(records[0].value.sample_id, sampleId);
  assert.equal(records[0].value.split, null);
  assert.deepEqual(validateDataset({ records, sources, exposure: [], mode: 'working' }), []);
  const { issues } = await ctx.act('release-check', recordBody(ctx.draft()));
  assert.ok(issues.some(issue => issue.code === 'restricted_release_source'));
  assert.ok(issues.some(issue => issue.code === 'unassigned_release_split'));
  assert.ok(issues.some(issue => issue.code === 'unreviewed_release_record'));
});

test('blind pass hides first labels and notes and retains snapshots after adjudication', async t => {
  const ctx = await setup(t);
  await create(ctx);
  const record = complete(ctx.draft());
  record.annotation.notes = ['Prior judgment'];
  record.quality.notes = ['Prior quality comment'];
  await ctx.act('finish-first', recordBody(record));
  await ctx.act('begin-review', { id: sampleId, kind: 'second', reviewer, date });
  const blind = ctx.workspace.display(sampleId);
  assert.deepEqual(blind.history, []);
  assert.deepEqual(blind.record.ground_truth.assessments, []);
  assert.deepEqual(blind.record.annotation.notes, []);
  assert.deepEqual(blind.record.quality.notes, []);
  assert.equal(ctx.workspace.summary().sources[0].notes, '');
  assert.equal(blind.record.input[original], record.input[original]);
  await assert.rejects(ctx.act('export'), /blind passes/u);
  const altered = ctx.draft();
  altered.input[original] = 'soy';
  await assert.rejects(ctx.act('save-draft', recordBody(altered)), /frozen/u);
  const followup = complete(ctx.draft());
  setAssessment(followup, 'peanut', 'direct', 'uncertain');
  await assert.rejects(ctx.act('finish-review', recordBody(followup, { date: '' })), /completion date/u);
  assert.equal(ctx.workspace.display(sampleId).phase, 'blind review draft');
  await ctx.act('finish-review', recordBody(followup));
  assert.equal(ctx.workspace.display(sampleId).phase, 'reconciliation required');
  assert.equal(ctx.workspace.display(sampleId).record.annotation.status, 'draft');
  await assert.rejects(ctx.act('export'), error => error.issues.some(issue => issue.code === 'empty_dataset'));
  await ctx.act('adjudicate', recordBody(ctx.draft(), { decision: 'Retained the uncertainty for the synthetic case.' }));
  const final = ctx.workspace.display(sampleId);
  assert.equal(final.phase, 'adjudicated');
  assert.equal(final.history.length, 3);
  assert.deepEqual(final.history[0].record.annotation.notes, ['Prior judgment']);
  assert.equal(final.history[0].record.ground_truth.assessments.find(cell => cell.category_id === 'peanut' &&
    cell.statement === 'direct').status, 'absent_in_text');
  assert.match((await ctx.act('export')).directory, /^export-/u);
});

test('requires a distinct pseudonym for independent review and preserves matching passes', async t => {
  const ctx = await setup(t);
  await create(ctx);
  await ctx.act('finish-first', recordBody(complete(ctx.draft())));
  await assert.rejects(ctx.act('begin-review', { id: sampleId, kind: 'independent', reviewer, date }), /distinct human/u);
  await ctx.act('begin-review', { id: sampleId, kind: 'independent', reviewer: 'rev-02', date });
  await ctx.act('finish-review', recordBody(complete(ctx.draft())));
  const saved = ctx.workspace.display(sampleId);
  assert.equal(saved.phase, 'reviewed');
  assert.deepEqual(saved.record.annotation.passes.map(pass => pass.reviewer_id), [reviewer, 'rev-02']);
  await ctx.act('begin-adjudication', { id: sampleId });
  assert.equal(ctx.workspace.display(sampleId).record.annotation.status, 'draft');
  assert.equal(ctx.workspace.display(sampleId).history[1].record.annotation.status, 'reviewed');
});

test('strictly separates synthetic and research workspaces', async t => {
  const ctx = await setup(t, 'demo');
  assert.equal(ctx.workspace.summary().records.length, 8);
  assert.equal(ctx.workspace.summary().mode, 'demo');
  await assert.rejects(ctx.act('save-source', { source, notes: '' }), /workspace.s source type/u);
  const { directory } = await ctx.act('export');
  const records = readJsonl(join(ctx.path, directory, 'records.jsonl'));
  const sources = readJsonl(join(ctx.path, directory, 'source-manifest.jsonl'));
  assert.equal(records.length, 8);
  assert.deepEqual(validateDataset({ records, sources, exposure: [], mode: 'illustrative' }), []);
  assert.ok(validateDataset({ records, sources, exposure: [], mode: 'working' }).some(issue => issue.code === 'record_kind_for_mode'));
  await ctx.close();
  await assert.rejects(openWorkspace({ path: ctx.path, mode: 'research' }), /different mode/u);
});

test('uses the private exposure sidecar and reports malformed content', async t => {
  const ctx = await setup(t);
  await create(ctx);
  const path = join(ctx.path, 'exposure-register.jsonl');
  await writeFile(path, '{"exposure_id":"incomplete"}\n', { mode: 0o600 });
  await assert.rejects(ctx.act('finish-first', recordBody(complete(ctx.draft()))),
    error => error.issues.some(issue => issue.origin === 'incomplete' || issue.origin.endsWith('exposure-register.jsonl:1')));
  await writeFile(path, 'malformed');
  await assert.rejects(ctx.act('validate', recordBody(complete(ctx.draft()))), /Invalid JSON/u);
});

test('rejects repository, relative, missing and other Git workspace paths', async t => {
  const temp = await temporary(t);
  await mkdir(join(temp, '.git'));
  await assert.rejects(workspacePath(repo, 'research'), /outside the Git repository/u);
  await assert.rejects(workspacePath('relative', 'research'), /absolute path/u);
  await assert.rejects(workspacePath(undefined, 'research'), /requires an existing private/u);
  await assert.rejects(workspacePath(temp, 'research'), /outside Git working trees/u);
});

test('locks against concurrent instances and rejects stale writer revisions', async t => {
  const ctx = await setup(t);
  await assert.rejects(openWorkspace({ path: ctx.path, mode: 'research' }), /Workspace is locked/u);
  await create(ctx);
  await assert.rejects(ctx.workspace.action({ action: 'create', revision: 0, id: 'stale', name: '' }), /Reload before saving/u);
});

test('rejects hard-linked snapshot files without reading or overwriting them', async t => {
  const path = await temporary(t);
  const other = await temporary(t);
  const target = join(other, 'unrelated.jsonl');
  await writeFile(target, 'Unrelated content', { mode: 0o600 });
  await link(target, join(path, 'workspace.jsonl'));
  await assert.rejects(openWorkspace({ path, mode: 'research' }), /ordinary private file/u);
  assert.equal(await readFile(target, 'utf8'), 'Unrelated content');
});

test('validates identity groups across signed records before signing another sample', async t => {
  const ctx = await setup(t);
  await create(ctx);
  await ctx.act('finish-first', recordBody(complete(ctx.draft())));
  const secondId = 'second-synthetic-record';
  await ctx.act('create', { id: secondId, name: 'Second synthetic sample' });
  const second = complete(structuredClone(ctx.workspace.display(secondId).record));
  second.group_id = 'different-family';
  await assert.rejects(ctx.act('finish-first', recordBody(second, { id: secondId })),
    error => error.issues.some(issue => issue.code === 'identity_group_conflict'));
});

test('retains the current snapshot on a failed write and keeps an earlier backup', async t => {
  const ctx = await setup(t);
  await create(ctx);
  const current = join(ctx.path, 'workspace.jsonl');
  const previous = join(ctx.path, 'workspace.previous.jsonl');
  assert.notEqual(await readFile(current, 'utf8'), await readFile(previous, 'utf8'));
  const priorData = await readFile(current, 'utf8');
  await rm(previous);
  await mkdir(previous);
  await assert.rejects(ctx.act('create', { id: 'failed-write', name: '' }), /ordinary private file/u);
  assert.equal(await readFile(current, 'utf8'), priorData);
  assert.equal(ctx.workspace.summary().records.length, 1);
});

test('preserves malformed JSONL for recovery and releases the startup lock', async t => {
  const path = await temporary(t);
  const invalid = join(path, 'workspace.jsonl');
  await writeFile(invalid, '{"broken":', { mode: 0o600 });
  await assert.rejects(openWorkspace({ path, mode: 'research' }), /Current file retained.*workspace.previous/u);
  assert.equal(await readFile(invalid, 'utf8'), '{"broken":');
  await assert.rejects(lstat(join(path, 'workspace.lock')), { code: 'ENOENT' });
});

test('real HTTP blocks cross-origin mutations, foreign hosts, and unrestricted static access', async t => {
  const path = await temporary(t);
  const server = await startServer({ path, mode: 'demo', port: 0 });
  async function status(route, options) { return (await fetch(`${server.origin}${route}`, options)).status; }
  const body = JSON.stringify({ action: 'create', revision: 0, id: sampleId, name: 'Synthetic' });
  const send = (origin, headers = {}) => ({ method: 'POST', body, headers: { 'Content-Type': 'application/json',
    ...(origin ? { Origin: origin } : {}), ...headers } });
  try {
    assert.equal(await status('/'), 200);
    assert.equal(await status('/workspace.jsonl'), 404);
    assert.equal(await status('/%2e%2e/sources/manifest.jsonl'), 404);
    const wrongHost = await new Promise((resolve, reject) => {
      get(`${server.origin}/api/workspace`, { headers: { Host: 'foreign.invalid' } }, response => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject);
    });
    assert.equal(wrongHost, 403);
    assert.equal(await status('/api/action', send(null)), 403);
    assert.equal(await status('/api/action', send('https://foreign.invalid')), 403);
    assert.equal(await status('/api/action', send(server.origin, { 'Sec-Fetch-Site': 'cross-site' })), 403);
    assert.equal(await status('/api/action', send(server.origin, { 'Content-Type': 'text/plain' })), 415);
    assert.equal(await status('/api/action', send(server.origin)), 200);
    const stale = await fetch(`${server.origin}/api/action`, send(server.origin));
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).code, 'stale_revision');
  } finally {
    await server.close();
  }
});

test('only serves the authorized aggregate report and withholds it during a blind review', async t => {
  const ctx = await setup(t);
  await create(ctx);
  await ctx.act('finish-first', recordBody(complete(ctx.draft())));
  await ctx.close();
  const inventoryInput = fileURLToPath(new URL('../fixtures/inventory-demo.json', import.meta.url));
  const local = await startServer({ path: ctx.path, mode: 'research', port: 0, inventoryInput });
  try {
    const summary = async () => (await (await fetch(`${local.origin}/api/workspace`)).json());
    const initial = await summary();
    assert.equal(initial.inventory.totals.totalRecords, 1);
    assert.doesNotMatch(JSON.stringify(initial.inventory), /Invented test flakes|synthetic-inventory-(draft|source|family)/u);
    const response = await fetch(`${local.origin}/api/action`, {
      method: 'POST', headers: { Origin: local.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'begin-review', revision: initial.revision, id: sampleId, kind: 'second', reviewer, date }),
    });
    assert.equal(response.status, 200);
    assert.equal(Object.hasOwn(await summary(), 'inventory'), false);
    for (const route of ['/api/schema', `/api/record?id=${sampleId}`, '/api/inventory']) {
      const payload = await (await fetch(`${local.origin}${route}`)).json();
      assert.equal(Object.hasOwn(payload, 'inventory'), false);
      assert.doesNotMatch(JSON.stringify(payload), /tazascan-development-inventory-report-v1/u);
    }
  } finally {
    await local.close();
  }
});

test('shutdown closes a held browser connection and releases the synthetic workspace lock', async t => {
  const path = await temporary(t);
  const local = await startServer({ path, mode: 'demo', port: 0 });
  const socket = connect(Number(new URL(local.origin).port), '127.0.0.1');
  try {
    await once(socket, 'connect');
    const closed = once(socket, 'close', { signal: AbortSignal.timeout(3000) });
    await Promise.all([closed, local.close()]);
    await assert.rejects(lstat(join(path, 'workspace.lock')), { code: 'ENOENT' });
  } finally {
    socket.destroy();
  }
});

function syntheticBatch(overrides = {}, decision = {}) {
  const capture = manualCapture({ kind: 'manufacturer', locator: 'synthetic-collection-capture',
    url: 'https://example.invalid/synthetic-batch-private', retrieved_at: date, name: 'Private synthetic collection name',
    language: 'ru', original_text: 'Синтетический рис. 🥣\r\nТолько учебный пример.',
    ingredient_coverage: 'complete', warning_coverage: 'unknown', rights: { status: 'pending', basis: 'Invented for a synthetic test.' },
    ...overrides });
  return prepareBatch(captureBundle('synthetic_demo', [capture]), { dataset_version: '0.0.0', decisions: [
    { index: 1, family_id: 'synthetic-collection-family', exposure_status: 'screened_no_known_exposure', confirm_review_flags: true, ...decision },
  ] }).batch;
}

test('batch previews are read-only and only a confirmed, current preview can atomically import and repeat', async t => {
  const ctx = await setup(t, 'research', { datasetVersion: '0.0.0', developmentImport: 'synthetic_demo' });
  const batch = syntheticBatch();
  const file = join(ctx.path, 'workspace.jsonl');
  const initial = await readFile(file, 'utf8');
  const preview = await ctx.act('preview-import', { batch });
  assert.deepEqual([preview.summary.additions, preview.summary.newSources], [1, 1]);
  assert.equal(await readFile(file, 'utf8'), initial);
  assert.doesNotMatch(JSON.stringify(preview), /private|Синтетический|synthetic-collection-family|capture-|example\.invalid/iu);
  await assert.rejects(ctx.act('apply-import', { batch, previewToken: preview.previewToken }), /explicit confirmation/u);
  await ctx.act('create', { id: 'synthetic-unrelated-draft', name: 'Synthetic draft' });
  await assert.rejects(ctx.act('apply-import', { batch, previewToken: preview.previewToken, confirm: true, revision: preview.revision }),
    { code: 'stale_revision' });
  const fresh = await ctx.act('preview-import', { batch });
  const imported = await ctx.act('apply-import', { batch, previewToken: fresh.previewToken, confirm: true });
  assert.equal(imported.summary.additions, 1);
  const id = batch.entries[0].record.sample_id;
  assert.deepEqual(ctx.workspace.display(id).record, batch.entries[0].record);
  assert.ok(ctx.workspace.summary().sources[0].notes.includes(batch.entries[0].capture_hash));
  const again = await ctx.act('preview-import', { batch });
  assert.equal(again.summary.alreadyImported, 1);
  const repeat = await ctx.act('apply-import', { batch, previewToken: again.previewToken, confirm: true });
  assert.equal(repeat.revision, imported.revision);
  await assert.rejects(ctx.act('export'), /Synthetic import workspaces/u);
});

test('a failed batch write leaves the old snapshot, revision, and record set intact', async t => {
  const ctx = await setup(t, 'research', { datasetVersion: '0.0.0', developmentImport: 'synthetic_demo' });
  const batch = syntheticBatch();
  const file = join(ctx.path, 'workspace.jsonl');
  const prior = await readFile(file, 'utf8');
  const preview = await ctx.act('preview-import', { batch });
  await mkdir(join(ctx.path, 'workspace.previous.jsonl'));
  await assert.rejects(ctx.act('apply-import', { batch, previewToken: preview.previewToken, confirm: true }), /ordinary private file/u);
  assert.equal(await readFile(file, 'utf8'), prior);
  assert.equal(ctx.workspace.summary().revision, preview.revision);
  assert.equal(ctx.workspace.summary().records.length, 0);
  assert.equal(ctx.workspace.summary().sources.length, 0);
});

test('a commit requires a server-issued preview for the exact bundle at its current revision', async t => {
  const ctx = await setup(t, 'research', { datasetVersion: '0.0.0', developmentImport: 'synthetic_demo' });
  const batch = syntheticBatch();
  const attempt = (value, previewToken) => ctx.act('apply-import', { batch: value, previewToken, confirm: true });
  await assert.rejects(attempt(batch, digest([0, batch])), { code: 'import_preview_required' });
  const first = await ctx.act('preview-import', { batch });
  const revised = syntheticBatch({ name: 'Different synthetic name' });
  await assert.rejects(attempt(revised, first.previewToken), { code: 'import_preview_required' });
  const latest = await ctx.act('preview-import', { batch });
  await assert.rejects(attempt(batch, first.previewToken), { code: 'import_preview_required' });
  await attempt(batch, latest.previewToken);
  await assert.rejects(attempt(batch, latest.previewToken), { code: 'import_preview_required' });
});

test('batch replays preserve signed records, and an active blind pass blocks both batch actions', async t => {
  const ctx = await setup(t, 'research', { datasetVersion: '0.0.0', developmentImport: 'synthetic_demo' });
  const batch = syntheticBatch();
  let preview = await ctx.act('preview-import', { batch });
  await ctx.act('apply-import', { batch, previewToken: preview.previewToken, confirm: true });
  const { sample_id: id } = batch.entries[0].record;
  const record = structuredClone(ctx.workspace.display(id).record);
  for (const category of schema.definitions.category.enum) for (const statement of schema.definitions.statement.enum) {
    setAssessment(record, category, statement, 'not_assessable');
  }
  await ctx.act('finish-first', recordBody(record, { id }));
  const signed = structuredClone(ctx.workspace.display(id));
  preview = await ctx.act('preview-import', { batch });
  await ctx.act('apply-import', { batch, previewToken: preview.previewToken, confirm: true });
  assert.deepEqual(ctx.workspace.display(id), signed);
  const prohibited = structuredClone(batch);
  prohibited.entries[0].record.split = 'test';
  assert.equal((await ctx.act('preview-import', { batch: prohibited })).summary.ready, false);
  await ctx.act('begin-review', { id, kind: 'second', reviewer, date });
  await assert.rejects(ctx.act('preview-import', { batch }), /unavailable/u);
  await assert.rejects(ctx.act('apply-import', { batch, previewToken: preview.previewToken, confirm: true }), /unavailable/u);
});

test('an existing capture blocks cross-source duplicates and propagates declared family exposure', async t => {
  const ctx = await setup(t, 'research', { datasetVersion: '0.0.0', developmentImport: 'synthetic_demo' });
  const batch = syntheticBatch({}, { exposure_status: 'development_exposed' });
  const preview = await ctx.act('preview-import', { batch });
  await ctx.act('apply-import', { batch, previewToken: preview.previewToken, confirm: true });
  const before = await readFile(join(ctx.path, 'workspace.jsonl'), 'utf8');
  const conflict = syntheticBatch({ kind: 'physical_label', locator: 'other-synthetic-capture' }, {
    exposure_status: 'development_exposed', family_id: 'another-family',
  });
  const duplicate = await ctx.act('preview-import', { batch: conflict });
  assert.equal(duplicate.summary.ready, false);
  assert.equal(duplicate.summary.issues.duplicate_label, 1);
  const related = syntheticBatch({ locator: 'different-variant', url: 'https://example.invalid/example-variant',
    original_text: 'Different fictional disclosure.' });
  assert.deepEqual((await ctx.act('preview-import', { batch: related })).summary.issues, { exposure_declaration_conflict: 1 });
  assert.equal(await readFile(join(ctx.path, 'workspace.jsonl'), 'utf8'), before);
});
