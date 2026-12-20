import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { captureBundle, prepareBatch } from '../collection/batch.mjs';
import { createOpenFoodFacts } from '../collection/off.mjs';
import { startServer } from './server.mjs';

const chromeBinary = process.env.TAZASCAN_CHROME;
const browserTest = (name, fn) => test(name, { skip: !chromeBinary, timeout: 30000 }, fn);
let chrome;
let chromeOrigin;
let scratch;
let tempRoot;

before(async () => {
  if (!chromeBinary) return;
  tempRoot = await realpath(tmpdir());
  scratch = await mkdtemp(join(tempRoot, 'tazascan-editor-test-'));
  const profile = join(scratch, 'browser');
  const ready = join(profile, 'DevToolsActivePort');
  chrome = spawn(chromeBinary, ['--headless=new', '--disable-background-networking', '--no-first-run',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  await once(chrome, 'spawn');
  // Chrome may create the file asynchronously. Test interleavings use promises, not polling.
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const port = (await readFile(ready, 'utf8')).split('\n')[0];
      if (/^\d+$/u.test(port)) {
        chromeOrigin = `http://127.0.0.1:${port}`;
        return;
      }
    } catch (error) {
      if (!['ENOENT', 'EBUSY'].includes(error.code)) throw error;
    }
    if (chrome.exitCode !== null) break;
    await delay(100);
  }
  throw new Error('Chrome did not open its local debugging port.');
});

after(async () => {
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = once(chrome, 'exit', { signal: AbortSignal.timeout(6000) });
    chrome.kill();
    await exited;
  }
  if (scratch) {
    const target = await realpath(scratch);
    assert.equal(dirname(target), tempRoot);
    assert.match(basename(target), /^tazascan-editor-test-[A-Za-z0-9]+$/u);
    await rm(target, { recursive: true, maxRetries: 6, retryDelay: 200 });
  }
});

async function openTab(t, origin) {
  const target = await (await fetch(`${chromeOrigin}/json/new?about:blank`, {
    method: 'PUT', signal: AbortSignal.timeout(6000),
  })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  t.after(async () => {
    for (const command of pending.values()) {
      clearTimeout(command.deadline);
      command.reject(new Error('Chrome test tab closed.'));
    }
    pending.clear();
    socket.close();
    await fetch(`${chromeOrigin}/json/close/${target.id}`, { signal: AbortSignal.timeout(6000) });
  });
  await once(socket, 'open', { signal: AbortSignal.timeout(6000) });
  let commandId = 0;
  let accept = true;
  const dialogs = [];
  let onLoad;
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++commandId;
      const deadline = setTimeout(() => { pending.delete(id); reject(new Error(`Chrome timed out: ${method}`)); }, 9000);
      pending.set(id, { resolve, reject, deadline });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  socket.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.method === 'Page.loadEventFired') onLoad?.();
    if (event.method === 'Page.javascriptDialogOpening') {
      dialogs.push(event.params.message);
      void call('Page.handleJavaScriptDialog', { accept });
    }
    const command = pending.get(event.id);
    if (command) {
      pending.delete(event.id);
      clearTimeout(command.deadline);
      if (event.error) command.reject(new Error(event.error.message));
      else command.resolve(event.result);
    }
  });
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
  await call('Page.enable');
  const loaded = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chrome page load timed out.')), 6000);
    onLoad = () => { clearTimeout(timeout); resolve(); };
  });
  await call('Page.navigate', { url: origin });
  await loaded;
  await evaluate(`
    globalThis.byId = id => document.getElementById(id);
    globalThis.button = name => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === name);
    globalThis.click = name => { const el = button(name); if (!el) throw Error('Missing button: ' + name); el.click(); };
    globalThis.control = name => [...document.querySelectorAll('label')]
      .find(el => el.firstChild.textContent.trim() === name)?.querySelector('input, select, textarea');
    globalThis.setField = (name, value) => {
      const el = control(name); if (!el) throw Error('Missing field: ' + name);
      el.value = value;
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    };
    globalThis.pick = id => {
      const el = [...document.querySelectorAll('#items button')].find(el => el.textContent.includes(id));
      if (!el) throw Error('Missing item: ' + id); el.click();
    };
    globalThis.feedback = () => byId('feedback').textContent;
    globalThis.ready = () => new Promise((resolve, reject) => {
      const editor = byId('editor');
      const done = () => editor.getAttribute('aria-busy') === 'false';
      if (done()) return resolve();
      const observer = new MutationObserver(() => { if (done()) { observer.disconnect(); clearTimeout(timer); resolve(); } });
      observer.observe(editor, { attributes: true });
      const timer = setTimeout(() => { observer.disconnect(); reject(Error('Editor remained busy.')); }, 4500);
    });
    globalThis.gateNext = route => {
      const fetchNormally = globalThis.fetch;
      globalThis.requestEntered = new Promise(entered => {
        globalThis.fetch = async (path, ...options) => {
          if (path === route) {
            globalThis.fetch = fetchNormally;
            await new Promise(release => { globalThis.releaseRequest = release; entered(); });
          }
          return fetchNormally(path, ...options);
        };
      });
    };
  `);
  await evaluate('ready()');
  return { evaluate, dialogs, confirm: value => { accept = value; } };
}

const sample = 'browser-race-draft';
const sourceId = 'browser-race-source';

browserTest('previews and confirms a mocked collection batch through the existing editor', async t => {
  const path = await mkdtemp(join(scratch, 'workspace-'));
  const fixture = JSON.parse(await readFile(new URL('../fixtures/collection-mock.json', import.meta.url), 'utf8'));
  const plan = JSON.parse(await readFile(new URL('../fixtures/collection-plan.json', import.meta.url), 'utf8'));
  const off = createOpenFoodFacts({ userAgent: 'SyntheticTest/1 (https://example.invalid)', now: () => Date.parse(fixture.retrieved_at),
    fetcher: async () => new Response(JSON.stringify({ products: fixture.products, count: 2 })) });
  const { batch } = prepareBatch(captureBundle('synthetic_demo', await off.search({ country: 'en:kazakhstan' })), plan);
  const local = await startServer({ path, mode: 'research', datasetVersion: '0.0.0', developmentImport: 'synthetic_demo', port: 0 });
  t.after(() => local.close());
  const tab = await openTab(t, local.origin);
  await tab.evaluate(`(() => {
    const bundle = ${JSON.stringify(JSON.stringify(batch))};
    const transfer = new DataTransfer();
    transfer.items.add(new File([bundle], 'synthetic-batch.json', { type: 'application/json' }));
    byId('batch-file').files = transfer.files;
    byId('batch-file').dispatchEvent(new Event('change'));
    click('Preview import');
  })()`);
  await tab.evaluate('ready()');
  assert.match(await tab.evaluate("byId('batch-summary').textContent"), /2 drafts, 2 sources, 0 already imported/u);
  assert.doesNotMatch(await tab.evaluate("byId('batch-summary').textContent"), /Fictional cereal|0000000000017/u);
  assert.match(await tab.evaluate("byId('items').textContent"), /No matches/u);
  tab.confirm(false);
  await tab.evaluate("click('Import drafts'); ready()");
  assert.match(await tab.evaluate("byId('items').textContent"), /No matches/u);
  tab.confirm(true);
  await tab.evaluate("click('Import drafts'); ready()");
  assert.match(await tab.evaluate('feedback()'), /Imported 2 unsigned drafts and 2 source captures/u);
});

browserTest('renders only aggregate statistics from the separate authorized bundle', async t => {
  const path = await mkdtemp(join(scratch, 'workspace-'));
  const inventoryInput = fileURLToPath(new URL('../fixtures/inventory-demo.json', import.meta.url));
  const local = await startServer({ path, mode: 'research', datasetVersion: '0.1.0', port: 0, inventoryInput });
  t.after(() => local.close());
  const tab = await openTab(t, local.origin);
  const result = await tab.evaluate(`({ visible: !byId('inventory').hidden, text: byId('inventory-statistics').textContent,
    workspaceRecords: byId('items').textContent })`);
  assert.equal(result.visible, true);
  assert.match(result.text, /Records1Unsigned drafts1/u);
  assert.match(result.text, /Synthetic example/u);
  assert.doesNotMatch(result.text, /Invented test flakes|synthetic-inventory-(draft|source|family)/u);
  assert.match(result.workspaceRecords, /No matches/u);
});

async function setup(t) {
  const path = await mkdtemp(join(scratch, 'workspace-'));
  const local = await startServer({ path, mode: 'demo', port: 0 });
  t.after(() => local.close());
  const get = async path => (await (await fetch(`${local.origin}${path}`)).json());
  const summary = () => get('/api/workspace');
  const record = () => get(`/api/record?id=${sample}`);
  const source = async () => (await summary()).sources.find(row => row.source.source_id === sourceId);
  async function mutate(action, data = {}, revision) {
    const response = await fetch(`${local.origin}/api/action`, {
      method: 'POST', headers: { Origin: local.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: revision ?? (await summary()).revision, action, ...data }),
    });
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    return result;
  }
  const fixture = (await summary()).sources[0].source;
  await mutate('save-source', { source: { ...fixture, source_id: sourceId, locator: 'synthetic:browser-race',
    representation: 'no_ingredient_text' }, notes: 'Initial notes' });
  await mutate('create', { id: sample, name: 'Browser race draft' });
  return { origin: local.origin, summary, record, source, mutate };
}

for (const editor of ['draft', 'source']) {
  browserTest(`${editor} rejects a stale save after refreshing past a second tab's edit`, async t => {
    const context = await setup(t);
    const tabA = await openTab(t, context.origin);
    const tabB = await openTab(t, context.origin);
    const field = editor === 'draft' ? 'Product name (private)' : 'Private notes';
    const save = editor === 'draft' ? 'Save draft' : 'Save source';
    const id = editor === 'draft' ? sample : sourceId;
    const readValue = editor === 'draft' ? async () => (await context.record()).name : async () => (await context.source()).notes;
    const open = `${editor === 'source' ? "click('Sources'); await ready();" : ''} pick('${id}'); await ready();`;
    const change = value => `setField('${field}', '${value}'); click('${save}');`;

    await tabA.evaluate(`(async () => { ${open} gateNext('/api/workspace'); ${change('A saved')} await requestEntered; })()`);
    assert.equal(await readValue(), 'A saved');
    const revision = (await context.summary()).revision;
    // The first tab ignores another save while its operation is still active.
    await tabA.evaluate(`click('${save}')`);
    assert.equal((await context.summary()).revision, revision);
    await tabB.evaluate(`(async () => { ${open} ${change('B saved')} await ready(); })()`);
    assert.equal(await readValue(), 'B saved');
    await tabA.evaluate('releaseRequest(); ready()');
    assert.equal(await tabA.evaluate(`control('${field}').value`), 'A saved');

    await tabA.evaluate(`${change('A unsaved')} ready()`);
    assert.equal(await readValue(), 'B saved', 'The stale browser form must not overwrite B');
    assert.match(await tabA.evaluate('feedback()'), /conflict.*another tab/iu);
    assert.equal(await tabA.evaluate(`control('${field}').value`), 'A unsaved');

    tabA.confirm(false);
    await tabA.evaluate("click('Reload latest'); ready()");
    assert.match(tabA.dialogs.at(-1), /discard unsaved changes/iu);
    assert.equal(await tabA.evaluate(`control('${field}').value`), 'A unsaved');
    tabA.confirm(true);
    await tabA.evaluate("click('Reload latest'); ready()");
    assert.equal(await tabA.evaluate(`control('${field}').value`), 'B saved');
    await tabA.evaluate(`${change('A after reload')} ready()`);
    assert.equal(await readValue(), 'A after reload');
    const beforePost = (await context.summary()).revision;
    await tabA.evaluate(`gateNext('/api/action'); ${change('A sequential save')} requestEntered`);
    await tabA.evaluate(`click('${save}')`);
    assert.equal(await readValue(), 'A after reload');
    await tabA.evaluate('releaseRequest(); ready()');
    assert.equal(await readValue(), 'A sequential save');
    assert.equal((await context.summary()).revision, beforePost + 1);
  });
}

browserTest('all record signing, blind review and adjudication actions refuse stale editor revisions', async t => {
  const context = await setup(t);
  const tab = await openTab(t, context.origin);
  const { record } = await context.record();
  record.group_id = 'browser-race-group';
  record.provenance.primary_source_id = sourceId;
  record.ground_truth.assessments = ['milk', 'soy', 'egg', 'gluten_cereals', 'peanut'].flatMap(category_id =>
    ['direct', 'precautionary', 'ambiguous'].map(statement => ({ category_id, statement, status: 'not_assessable' })));
  const fields = { id: sample, name: 'Browser race draft', reviewer: 'ann-01', date: '2026-01-01' };
  await context.mutate('save-draft', { ...fields, record });
  await tab.evaluate(`pick('${sample}'); ready()`);

  async function stale(action, submit, expectedFields, concurrentWrite) {
    const before = await context.record();
    await concurrentWrite(before.record);
    const current = await context.record();
    await tab.evaluate(`${submit} click('${action}'); ready()`);
    assert.match(await tab.evaluate('feedback()'), /conflict.*another tab/iu);
    assert.deepEqual(await context.record(), current);
    for (const [label, value] of Object.entries(expectedFields)) {
      assert.equal(await tab.evaluate(`control(${JSON.stringify(label)}).value`), value);
    }
    await tab.evaluate("click('Reload latest'); ready()");
    t.diagnostic(`${action}: rejected the stale form and reloaded the saved phase.`);
  }
  const signed = "setField('Reviewer pseudonym','ann-01'); setField('Pass date','2026-01-01');";
  await stale('Sign first pass', signed, { 'Reviewer pseudonym': 'ann-01' }, value =>
    context.mutate('finish-first', { ...fields, record: value }));
  const first = (await context.record()).history[0];
  await stale('Start blind review', "setField('Reviewer pseudonym','ann-01');", { 'Reviewer pseudonym': 'ann-01' }, () =>
    context.mutate('begin-review', { ...fields, kind: 'second' }));
  await stale('Save blind decisions', "setField('Pass date','2026-01-01');", { 'Pass date': '2026-01-01' }, () =>
    context.mutate('finish-review', { ...fields, record }));
  await stale('Start adjudication', '', {}, () => context.mutate('begin-adjudication', fields));
  await stale('Save adjudication', `${signed} setField('Adjudication decision','Older decision');`,
    { 'Adjudication decision': 'Older decision' }, value => context.mutate('adjudicate', { ...fields, record: value, decision: 'Newer decision' }));
  const final = await context.record();
  assert.equal(final.phase, 'adjudicated');
  assert.equal(final.history.length, 3);
  assert.deepEqual(final.history[0], first);
  assert.equal(final.history[2].decision, 'Newer decision');
});

browserTest('stale validation, record creation and workspace export require an explicit reload', async t => {
  const context = await setup(t);
  const tab = await openTab(t, context.origin);
  const editElsewhere = async name => context.mutate('save-draft', { id: sample, name,
    record: (await context.record()).record });
  const expectConflict = async () => assert.match(await tab.evaluate('feedback()'), /conflict.*another tab/iu);
  await tab.evaluate(`pick('${sample}'); ready()`);
  await editElsewhere('Changed while validating');
  await tab.evaluate("setField('Product name (private)', 'Unsaved name'); click('Validate and preview'); ready()");
  await expectConflict();
  assert.equal(await tab.evaluate("control('Product name (private)').value"), 'Unsaved name');
  await tab.evaluate("click('Reload latest'); ready()");
  assert.equal(await tab.evaluate("control('Product name (private)').value"), 'Changed while validating');

  const create = "setField('Sample ID','fresh-browser-draft'); setField('Product name (private workspace)','New browser draft');";
  await tab.evaluate(`click('New record'); ${create}`);
  await editElsewhere('Changed before creation');
  await tab.evaluate("click('Create draft'); ready()");
  await expectConflict();
  assert.equal(await tab.evaluate("control('Sample ID').value"), 'fresh-browser-draft');
  assert.equal((await context.summary()).records.some(entry => entry.id === 'fresh-browser-draft'), false);
  await tab.evaluate("click('Reload latest'); ready()");
  await tab.evaluate(`${create} click('Create draft'); ready()`);
  assert.equal((await context.summary()).records.some(entry => entry.id === 'fresh-browser-draft'), true);

  await editElsewhere('Changed before export');
  const before = (await context.summary()).revision;
  await tab.evaluate("click('Export validated JSONL'); ready()");
  await expectConflict();
  assert.equal((await context.summary()).revision, before);
});
