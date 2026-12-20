import { createHash } from 'node:crypto';
import { barcodeFormat } from './off.mjs';
import { barcodeKey, labelKeys, exposureKeys } from '../scripts/validate.mjs';

export const sourceKinds = ['open_food_facts', 'manufacturer', 'physical_label', 'other_approved'];
export const completeness = ['complete', 'partial', 'unknown'];
export const languages = ['en', 'ru', 'kk', 'mul', 'und'];
export const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
export const present = value => typeof value === 'string' && value.trim() !== '';
const str = value => present(value) ? value : null;
const date = value => {
  const ms = typeof value === 'string' && /^\d{4}-\d\d-\d\d(?:T.*Z)?$/u.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(ms) && value.slice(0, 10) === new Date(ms).toISOString().slice(0, 10) ? value.slice(0, 10) : null;
};
const normalize = value => value?.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim();
const checkedBarcode = value => barcodeFormat(value) && [...value].reverse().reduce((sum, digit, index) =>
  sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10 === 0;

export function digest(value) {
  const canonical = item => Array.isArray(item) ? item.map(canonical) : object(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, canonical(item[key])])) : item;
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

export function manualCapture(input) {
  if (!object(input) || !['manufacturer', 'physical_label', 'other_approved'].includes(input.kind)) {
    throw Error('unsupported_source_type');
  }
  return { kind: input.kind, locator: input.locator ?? null, url: input.url ?? null, retrieved_at: input.retrieved_at ?? null,
    request_url: null, rights: input.rights ?? null, raw: structuredClone(input) };
}

export function inspectCapture(capture) {
  if (!object(capture?.raw) || !sourceKinds.includes(capture.kind)) {
    return { state: 'rejected', diagnostics: ['unsupported_source_type'] };
  }
  const { raw, kind } = capture;
  const off = kind === 'open_food_facts';
  const hasUrl = typeof capture.url === 'string' && /^https?:\/\/[^\s]+$/u.test(capture.url);
  const declared = str(off ? raw.lang ?? raw.lc : raw.language);
  const lang = declared?.toLowerCase().split('-')[0];
  const langHint = languages.includes(lang) ? lang : 'und';
  const localized = off && ['en', 'ru', 'kk'].includes(lang) ? str(raw[`ingredients_text_${lang}`]) : null;
  const original = str(off ? raw.ingredients_text : raw.original_text);
  const ingredientCoverage = !off && completeness.includes(raw.ingredient_coverage) ? raw.ingredient_coverage : 'unknown';
  const warningCoverage = !off && completeness.includes(raw.warning_coverage) ? raw.warning_coverage : 'unknown';
  const conflict = (original && localized && original !== localized) || raw.source_conflict === true ||
    (off && present(raw.lang) && present(raw.lc) && raw.lang !== raw.lc) ||
    (!off && present(raw.alternate_original) && raw.alternate_original !== original);
  const barcode = off ? raw.code : raw.barcode;
  const rights = capture.rights;
  const hard = [], review = [];
  if (!original) hard.push('missing_ingredient_text');
  if (barcode !== undefined && barcode !== null && !checkedBarcode(barcode)) hard.push('invalid_barcode_metadata');
  if (!present(capture.locator) || !date(capture.retrieved_at) || (capture.url !== undefined && capture.url !== null && !hasUrl) ||
      (['open_food_facts', 'manufacturer'].includes(kind) && !hasUrl)) hard.push('missing_source_provenance');
  if (!['pending', 'restricted', 'redistributable'].includes(rights?.status) || !present(rights?.basis) ||
      (rights.status === 'redistributable' && !present(rights.attribution))) hard.push('missing_rights_information');
  if (raw.origin === 'machine_translation') hard.push('generated_translation_as_original');
  else if (raw.origin !== undefined && !['label', 'transcription', 'source_provided', 'original'].includes(raw.origin)) {
    hard.push('unverified_original_origin');
  }
  if (ingredientCoverage !== 'complete') review.push('incomplete_disclosure');
  if (warningCoverage !== 'complete') review.push('unknown_or_incomplete_warning_coverage');
  if (langHint === 'und') review.push('uncertain_language');
  if (conflict) review.push('conflicting_source_representations');
  const brand = str(off ? raw.brands : raw.brand);
  const name = str(off ? raw.product_name : raw.name);
  return {
    state: hard.length ? 'rejected' : review.length ? 'manual_review' : 'accepted_draft',
    diagnostics: [...hard, ...review],
    metadata: {
      original, declared, language: langHint, ingredientCoverage, warningCoverage, sourceConflict: conflict ? 'unverified' : 'none',
      barcode: checkedBarcode(barcode) ? barcode : null, productId: str(raw.product_id), name, brand,
      manufacturer: str(raw.manufacturer),
      market: str(raw.market), category: str(off ? raw.categories_tags?.[0] : raw.category),
      revision: str(raw.source_revision) ?? (off && Number.isSafeInteger(raw.rev) ? String(raw.rev) : null),
      capturedOn: date(capture.retrieved_at),
      familyHint: brand && name ? normalize(brand) + '|' + normalize(name).replace(/\s+\d+(?:[.,]\d+)?\s*(?:kg|g|ml|l)$/u, '') : null,
    },
  };
}

export function identities({ barcode, productId, kind, locator, original, alternate, ingredients = [], sourceIds = [], sourceUrl }) {
  return [
    ...(barcodeFormat(barcode) ? [barcodeKey(barcode)] : []), ...(present(productId) ? [`product:${productId}`] : []),
    ...(kind && present(locator) ? [`source-locator:${kind}:${locator}`] : []),
    ...(present(sourceUrl) ? [`source-url:${sourceUrl}`] : []),
    ...sourceIds.filter(present).map(id => `source:${id}`),
    ...[original, alternate].filter(present).map(text => `exact:${digest(text)}`),
    ...labelKeys([original, alternate].filter(present), [ingredients]),
  ];
}

export function screenCaptures(captures, registered, familyByIndex = new Map()) {
  const exposed = new Set(registered.flatMap(exposureKeys));
  const rows = captures.map((capture, i) => {
    const row = inspectCapture(capture);
    const keys = row.metadata ? identities({ ...row.metadata, kind: capture.kind, locator: capture.locator, sourceUrl: capture.url,
      sourceIds: [`capture-${digest(capture).slice(0, 32)}`] }) : [];
    const family = familyByIndex.get(i + 1);
    return { ...row, keys, exposure: keys.some(key => exposed.has(key)) || exposed.has(`group:${family}`), index: i + 1 };
  });
  const shared = new Map(), familyHints = new Map();
  for (const row of rows) {
    for (const key of new Set(row.keys)) shared.set(key, (shared.get(key) ?? 0) + 1);
    const hint = row.metadata?.familyHint;
    if (hint) familyHints.set(hint, (familyHints.get(hint) ?? 0) + 1);
  }
  return rows.map(row => ({ ...row,
    duplicateReasons: [...new Set(row.keys.filter(key => shared.get(key) > 1).map(key => key.split(':')[0]))].sort(),
    relatedVariant: (familyHints.get(row.metadata?.familyHint) ?? 0) > 1,
  }));
}

const count = items => {
  const values = new Map();
  for (const item of items) values.set(item, (values.get(item) ?? 0) + 1);
  return Object.fromEntries(values);
};

export function collectionSummary(captures, rows, targets = {}) {
  const accepted = rows.filter(row => row.state === 'accepted_draft' && !row.duplicateReasons.length && !row.relatedVariant).length;
  const distributions = {
    language: count(rows.map(row => row.metadata?.language ?? 'und')),
    source: count(captures.map(row => sourceKinds.includes(row.kind) ? row.kind : 'unsupported')),
    quality: count(rows.map(row => row.state === 'rejected' ? 'rejected' : row.state === 'manual_review' ||
      row.relatedVariant || row.duplicateReasons.length > 0 ? 'manual_review' : 'accepted_draft')),
    disclosure: count(rows.map(row => row.metadata?.ingredientCoverage ?? 'unknown')),
    warnings: count(rows.map(row => row.metadata?.warningCoverage ?? 'unknown')),
  };
  const distinct = {
    brands: new Set(rows.map(row => normalize(row.metadata?.brand)).filter(Boolean)).size,
    manufacturers: new Set(rows.map(row => normalize(row.metadata?.manufacturer)).filter(Boolean)).size,
    categories: new Set(rows.map(row => normalize(row.metadata?.category)).filter(Boolean)).size,
    familyHints: new Set(rows.map(row => row.metadata?.familyHint).filter(Boolean)).size,
  };
  return { total: rows.length, accepted, manualReview: distributions.quality.manual_review ?? 0,
    rejected: distributions.quality.rejected ?? 0, duplicateCandidates: rows.filter(row => row.duplicateReasons.length).length,
    possibleRelatedVariants: rows.filter(row => row.relatedVariant).length,
    knownExposure: rows.filter(row => row.exposure).length,
    distinct, distributions, diagnostics: count(rows.flatMap(row => [...row.diagnostics, ...row.duplicateReasons.map(reason => `duplicate_${reason}`)])),
    unmetTargets: Object.fromEntries(Object.entries({ ...distributions, distinct }).filter(([key]) => object(targets[key]))
      .map(([key, observed]) => [key, Object.fromEntries(Object.entries(targets[key]).map(([label, minimum]) =>
        [label, Math.max(0, minimum - (Object.hasOwn(observed, label) ? observed[label] : 0))]))])),
  };
}
