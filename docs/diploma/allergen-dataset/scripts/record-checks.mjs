const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const statements = ['direct', 'precautionary', 'ambiguous'];
export const fields = ['ingredientsTextOriginal', 'ingredientsTextRu', 'ingredients'];

const cellKey = ({ category_id, statement }) => `${category_id}/${statement}`;
const locationKey = ({ field, index, start, end }) => JSON.stringify([field, index, start, end]);
const completenessFor = (quality, statement) => {
  if (statement === 'direct') return quality.ingredients === 'complete';
  if (statement === 'precautionary') return quality.warnings === 'complete';
  return quality.ingredients === 'complete' && quality.warnings === 'complete';
};

export function checkRecord(record, categories, issue) {
  const { input, quality, ground_truth: truth, annotation } = record;
  const originals = [
    input.ingredientsTextOriginal,
    input.ingredientsTextRu,
    ...input.ingredients,
  ].filter(value => value !== null);
  if (originals.some(text => !text.isWellFormed())) issue('invalid_unicode', '/input');
  if (quality.status !== 'insufficient_data' && !originals.some(text => /\p{L}/u.test(text))) {
    issue('missing_assessable_text', '/input');
  }
  if (quality.status === 'assessable' &&
      (quality.ingredients !== 'complete' || quality.warnings !== 'complete' ||
        quality.source_conflict !== 'none')) {
    issue('inconsistent_quality', '/quality');
  }

  const cells = new Map();
  for (const [index, assessment] of truth.assessments.entries()) {
    const key = cellKey(assessment);
    if (cells.has(key)) issue('duplicate_assessment', `/ground_truth/assessments/${index}`);
    cells.set(key, assessment.status);
  }
  if (truth.default_assessment === 'absent_in_text' && quality.status !== 'assessable') {
    issue('unsafe_negative_default', '/ground_truth/default_assessment');
  }

  const positives = new Set();
  const eventMentions = new Set();
  for (const [index, finding] of truth.findings.entries()) {
    const at = `/ground_truth/findings/${index}`;
    const key = cellKey(finding);
    const mentions = finding.evidence.filter(span => span.role === 'mention');
    if (!mentions.length) issue('missing_mention', at);
    if (finding.statement === 'precautionary' && !finding.evidence.some(span => span.role === 'qualifier')) {
      issue('missing_qualifier', at);
    }
    if (finding.scope === 'accepted') positives.add(key);
    for (const mention of mentions) {
      const eventKey = JSON.stringify([key, locationKey(mention)]);
      if (eventMentions.has(eventKey)) issue('duplicate_mention_event', at);
      eventMentions.add(eventKey);
    }
    checkEvidence(input, finding.evidence, `${at}/evidence`, issue);
  }
  for (const category of categories) {
    for (const statement of statements) {
      const key = `${category}/${statement}`;
      const status = cells.get(key) ?? truth.default_assessment;
      const at = `/ground_truth/assessments (${key})`;
      if ((status === 'present') !== positives.has(key)) issue('contradictory_assessment', at);
      if (cells.has(key) && status === 'absent_in_text' &&
          (!completenessFor(quality, statement) || quality.source_conflict !== 'none')) {
        issue('unsupported_negative', at);
      }
    }
  }
  if (quality.status === 'insufficient_data' &&
      (truth.findings.length || truth.absence_claims.length || truth.default_assessment !== 'not_assessable' ||
       [...cells.values()].some(status => status !== 'not_assessable') ||
       (quality.ingredients === 'complete' && quality.warnings === 'complete'))) {
    issue('inconsistent_insufficient_data', '/ground_truth');
  }
  for (const [index, claim] of truth.absence_claims.entries()) {
    const at = `/ground_truth/absence_claims/${index}/evidence`;
    if (!['mention', 'qualifier'].every(role => claim.evidence.some(span => span.role === role))) {
      issue('missing_claim_evidence', at);
    }
    checkEvidence(input, claim.evidence, at, issue);
  }
  for (const [index, entry] of truth.uncertainties.entries()) {
    checkEvidence(input, entry.evidence, `/ground_truth/uncertainties/${index}/evidence`, issue);
  }
  checkAnnotation(annotation, issue);
}

function checkEvidence(input, spans, location, issue) {
  const seen = new Set();
  for (const [position, span] of spans.entries()) {
    const at = `${location}/${position}`;
    if (span.field !== spans[0].field) issue('mixed_evidence_representations', at);
    if ((span.field === 'ingredients') !== Object.hasOwn(span, 'index')) {
      issue('invalid_array_index', at);
      continue;
    }
    const text = span.field === 'ingredients' ? input.ingredients[span.index] : input[span.field];
    if (typeof text !== 'string' || !text.trim()) {
      issue(span.field === 'ingredients' ? 'invalid_array_index' : 'missing_evidence_source', at);
      continue;
    }
    const { start, end, quote, role } = span;
    if (end <= start || end > text.length || !isGraphemeSpan(text, start, end)) {
      issue('invalid_utf16_span', at);
      continue;
    }
    if (text.slice(start, end) !== quote) issue('quotation_mismatch', at);
    const key = JSON.stringify([locationKey(span), role]);
    if (seen.has(key)) issue('duplicate_evidence', at);
    seen.add(key);
  }
}

function isGraphemeSpan(text, start, end) {
  const segments = segmenter.segment(text);
  return segments.containing(start)?.index === start &&
    (end === text.length || segments.containing(end)?.index === end);
}

function checkAnnotation(annotation, issue) {
  const { status, passes, adjudication } = annotation;
  if ((status === 'adjudicated') !== (adjudication !== null)) {
    issue('inconsistent_adjudication', '/annotation/adjudication');
  }
  if (status === 'draft' || status === 'example_only') return;
  const first = passes.filter(pass => pass.kind === 'first');
  const followups = passes.filter(pass => pass.kind !== 'first');
  if (first.length !== 1 || (status !== 'annotated' && followups.length === 0)) {
    issue('missing_review_pass', '/annotation/passes');
    return;
  }
  for (const pass of followups) {
    const sameReviewer = pass.reviewer_id === first[0].reviewer_id;
    if ((pass.kind === 'second') !== sameReviewer || pass.date < first[0].date) {
      issue('invalid_review_pass', '/annotation/passes');
    }
  }
  if (adjudication && passes.some(pass => pass.date > adjudication.date)) {
    issue('invalid_adjudication_date', '/annotation/adjudication');
  }
}
