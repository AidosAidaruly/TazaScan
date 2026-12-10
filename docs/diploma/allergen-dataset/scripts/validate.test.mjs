import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readJsonl, validateDataset } from './validate.mjs';

const relative = path => fileURLToPath(new URL(path, import.meta.url));
const valid = readJsonl(relative('../fixtures/valid.jsonl'));
const invalid = readJsonl(relative('../fixtures/invalid.jsonl'));
const sources = readJsonl(relative('../fixtures/source-manifest.jsonl'));
const exposure = readJsonl(relative('../sources/exposure-register.jsonl'));
const row = (value, origin) => ({ value, origin });
const check = (records = valid, options = {}) => validateDataset({
  records, sources, exposure, mode: 'illustrative', ...options,
});
const codes = issues => issues.map(issue => issue.code);
function mutate(index, fn) {
  const change = structuredClone(valid[index]);
  fn(change.value);
  return change;
}

function releaseCase(index = 0) {
  // These in-memory objects exercise policy checks. They are never saved as research records.
  const record = mutate(index, value => {
    value.record_kind = 'research';
    value.dataset_version = '1.0.0';
    value.split = 'test';
    value.annotation = {
      status: 'reviewed',
      passes: [
        { reviewer_id: 'ann-01', kind: 'first', date: '2026-12-01' },
        { reviewer_id: 'ann-01', kind: 'second', date: '2026-12-02' },
      ],
      adjudication: null,
      notes: [],
    };
  });
  const referenced = new Set(Object.values(record.value.provenance.representation_source_ids));
  referenced.add(record.value.provenance.primary_source_id);
  const manifest = sources.filter(source => referenced.has(source.value.source_id)).map(source => {
    const copy = structuredClone(source);
    copy.value.kind = 'physical_label';
    copy.value.origin = copy.value.representation === 'no_ingredient_text' ? 'unavailable' : 'transcription';
    copy.value.rights = { status: 'redistributable', basis: 'Test-only permission', attribution: 'Test-only attribution' };
    return copy;
  });
  return { record, manifest };
}

function manufacturerDisclosure({ warnings = 'unknown', sourceConflict = 'none' } = {}) {
  const { record, manifest } = releaseCase();
  record.value.split = null;
  Object.assign(record.value.quality, { status: 'partial', warnings, source_conflict: sourceConflict });
  record.value.ground_truth.default_assessment = 'not_assessable';
  Object.assign(manifest[0].value, {
    kind: 'manufacturer', origin: 'source_provided',
    completeness: { ingredients: 'complete', warnings },
  });
  return { record, manifest };
}

const negative = statement => ({ category_id: 'peanut', statement, status: 'absent_in_text' });

test('all valid illustrative records pass with the checked-in exposure register', () => {
  assert.equal(valid.length, 8);
  assert.deepEqual(check(), []);
});

test('invalid fixture errors include quote, offset, qualifier, states, duplicate ID and group leakage', () => {
  const result = codes(check(invalid));
  for (const code of [
    'quotation_mismatch', 'invalid_utf16_span', 'missing_qualifier', 'contradictory_assessment',
    'duplicate_sample_id', 'group_leakage', 'invalid_array_index', 'unsafe_negative_default',
    'inconsistent_insufficient_data',
  ]) assert.ok(result.includes(code), code);
});

test('malformed JSONL reports a line and a bad record does not throw during semantic validation', () => {
  assert.throws(() => readJsonl(relative('../README.md')), /Invalid JSON at .*README.md:1/u);
  assert.deepEqual(codes(check([row(null, 'null')])), ['schema']);
});

for (const [name, change] of [
  ['required fields', value => { delete value.provenance; }],
  ['schema version', value => { value.schema_version = '9.0.0'; }],
  ['taxonomy version', value => { value.taxonomy_version = 'future'; }],
  ['category scope', value => { value.ground_truth.findings[0].category_id = 'fish'; }],
  ['split enum', value => { value.split = 'holdout'; }],
  ['annotation enum', value => { value.annotation.status = 'finished'; }],
  ['generated translation evidence', value => {
    value.ground_truth.findings[0].evidence[0].field = 'ingredientsTextTranslatedRu';
  }],
  ['empty evidence', value => { value.ground_truth.findings[0].evidence = []; }],
  ['type errors', value => { value.input.ingredients = 'egg'; }],
]) {
  test(`schema rejects invalid ${name}`, () => {
    assert.ok(codes(check([mutate(0, change)])).includes('schema'));
  });
}

test('UTF-16 offsets count an emoji as two code units', () => {
  const { input, ground_truth } = valid[0].value;
  const span = ground_truth.findings[0].evidence[0];
  assert.equal(span.start, input.ingredientsTextOriginal.indexOf(span.quote));
  assert.notEqual(span.start, [...input.ingredientsTextOriginal.slice(0, span.start)].length);
  assert.ok(codes(check([mutate(0, value => {
    value.ground_truth.findings[0].evidence[0].start = 1;
  })])).includes('invalid_utf16_span'));
});

test('a matching slice still fails if it splits a combining grapheme', () => {
  const record = mutate(0, value => {
    value.input.ingredientsTextOriginal = 'e\u0301 and egg';
    Object.assign(value.ground_truth.findings[0].evidence[0], { start: 0, end: 1, quote: 'e' });
  });
  assert.ok(codes(check([record])).includes('invalid_utf16_span'));
});

test('qualifier and mention may span array entries, with original indexes', () => {
  assert.deepEqual(check([valid[7]]), []);
  assert.ok(codes(check([mutate(7, value => {
    delete value.ground_truth.findings[0].evidence[0].index;
  })])).includes('invalid_array_index'));
});

test('evidence across distinct source representations cannot be combined in one finding', () => {
  const record = mutate(6, value => {
    value.ground_truth.findings[0].evidence.push({
      field: 'ingredientsTextRu', role: 'context', start: 0, end: 6, quote: 'Состав',
    });
  });
  assert.ok(codes(check([record])).includes('mixed_evidence_representations'));
});

test('rejects absent evidence fields and out-of-range spans', () => {
  const missing = mutate(0, value => { value.ground_truth.findings[0].evidence[0].field = 'ingredientsTextRu'; });
  const tooLong = mutate(1, value => { value.ground_truth.findings[0].evidence[0].end = 999; });
  const result = codes(check([missing, tooLong]));
  assert.ok(result.includes('missing_evidence_source'));
  assert.ok(result.includes('invalid_utf16_span'));
});

test('a missing warning panel cannot support a precautionary negative', () => {
  const record = mutate(4, value => {
    value.ground_truth.assessments.push({
      category_id: 'peanut', statement: 'precautionary', status: 'absent_in_text',
    });
  });
  assert.ok(codes(check([record])).includes('unsupported_negative'));
});

test('a complete single-source ingredient disclosure supports explicit direct negatives with unknown warnings', () => {
  const { record, manifest } = manufacturerDisclosure();
  record.value.ground_truth.assessments.push(negative('direct'));
  assert.deepEqual(check([record], { sources: manifest, mode: 'working' }), []);
});

test('unknown warnings reject precautionary and ambiguous negatives without rejecting the direct negative', () => {
  const { record, manifest } = manufacturerDisclosure();
  record.value.ground_truth.assessments.push(negative('direct'), negative('precautionary'), negative('ambiguous'));
  assert.deepEqual(check([record], { sources: manifest, mode: 'working' }), ['precautionary', 'ambiguous'].map(statement => ({
    origin: record.origin, code: 'unsupported_negative', at: `/ground_truth/assessments (peanut/${statement})`,
  })));
});

for (const sourceConflict of ['unverified', 'confirmed']) {
  test(`${sourceConflict} source conflict blocks explicit negatives even with complete sections`, () => {
    const { record, manifest } = manufacturerDisclosure({ warnings: 'complete', sourceConflict });
    const statements = ['direct', 'precautionary', 'ambiguous'];
    record.value.ground_truth.assessments.push(...statements.map(negative));
    assert.deepEqual(check([record], { sources: manifest, mode: 'working' }), statements.map(statement => ({
      origin: record.origin, code: 'unsupported_negative', at: `/ground_truth/assessments (peanut/${statement})`,
    })));
  });
}

test('exact evidence supports a positive assessment when ingredients are partial and warnings are unknown', () => {
  const { record, manifest } = manufacturerDisclosure();
  record.value.quality.ingredients = 'partial';
  manifest[0].value.completeness.ingredients = 'partial';
  const options = { sources: manifest, mode: 'working' };
  assert.deepEqual(check([record], options), []);
  record.value.ground_truth.findings = [];
  assert.deepEqual(codes(check([record], options)), ['contradictory_assessment']);
});

test('a present assessment requires an accepted finding', () => {
  const record = mutate(6, value => {
    value.ground_truth.assessments[0].status = 'present';
  });
  assert.ok(codes(check([record])).includes('contradictory_assessment'));
});

test('source fields require matching capture provenance and correct barcodes', () => {
  const record = mutate(0, value => { value.product.barcode = '4600375913798'; });
  const manifest = structuredClone(sources);
  Object.assign(manifest[0].value, { representation: 'ingredients', barcode: '4870144749266' });
  const result = codes(check([record], { sources: manifest }));
  assert.ok(result.includes('source_field_mismatch'));
  assert.ok(result.includes('source_barcode_mismatch'));
  assert.ok(codes(check([record], { sources: [] })).includes('unknown_source'));
});

test('illustrative inputs cannot enter working or release workflows', () => {
  for (const mode of ['working', 'release']) {
    assert.ok(codes(check([valid[0]], { mode })).includes('record_kind_for_mode'));
  }
});

test('release requires reviewed input, split assignment and cleared rights on all sources', () => {
  const { record, manifest } = releaseCase(6);
  const options = { mode: 'release', sources: manifest };
  assert.deepEqual(check([record], options), []);
  manifest[1].value.rights.status = 'restricted';
  record.value.split = null;
  record.value.annotation.status = 'annotated';
  const result = codes(check([record], options));
  for (const code of ['unassigned_release_split', 'unreviewed_release_record', 'restricted_release_source']) {
    assert.ok(result.includes(code), code);
  }
});

test('a release manifest cannot carry unused restricted sources', () => {
  const { record, manifest } = releaseCase();
  const additional = structuredClone(manifest[0]);
  additional.value.source_id = 'unused-private-source';
  additional.value.rights.status = 'pending';
  const result = codes(check([record], { mode: 'release', sources: [...manifest, additional] }));
  assert.ok(result.includes('restricted_release_source'));
});

test('review passes distinguish repeat annotation from independent review', () => {
  const { record, manifest } = releaseCase();
  record.value.annotation.passes[1].kind = 'independent';
  assert.ok(codes(check([record], { mode: 'release', sources: manifest })).includes('invalid_review_pass'));
  record.value.annotation.passes[1].reviewer_id = 'rev-02';
  assert.deepEqual(check([record], { mode: 'release', sources: manifest }), []);
});

test('GTIN aliases and normalized alternate text cannot cross family groups', () => {
  const left = mutate(0, value => { value.product.barcode = '4600375913798'; });
  const right = mutate(6, value => {
    value.product.barcode = '04600375913798';
    value.input.ingredientsTextRu = left.value.input.ingredientsTextOriginal.toUpperCase().replace(' ', '\u00a0');
  });
  const result = check([left, right]).filter(issue => issue.code === 'identity_group_conflict');
  assert.equal(result.length, 2);
});

test('known exposure applies to the entire family, in either input order', () => {
  const left = mutate(0, value => {
    value.product.barcode = '4600375913798';
    value.split = 'test';
  });
  const right = mutate(4, value => {
    value.group_id = left.value.group_id;
    value.split = 'test';
  });
  for (const pair of [[left, right], [right, left]]) {
    assert.equal(codes(check(pair)).filter(code => code === 'exposed_test_group').length, 2);
  }
});

test('exact normalized fixture text and candidate product exposure block holdout use', () => {
  const fixture = mutate(3, value => {
    value.input.ingredientsTextOriginal = '  SUGAR, COCOA, WATER. ';
    value.ground_truth.absence_claims = [];
    value.split = 'test';
  });
  const candidate = mutate(5, value => {
    value.product.barcode = '3760049798609';
    value.split = 'test';
  });
  assert.equal(codes(check([fixture, candidate])).filter(code => code === 'exposed_test_group').length, 2);
});

test('exposure sources can be supplemented with private source IDs', () => {
  const record = mutate(3, value => { value.split = 'test'; });
  const extra = structuredClone(exposure[0]);
  Object.assign(extra.value, {
    exposure_id: 'private-example',
    barcodes: [],
    product_ids: [],
    source_ids: [record.value.provenance.primary_source_id],
  });
  assert.ok(codes(check([record], { exposure: [...exposure, extra] })).includes('exposed_test_group'));
});

test('private AI-assisted exposure excludes the linked source and its family from test release', () => {
  const [assisted, relative, unrelated] = [0, 4, 5].map(releaseCase);
  relative.record.value.group_id = assisted.record.value.group_id;
  const records = [assisted, relative, unrelated].map(entry => entry.record);
  const options = { mode: 'release', sources: [assisted, relative, unrelated].flatMap(entry => entry.manifest) };
  assert.deepEqual(check(records, options), []);
  const extra = row({
    exposure_id: 'synthetic-ai-assisted-training', status: 'verified', kind: 'product',
    description: 'Synthetic AI-assisted training exposure', provenance: ['Fixture-only training session'],
    barcodes: [], product_ids: [], ingredients_texts: [], ingredient_arrays: [], notes: null,
    source_ids: [assisted.record.value.provenance.primary_source_id], group_ids: [],
  }, 'private exposure example');
  const result = check(records, { ...options, exposure: [...exposure, extra] });
  assert.deepEqual(result, [assisted, relative].map(entry => ({
    origin: entry.record.origin, code: 'exposed_test_group', at: '/split',
  })));
});

test('the repository registers all six live products and does not claim family IDs', () => {
  const live = exposure.map(entry => entry.value).filter(entry => entry.exposure_id.startsWith('live-'));
  assert.deepEqual(live.flatMap(entry => entry.barcodes).sort(), [
    '3760049790214', '4600375913798', '4670001494397', '4870112006902', '4870144749266', '7622210750495',
  ]);
  assert.ok(live.every(entry => entry.status === 'verified' && entry.group_ids.length === 0));
});
