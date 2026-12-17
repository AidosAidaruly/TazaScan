import { isDeepStrictEqual } from 'node:util';
import type { CaseResult } from '../benchmark';
import { categories } from '../contracts';
import type { Finding, Fixture } from '../contracts';
import { contextIds, prototypeIds } from '../contexts/config';
import { histogram, rankingDetails } from '../diagnostics/attribution';
import type { runRepresentations } from '../representations/experiment';
import { scoreAvailable } from '../representations/report';
import { checkSourceConstraint } from '../validation/validator';
import { comparePair } from './comparative';
import type { ControlledFusionResult } from './controlled';
import { findRelationship, prepareGrounding } from './grounding';
import { isOriginalSpan, occursTogether, overlaps } from './occurrences';

type Run = Awaited<ReturnType<typeof runRepresentations>>;
type ArmRun = NonNullable<Run['results']['A']>;
type Row = ArmRun['comparison']['results'][number];
type Trace = ArmRun['traces'][number];
const key = (f: Pick<Finding, 'category' | 'statement'>) => f.category + ':' + f.statement;
const sourceArms = { rules: 'A', references: 'B', union: 'D', historical: 'E', raw: 'C' } as const;

function explainGaps(fixture: Fixture, row: Row, trace: Trace, result: ControlledFusionResult) {
  const { foundation, ruleOccurrences } = result.historical;
  if (foundation.input.status !== 'valid') return [];
  const { snapshot } = foundation.input;
  const grounding = prepareGrounding(snapshot);
  const fusedTyped = new Set(row.arms.E.findings.filter(f => f.statement !== 'ambiguous').map(key));
  const expected = new Set(fixture.expected.map(key));
  const mask = new Set(fixture.assessable.map(key));
  const missing = (occurrences: readonly Finding[]) => occurrences.filter(f =>
    f.statement !== 'ambiguous' && !fusedTyped.has(key(f)));
  return (['union', 'references'] as const).flatMap(path => {
    const groups = new Map<string, Finding[]>();
    for (const finding of missing(row.arms[sourceArms[path]].findings)) {
      const cell = key(finding);
      const previous = groups.get(cell);
      if (previous) previous.push(finding);
      else groups.set(cell, [finding]);
    }
    return [...groups].map(([cell, occurrences]) => ({
      fixtureId: fixture.id, path, cell, assessment: !mask.has(cell) ? 'unassessed' : expected.has(cell) ? 'positive' : 'negative',
      snapshotId: snapshot.snapshotId, inputRevision: snapshot.inputRevision,
      source: snapshot.selection, sourceQuality: snapshot.quality, groundingIssues: grounding.issues,
      semanticAvailability: result.semanticAvailability, semanticOutcome: result.semanticOutcome, contextValidation: row.context,
      native: foundation.rules, nativeOccurrences: ruleOccurrences,
      occurrences: occurrences.map(occurrence => ({
        occurrence,
        exactSourceEvidence: isOriginalSpan(snapshot, occurrence.mention) &&
          (!occurrence.qualifier || isOriginalSpan(snapshot, occurrence.qualifier)),
        relatedNative: ruleOccurrences.filter(native => occursTogether(native, occurrence)),
        candidates: grounding.candidates.filter(candidate => overlaps(candidate.span, occurrence.mention)).map(candidate => {
          const phrase = grounding.phrases.get(candidate.id);
          const rank = trace.ranks.find(item => item.candidateId === candidate.id);
          return { candidate, phrase: phrase ?? null, reference: phrase ? findRelationship(phrase) ?? null : null,
            origin: phrase ? checkSourceConstraint(occurrence.category, phrase.normalizedText) : null,
            ranking: rank ? rankingDetails(rank) : null,
            rawProposals: row.raw?.proposals.filter(proposal => proposal.candidateId === candidate.id) ?? [],
            historicalDecisions: row.decisions.filter(decision => decision.proposal.candidateId === candidate.id) };
        }),
      })),
    }));
  });
}

function controlledRow(source: Row, result: ControlledFusionResult): CaseResult {
  const { projection } = result;
  const outcome: CaseResult['outcome'] = projection.status === 'projected'
    ? { status: 'ok' }
    : projection.reason === 'insufficient_data' ? { status: 'no_input' } : { status: 'failed', failure: 'unavailable' };
  return { ...source.arms.B, outcome,
    findings: projection.status === 'projected' ? projection.occurrences : [],
    diagnostics: projection.status === 'projected' ? [] : [projection.reason] };
}

export function evaluateControlled(fixtures: readonly Fixture[], run: ArmRun, projections: ReadonlyMap<string, ControlledFusionResult>) {
  const rows = fixtures.map((fixture, index) => {
    const previous = run.comparison.results[index]!;
    const trace = run.traces[index]!;
    const result = projections.get(fixture.id);
    if (!result || previous.id !== fixture.id || trace.id !== fixture.id) throw Error('Missing paired fusion results');
    const arms = { rules: previous.arms.A, references: previous.arms.B, raw: previous.arms.C,
      union: previous.arms.D, historical: previous.arms.E, controlled: controlledRow(previous, result) };
    return { id: fixture.id, arms, result, gaps: explainGaps(fixture, previous, trace, result) };
  });
  type Arm = keyof typeof rows[number]['arms'];
  const armIds: readonly Arm[] = ['rules', 'references', 'raw', 'union', 'historical', 'controlled'];
  const indices = fixtures.map((_, index) => index);
  const score = (selected: readonly number[], category?: typeof categories[number]) => {
    const subset = selected.map(i => fixtures[i]!);
    const records = category ? subset.map(f => ({ ...f, assessable: f.assessable.filter(cell => cell.category === category) })) : subset;
    return Object.fromEntries(armIds.map(arm => [arm, scoreAvailable(records, selected.map(i => rows[i]!.arms[arm]))]));
  };
  const compare = (left: Arm, right: Arm) => comparePair(fixtures, rows.map(r => r.arms[left]), rows.map(r => r.arms[right]));
  const paired = {
    rulesToControlled: compare('rules', 'controlled'), referencesToControlled: compare('references', 'controlled'),
    historicalToControlled: compare('historical', 'controlled'), unionToControlled: compare('union', 'controlled'),
  };
  return {
    aggregate: score(indices),
    byLanguage: Object.fromEntries([...new Set(fixtures.map(f => f.language))].map(language => [language,
      score(indices.filter(i => fixtures[i]!.language === language))])),
    byCategory: Object.fromEntries(categories.map(category => [category, score(indices, category)])),
    paired,
    contributions: {
      uniqueCorrectTypedBeyondReferences: paired.referencesToControlled.totals.recoveredTp,
      proposalAttribution: histogram(rows.flatMap(row => row.result.attribution.map(a => a.kind))),
      projectionUse: histogram(rows.map(row => row.result.projectionUse)),
      semanticAvailability: histogram(rows.map(row => row.result.semanticAvailability)),
      semanticOutcome: histogram(rows.map(row => row.result.semanticOutcome ?? 'no_returned_output')),
      semanticFailureReasons: histogram(rows.flatMap(row => row.result.historical.foundation.semantic.state === 'failed'
        ? [row.result.historical.foundation.semantic.reason] : [])),
      deterministicAvailability: histogram(rows.map(row => row.result.historical.referenceOnly.status)),
    },
    rows,
  };
}

export function controlledMatrix(fixtures: readonly Fixture[], run: Run, projections: ReadonlyMap<string,
  ReadonlyMap<string, ControlledFusionResult>>) {
  return Object.fromEntries(contextIds.flatMap(context => prototypeIds.map(profile => {
    const id = context + profile;
    const arm = context === 'A' ? run.results[profile] : run.contextual?.[context]?.[profile];
    const matching = projections.get(id);
    if (!arm || !matching) throw Error('Incomplete controlled matrix');
    return [id, evaluateControlled(fixtures, arm, matching)] as const;
  })));
}

export function checkpointChanges(actual: ReturnType<typeof controlledMatrix>, expected: {
  arms: Record<string, { rows: readonly Pick<Row, 'id' | 'arms' | 'raw' | 'decisions'>[] }>;
}) {
  const rawIdentity = (raw: Row['raw']) => raw && [raw.productId, raw.inputRevision, raw.status, raw.proposals,
    'reason' in raw ? raw.reason : null];
  return Object.fromEntries(Object.entries(actual).map(([id, arm]) => {
    const historical = expected.arms[id]?.rows;
    if (!historical || historical.length !== arm.rows.length) throw Error('Invalid context checkpoint');
    return [id, arm.rows.filter((row, index) => {
      const old = historical[index]!;
      const phase = row.result.historical.foundation.semantic;
      return row.id !== old.id || !isDeepStrictEqual(rawIdentity('output' in phase ? phase.output : null), rawIdentity(old.raw)) ||
        !isDeepStrictEqual(row.result.historical.decisions, old.decisions) ||
        Object.entries(sourceArms).some(([name, key]) => {
          const current = row.arms[name as keyof typeof sourceArms];
          return !isDeepStrictEqual([current.outcome, current.findings], [old.arms[key].outcome, old.arms[key].findings]);
        });
    }).map(row => row.id)];
  }));
}
