export const fields = ['ingredientsTextOriginal', 'ingredientsTextRu', 'ingredients'];
export const eventTypes = ['findings', 'absence_claims', 'uncertainties'];

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const perField = () => Object.fromEntries(fields.map(field => [field, null]));

export function emptyTruth() {
  return {
    default_assessment: 'not_assessable', assessments: [],
    findings: [], absence_claims: [], uncertainties: [],
  };
}

export function newRecord(sampleId, mode, datasetVersion) {
  return {
    schema_version: '1.0.0', dataset_version: datasetVersion,
    annotation_guideline_version: '1.0.0', taxonomy_version: 'eaeu-allergens-v1',
    record_kind: mode === 'demo' ? 'illustrative' : 'research', sample_id: sampleId,
    group_id: '', split: null, stratum: 'core', product: { id: null, barcode: null },
    provenance: { primary_source_id: '', representation_source_ids: perField() },
    input: {
      ingredientsTextOriginal: null, ingredientsTextOriginalLanguage: null,
      ingredientsTextRu: null, ingredients: [], reviewed_language: 'und',
      representation_languages: perField(),
    },
    quality: {
      status: 'insufficient_data', ingredients: 'unknown', warnings: 'unknown',
      source_conflict: 'unverified', notes: [],
    },
    ground_truth: emptyTruth(),
    annotation: { status: mode === 'demo' ? 'example_only' : 'draft', passes: [], adjudication: null, notes: [] },
  };
}

export function setAssessment(record, category, statement, status) {
  const assessments = record.ground_truth.assessments;
  const index = assessments.findIndex(cell => cell.category_id === category && cell.statement === statement);
  if (index !== -1) assessments.splice(index, 1);
  if (status) assessments.push({ category_id: category, statement, status });
}

// A textarea shows CRLF and CR as LF. Map each visible boundary to the raw UTF-16 boundary.
export function textareaView(raw) {
  const offsets = [0];
  let value = '';
  for (let index = 0; index < raw.length; index++) {
    if (raw[index] === '\r') {
      value += '\n';
      if (raw[index + 1] === '\n') index++;
    } else {
      value += raw[index];
    }
    offsets.push(index + 1);
  }
  return { value, offsets };
}

export function replaceSelection(raw, start, end, replacement) {
  const { offsets } = textareaView(raw);
  return raw.slice(0, offsets[start]) + replacement + raw.slice(offsets[end]);
}

export function applyTextareaEdit(raw, value, edit) {
  const previous = textareaView(raw).value;
  if (edit && previous !== value) {
    let { start, end } = edit;
    const removed = previous.length - value.length;
    if (start === end && removed > 0) {
      if (edit.type.endsWith('Backward')) start = Math.max(0, start - removed);
      if (edit.type.endsWith('Forward')) end = Math.min(previous.length, end + removed);
    }
    const suffixLength = previous.length - end;
    if (value.length >= start + suffixLength && value.startsWith(previous.slice(0, start)) &&
        value.endsWith(previous.slice(end))) {
      return replaceSelection(raw, start, end, value.slice(start, value.length - suffixLength));
    }
  }
  let start = 0;
  while (start < previous.length && previous[start] === value[start]) start++;
  let oldEnd = previous.length;
  let newEnd = value.length;
  while (oldEnd > start && newEnd > start && previous[oldEnd - 1] === value[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  return replaceSelection(raw, start, oldEnd, value.slice(start, newEnd));
}

export function evidenceFromSelection(input, field, index, start, end, role) {
  if (!fields.includes(field) || !['mention', 'qualifier', 'context'].includes(role)) {
    throw new Error('Select a representation and evidence role.');
  }
  const raw = field === 'ingredients' ? input.ingredients[index] : input[field];
  if (typeof raw !== 'string' || !raw.isWellFormed()) throw new Error('Select available, valid source text.');
  const { offsets } = textareaView(raw);
  const from = offsets[start];
  const to = offsets[end];
  if (from === undefined || to === undefined || from >= to || !raw.slice(from, to).trim()) {
    throw new Error('Select a nonempty substring in the original representation.');
  }
  const segments = segmenter.segment(raw);
  if (segments.containing(from)?.index !== from || (to !== raw.length && segments.containing(to)?.index !== to)) {
    throw new Error('Select whole characters, including any combining marks.');
  }
  return {
    field, ...(field === 'ingredients' ? { index } : {}), start: from, end: to, role,
    quote: raw.slice(from, to),
  };
}

export function invalidateEvidence(record, field, index) {
  let removed = 0;
  for (const type of eventTypes) {
    for (const event of record.ground_truth[type]) {
      const before = event.evidence.length;
      event.evidence = event.evidence.filter(span => span.field !== field ||
        (index !== undefined && span.index !== index));
      removed += before - event.evidence.length;
    }
  }
  return removed;
}
