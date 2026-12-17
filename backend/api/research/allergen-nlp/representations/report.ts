import { categories } from '../contracts';
import type { Fixture } from '../contracts';
import { summarize } from '../benchmark';
import type { CaseResult } from '../benchmark';
import { histogram, rankingDetails } from '../diagnostics/attribution';
import { comparePair } from '../hybrid/comparative';
import type { runRepresentations } from './experiment';

type Run = Awaited<ReturnType<typeof runRepresentations>>;
type ArmRun = NonNullable<Run['results']['A']>;
const channels = { rules: 'A', references: 'B', raw: 'C', union: 'D', fusion: 'E' } as const;

export function scoreAvailable(fixtures: readonly Fixture[], rows: readonly CaseResult[]) {
  if (fixtures.length !== rows.length) throw Error('Unequal fixture and prediction counts');
  const selected = fixtures.flatMap((fixture, index) => {
    const row = rows[index]!;
    if (row.id !== fixture.id) throw Error('Mismatched fixture order');
    return row.outcome.status === 'ok' || row.outcome.status === 'abstained' ? [{ fixture, row }] : [];
  });
  const score = summarize(selected.map(x => x.fixture), selected.map(x => x.row));
  return { ...score, assessedFixtures: selected.length, unavailableFixtures: fixtures.length - selected.length,
    unavailableCells: fixtures.reduce((count, fixture) => count + fixture.assessable.length, 0) - score.assessableCells,
    abstentionRateAll: rows.length ? rows.filter(r => r.outcome.status === 'abstained').length / rows.length : null,
    outcomesAll: histogram(rows.map(r => r.outcome.status)),
    failures: histogram(rows.flatMap(r => r.outcome.status === 'failed' ? [r.outcome.failure] : [])),
  };
}

export function reportArm(fixtures: readonly Fixture[], current: ArmRun, baseline: ArmRun) {
  const scores = (indices: readonly number[], category?: typeof categories[number]) => {
    const subset = indices.map(i => fixtures[i]!);
    const masked = category ? subset.map(f => ({ ...f, assessable: f.assessable.filter(cell => cell.category === category) })) : subset;
    return Object.fromEntries(Object.entries(channels).map(([channel, arm]) =>
      [channel, scoreAvailable(masked, indices.map(i => current.comparison.results[i]!.arms[arm]))]));
  };
  const indices = fixtures.map((_, i) => i);
  const paired = Object.fromEntries((['raw', 'union', 'fusion'] as const).map(channel => {
    const arm = channels[channel];
    return [channel, comparePair(fixtures, baseline.comparison.results.map(row => row.arms[arm]),
      current.comparison.results.map(row => row.arms[arm]))];
  }));
  const beyondReference = comparePair(fixtures, current.comparison.results.map(row => row.arms.B),
    current.comparison.results.map(row => row.arms.E));
  const rows = current.traces.map((trace, i) => {
    const source = current.comparison.results[i]!;
    const control = new Map(baseline.traces[i]!.ranks.map(rank => [rank.candidateId, rankingDetails(rank)]));
    const rankings = trace.ranks.map(rank => {
      const details = rankingDetails(rank);
      const prior = control.get(rank.candidateId);
      return { candidateId: rank.candidateId, ...details,
        delta: prior ? { category: Object.fromEntries(categories.map(key => [key, details.categoryScores[key]! - prior.categoryScores[key]!])),
          winningScore: details.winner.score - prior.winner.score, categoryMargin: details.categoryMargin - prior.categoryMargin,
          confounderMargin: details.confounderMargin - prior.confounderMargin } : null,
      };
    });
    return { ...source, ...trace, inputLanguage: fixtures[i]!.language, scenarios: fixtures[i]!.scenarios, rankings };
  });
  const counts = (subset: readonly typeof rows[number][]) => {
    const ranks = subset.flatMap(row => row.rankings);
    const decisions = subset.flatMap(row => row.decisions);
    return {
      inferred: ranks.length, gates: histogram(ranks.flatMap(rank => rank.rejectionReasons)),
      rawProposals: subset.reduce((total, row) => total + (row.raw?.proposals.length ?? 0), 0),
      fusionDecisions: histogram(decisions.map(decision => decision.reason)),
      supportedSemantic: decisions.filter(decision => decision.disposition === 'supported').length,
      rawOutcomeReasons: histogram(subset.flatMap(row => row.raw && 'reason' in row.raw ? [row.raw.reason] : [])),
      operationalFailures: histogram(subset.flatMap(row => row.arms.C.outcome.status === 'failed'
        ? [row.raw?.status === 'failed' ? row.raw.reason : row.arms.C.outcome.failure] : [])),
    };
  };
  return { aggregate: scores(indices), ranking: counts(rows),
    byLanguage: Object.fromEntries(['en', 'ru', 'kk', 'mixed'].map(language => {
      const selected = indices.filter(i => fixtures[i]?.language === language);
      return [language, { metrics: scores(selected), ranking: counts(selected.map(i => rows[i]!)) }];
    })),
    byCategory: Object.fromEntries(categories.map(category => [category, scores(indices, category)])),
    paired, beyondReference, rows,
  };
}
