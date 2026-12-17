import type { Category, Cell, Finding, Span, Statement } from '../contracts';
import type { OperationalFailure, SemanticProposal } from '../engine/contracts';
import type { createExperimentalNlpEngine } from '../engine/engine';
import type { checkProposal } from '../validation/validator';
import type { HybridFoundationResult } from './contracts';

export const fusionPolicyVersion = 'evidence-fusion-v1';
export const projectionVersion = 'typed-occurrences-v1';
export const referenceVersion = 'ingredient-relations-en-v1';

export type ContextRanker = ReturnType<typeof createExperimentalNlpEngine>['rankContexts'];
export type EvidenceOccurrence = Finding & {
  phrase?: Span;
  evidence: readonly EvidenceAttribution[];
};

export type EvidenceAttribution =
  | { method: 'rule'; nativeGroup: number; anchor: Span; qualifier?: Span }
  | { method: 'nlp'; proposalId: string; referenceId: string; anchor: Span; qualifier?: Span }
  | { method: 'reference'; referenceId: string; anchor: Span; qualifier?: Span };

export type NativeEvidenceIssue = {
  nativeGroup: number;
  reason: 'invalid_source_slice' | 'unverified_native_scope' | 'method_identity_mismatch';
  evidenceIndex?: number;
};

export type ContextValidation =
  | { status: 'not_needed' | 'not_requested' }
  | { status: 'completed'; candidates: number }
  | { status: 'unavailable'; reason: OperationalFailure | 'detector_exception'; candidates: number };

export type PhraseAssessment =
  | 'not_evaluated' | 'anchor_is_phrase' | 'agreement' | 'abstained' | 'competing_category' | 'unavailable';
export type FusionReason = NonNullable<ReturnType<typeof checkProposal>> |
  'negated_scope' | 'source_conflict' | 'source_mismatch' | 'proposal_limit' | 'duplicate_proposal' |
  'context_unavailable' | 'ambiguous_scope' | 'plant_source_conflict' | 'unresolved_origin' |
  'positive_support_missing' | 'overlapping_assignments' |
  'category_conflict' | 'scope_disagreement' | 'qualifier_disagreement' | 'ambiguous_native_scope' |
  'same_occurrence' | 'positive_relationship' | 'resolved_lexical_ambiguity';

export type ProposalDecision = {
  proposal: SemanticProposal;
  phrase?: Span;
  referenceId?: string;
  sourceConstraint?: 'plant_source_conflict' | 'unresolved_origin' | 'constraint_pass_through';
  phraseAssessment: PhraseAssessment;
  reviewRequired: true;
  disposition: 'supported' | 'uncertain' | 'rejected';
  reason: FusionReason;
};

export type Projection = {
  version: typeof projectionVersion;
  reviewRequired: true;
} & (
  | { status: 'projected'; occurrences: readonly EvidenceOccurrence[]; cells: readonly Cell[] }
  | { status: 'not_evaluated'; reason: 'cancelled' | 'invalid_input' | 'native_invalid' | 'native_unavailable' | 'native_evidence_invalid' |
      'insufficient_data' | 'semantic_failed' | 'semantic_invalid' | 'semantic_unsupported' }
);

export type HybridFusionResult = {
  policyVersion: typeof fusionPolicyVersion;
  referenceVersion: typeof referenceVersion;
  foundation: HybridFoundationResult;
  ruleOccurrences: readonly EvidenceOccurrence[];
  nativeEvidenceIssues: readonly NativeEvidenceIssue[];
  contextValidation: ContextValidation;
  decisions: readonly ProposalDecision[];
  hybrid: Projection;
  referenceOnly: Projection;
};

export type ScopedOccurrence = { category: Category; statement: Statement; mention: Span; phrase?: Span; qualifier?: Span };
