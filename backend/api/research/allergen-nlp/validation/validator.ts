import { performance } from 'node:perf_hooks';
import { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import { candidateLimits, enumerateCandidates, withinSourceLimits } from '../candidates';
import type { CandidatePhrase } from '../candidates';
import { categories, sameSpan } from '../contracts';
import type { Candidate, Category, Span } from '../contracts';
import type { IngredientAnalysisInput, OperationalFailure, SemanticAnalysisRequest, SemanticAnalysisResult, SemanticProposal } from '../engine/contracts';
import { modelIdentity } from '../engine/contracts';
import { contextCandidateLimit } from '../engine/engine';
import type { createExperimentalNlpEngine } from '../engine/engine';
import type { SelectedRank } from '../engine/rankings';
import { verifySpan } from '../evidence';

export const validatorVersion = 'semantic-context-v1';
export const validationArms = ['phrase', 'constraints', 'combined'] as const;
type Arm = typeof validationArms[number];
type Disposition = 'supported' | 'uncertain' | 'rejected';
type Reason = 'anchor_is_phrase' | 'phrase_agreement' | 'phrase_abstained' | 'phrase_competing_category' |
  'context_unavailable' | 'context_budget' | 'ambiguous_scope' | 'overlapping_assignments' |
  'plant_source_conflict' | 'unresolved_origin' | 'constraint_pass_through';
type Decision = { disposition: Disposition; reason: Reason };

type Assessment = {
  inputRevision: string; validatorVersion: typeof validatorVersion; reviewRequired: true;
  proposal: SemanticProposal; context: Span | null; contextRank: SelectedRank | null;
  arms: Record<Arm, Decision>;
};
type EvidenceError = 'candidate_unknown' | 'scope_mismatch' | 'anchor_mismatch' | 'proposal_metadata';
type InvalidProposal = { candidateId: string; reason: EvidenceError };
type GroundedProposal = { proposal: SemanticProposal; context: CandidatePhrase | null; contextId: string | null; same: boolean };
type Diagnostics = { contextCandidates: number; scheduledContextPasses: number; queueWaitMs: number; inferenceMs: number; validationMs: number };
type Outcome =
  | { status: 'validated'; assessments: readonly Assessment[]; invalidEvidence: readonly InvalidProposal[] }
  | { status: 'no_proposals' }
  | { status: 'invalid_evidence'; reason: 'input_revision' | 'source_mismatch' | 'model_identity' | 'proposal_limit' }
  | { status: 'failed'; phase: 'raw' | 'validation'; reason: OperationalFailure };
export type ValidationResult = Outcome & {
  validatorVersion: typeof validatorVersion; reviewRequired: true;
  raw: SemanticAnalysisResult; diagnostics: Diagnostics;
};

// These are narrow phrase constraints, not equivalence rules for product labels.
const namedPlantMilk = /^(?:(?:coconut|almond|rice|soy|oat) (?:milk|drink|beverage)|(?:кокосовое|миндальное|рисовое|соевое|овсяное) молоко)$/u;
const genericOrigin = /^(?:lecithin|emulsifier|albumin|plant protein|vegetable protein|лецитин|эмульгатор|альбумин|растительный белок|лецитин ұнтағы|өсімдік ақуызы)$/u;

const sameSource = (left: Span, right: Span) => left.field === right.field && left.index === right.index;
const contains = (phrase: Span, anchor: Span) => sameSource(phrase, anchor) && phrase.start <= anchor.start && phrase.end >= anchor.end;
const overlaps = (a: Span, b: Span) => sameSource(a, b) && a.start < b.end && b.start < a.end;

export function checkProposal(input: IngredientAnalysisInput, candidate: Candidate, proposal: SemanticProposal): EvidenceError | null {
  if (!proposal.anchor || !sameSpan(candidate.span, proposal.anchor) || !verifySpan(input, proposal.anchor)) return 'anchor_mismatch';
  if (candidate.scope.kind === 'negated' || candidate.scope.kind === 'unclear' || candidate.scope.kind !== proposal.scope?.kind) return 'scope_mismatch';
  if (candidate.scope.kind === 'precautionary' && (proposal.scope.kind !== 'precautionary' || !proposal.scope.qualifier ||
      !sameSpan(candidate.scope.qualifier, proposal.scope.qualifier) || !verifySpan(input, proposal.scope.qualifier))) return 'scope_mismatch';
  if (proposal.kind !== 'semantic_proposal' || proposal.reviewRequired !== true || !categories.includes(proposal.category) ||
      proposal.modelRevision !== modelIdentity.revision || proposal.configurationVersion !== modelIdentity.configurationVersion ||
      proposal.score?.kind !== 'cosine-similarity' || proposal.score.categoryRank !== 1 || !Number.isFinite(proposal.score.native) ||
      proposal.score.native < modelIdentity.decision.minimum || proposal.score.native > 1) return 'proposal_metadata';
  return null;
}

export function checkSourceConstraint(category: Category, normalizedPhrase: string):
  'plant_source_conflict' | 'unresolved_origin' | 'constraint_pass_through' {
  if (category === 'milk' && namedPlantMilk.test(normalizedPhrase)) return 'plant_source_conflict';
  if (genericOrigin.test(normalizedPhrase)) return 'unresolved_origin';
  return 'constraint_pass_through';
}

export function createSemanticValidator(engine: Pick<ReturnType<typeof createExperimentalNlpEngine>, 'analyzeIngredients' | 'rankContexts' | 'readiness'>) {
  async function validateProposals(input: IngredientAnalysisInput, originalResult: SemanticAnalysisResult, signal?: AbortSignal): Promise<ValidationResult> {
    const started = performance.now();
    const raw = structuredClone(originalResult);
    const diagnostics = { contextCandidates: 0, scheduledContextPasses: 0, queueWaitMs: 0, inferenceMs: 0, validationMs: 0 };
    const finish = (outcome: Outcome): ValidationResult => ({ ...outcome, raw, validatorVersion, reviewRequired: true,
      diagnostics: { ...diagnostics, validationMs: performance.now() - started } });
    const failed = (reason: OperationalFailure) => finish({ status: 'failed', phase: 'validation', reason });
    if (signal?.aborted) return failed('cancelled');
    if (raw.status === 'failed') return finish({ status: 'failed', phase: 'raw', reason: raw.reason });
    if (raw.status !== 'proposals') return finish({ status: 'no_proposals' });
    if (!withinSourceLimits(input) || raw.proposals.length > candidateLimits.candidates) return finish({ status: 'invalid_evidence', reason: 'proposal_limit' });
    const selection = selectIngredientSources(input);
    if (raw.inputRevision !== selection.inputRevision || raw.productId !== selection.productId) {
      return finish({ status: 'invalid_evidence', reason: 'input_revision' });
    }
    if (selection.status !== 'selected' || selection.alternatives.length || raw.coverage.source?.field !== selection.primary.field) {
      return finish({ status: 'invalid_evidence', reason: 'source_mismatch' });
    }
    if (raw.model.revision !== modelIdentity.revision || raw.model.configurationVersion !== modelIdentity.configurationVersion) {
      return finish({ status: 'invalid_evidence', reason: 'model_identity' });
    }
    const availability = engine.readiness();
    if (availability.state !== 'ready') return failed(availability.state === 'closed' ? 'shutdown' : 'model_unavailable');

    const phrases = new Map<string, CandidatePhrase>();
    const { candidates, issues } = enumerateCandidates(input, selection, phrases);
    if (issues.includes('unsupported_language_hint')) return finish({ status: 'invalid_evidence', reason: 'source_mismatch' });
    const indexed = new Map(candidates.map(candidate => [candidate.id, candidate]));
    const invalidEvidence: InvalidProposal[] = [];
    const eligible: GroundedProposal[] = [];
    const contexts = new Map<string, Candidate>();
    const seen = new Set<string>();
    for (const proposal of raw.proposals) {
      const candidate = indexed.get(proposal.candidateId);
      if (!candidate) {
        invalidEvidence.push({ candidateId: proposal.candidateId, reason: 'candidate_unknown' });
        continue;
      }
      const problem = checkProposal(input, candidate, proposal);
      if (problem || seen.has(proposal.candidateId)) {
        invalidEvidence.push({ candidateId: proposal.candidateId, reason: problem ?? 'proposal_metadata' });
        continue;
      }
      seen.add(proposal.candidateId);
      const phrase = phrases.get(proposal.candidateId);
      const context = phrase && contains(phrase.span, proposal.anchor) && verifySpan(input, phrase.span) ? phrase : null;
      const same = context !== null && sameSpan(context.span, proposal.anchor);
      const contextId = context ? [context.span.field, context.span.index ?? '-', context.span.start, context.span.end].join(':') : null;
      if (context && contextId && !same && !contexts.has(contextId) && contexts.size < contextCandidateLimit) {
        contexts.set(contextId, { ...candidate, id: contextId, span: context.span, context: context.span, normalizedText: context.normalizedText });
      }
      eligible.push({ proposal, context, contextId, same });
    }

    diagnostics.contextCandidates = contexts.size;
    let selected = new Map<string, SelectedRank>();
    if (contexts.size) {
      const response = await engine.rankContexts([...contexts.values()], signal);
      diagnostics.scheduledContextPasses = 1;
      diagnostics.queueWaitMs = response.queueWaitMs;
      diagnostics.inferenceMs = response.inferenceMs;
      if ('failure' in response) return failed(response.failure);
      if (response.value.status === 'ranked') selected = response.value.selected;
    }
    if (signal?.aborted) return failed('cancelled');

    const assessments = eligible.map(({ proposal, context, contextId, same }): Assessment => {
      const rank = same ? { category: proposal.category, score: proposal.score.native } : selected.get(contextId ?? '') ?? null;
      const conflict = eligible.some(({ proposal: other }) => overlaps(proposal.anchor, other.anchor) &&
        (proposal.category !== other.category || proposal.scope.kind !== other.scope.kind));
      const uncertain = (reason: Reason): Decision => ({ disposition: 'uncertain', reason });
      const supported = (reason: Reason): Decision => ({ disposition: 'supported', reason });
      let phrase: Decision;
      let constraints: Decision;
      if (proposal.scope.kind === 'ambiguous') phrase = constraints = uncertain('ambiguous_scope');
      else if (conflict) phrase = constraints = uncertain('overlapping_assignments');
      else if (!context) phrase = constraints = uncertain('context_unavailable');
      else {
        phrase = same ? supported('anchor_is_phrase') : !contexts.has(contextId!) ? uncertain('context_budget') :
          !rank ? uncertain('phrase_abstained') : rank.category === proposal.category ? supported('phrase_agreement') :
            uncertain('phrase_competing_category');
        const sourceConstraint = checkSourceConstraint(proposal.category, context.normalizedText);
        constraints = sourceConstraint === 'plant_source_conflict' ? { disposition: 'rejected', reason: sourceConstraint } :
          sourceConstraint === 'unresolved_origin' ? uncertain(sourceConstraint) : supported(sourceConstraint);
      }
      return { inputRevision: selection.inputRevision, validatorVersion, reviewRequired: true, proposal,
        context: context?.span ?? null, contextRank: rank, arms: { phrase, constraints,
          combined: constraints.disposition === 'supported' ? phrase : constraints } };
    });
    return finish({ status: 'validated', assessments, invalidEvidence });
  }

  return {
    validateProposals,
    async analyzeWithValidation({ input, signal }: SemanticAnalysisRequest) {
      const snapshot = structuredClone(input);
      const raw = await engine.analyzeIngredients({ input: snapshot, ...(signal ? { signal } : {}) });
      return validateProposals(snapshot, raw, signal);
    },
  };
}
