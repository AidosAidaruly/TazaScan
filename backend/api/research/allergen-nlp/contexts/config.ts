import { enumerateCandidates } from '../candidates';
import { categories, sameSpan } from '../contracts';
import type { AdapterResponse, Candidate } from '../contracts';
import { e5Descriptions, selectE5 } from '../e5';
import type { E5RankingObservation } from '../e5';
import type { HybridSnapshot } from '../hybrid/contracts';
import { containsSpan, isOriginalSpan, sameQualifier, sameSource, spanKey } from '../hybrid/occurrences';
import { inspectClause } from '../scope';
import { hash } from '../representations/config';

export const contextIds = ['A', 'B', 'C', 'D'] as const;
export type ContextId = typeof contextIds[number];
export const prototypeIds = ['A', 'B', 'C', 'D'] as const;
export const contextLimit = 180;
const methods = { A: 'anchor', B: 'verified-leaf', C: 'anchor-and-leaf', D: 'mean-of-anchor-and-leaf-scores' } as const;

export function contextConfiguration(id: ContextId) {
  const identity = { version: 'bounded-ingredient-context-v1', id, method: methods[id], maxUtf16: contextLimit,
    weights: id === 'D' ? [0.5, 0.5] : null, policy: 'initial', boundary: 'verified-leaf-same-scope-no-coordination-v2' };
  return { ...identity, sha256: hash(identity) };
}

// Coordination and a second explicit clause can occur inside an otherwise mapped leaf.
// Do not widen a window across those boundaries. Scope classification itself stays frozen.
const coordination = /(?:^|[^\p{L}\p{M}\p{N}])(?:and|or|but|plus|и|или|либо|но|және|немесе|бірақ)(?=$|[^\p{L}\p{M}\p{N}])|[&/;:!?|•·…]/u;
const embeddedClause = /(?:^|[^\p{L}\p{M}\p{N}])(?:may contain|might contain|does not contain|contains no|free from|without|может содержать|могут содержаться|не содержит|құрамында|болуы мүмкін)(?=$|[^\p{L}\p{M}\p{N}])/u;
const sentenceBreak = /(?<!\d)\.|\.(?!\d)|[\r\n]/u;

export function collectContexts(snapshot: HybridSnapshot) {
  const phrases = new Map<string, { span: Candidate['span']; normalizedText: string }>();
  const enumeration = enumerateCandidates(snapshot.input, snapshot.selection, phrases);
  const leaves = new Map(enumeration.candidates.map(candidate => [candidate.id, candidate]));

  return (candidate: Candidate) => {
    const { id, span, scope, normalizedText } = candidate;
    const anchor = { id, span, scope, normalizedText };
    const fallback = (reason: 'ineligible_scope' | 'missing_leaf' | 'invalid_boundary' | 'unsafe_boundary' | 'identical_leaf' | 'length_limit') =>
      ({ anchor, reason, source: null, leaf: normalizedText, combined: normalizedText, combinedFallback: null });
    if (scope.kind === 'negated' || scope.kind === 'unclear') return fallback('ineligible_scope');
    const phrase = phrases.get(id);
    if (!phrase) return fallback('missing_leaf');
    const { span: source, normalizedText: leaf } = phrase;
    const full = leaves.get(spanKey(source));
    if (!full || !containsSpan(source, span) || !isOriginalSpan(snapshot, source) || !isOriginalSpan(snapshot, span) ||
        scope.kind !== full.scope.kind ||
        (scope.kind === 'precautionary' && (full.scope.kind !== 'precautionary' ||
          !sameQualifier(scope.qualifier, full.scope.qualifier) || !sameSource(span, scope.qualifier) ||
          !isOriginalSpan(snapshot, scope.qualifier)))) {
      return fallback('invalid_boundary');
    }
    if (sameSpan(source, span) || normalizedText === leaf) return fallback('identical_leaf');
    if (coordination.test(leaf) || embeddedClause.test(leaf) || sentenceBreak.test(leaf) || sentenceBreak.test(source.quote) ||
        inspectClause(leaf, { start: 0, end: leaf.length }, false).explicit) return fallback('unsafe_boundary');
    if (leaf.length > contextLimit || source.quote.length > contextLimit) return fallback('length_limit');
    const combined = normalizedText + '. ' + leaf;
    return { anchor, reason: 'verified_leaf' as const, source, leaf,
      combined: combined.length <= contextLimit ? combined : normalizedText,
      combinedFallback: combined.length <= contextLimit ? null : 'length_limit' as const };
  };
}

export type ContextTrace = ReturnType<ReturnType<typeof collectContexts>>;

export function combineScores(candidates: readonly Candidate[], anchor: readonly E5RankingObservation[],
  leaf: readonly E5RankingObservation[]): { response: AdapterResponse; ranks: E5RankingObservation[] } {
  const ranks: E5RankingObservation[] = [];
  if (anchor.length !== candidates.length || leaf.length !== candidates.length) {
    return { response: { status: 'failed', reason: 'invalid_response' }, ranks };
  }
  const average = (a: readonly number[], b: readonly number[], slots: number) =>
    a.length === slots && b.length === slots && [...a, ...b].every(value => Number.isFinite(value) && Math.abs(value) <= 1)
      ? a.map((value, slot) => (value + b[slot]!) / 2) : null;
  for (const [index, candidate] of candidates.entries()) {
    const a = anchor[index]!;
    const b = leaf[index]!;
    const categoryScores = average(a.categoryScores, b.categoryScores, categories.length);
    const confounderScores = average(a.confounderScores, b.confounderScores, e5Descriptions.confounders.length);
    if (a.candidateId !== candidate.id || b.candidateId !== candidate.id || !categoryScores || !confounderScores) {
      return { response: { status: 'failed', reason: 'invalid_response' }, ranks: [] };
    }
    ranks.push({ candidateId: candidate.id, categoryScores, confounderScores,
      selectedIndex: selectE5(categoryScores, confounderScores, 'initial') });
  }
  return { ranks, response: { status: 'ok', predictions: ranks.flatMap(rank => categories.map((category, slot) =>
    ({ candidateId: rank.candidateId, category, score: rank.categoryScores[slot]!, selected: rank.selectedIndex === slot }))) } };
}
