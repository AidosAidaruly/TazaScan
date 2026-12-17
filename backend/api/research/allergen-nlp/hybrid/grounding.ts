import { isDeepStrictEqual } from 'node:util';
import { candidateLimits, enumerateCandidates } from '../candidates';
import type { CandidatePhrase } from '../candidates';
import { sameSpan } from '../contracts';
import type { Candidate, Category } from '../contracts';
import type { SemanticAnalysisResult, SemanticProposal } from '../engine/contracts';
import { contextCandidateLimit } from '../engine/engine';
import type { SelectedRank } from '../engine/rankings';
import { checkProposal } from '../validation/validator';
import type { HybridSnapshot } from './contracts';
import type { ContextRanker, ContextValidation, FusionReason, PhraseAssessment, ScopedOccurrence } from './fusion-contracts';
import { compareSpans, containsSpan, isOriginalSpan, sameSource, spanKey } from './occurrences';

// Whole-phrase English mappings. Provenance and exact scope are documented in FUSION.md.
const relationships: readonly { id: string; category: Category; terms: readonly string[] }[] = [
  { id: 'dairy-milk', category: 'milk', terms: ['milk', 'cow milk'] },
  { id: 'whey-protein-isolate', category: 'milk', terms: [
    'whey protein isolate', 'unflavoured whey protein isolate', 'unflavored whey protein isolate',
  ] },
  { id: 'caseinate-salts', category: 'milk', terms: [
    'ammonium caseinate', 'calcium caseinate', 'magnesium caseinate', 'potassium caseinate', 'sodium caseinate',
  ] },
  { id: 'soy-identity', category: 'soy', terms: ['soy', 'soybean', 'soybeans'] },
  { id: 'soy-lecithin', category: 'soy', terms: ['soy lecithin', 'soybean lecithin'] },
  { id: 'egg-identity', category: 'egg', terms: ['egg', 'eggs'] },
  { id: 'wheat-identity', category: 'gluten_cereals', terms: ['wheat', 'wheat flour'] },
  { id: 'peanut-identity', category: 'peanut', terms: ['peanut', 'peanuts'] },
];
const byPhrase = new Map(relationships.flatMap(entry => entry.terms.map(term => [term, entry] as const)));

export function findRelationship(phrase: CandidatePhrase) {
  const mapped = byPhrase.get(phrase.normalizedText);
  return mapped ? { id: mapped.id, category: mapped.category } : undefined;
}

export function prepareGrounding(snapshot: HybridSnapshot) {
  const phrases = new Map<string, CandidatePhrase>();
  const { candidates, issues } = enumerateCandidates(snapshot.input, snapshot.selection, phrases);
  const blocked = snapshot.selection.status !== 'selected' || snapshot.selection.alternatives.length > 0 ||
    snapshot.quality.sourceConflict === 'unverified' || snapshot.quality.sourceConflict === 'confirmed';
  return { phrases, candidates, issues, blocked };
}

type Grounding = ReturnType<typeof prepareGrounding>;

function explicitlyNegated(candidate: Candidate): boolean {
  // The leaf parser can give a nested ingredient direct scope under an unrecognized
  // English absence cue. Check the owning original clause, never a neighboring one.
  const prefix = candidate.context.quote.slice(0, candidate.span.start - candidate.context.start).normalize('NFKC');
  return /^(?:(?:ingredients|contains)\s*:\s*)?(?:free\s+(?:of|from)|not\s+made\s+with|made\s+without)\b/iu.test(prefix);
}

export type CheckedProposal = {
  proposal: SemanticProposal;
  candidate?: Candidate;
  phrase?: CandidatePhrase;
  rejection?: FusionReason;
};

export function checkSemantic(snapshot: HybridSnapshot, raw: Extract<SemanticAnalysisResult, { status: 'proposals' }>,
  grounding: Grounding): CheckedProposal[] {
  const selected = snapshot.selection.status === 'selected' ? snapshot.selection.primary : null;
  const expectedSource = selected && {
    field: selected.field, incomplete: selected.incomplete, provenance: snapshot.selection.provenance,
    entries: selected.sources.map(({ reference, languageHint }) => ({ reference, languageHint })),
  };
  const blockReason = grounding.blocked ? 'source_conflict' :
    !isDeepStrictEqual(raw.coverage.source, expectedSource) || grounding.issues.includes('unsupported_language_hint') ? 'source_mismatch' :
      raw.proposals.length > candidateLimits.candidates ? 'proposal_limit' : undefined;
  const candidates = new Map(grounding.candidates.map(candidate => [candidate.id, candidate]));
  const counts = new Map<string, number>();
  for (const proposal of raw.proposals) counts.set(proposal.candidateId, (counts.get(proposal.candidateId) ?? 0) + 1);
  return raw.proposals.map((proposal): CheckedProposal => {
    if (blockReason) return { proposal, rejection: blockReason };
    if (counts.get(proposal.candidateId)! > 1) return { proposal, rejection: 'duplicate_proposal' };
    const candidate = candidates.get(proposal.candidateId);
    if (!candidate) return { proposal, rejection: 'candidate_unknown' };
    if (!isOriginalSpan(snapshot, proposal.anchor)) return { proposal, rejection: 'anchor_mismatch' };
    if (candidate.scope.kind === 'negated' || explicitlyNegated(candidate)) return { proposal, rejection: 'negated_scope' };
    if (proposal.scope?.kind === 'precautionary' && (!isOriginalSpan(snapshot, proposal.scope.qualifier) ||
        !sameSource(proposal.anchor, proposal.scope.qualifier))) return { proposal, rejection: 'scope_mismatch' };
    const problem = checkProposal(snapshot.input, candidate, proposal);
    if (problem) return { proposal, rejection: problem };
    const phrase = grounding.phrases.get(candidate.id);
    return phrase && containsSpan(phrase.span, proposal.anchor) && isOriginalSpan(snapshot, phrase.span)
      ? { proposal, candidate, phrase } : { proposal, candidate };
  });
}

export function referenceOccurrences(snapshot: HybridSnapshot, grounding: Grounding): (ScopedOccurrence & { referenceId: string })[] {
  if (grounding.blocked || grounding.issues.includes('unsupported_language_hint')) return [];
  return grounding.candidates.flatMap(candidate => {
    const phrase = grounding.phrases.get(candidate.id);
    if (!phrase || !sameSpan(candidate.span, phrase.span) || !isOriginalSpan(snapshot, phrase.span)) return [];
    const relation = findRelationship(phrase);
    const scope = candidate.scope;
    if (!relation || explicitlyNegated(candidate) || (scope.kind !== 'direct' && scope.kind !== 'precautionary')) return [];
    if (scope.kind === 'precautionary' &&
        (!isOriginalSpan(snapshot, scope.qualifier) || !sameSource(phrase.span, scope.qualifier))) return [];
    return [{ category: relation.category, statement: scope.kind, mention: phrase.span, phrase: phrase.span,
      referenceId: relation.id, ...(scope.kind === 'precautionary' ? { qualifier: scope.qualifier } : {}) }];
  });
}

export async function rankPhrases(checked: readonly CheckedProposal[], rank?: ContextRanker, signal?: AbortSignal) {
  const contexts = new Map<string, Candidate>();
  const distinct = checked.filter(item => item.candidate && item.phrase && !sameSpan(item.proposal.anchor, item.phrase.span))
    .sort((a, b) => compareSpans(a.phrase!.span, b.phrase!.span));
  for (const { candidate, phrase } of distinct) {
    const id = spanKey(phrase!.span);
    if (!contexts.has(id) && contexts.size < contextCandidateLimit) {
      contexts.set(id, { ...candidate!, id, span: phrase!.span, context: phrase!.span, normalizedText: phrase!.normalizedText });
    }
  }
  let status: ContextValidation = { status: distinct.length ? 'not_requested' : 'not_needed' };
  let selected = new Map<string, SelectedRank>();
  if (contexts.size && rank) {
    const candidates = [...contexts.values()];
    const response = await new Promise<Awaited<ReturnType<ContextRanker>> | 'cancelled' | 'detector_exception'>(resolve => {
      const cancel = () => resolve('cancelled');
      if (signal?.aborted) { cancel(); return; }
      signal?.addEventListener('abort', cancel, { once: true });
      void Promise.resolve().then(async () => signal?.aborted ? 'cancelled' as const : rank(structuredClone(candidates), signal))
        .then(resolve, () => resolve('detector_exception')).finally(() => signal?.removeEventListener('abort', cancel));
    });
    if (typeof response === 'string' || 'failure' in response) {
      status = { status: 'unavailable', reason: typeof response === 'string' ? response : response.failure, candidates: contexts.size };
    } else {
      status = { status: 'completed', candidates: contexts.size };
      if (response.value.status === 'ranked') selected = response.value.selected;
    }
  }
  return {
    status,
    assessment({ proposal, phrase }: CheckedProposal): PhraseAssessment {
      if (!phrase) return 'not_evaluated';
      if (sameSpan(proposal.anchor, phrase.span)) return 'anchor_is_phrase';
      const id = spanKey(phrase.span);
      if (status.status !== 'completed' || !contexts.has(id)) return 'unavailable';
      const winner = selected.get(id);
      return !winner ? 'abstained' : winner.category === proposal.category ? 'agreement' : 'competing_category';
    },
  };
}
