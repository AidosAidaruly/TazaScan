import { sameSpan } from '../contracts';
import type { SemanticPhase } from './contracts';
import type { EvidenceOccurrence, HybridFusionResult, Projection, ProposalDecision } from './fusion-contracts';
import { createHybridFusion } from './fusion';
import { containsSpan, isOriginalSpan, project, sameQualifier } from './occurrences';

export const controlledPolicy = {
  version: 'evidence-fusion-reference-preserving-v2',
  deterministic: 'historical-reference-only-projection',
  semantic: 'historical-supported-exact-reference-occurrence',
  cancellation: 'withhold-projection',
} as const;

type Attribution = {
  decision: ProposalDecision;
  kind: 'nlp_supports_native' | 'nlp_retrieves_reference' | 'no_equivalent_reference_occurrence' |
    'unsupported' | 'unresolved' | 'rejected';
  occurrence?: EvidenceOccurrence;
};

export type ControlledFusionResult = {
  policyVersion: typeof controlledPolicy.version;
  historical: HybridFusionResult;
  semanticAvailability: SemanticPhase['state'] | 'cancelled';
  semanticOutcome: 'proposals' | 'empty' | 'abstained' | 'insufficient_data' | 'unsupported_input' | 'failed' | null;
  projection: Projection;
  projectionUse: 'not_evaluated' | 'deterministic_only' | 'grounded_semantic_attribution';
  attribution: readonly Attribution[];
};

const sameOccurrence = (a: EvidenceOccurrence, b: EvidenceOccurrence) =>
  a.category === b.category && a.statement === b.statement && sameSpan(a.mention, b.mention) &&
  sameQualifier(a.qualifier, b.qualifier);

/** Accepts only the internal result of the historical orchestrator for the same request. */
export function preserveReferenceProjection(historical: HybridFusionResult, signal?: AbortSignal): ControlledFusionResult {
  const { foundation, referenceOnly, hybrid, decisions } = historical;
  const { semantic } = foundation;
  const cancelled = !!signal?.aborted || foundation.status === 'cancelled' ||
    (hybrid.status === 'not_evaluated' && hybrid.reason === 'cancelled');
  const base = {
    policyVersion: controlledPolicy.version, historical,
    semanticAvailability: cancelled ? 'cancelled' as const : semantic.state,
    semanticOutcome: !cancelled && 'output' in semantic ? semantic.output.status : null,
  };
  if (cancelled) return { ...base, projection: {
    status: 'not_evaluated', version: referenceOnly.version, reviewRequired: true, reason: 'cancelled',
  }, projectionUse: 'not_evaluated', attribution: [] };
  if (referenceOnly.status !== 'projected' || foundation.input.status !== 'valid') {
    return { ...base, projection: referenceOnly, projectionUse: 'not_evaluated', attribution: [] };
  }

  const { snapshot } = foundation.input;
  const additions: EvidenceOccurrence[] = [];
  const attribution = decisions.map((decision): Attribution => {
    if (decision.disposition === 'rejected') return { decision, kind: 'rejected' };
    if (decision.disposition === 'uncertain') return { decision,
      kind: decision.reason === 'positive_support_missing' || decision.reason === 'context_unavailable' ? 'unsupported' : 'unresolved' };
    const { proposal, referenceId, phrase } = decision;
    if (hybrid.status === 'projected' && semantic.state === 'returned' && semantic.snapshotId === snapshot.snapshotId &&
        semantic.output.status === 'proposals' && referenceId && phrase && isOriginalSpan(snapshot, phrase) &&
        containsSpan(phrase, proposal.anchor) && proposal.scope.kind !== 'ambiguous') {
      const qualifier = proposal.scope.kind === 'precautionary' ? proposal.scope.qualifier : undefined;
      for (const occurrence of hybrid.occurrences) {
        if (occurrence.category !== proposal.category || occurrence.statement !== proposal.scope.kind ||
            !sameQualifier(occurrence.qualifier, qualifier)) continue;
        const evidence = occurrence.evidence.find(item => item.method === 'nlp' &&
          item.proposalId === proposal.candidateId && item.referenceId === referenceId &&
          sameSpan(item.anchor, proposal.anchor) && sameQualifier(item.qualifier, qualifier));
        if (!evidence || !isOriginalSpan(snapshot, evidence.anchor) ||
            (qualifier && !isOriginalSpan(snapshot, qualifier))) continue;
        const equivalent = referenceOnly.occurrences.find(item => sameOccurrence(item, occurrence) &&
          item.evidence.some(support => support.method === 'reference' && support.referenceId === referenceId &&
            sameSpan(support.anchor, phrase) && sameQualifier(support.qualifier, qualifier)));
        if (!equivalent) continue;
        additions.push({ ...equivalent, evidence: [evidence] });
        return { decision, occurrence: equivalent, kind: equivalent.evidence.some(item => item.method === 'rule')
          ? 'nlp_supports_native' : 'nlp_retrieves_reference' };
      }
    }
    return { decision, kind: 'no_equivalent_reference_occurrence' };
  });
  return { ...base, attribution,
    projection: additions.length ? project([...referenceOnly.occurrences, ...additions]) : referenceOnly,
    projectionUse: additions.length ? 'grounded_semantic_attribution' : 'deterministic_only' };
}

export function createControlledFusion(detectors: Parameters<typeof createHybridFusion>[0]) {
  const historical = createHybridFusion(detectors);
  return { async analyze(request: Parameters<typeof historical.analyze>[0]) {
    return preserveReferenceProjection(await historical.analyze(request), request.signal);
  } };
}
