import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import { adapterResponse } from '../adapters';
import { candidateLimits, enumerateCandidates, withinSourceLimits } from '../candidates';
import { categories } from '../contracts';
import type { Span } from '../contracts';
import { verifySpan } from '../evidence';
import { engineVersion, modelIdentity } from './contracts';
import type { CandidateScope, EngineDiagnostics, SemanticAnalysisRequest, SemanticAnalysisResult, SemanticCandidate,
  SemanticOutcome, SemanticProposal, SemanticRuntime } from './contracts';
import { RuntimeFault, RuntimeSession } from './lifecycle';
import type { RuntimeLimits } from './lifecycle';

const inputShape = z.strictObject({
  productId: z.string().max(256).refine(value => value.trim().length > 0),
  ingredients: z.array(z.string()).max(candidateLimits.sourceCount),
  ingredientsTextOriginal: z.string().nullable(), ingredientsTextOriginalLanguage: z.string().max(64).nullable(),
  ingredientsTextRu: z.string().nullable(), ingredientsTextTranslatedRu: z.string().nullable(),
  source: z.string().max(256).nullable(), dataStatus: z.enum(['unverified', 'community', 'verified']),
  lastVerifiedAt: z.iso.datetime({ offset: true }).nullable(),
});

type Evaluated = Extract<SemanticOutcome, { status: 'proposals' | 'abstained' | 'empty' }>;

export function createExperimentalNlpEngine(runtime: SemanticRuntime, limits?: Partial<RuntimeLimits>) {
  const session = new RuntimeSession(runtime, limits);
  return {
    initialize: () => session.initialize(),
    readiness: () => session.readiness(),
    shutdown: () => session.shutdown(),
    async analyzeIngredients({ input, signal }: SemanticAnalysisRequest): Promise<SemanticAnalysisResult> {
      const entered = performance.now();
      const diagnostics: EngineDiagnostics = {
        enumeratedCandidates: 0, eligibleCandidates: 0, acceptedProposals: 0, abstainedCandidates: 0,
        rejected: { negated_scope: 0, unclear_scope: 0, invalid_evidence: 0, invalid_model_response: 0 },
        queueWaitMs: 0, inferenceMs: 0, totalMs: 0,
      };
      const limitations = new Set(['review_only', 'limited_category_and_language_coverage', 'exact_slices_do_not_confirm_source_identity']);
      const coverage: SemanticAnalysisResult['coverage'] = { source: null, categories: [...categories], limitations: [] };
      let productId: string | null = null;
      let inputRevision: string | null = null;
      const finish = (outcome: SemanticOutcome): SemanticAnalysisResult => ({
        ...outcome, engineVersion, model: structuredClone(modelIdentity), availability: session.readiness(), productId, inputRevision,
        coverage: { ...coverage, limitations: [...limitations] }, diagnostics: { ...diagnostics, totalMs: performance.now() - entered },
      });
      if (signal?.aborted) return finish({ status: 'failed', reason: 'cancelled', proposals: [] });
      if (Array.isArray(input?.ingredients) && input.ingredients.length > candidateLimits.sourceCount) {
        return finish({ status: 'unsupported_input', reason: 'source_limit', proposals: [] });
      }
      const request = inputShape.safeParse(input);
      if (!request.success) return finish({ status: 'unsupported_input', reason: 'invalid_input', proposals: [] });
      productId = request.data.productId;
      if (!withinSourceLimits(request.data)) return finish({ status: 'unsupported_input', reason: 'source_limit', proposals: [] });

      const selection = selectIngredientSources(request.data);
      inputRevision = selection.inputRevision;
      if (selection.status === 'unavailable') return finish({ status: 'insufficient_data', reason: selection.reason, proposals: [] });
      coverage.source = { field: selection.primary.field, incomplete: selection.primary.incomplete, provenance: selection.provenance,
        entries: selection.primary.sources.map(({ reference, languageHint }) => ({ reference, languageHint })) };
      if (selection.alternatives.length) {
        for (const alternative of selection.alternatives) limitations.add(alternative.comparison);
        return finish({ status: 'unsupported_input', reason: 'source_conflict', proposals: [] });
      }
      if (coverage.source.entries.some(({ languageHint }) => /^mul(?:-|$)/iu.test(languageHint?.trim() ?? ''))) {
        limitations.add('mixed_language_research_scope');
      }
      const { candidates, issues } = enumerateCandidates(request.data, selection);
      diagnostics.enumeratedCandidates = candidates.length;
      for (const issue of issues) limitations.add(issue);
      if (issues.includes('unsupported_language_hint')) return finish({ status: 'unsupported_input', reason: 'unsupported_language', proposals: [] });

      const entries = coverage.source.entries.map(entry => entry.reference);
      const sameSource = (a: Pick<Span, 'field' | 'index'>, b: Pick<Span, 'field' | 'index'>) => a.field === b.field && a.index === b.index;
      const eligible = new Map<string, { candidate: SemanticCandidate; scope: CandidateScope }>();
      for (const candidate of candidates) {
        const { scope, span } = candidate;
        if (scope.kind === 'negated' || scope.kind === 'unclear') {
          diagnostics.rejected[scope.kind === 'negated' ? 'negated_scope' : 'unclear_scope']++;
          continue;
        }
        if (!entries.some(entry => sameSource(entry, span)) || !verifySpan(request.data, span) ||
            (scope.kind === 'precautionary' && (!sameSource(span, scope.qualifier) || !verifySpan(request.data, scope.qualifier)))) {
          diagnostics.rejected.invalid_evidence++;
          continue;
        }
        eligible.set(candidate.id, { candidate, scope: scope.kind === 'precautionary' ? scope : { kind: scope.kind } });
      }
      diagnostics.eligibleCandidates = eligible.size;
      if (!eligible.size) return finish({ status: 'abstained', reason: 'no_eligible_candidates', proposals: [] });

      const scheduled = await session.schedule(async (runtimeSignal): Promise<Evaluated> => {
        const response = adapterResponse.safeParse(await runtime.predict(
          structuredClone([...eligible.values()].map(item => item.candidate)), runtimeSignal));
        const invalid = () => {
          diagnostics.rejected.invalid_model_response++;
          throw new RuntimeFault('invalid_model_response');
        };
        runtimeSignal.throwIfAborted();
        if (!response.success) return invalid();
        if (response.data.status === 'failed') {
          const workerFailure = runtime.failure();
          if (response.data.reason === 'invalid_response' || workerFailure === 'invalid_model_response') return invalid();
          const fault = { inference: 'inference_error', timeout: 'inference_timeout', unavailable: 'model_unavailable' } as const;
          throw new RuntimeFault(workerFailure ?? fault[response.data.reason]);
        }
        if (response.data.status === 'abstained') {
          diagnostics.abstainedCandidates = eligible.size;
          return { status: 'abstained', reason: 'model_abstained', proposals: [] };
        }
        if (!response.data.predictions.length) return { status: 'empty', proposals: [] };

        const ranked = new Map<string, Map<string, { score: number; selected: boolean }>>();
        for (const prediction of response.data.predictions) {
          const { candidateId, category, score, selected, statement } = prediction;
          if (!eligible.has(candidateId) || statement !== undefined || score === undefined || Math.abs(score) > 1 || selected === undefined) return invalid();
          const scores = ranked.get(candidateId) ?? new Map();
          if (scores.has(category)) return invalid();
          scores.set(category, { score, selected });
          ranked.set(candidateId, scores);
        }
        const proposals: SemanticProposal[] = [];
        for (const [candidateId, { candidate, scope }] of eligible) {
          const scores = ranked.get(candidateId);
          if (!scores || scores.size !== categories.length) return invalid();
          const selected = categories.filter(category => scores.get(category)?.selected);
          if (selected.length > 1) return invalid();
          const [category] = selected;
          if (!category) continue;
          const { score } = scores.get(category)!;
          if (score < modelIdentity.decision.minimum || categories.some(rival => rival !== category &&
            score - scores.get(rival)!.score < modelIdentity.decision.margin)) return invalid();
          proposals.push({ kind: 'semantic_proposal', reviewRequired: true, candidateId, category,
            anchor: candidate.span, scope, score: { kind: modelIdentity.scoreKind, native: score, categoryRank: 1 },
            modelRevision: modelIdentity.revision, configurationVersion: modelIdentity.configurationVersion });
        }
        diagnostics.acceptedProposals = proposals.length;
        diagnostics.abstainedCandidates = eligible.size - proposals.length;
        const [first, ...rest] = proposals;
        return first ? { status: 'proposals', proposals: [first, ...rest] }
          : { status: 'abstained', reason: 'below_selection_policy', proposals: [] };
      }, signal);

      diagnostics.queueWaitMs = scheduled.queueWaitMs;
      diagnostics.inferenceMs = scheduled.inferenceMs;
      if ('value' in scheduled) return finish(scheduled.value);
      diagnostics.acceptedProposals = 0;
      diagnostics.abstainedCandidates = 0;
      return finish({ status: 'failed', reason: scheduled.failure, proposals: [] });
    },
  };
}
