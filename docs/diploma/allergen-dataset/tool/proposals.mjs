import { digest } from '../collection/candidates.mjs';
import { supportsNegative } from '../scripts/assessment-policy.mjs';
import { assistanceProvenance, assistedRecordKey } from '../scripts/assistance-markers.mjs';
import { evidenceFromSelection, fields, setAssessment, textareaView } from './model.mjs';

const id = /^[a-z0-9][a-z0-9._:-]{0,127}$/u;
const barcode = /^(?:\d{8}|\d{12,14})$/u;
const hash = /^[0-9a-f]{64}$/u;
const envelopeKeys = ['schema_version', 'classification', 'authorization', 'partition', 'record_id', 'source_id',
  'disclosure_hash', 'origin', 'method', 'method_version', 'proposals'];
const proposalKeys = ['id', 'category_id', 'statement', 'assessment', 'evidence', 'notes'];
const spanKeys = ['field', 'index', 'start', 'end', 'role', 'quote'];
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const fail = (message, status = 400, code) => { throw Object.assign(new Error(message), { status, code }); };
const identifier = value => typeof value === 'string' && id.test(value);
const items = values => [...new Set(values.filter(Boolean))];

export function proposalContext(record, sources) {
  const source = record.provenance.primary_source_id;
  const linked = fields.filter(field => record.provenance.representation_source_ids[field] === source &&
    (field === 'ingredients' ? record.input[field].some(text => text.trim()) : record.input[field]?.trim()));
  const capture = sources.find(row => row.source.source_id === source);
  if (!capture || !['source_provided', 'transcription', 'label'].includes(capture.source.origin) ||
      !identifier(record.group_id) || linked.length !== 1 || capture.source.representation !== linked[0]) return null;
  const sourceLinks = items([source, ...Object.values(record.provenance.representation_source_ids)]);
  return {
    record_id: record.sample_id, source_id: source,
    disclosure_hash: digest({
      representations: Object.fromEntries(fields.map(field => [field, record.input[field]])),
      provenance: record.provenance, group: record.group_id, product: record.product,
      originalLanguage: record.input.ingredientsTextOriginalLanguage,
      captures: sourceLinks.sort().map(id => sources.find(row => row.source.source_id === id) ?? null),
    }),
  };
}

export function requireProposalIdentity(bundle, context) {
  if (!context || Object.keys(context).some(key => bundle[key] !== context[key])) {
    fail('Proposal identity or disclosure hash is stale. Obtain a fresh bundle for this saved capture.', 409, 'stale_proposals');
  }
}

export function checkProposal(proposal, record, source, definitions) {
  if (!exactKeys(proposal, proposalKeys) || !identifier(proposal.id) ||
      !definitions.category.enum.includes(proposal.category_id) || !definitions.statement.enum.includes(proposal.statement) ||
      !definitions.assessment.enum.includes(proposal.assessment) || typeof proposal.notes !== 'string' ||
      proposal.notes.length > 2000 || !proposal.notes.isWellFormed() ||
      !Array.isArray(proposal.evidence) || proposal.evidence.length > 12) fail('Invalid proposal fields.');
  const seen = new Set();
  const first = proposal.evidence[0]?.field;
  for (const span of proposal.evidence) {
    if (!exactKeys(span, span?.field === 'ingredients' ? spanKeys : spanKeys.filter(key => key !== 'index')) ||
        span.field !== first || !fields.includes(span.field) ||
        record.provenance.representation_source_ids[span.field] !== source ||
        (span.field === 'ingredients' && (!Number.isSafeInteger(span.index) || span.index < 0)) ||
        !Number.isSafeInteger(span.start) || !Number.isSafeInteger(span.end)) fail('Invalid proposal evidence.');
    const raw = span.field === 'ingredients' ? record.input.ingredients[span.index] : record.input[span.field];
    if (typeof raw !== 'string' || raw.slice(span.start, span.end) !== span.quote) fail('Invalid proposal evidence.');
    const { offsets } = textareaView(raw);
    try {
      evidenceFromSelection(record.input, span.field, span.index, offsets.indexOf(span.start), offsets.indexOf(span.end), span.role);
    } catch {
      fail('Invalid proposal evidence.');
    }
    const key = JSON.stringify([span.field, span.index, span.start, span.end, span.role]);
    if (seen.has(key)) fail('Duplicate proposal evidence.');
    seen.add(key);
  }
  if (proposal.assessment === 'present' && (!proposal.evidence.some(span => span.role === 'mention') ||
      (proposal.statement === 'precautionary' && !proposal.evidence.some(span => span.role === 'qualifier')))) {
    fail('Positive proposals require a mention and precautionary positives also require a qualifier.');
  }
}

export function checkBundle(bundle, classification, context, record, definitions) {
  if (!exactKeys(bundle, envelopeKeys) || bundle.schema_version !== 'tazascan-development-proposals-v1' ||
      bundle.classification !== classification || bundle.authorization !== 'owner_confirmed_development_only' ||
      bundle.partition !== 'development' || bundle.origin !== (classification === 'synthetic_demo' ? 'synthetic_fixture' : 'ai_assistant') ||
      !identifier(bundle.record_id) || !identifier(bundle.source_id) || typeof bundle.disclosure_hash !== 'string' ||
      !hash.test(bundle.disclosure_hash) || !identifier(bundle.method) || !identifier(bundle.method_version) ||
      !Array.isArray(bundle.proposals) || !bundle.proposals.length || bundle.proposals.length > 30) {
    fail('Expected a versioned, authorized development-only proposal bundle.');
  }
  requireProposalIdentity(bundle, context);
  for (const proposal of bundle.proposals) checkProposal(proposal, record, context.source_id, definitions);
  if (new Set(bundle.proposals.map(proposal => proposal.id)).size !== bundle.proposals.length) fail('Duplicate proposal IDs.');
}

export function applyProposal(record, proposal) {
  const { category_id, statement, assessment, evidence } = proposal;
  if ((record.quality.status === 'insufficient_data' && assessment !== 'not_assessable') ||
      (assessment === 'absent_in_text' && !supportsNegative(record.quality, statement))) {
    fail('The saved source quality cannot support this assessment.');
  }
  const existing = record.ground_truth.assessments.find(cell => cell.category_id === category_id && cell.statement === statement);
  if (existing && existing.status !== assessment) fail('Resolve the existing human assessment in the matrix before accepting this proposal.');
  setAssessment(record, category_id, statement, assessment);
  if (assessment === 'present') record.ground_truth.findings.push({ category_id, statement, scope: 'accepted', evidence });
  else if (assessment === 'uncertain' && evidence.length) record.ground_truth.uncertainties.push({
    category_id, reason: `Uncertain ${statement} statement after human review of a development proposal.`, evidence,
  });
}

export function exposureEvent(entry, bundle, ordinal) {
  const { sample_id } = entry.draft;
  return retainExposureIdentities([{
    exposure_id: `assistance-${digest([sample_id, ordinal])}`, status: 'verified', kind: 'product',
    description: 'Development annotation proposals viewed locally. Human review does not remove this exposure.',
    provenance: [assistanceProvenance, assistedRecordKey(sample_id), `origin:${bundle.origin}`,
      `method:${bundle.method}`, `version:${bundle.method_version}`, `disclosure-sha256:${bundle.disclosure_hash}`,
      `bundle-sha256:${digest(bundle)}`,
      `viewed-at:${new Date().toISOString()}`],
    barcodes: [], product_ids: [], source_ids: [], group_ids: [], ingredients_texts: [], ingredient_arrays: [], notes: null,
  }], entry.draft)[0];
}

export function retainExposureIdentities(events, record) {
  const { group_id, provenance, product } = record;
  return events.map(event => ({
    ...event,
    group_ids: items([...event.group_ids, group_id].filter(identifier)),
    source_ids: items([...event.source_ids, provenance.primary_source_id,
      ...Object.values(provenance.representation_source_ids)].filter(identifier)),
    barcodes: items([...event.barcodes, product.barcode].filter(value => typeof value === 'string' && barcode.test(value))),
    product_ids: items([...event.product_ids, product.id].filter(identifier)),
  }));
}

export function assistanceExposure(rows) {
  return rows.flatMap(row => row.assistance?.exposures ?? []);
}
