import { summarize, verifySpan } from './benchmark';
import type { CaseResult } from './benchmark';
import { enumerateCandidates } from './candidates';
import { sameSpan } from './contracts';
import type { Finding, Fixture, Span } from './contracts';
import { compareMiniBenchmark } from './minilm-compare';
import type { ProductionCase } from './production-bridge';

const cell = (finding: Finding) => `${finding.category}:${finding.statement}`;
const sameSource = (left: Span, right: Span) => left.field === right.field && left.index === right.index;
const overlaps = (left: Span, right: Span) => sameSource(left, right) && left.start < right.end && right.start < left.end;
const sameQualifier = (left?: Span, right?: Span) => left && right ? sameSpan(left, right) : left === right;
const duplicate = (left: Finding, right: Finding) => cell(left) === cell(right) &&
  sameSpan(left.mention, right.mention) && sameQualifier(left.qualifier, right.qualifier);
const conflicts = (left: Finding, right: Finding) => cell(left) !== cell(right) && overlaps(left.mention, right.mention);

export function fuse(input: Fixture['input'], rules: ProductionCase, nlp: CaseResult, strategy: 'union' | 'grounded') {
  if (rules.id !== nlp.id) throw new Error('Fusion case ID differs');
  const additions: Finding[] = [];
  const rejected: { finding: Finding; reason: string }[] = [];
  if (nlp.outcome.status !== 'ok') return { additions, rejected, result: rules };

  const enumeration = strategy === 'grounded' ? enumerateCandidates(input) : null;
  const coverage = rules.native?.coverage;
  const unresolved = !rules.native || rules.native.status === 'insufficient_data' ||
    rules.native.reasons.some(reason => ['source_conflict', 'source_equivalence_unverified', 'unsupported_clause_language', 'evidence_unmappable'].includes(reason));
  const eligible: Finding[] = [];
  for (const finding of nlp.findings) {
    let reason: string | undefined;
    if (finding.statement === 'ambiguous') reason = 'ambiguous_nlp';
    else if (!verifySpan(input, finding.mention) || (finding.statement === 'precautionary' &&
        (!finding.qualifier || !verifySpan(input, finding.qualifier)))) reason = 'invalid_evidence';
    else if ([...rules.findings, ...eligible].some(existing => duplicate(existing, finding))) reason = 'exact_duplicate';
    else if (enumeration) {
      if (unresolved || enumeration.sourceConflict || coverage?.sourceField !== finding.mention.field) reason = 'unresolved_source';
      else if (!enumeration.candidates.some(candidate => sameSpan(candidate.span, finding.mention) &&
        candidate.scope.kind === finding.statement && (candidate.scope.kind === 'precautionary'
          ? sameQualifier(candidate.scope.qualifier, finding.qualifier) : !finding.qualifier))) reason = 'unverified_scope';
    }
    if (reason) rejected.push({ finding, reason });
    else eligible.push(finding);
  }
  for (const finding of eligible) {
    if (strategy === 'grounded' && rules.findings.some(existing => cell(existing) === cell(finding))) {
      rejected.push({ finding, reason: 'existing_cell' });
    } else if (strategy === 'grounded' && [...rules.findings, ...eligible].some(existing => conflicts(existing, finding))) {
      rejected.push({ finding, reason: 'overlapping_conflict' });
    } else additions.push(finding);
  }
  return { additions, rejected, result: { ...rules, findings: [...rules.findings, ...additions] } };
}

export function score(fixtures: readonly Fixture[], rows: readonly CaseResult[]) {
  if (rows.length !== fixtures.length || fixtures.some((fixture, index) => fixture.id !== rows[index]?.id)) {
    throw new Error('Scoring case IDs differ');
  }
  const byLanguage = Object.fromEntries([...new Set(fixtures.map(fixture => fixture.language))].map(language => {
    const subset = fixtures.filter(fixture => fixture.language === language);
    const ids = new Set(subset.map(fixture => fixture.id));
    return [language, summarize(subset, rows.filter(row => ids.has(row.id)))];
  }));
  return { all: summarize(fixtures, rows), byLanguage };
}

export function compare(fixtures: readonly Fixture[], proposed: readonly CaseResult[], baseline: readonly CaseResult[]) {
  const summary = compareMiniBenchmark(fixtures, proposed, baseline);
  const cases = fixtures.map((fixture, index) => {
    const rules = baseline[index]!.findings;
    const nlp = proposed[index]!.findings;
    const assessable = new Set(fixture.assessable.map(value => `${value.category}:${value.statement}`));
    const typed = fixture.expected.filter(finding => finding.statement !== 'ambiguous' && assessable.has(cell(finding)));
    const matching = (finding: Finding) => nlp.filter(item => cell(item) === cell(finding));
    const rows = <T>(items: T[]) => items.length ? items : undefined;
    return {
      id: fixture.id,
      scenarios: fixture.scenarios,
      missedByBoth: rows(typed.filter(finding => ![...rules, ...nlp].some(item => cell(item) === cell(finding)))),
      rulesOnly: rows(typed.filter(finding => rules.some(item => cell(item) === cell(finding)) && !matching(finding).length)),
      disagreements: rows(nlp.flatMap(finding => rules.filter(item => conflicts(item, finding))
        .map(rule => ({ rule, finding, kinds: [rule.category !== finding.category ? 'category' : null,
          rule.statement !== finding.statement ? 'statement' : null].filter(Boolean) })))),
      wrongSource: rows(typed.flatMap(finding => matching(finding).filter(item => !sameSource(item.mention, finding.mention)))),
      anchorDifferences: rows(typed.flatMap(finding => matching(finding).filter(item => sameSource(item.mention, finding.mention) &&
        !sameSpan(item.mention, finding.mention)).map(item => ({ expected: finding.mention, observed: item.mention })))),
      redundantCells: rows(nlp.filter(finding => rules.some(item => cell(item) === cell(finding)))),
      exactDuplicates: rows(nlp.filter(finding => rules.some(item => duplicate(item, finding)))),
    };
  });
  return { ...summary, cases };
}
