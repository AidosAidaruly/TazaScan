import { isDeepStrictEqual } from 'node:util';
import { checkBatch } from '../collection/batch.mjs';
import { digest, identities } from '../collection/candidates.mjs';

export function planImport(batch, { classification, datasetVersion, rows, registered }) {
  const issues = {};
  const note = code => { issues[code] = (issues[code] ?? 0) + 1; };
  const summary = { ready: false, additions: 0, newSources: 0, alreadyImported: 0, issues };
  let inventory;
  try {
    if (batch?.classification !== classification || batch.dataset_version !== datasetVersion) {
      note('batch_classification_or_version_mismatch');
      return { summary };
    }
    inventory = checkBatch(batch, registered);
  } catch {
    note('batch_validation_or_exposure_failed');
    return { summary };
  }
  if (inventory.totals.validationFailures) {
    summary.issues = inventory.validationCodes;
    return { summary };
  }

  const existingSources = new Map(rows.filter(row => row.type === 'source').map(row => [row.source.source_id, row]));
  const existingRecords = new Map(rows.filter(row => row.type === 'record').map(row => [row.id, row]));
  const exposedFamilies = new Set([
    ...[...existingRecords.values()].filter(row => row.collectionExposure === 'development_exposed').map(row => row.draft.group_id),
    ...batch.entries.filter(entry => entry.decision.exposure_status === 'development_exposed').map(entry => entry.record.group_id),
  ]);
  const seen = new Set();
  const addKeys = (record, data) => {
    const product = record.product, input = record.input;
    const links = [...new Set([record.provenance.primary_source_id,
      ...Object.values(record.provenance.representation_source_ids)].filter(Boolean))];
    const keys = identities({ barcode: product.barcode, productId: product.id,
      original: input.ingredientsTextOriginal, alternate: input.ingredientsTextRu, ingredients: input.ingredients, sourceIds: links });
    for (const id of links) {
      const source = data.get(id)?.source;
      if (source) keys.push(...identities({ barcode: source.barcode, kind: source.kind, locator: source.locator, sourceUrl: source.url }));
    }
    return keys;
  };
  for (const row of existingRecords.values()) for (const key of addKeys(row.draft, existingSources)) seen.add(key);
  const additions = [];
  for (const entry of batch.entries) {
    const { record, source } = entry;
    const id = record.sample_id;
    if (entry.decision.exposure_status === 'screened_no_known_exposure' && exposedFamilies.has(record.group_id)) {
      note('exposure_declaration_conflict');
      continue;
    }
    // Capture identity and reviewed collection decisions are saved with the local draft, never written into the public schema.
    const stamp = digest({ capture: entry.capture_hash, record, name: entry.name, source });
    const notes = JSON.stringify({ capture_hash: entry.capture_hash, capture: entry.capture, collection_decision: entry.decision });
    const savedSource = existingSources.get(source.source_id);
    if (savedSource && (!isDeepStrictEqual(savedSource.source, source) || savedSource.notes !== notes)) {
      note('source_capture_conflict');
      continue;
    }
    const savedRecord = existingRecords.get(id);
    if (savedRecord) {
      if (savedRecord.collectionImport === stamp && savedSource) summary.alreadyImported++;
      else note(savedRecord.history.length ? 'signed_record_conflict' : 'record_id_conflict');
      continue;
    }
    const sourceRow = { type: 'source', source, notes };
    const row = { type: 'record', id, name: entry.name, draft: record, history: [], blind: null, completed: null,
      collectionImport: stamp, collectionExposure: entry.decision.exposure_status };
    const data = new Map([[source.source_id, sourceRow]]);
    const keys = addKeys(record, data);
    const matches = new Set(keys.filter(key => seen.has(key)).map(key => key.split(':')[0]));
    if (matches.size) { for (const match of matches) note(`duplicate_${match}`); continue; }
    for (const key of keys) seen.add(key);
    if (!savedSource) {
      additions.push(sourceRow);
      summary.newSources++;
    }
    additions.push(row);
    summary.additions++;
  }
  summary.ready = Object.keys(issues).length === 0;
  return { summary, additions, batchDigest: summary.ready ? digest(batch) : null };
}
