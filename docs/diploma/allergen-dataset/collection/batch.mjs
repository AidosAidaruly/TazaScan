import { isDeepStrictEqual } from 'node:util';
import { buildInventory } from '../scripts/inventory.mjs';
import { validateDataset } from '../scripts/validate.mjs';
import { newRecord } from '../tool/model.mjs';
import { collectionSummary, digest, inspectCapture, object, present, screenCaptures } from './candidates.mjs';

export const batchSchema = 'tazascan-collection-batch-v1';
export const captureSchema = 'tazascan-collection-captures-v1';
export const authorized = 'owner_confirmed_development_only';
export const capturedClasses = ['development_only', 'synthetic_demo'];
const familyPattern = /^[a-z0-9][a-z0-9._:-]{0,127}$/u;
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;
const exposureStatuses = ['screened_no_known_exposure', 'development_exposed'];
const captureFields = ['kind', 'locator', 'url', 'request_url', 'retrieved_at', 'rights', 'raw'];
const exactKeys = (value, keys) => object(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const listed = (values, origin) => values.map(value => ({ value, origin }));

export function captureBundle(classification, captures) {
  const bundle = { schema_version: captureSchema, classification, partition: 'development', authorization: authorized, captures };
  assertCaptureBundle(bundle);
  return bundle;
}

export function assertCaptureBundle(bundle) {
  if (!exactKeys(bundle, ['schema_version', 'classification', 'partition', 'authorization', 'captures']) ||
      bundle.schema_version !== captureSchema || !capturedClasses.includes(bundle.classification) ||
      bundle.partition !== 'development' || bundle.authorization !== authorized || !Array.isArray(bundle.captures) ||
      bundle.captures.length > 100 || bundle.captures.some(row => !exactKeys(row, captureFields) || !object(row.raw) ||
        (Object.hasOwn(row.raw, 'partition') && row.raw.partition !== 'development') ||
        (Object.hasOwn(row.raw, 'split') && ![null, 'development'].includes(row.raw.split)))) {
    throw Error('invalid_capture_bundle');
  }
}

export function assertExposure(exposure) {
  if (!Array.isArray(exposure) || validateDataset({ records: [], sources: [], exposure: listed(exposure, 'exposure'),
    mode: 'working' }).some(issue => issue.code !== 'empty_dataset')) throw Error('invalid_exposure_register');
}

function draft(capture, decision, version) {
  if (!exactKeys(decision, ['index', 'family_id', 'exposure_status', 'confirm_review_flags']) ||
      !Number.isSafeInteger(decision.index) || decision.index < 1 ||
      !familyPattern.test(typeof decision.family_id === 'string' ? decision.family_id : '') ||
      !exposureStatuses.includes(decision.exposure_status) || typeof decision.confirm_review_flags !== 'boolean') {
    throw Error('invalid_collection_decision');
  }
  const row = inspectCapture(capture);
  if (row.state === 'rejected' || (row.state === 'manual_review' && !decision.confirm_review_flags)) throw Error('capture_requires_resolution');
  const hash = digest(capture);
  const suffix = hash.slice(0, 32);
  const sourceId = `capture-${suffix}`;
  const record = newRecord(`collection-${suffix}`, 'research', version);
  const m = row.metadata;
  const { rights, raw, kind } = capture;
  record.group_id = decision.family_id;
  record.product = { id: m.productId, barcode: m.barcode };
  record.provenance.primary_source_id = sourceId;
  record.provenance.representation_source_ids.ingredientsTextOriginal = sourceId;
  record.input.ingredientsTextOriginal = m.original;
  record.input.ingredientsTextOriginalLanguage = m.declared;
  record.input.representation_languages.ingredientsTextOriginal = m.language;
  record.quality = { status: m.ingredientCoverage === 'complete' && m.warningCoverage === 'complete' && m.sourceConflict === 'none'
    ? 'assessable' : 'partial', ingredients: m.ingredientCoverage, warnings: m.warningCoverage, source_conflict: m.sourceConflict,
  notes: row.diagnostics };
  record.annotation.notes = ['Collection draft. No category assessments or evidence have been assigned.',
    `Development exposure: ${decision.exposure_status}.`, `Capture digest: ${hash}.`];
  const source = {
    source_id: sourceId, kind, locator: capture.locator, url: capture.url ?? null,
    barcode: m.barcode, market: m.market, package_variant: present(raw.package_variant) ? raw.package_variant
      : present(raw.quantity) ? raw.quantity : null,
    captured_on: m.capturedOn, source_revision: m.revision, representation: 'ingredientsTextOriginal',
    origin: kind === 'physical_label' ? 'transcription' : 'source_provided', original_language: m.language,
    completeness: { ingredients: m.ingredientCoverage, warnings: m.warningCoverage },
    rights: { status: rights.status, basis: rights.basis, attribution: present(rights.attribution) ? rights.attribution : null },
  };
  return { partition: 'development', decision, capture, capture_hash: hash, name: m.name ?? '', record, source };
}

export function prepareBatch(bundle, plan, registered = []) {
  assertCaptureBundle(bundle);
  assertExposure(registered);
  if (!object(plan) || !versionPattern.test(typeof plan.dataset_version === 'string' ? plan.dataset_version : '') ||
      !Array.isArray(plan.decisions) || (plan.targets !== undefined && (!object(plan.targets) ||
        Object.values(plan.targets).some(group => !object(group) ||
          Object.values(group).some(n => !Number.isSafeInteger(n) || n < 0 || n > 360))))) throw Error('invalid_collection_plan');
  const chosen = new Map();
  for (const decision of plan.decisions) {
    if (!Number.isSafeInteger(decision?.index) || decision.index < 1 || decision.index > bundle.captures.length ||
        chosen.has(decision.index)) throw Error('invalid_collection_decision');
    chosen.set(decision.index, decision);
  }
  const rows = screenCaptures(bundle.captures, registered, new Map([...chosen].map(([i, d]) => [i, d.family_id])));
  const summary = collectionSummary(bundle.captures, rows, plan.targets);
  const entries = [];
  const refused = {};
  for (const [index, decision] of chosen) {
    const row = rows[index - 1];
    const reason = row.state === 'rejected' ? 'rejected_capture' : row.duplicateReasons.length ? 'duplicate_capture' :
      row.exposure && decision.exposure_status !== 'development_exposed' ? 'exposure_declaration_conflict' :
        row.relatedVariant && !decision.confirm_review_flags ? 'confirm_related_variant' :
          row.state === 'manual_review' && !decision.confirm_review_flags ? 'confirm_quality_flags' : null;
    if (reason) { refused[reason] = (refused[reason] ?? 0) + 1; continue; }
    entries.push(draft(bundle.captures[index - 1], decision, plan.dataset_version));
  }
  const batch = { schema_version: batchSchema, partition: 'development', classification: bundle.classification,
    authorization: authorized, dataset_version: plan.dataset_version, entries };
  const inventory = entries.length ? checkBatch(batch, registered) : null;
  return { batch, summary: { ...summary, selected: chosen.size, prepared: entries.length, refused, inventory } };
}

export function checkBatch(batch, registered) {
  if (!exactKeys(batch, ['schema_version', 'partition', 'classification', 'authorization', 'dataset_version', 'entries']) ||
      batch.schema_version !== batchSchema || batch.partition !== 'development' || !capturedClasses.includes(batch.classification) ||
      batch.authorization !== authorized || !versionPattern.test(typeof batch.dataset_version === 'string' ? batch.dataset_version : '') ||
      !Array.isArray(batch.entries) || batch.entries.length < 1 || batch.entries.length > 100) throw Error('invalid_batch');
  const indexes = new Set();
  for (const entry of batch.entries) {
    if (!exactKeys(entry, ['partition', 'decision', 'capture', 'capture_hash', 'name', 'record', 'source']) ||
        entry.partition !== 'development' || entry.record?.split !== null || indexes.has(entry.decision?.index)) throw Error('invalid_batch_entry');
    captureBundle(batch.classification, [entry.capture]);
    if (!isDeepStrictEqual(entry, draft(entry.capture, entry.decision, batch.dataset_version))) throw Error('invalid_batch_entry');
    indexes.add(entry.decision.index);
  }
  const report = buildInventory({ schema_version: 'tazascan-development-inventory-v1', classification: batch.classification,
    authorization: authorized, records: batch.entries.map(entry => ({ partition: 'development',
      exposure_status: entry.decision.exposure_status, ai_assistance: 'none', record: entry.record })),
    sources: batch.entries.map(entry => entry.source), exposure: [] }, registered);
  return report;
}
