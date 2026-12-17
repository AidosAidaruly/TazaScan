import { categories, sameSpan } from '../contracts';
import type { Finding, Fixture } from '../contracts';
import { e5Policies } from '../e5';
import type { E5RankingObservation } from '../e5';
import type { E5Batch } from '../e5-process';
import type { EligibilityObservation } from '../engine/engine';
import { enumerateCandidates } from '../candidates';
import type { CandidatePhrase } from '../candidates';
import { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import { verifySpan } from '../evidence';
import type { compareHybrid } from '../hybrid/comparative';
import { overlaps } from '../hybrid/occurrences';

type Row = Awaited<ReturnType<typeof compareHybrid>>['results'][number];

export function rankingDetails(observation: E5RankingObservation) {
  const { categoryScores, confounderScores, selectedIndex } = observation;
  const ranks = categories.map((category, index) => ({ category, score: categoryScores[index]! }))
    .sort((a, b) => b.score - a.score);
  const winner = ranks[0]!;
  const runnerUp = ranks[1]!;
  const topConfounder = Math.max(...confounderScores);
  const { minimum, margin } = e5Policies.initial;
  const categoryMargin = winner.score - runnerUp.score;
  const confounderMargin = winner.score - topConfounder;
  const thresholdPassed = winner.score >= minimum;
  const categoryMarginPassed = winner.score > runnerUp.score && categoryMargin >= margin;
  const confounderPassed = winner.score > topConfounder && confounderMargin >= margin;
  return {
    categoryScores: Object.fromEntries(ranks.map(({ category, score }) => [category, score])),
    winner, runnerUp, categoryMargin, confounderScores, topConfounder, topConfounderIndex: confounderScores.indexOf(topConfounder),
    confounderMargin, minimum, margin,
    thresholdPassed, categoryMarginPassed, confounderPassed, selectedCategory: selectedIndex === undefined ? null : categories[selectedIndex]!,
    rejectionReasons: [
      ...(!thresholdPassed ? ['below_threshold' as const] : []),
      ...(!categoryMarginPassed ? ['category_margin' as const] : []),
      ...(!confounderPassed ? ['confounder_rejection' as const] : []),
    ],
  };
}

export type PassTrace = {
  submitted: string[];
  ranks: E5RankingObservation[];
  batches: { texts: readonly string[]; batch: E5Batch }[];
};
export type FixtureTrace = { eligibility: EligibilityObservation[]; raw: PassTrace; context: PassTrace };
export const newPass = (): PassTrace => ({ submitted: [], ranks: [], batches: [] });
export const newTrace = (): FixtureTrace => ({ eligibility: [], raw: newPass(), context: newPass() });

const cellKey = (f: Pick<Finding, 'category' | 'statement'>) => `${f.category}:${f.statement}`;

export function describeFixture(fixture: Fixture, row: Row, trace: FixtureTrace) {
  const ranks = new Map(trace.raw.ranks.map(event => [event.candidateId, rankingDetails(event)]));
  const submitted = new Set(trace.raw.submitted);
  const sources = selectIngredientSources(fixture.input);
  const phrases = new Map<string, CandidatePhrase>();
  // Reconstruct leaf relationships only for annotation. Native submissions and ranks come from the observer.
  const extraction = enumerateCandidates(fixture.input, sources, phrases);
  const lengths = new Map(trace.raw.batches.flatMap(({ texts, batch }, slot) => texts.flatMap((text, index) => {
    const tokens = batch.rows?.[index];
    return tokens ? [[text, { batch: slot, ...tokens, paddedWidth: batch.paddedWidth, truncated: false }] as const] : [];
  })));
  const rawProposals = new Set(row.raw?.proposals.map(p => p.candidateId));
  const normalizedCounts = new Map<string, number>();
  for (const { candidate } of trace.eligibility) {
    if (submitted.has(candidate.id)) normalizedCounts.set(candidate.normalizedText, (normalizedCounts.get(candidate.normalizedText) ?? 0) + 1);
  }
  const candidates = trace.eligibility.map(({ candidate, exclusion }) => {
    const rank = ranks.get(candidate.id) ?? null;
    const phrase = phrases.get(candidate.id)?.span ?? null;
    const sent = submitted.has(candidate.id);
    return {
      ...candidate, phrase, kind: !phrase ? 'unmapped_window' : sameSpan(phrase, candidate.span) ? 'whole_leaf' : 'child_anchor',
      originalUtf16Length: candidate.span.end - candidate.span.start, normalizedUtf16Length: candidate.normalizedText.length,
      validEvidence: verifySpan(fixture.input, candidate.span),
      validQualifier: candidate.scope.kind === 'precautionary' ? verifySpan(fixture.input, candidate.scope.qualifier) : null,
      exclusion, submitted: sent, inferred: rank !== null,
      embeddingShared: sent && (normalizedCounts.get(candidate.normalizedText) ?? 0) > 1,
      tokenization: sent ? lengths.get(`query: ${candidate.normalizedText}`) ?? null : null,
      rank, rawDecision: rawProposals.has(candidate.id) ? 'proposed' : !sent ? 'not_submitted' :
        !rank ? 'not_ranked' : rank.selectedCategory ? 'rejected_after_ranking' : 'abstained',
      fusion: row.decisions.find(item => item.proposal.candidateId === candidate.id) ?? null,
    };
  });
  const mask = new Set(fixture.assessable.map(cellKey));
  const targets = Map.groupBy(fixture.expected.filter(f => f.statement !== 'ambiguous' && mask.has(cellKey(f))), cellKey);
  const rawCells = new Set(row.arms.C.findings.map(cellKey));
  const hybridCells = new Set(row.arms.E.findings.map(cellKey));
  const referenceCells = new Set(row.arms.B.findings.map(cellKey));
  const cells = [...targets].map(([key, gold]) => {
    const related = candidates.filter(candidate => gold.some(f => overlaps(candidate.span, f.mention)));
    const exactAnchors = related.filter(c => gold.some(f => sameSpan(f.mention, c.span))).length;
    const eligible = related.filter(candidate => !candidate.exclusion);
    const inferred = eligible.filter(candidate => candidate.rank);
    const matchingScope = inferred.filter(c => gold.some(f => f.statement === c.scope.kind &&
      (c.scope.kind !== 'precautionary' || (f.qualifier && sameSpan(f.qualifier, c.scope.qualifier)))));
    const scopePool = matchingScope.length ? matchingScope : inferred;
    const rightCategory = scopePool.filter(c => c.rank?.winner.category === gold[0]!.category);
    const competing = [...new Set(scopePool.flatMap(c => [
      ...(c.rank?.rejectionReasons ?? []), ...(c.tokenization?.truncated ? ['tokenization_or_truncation'] : []),
      ...(c.rank?.winner.category !== gold[0]!.category ? ['incorrect_winner'] : []),
    ]))];
    const eligibleGates = [...new Set(rightCategory.flatMap(c => c.rank?.rejectionReasons ?? []))];
    const downstream = [...new Set(related.flatMap(c => c.fusion ? [c.fusion.reason] : []))];
    let first: string;
    if (rawCells.has(key)) first = 'raw_cell_recovered';
    else if (row.raw?.status === 'insufficient_data') first = 'missing_input';
    else if (row.raw?.status === 'unsupported_input') first = 'source_ineligible';
    else if (!row.raw && row.arms.C.outcome.status === 'failed') first = 'operational_failure';
    else if (!related.length) first = row.raw?.status === 'failed' ? 'operational_failure' : 'candidate_missing';
    else if (!eligible.length) first = 'candidate_excluded';
    else if (row.raw?.status === 'failed') first = 'operational_failure';
    else if (!inferred.length) first = 'diagnostic_unavailable';
    else if (!matchingScope.length) first = 'scope_unresolved';
    else if (!rightCategory.length) first = 'incorrect_winner';
    else first = eligibleGates.length === 1 ? eligibleGates[0]! : 'multiple_or_unresolved_gates';
    return { key, gold, exactAnchors, overlappingAnchors: related.length, eligibleAnchors: eligible.length,
      inferredAnchors: inferred.length, first, contributing: [...new Set([
        ...related.flatMap(c => c.exclusion ? [c.exclusion] : []), ...competing,
        ...(!matchingScope.length && inferred.length ? ['scope_unresolved'] : []), ...downstream,
      ])].sort(),
      rawRecovered: rawCells.has(key), hybridRecovered: hybridCells.has(key), referenceRecovered: referenceCells.has(key),
      downstream: hybridCells.has(key) ? 'hybrid_cell_recovered' : !rawCells.has(key) ? 'no_raw_cell' :
        downstream.length ? 'fusion_withheld' : 'fusion_unavailable_or_unmatched',
      downstreamReasons: downstream.sort(),
    };
  });
  return {
    id: fixture.id, language: fixture.language, sources, declaredHint: fixture.input.ingredientsTextOriginalLanguage,
    original: fixture.input, sourceStatus: row.raw?.status ?? 'unavailable',
    sourceReason: row.raw && 'reason' in row.raw ? row.raw.reason : null,
    extractionIssues: extraction.issues, candidates, cells, raw: row.raw, context: row.context,
    contextTrace: trace.context, rawBatches: trace.raw.batches, nativeIssues: row.nativeIssues,
  };
}

export function histogram(values: readonly string[]): Record<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Object.fromEntries([...counts.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

function distribution(values: number[]) {
  values.sort((a, b) => a - b);
  return { n: values.length, min: values[0] ?? null, median: values[Math.ceil(values.length / 2) - 1] ?? null,
    max: values.at(-1) ?? null };
}

export function summarizeLanguage(rows: readonly ReturnType<typeof describeFixture>[]) {
  const candidates = rows.flatMap(row => row.candidates);
  const cells = rows.flatMap(row => row.cells);
  const ranks = candidates.flatMap(c => c.rank ? [c.rank] : []);
  return {
    fixtures: rows.length, positives: cells.length, positivesWithExactAnchor: cells.filter(c => c.exactAnchors).length,
    positivesWithAnyOverlap: cells.filter(c => c.overlappingAnchors).length,
    eligible: candidates.filter(c => !c.exclusion).length, submitted: candidates.filter(c => c.submitted).length,
    inferred: ranks.length, proposed: candidates.filter(c => c.rawDecision === 'proposed').length,
    supported: candidates.filter(c => c.fusion?.disposition === 'supported').length,
    positiveReference: candidates.filter(c => c.fusion?.referenceId).length,
    statuses: histogram(rows.map(r => r.sourceStatus)),
    exclusionReasons: histogram(candidates.flatMap(c => c.exclusion ? [c.exclusion] : [])),
    rankGateFailures: histogram(ranks.flatMap(r => r.rejectionReasons)),
    cellAttribution: histogram(cells.map(c => c.first)), downstream: histogram(cells.map(c => c.downstream)),
    winnerScore: distribution(ranks.map(r => r.winner.score)), categoryMargin: distribution(ranks.map(r => r.categoryMargin)),
    confounderMargin: distribution(ranks.map(r => r.confounderMargin)),
  };
}
