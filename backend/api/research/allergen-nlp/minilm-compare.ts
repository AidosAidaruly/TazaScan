import type { CaseResult } from './benchmark';
import type { Finding, Fixture } from './contracts';

type Row = Pick<CaseResult, 'id' | 'findings'>;
function key(finding: Pick<Finding, 'category' | 'statement'>) {
  return `${finding.category}:${finding.statement}`;
}

export function compareMiniBenchmark(fixtures: readonly Fixture[], proposed: readonly Row[], baseline: readonly Row[]) {
  if (fixtures.length !== proposed.length || fixtures.length !== baseline.length) throw new Error('Comparison fixture count differs');
  const novelTrue: { id: string; finding: Finding }[] = [];
  const novelFalse: { id: string; finding: Finding }[] = [];
  let sharedTrue = 0, missedBaselineTrue = 0, missedTrue = 0, tp = 0, fp = 0, fn = 0;
  for (const [i, fixture] of fixtures.entries()) {
    if (proposed[i]?.id !== fixture.id || baseline[i]?.id !== fixture.id) throw new Error('Comparison fixture order differs');
    const mask = new Set(fixture.assessable.filter(v => v.statement !== 'ambiguous').map(key));
    const filter = (findings: readonly Finding[]) => new Map(findings.filter(v => mask.has(key(v))).map(v => [key(v), v]));
    const expected = filter(fixture.expected);
    const next = filter(proposed[i]!.findings);
    const other = filter(baseline[i]!.findings);
    for (const [cell, finding] of next) {
      if (expected.has(cell) && other.has(cell)) sharedTrue++;
      if (!other.has(cell)) (expected.has(cell) ? novelTrue : novelFalse).push({ id: fixture.id, finding });
    }
    for (const cell of expected.keys()) {
      if (!next.has(cell)) {
        missedTrue++;
        if (other.has(cell)) missedBaselineTrue++;
      }
      if (!next.has(cell) && !other.has(cell)) fn++;
    }
    for (const cell of new Set([...next.keys(), ...other.keys()])) {
      if (expected.has(cell)) tp++;
      else fp++;
    }
  }
  return {
    novelTrue, novelFalse, sharedTrue, missedBaselineTrue, missedTrue,
    union: { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null,
      f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null },
  };
}
