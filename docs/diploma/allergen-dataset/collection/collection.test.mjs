import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createOpenFoodFacts } from './off.mjs';
import { captureBundle, checkBatch, prepareBatch } from './batch.mjs';
import { digest, inspectCapture, manualCapture, screenCaptures } from './candidates.mjs';

const fixture = JSON.parse(await readFile(new URL('../fixtures/collection-mock.json', import.meta.url), 'utf8'));
const plan = JSON.parse(await readFile(new URL('../fixtures/collection-plan.json', import.meta.url), 'utf8'));
const userAgent = 'TazaScanResearch/1.0 (https://example.invalid)';
const reply = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });
function client(handler) {
  let time = Date.parse(fixture.retrieved_at);
  const waits = [], requests = [];
  const api = createOpenFoodFacts({ userAgent, now: () => time, sleep: async ms => { waits.push(ms); time += ms; },
    fetcher: async (url, options) => {
      requests.push({ url: new URL(url), signal: options.signal });
      assert.equal(options.headers['User-Agent'], userAgent);
      assert.equal(options.redirect, 'error');
      return handler(new URL(url), options, requests.length);
    } });
  return { api, waits, requests };
}
async function fakeCaptures() {
  return client(() => reply({ products: fixture.products, count: fixture.products.length })).api.search({ country: 'en:kazakhstan' });
}

test('reads an explicit barcode through v3 with original provenance and no market assumption', async () => {
  const { api, requests } = client(() => reply({ status: 'success', product: fixture.products[0] }));
  const capture = await api.lookup('0000000000017');
  assert.equal(requests[0].url.pathname, '/api/v3/product/0000000000017');
  assert.ok(requests[0].url.searchParams.get('fields').includes('ingredients_text_kk'));
  assert.equal(capture.url, 'https://world.openfoodfacts.org/product/0000000000017');
  assert.equal(capture.request_url, requests[0].url.href);
  assert.equal(inspectCapture(capture).metadata.market, null);
  assert.match(capture.rights.basis, /ODbL.*DbCL/u);
  assert.equal(await client(() => reply({}, 404)).api.lookup('0000000000017'), null);
});

test('paginates structured v2 search with bounded settings and country and source language filters', async () => {
  const { api, waits, requests } = client((_, __, index) => reply({ page: index, count: 8, products: [fixture.products[index - 1]] }));
  const captures = await api.search({ country: 'en:kazakhstan', category: 'en:breakfast-cereals', originalLanguage: 'kk', pages: 2, pageSize: 1 });
  assert.equal(captures.length, 1);
  assert.equal(captures[0].raw.lang, 'kk');
  assert.deepEqual(requests.map(r => r.url.searchParams.get('page')), ['1', '2']);
  assert.equal(requests[0].url.pathname, '/api/v2/search');
  assert.equal(requests[0].url.searchParams.get('countries_tags'), 'en:kazakhstan');
  assert.deepEqual(waits, [6500]);
  await assert.rejects(api.search({ country: 'en:kazakhstan', pages: 6 }), /off_invalid_search/u);
  await assert.rejects(api.search(), /off_invalid_search/u);
});

test('honors Retry-After, bounds retries, and stops rather than retrying ahead of a long limit', async () => {
  const first = client((_, __, n) => n === 1 ? reply({}, 429, { 'Retry-After': '8' })
    : reply({ status: 'success_with_warnings', product: fixture.products[0] }));
  assert.ok(await first.api.lookup('0000000000017'));
  assert.deepEqual(first.waits, [8000]);
  const limited = client(() => reply({}, 429, { 'Retry-After': '90' }));
  await assert.rejects(limited.api.lookup('0000000000017'), /off_rate_limited/u);
  await assert.rejects(limited.api.lookup('0000000000024'), /off_rate_limited/u);
  assert.equal(limited.requests.length, 1);
  const unavailable = client(() => reply({}, 503));
  await assert.rejects(unavailable.api.lookup('0000000000017'), /off_unavailable/u);
  assert.equal(unavailable.requests.length, 3);
});

test('accepts HTTP-date backoff and refuses an excessively large numeric Retry-After', async () => {
  const date = new Date(Date.parse(fixture.retrieved_at) + 9000).toUTCString();
  const timed = client((_, __, n) => n === 1 ? reply({}, 429, { 'Retry-After': date })
    : reply({ status: 'success', product: fixture.products[0] }));
  assert.ok(await timed.api.lookup('0000000000017'));
  assert.deepEqual(timed.waits, [9000]);
  const huge = client(() => reply({}, 429, { 'Retry-After': '9'.repeat(320) }));
  await assert.rejects(huge.api.lookup('0000000000017'), /off_rate_limited/u);
  assert.equal(huge.requests.length, 1);
});

test('bounds timeouts and rejects malformed successful response bodies', async () => {
  let calls = 0;
  const api = createOpenFoodFacts({ userAgent, timeoutMs: 2, sleep: async () => {}, fetcher: async (_, { signal }) => {
    calls++;
    await new Promise((_, reject) => {
      const ref = setTimeout(() => reject(Error('unexpected')), 100);
      signal.addEventListener('abort', () => { clearTimeout(ref); reject(signal.reason); }, { once: true });
    });
  } });
  await assert.rejects(api.lookup('0000000000017'), /off_timeout/u);
  assert.equal(calls, 3);
  await assert.rejects(client(() => new Response('{')).api.lookup('0000000000017'), /off_invalid_response/u);
  await assert.rejects(client(() => reply({ status: 'failure', product: fixture.products[0] })).api.lookup('0000000000017'), /off_invalid_response/u);
  await assert.rejects(client(() => reply({ products: {} })).api.search({ country: 'en:kazakhstan' }), /off_invalid_response/u);
});

test('preserves Russian and Kazakh Unicode, CRLF, provenance and unknown warnings through draft conversion', async () => {
  const captured = await fakeCaptures();
  const { batch, summary } = prepareBatch(captureBundle('synthetic_demo', captured), plan);
  assert.equal(summary.prepared, 2);
  assert.equal(summary.inventory.totals.validationFailures, 0);
  assert.equal(summary.inventory.totals.pilotEligibleFamilies, 0);
  for (const [i, entry] of batch.entries.entries()) {
    assert.equal(entry.record.input.ingredientsTextOriginal, fixture.products[i].ingredients_text);
    assert.equal(entry.record.input.reviewed_language, 'und');
    assert.equal(entry.record.quality.warnings, 'unknown');
    assert.equal(entry.record.split, null);
    assert.deepEqual(entry.record.ground_truth.assessments, []);
    assert.deepEqual(entry.record.annotation.passes, []);
    assert.equal(entry.capture_hash, digest(entry.capture));
    assert.equal(entry.source.captured_on, '2026-01-01');
    assert.equal(entry.source.source_revision, String(fixture.products[i].rev));
    assert.equal(entry.source.rights.status, 'pending');
  }
  assert.deepEqual(summary.distributions.language, { ru: 1, kk: 1 });
  assert.doesNotMatch(JSON.stringify(summary), /Fictional cereal|Құрамы|0000000000017|capture-/u);
});

test('distinguishes malformed, incomplete and manually approved source captures', () => {
  const raw = { kind: 'manufacturer', locator: 'fictional', url: 'https://example.invalid/fictional',
    retrieved_at: '2026-01-01', original_text: '  Fictional crunch  ', language: 'mul',
    ingredient_coverage: 'complete', warning_coverage: 'complete', source_conflict: true,
    machine_translation: 'Kept as metadata', rights: { status: 'restricted', basis: 'Fictional source' } };
  const row = inspectCapture(manualCapture(raw));
  assert.equal(row.state, 'manual_review');
  assert.ok(row.diagnostics.includes('conflicting_source_representations'));
  assert.equal(row.metadata.original, raw.original_text);
  for (const [patch, reason] of [[{ original_text: '' }, 'missing_ingredient_text'], [{ rights: null }, 'missing_rights_information'],
    [{ barcode: '0000000000018' }, 'invalid_barcode_metadata'], [{ url: null }, 'missing_source_provenance'],
    [{ origin: 'machine_translation' }, 'generated_translation_as_original']]) {
    assert.ok(inspectCapture(manualCapture({ ...raw, ...patch })).diagnostics.includes(reason));
  }
  assert.throws(() => manualCapture({ kind: 'unknown' }), /unsupported_source_type/u);
});

test('never substitutes localized or explicitly translated text for the original disclosure', async () => {
  const [first] = await fakeCaptures();
  first.raw.ingredients_text_ru = first.raw.ingredients_text;
  delete first.raw.ingredients_text;
  assert.ok(inspectCapture(first).diagnostics.includes('missing_ingredient_text'));
  const candidate = manualCapture({ kind: 'physical_label', origin: 'source_translation', original_text: 'Translated synthetic text' });
  assert.ok(inspectCapture(candidate).diagnostics.includes('unverified_original_origin'));
  const reordered = Object.fromEntries(Object.entries(first).reverse());
  assert.equal(digest(first), digest(reordered));
  assert.notEqual(digest(first), digest({ ...first, locator: 'different-capture' }));
});

test('flags duplicate barcode and normalized cross-source text, possible variants and known exposure', async () => {
  const [first, second] = await fakeCaptures();
  const cross = manualCapture({ kind: 'physical_label', locator: 'test-package', retrieved_at: '2026-01-01',
    original_text: first.raw.ingredients_text.toUpperCase(), language: 'ru', barcode: first.raw.code,
    name: first.raw.product_name + ' 30 g', brand: first.raw.brands, rights: { status: 'pending', basis: 'Synthetic' } });
  const rows = screenCaptures([first, second, cross], [{ barcodes: [first.raw.code], product_ids: [], source_ids: [],
    group_ids: [], ingredients_texts: [], ingredient_arrays: [] }]);
  assert.deepEqual(rows[0].duplicateReasons, ['barcode', 'label']);
  assert.equal(rows[2].relatedVariant, true);
  assert.equal(rows[2].exposure, true);
  assert.equal(rows[1].exposure, false);
  assert.throws(() => prepareBatch(captureBundle('synthetic_demo', [first]), { dataset_version: '0.0.0',
    decisions: [{ ...plan.decisions[0], family_id: null }] }), /invalid_collection_decision/u);
});

test('rechecks the batch against prohibited partitions, altered text, and fabricated reviews', async () => {
  const { batch } = prepareBatch(captureBundle('synthetic_demo', await fakeCaptures()), plan);
  for (const alter of [
    value => { value.entries[1].partition = 'test'; },
    value => { value.entries[1].record.split = 'validation'; },
    value => { value.entries[0].record.annotation.status = 'reviewed'; },
    value => { value.entries[0].record.input.ingredientsTextOriginal = 'Changed'; },
    value => { value.entries[0].capture_hash = 'fabricated'; },
  ]) {
    const invalid = structuredClone(batch);
    alter(invalid);
    assert.throws(() => checkBatch(invalid, []), /invalid_batch_entry/u);
  }
});
