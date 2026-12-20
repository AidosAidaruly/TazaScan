export function supportsNegative(quality, statement) {
  if (quality.source_conflict !== 'none') return false;
  if (statement === 'direct') return quality.ingredients === 'complete';
  if (statement === 'precautionary') return quality.warnings === 'complete';
  return quality.ingredients === 'complete' && quality.warnings === 'complete';
}

export function assessmentCount(record) {
  return new Set(record.ground_truth.assessments.map(cell => `${cell.category_id}/${cell.statement}`)).size;
}
