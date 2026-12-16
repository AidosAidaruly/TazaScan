import type { IngredientSourceReference } from '../../../src/allergens/ingredient-source';
import type { AllergenAnalysisInput, InsufficientIngredientReason } from '../../../src/allergens/types';
import type { Candidate, Category, Scope, Span } from '../contracts';
import { e5Artifact, e5Descriptions, e5Policies, e5Runtime } from '../e5';

export const engineVersion = 'experimental-nlp-v1';
export const modelIdentity = {
  id: 'multilingual-e5-small', upstream: 'intfloat/multilingual-e5-small',
  upstreamRevision: e5Artifact.upstreamRevision, repository: e5Artifact.repository, revision: e5Artifact.revision,
  configurationVersion: 'e5-initial-v1', descriptionsVersion: e5Descriptions.version, policy: 'initial',
  decision: { ...e5Policies.initial }, runtime: { ...e5Runtime }, scoreKind: 'cosine-similarity',
} as const;

export type IngredientAnalysisInput = AllergenAnalysisInput;
export type SemanticAnalysisRequest = { input: IngredientAnalysisInput; signal?: AbortSignal };
export type SemanticCandidate = Candidate;
export type OriginalEvidence = Span;
export type CandidateScope = { kind: 'direct' | 'ambiguous' } | Extract<Scope, { kind: 'precautionary' }>;
export type SelectedIngredientSource = {
  field: IngredientSourceReference['field'];
  entries: readonly { reference: IngredientSourceReference; languageHint: string | null }[];
  incomplete: boolean;
  provenance: Pick<IngredientAnalysisInput, 'source' | 'dataStatus' | 'lastVerifiedAt'>;
};

export type OperationalFailure = 'queue_saturated' | 'queue_timeout' | 'initialization_timeout' | 'inference_timeout' |
  'worker_crash' | 'invalid_model_response' | 'artifact_missing' | 'artifact_invalid' | 'runtime_incompatible' |
  'model_unavailable' | 'inference_error' | 'cancelled' | 'shutdown';
export type ModelAvailability =
  | { state: 'uninitialized' | 'initializing' | 'closed' }
  | { state: 'ready'; initializationMs: number; childPeakRssKiB: number | null }
  | { state: 'unavailable'; reason: OperationalFailure };

export type SemanticProposal = {
  kind: 'semantic_proposal'; reviewRequired: true;
  candidateId: string; category: Category; anchor: OriginalEvidence; scope: CandidateScope;
  score: { kind: 'cosine-similarity'; native: number; categoryRank: 1 };
  modelRevision: string; configurationVersion: string;
};

export type EngineDiagnostics = {
  enumeratedCandidates: number; eligibleCandidates: number; acceptedProposals: number; abstainedCandidates: number;
  rejected: { negated_scope: number; unclear_scope: number; invalid_evidence: number; invalid_model_response: number };
  queueWaitMs: number; inferenceMs: number; totalMs: number;
};

export type SemanticOutcome =
  | { status: 'proposals'; proposals: readonly [SemanticProposal, ...SemanticProposal[]] }
  | { status: 'empty'; proposals: readonly [] }
  | { status: 'abstained'; reason: 'no_eligible_candidates' | 'model_abstained' | 'below_selection_policy'; proposals: readonly [] }
  | { status: 'insufficient_data'; reason: InsufficientIngredientReason; proposals: readonly [] }
  | { status: 'unsupported_input'; reason: 'invalid_input' | 'source_limit' | 'source_conflict' | 'unsupported_language'; proposals: readonly [] }
  | { status: 'failed'; reason: OperationalFailure; proposals: readonly [] };

export type SemanticAnalysisResult = SemanticOutcome & {
  engineVersion: typeof engineVersion;
  model: typeof modelIdentity;
  availability: ModelAvailability;
  productId: string | null;
  inputRevision: string | null;
  coverage: { source: SelectedIngredientSource | null; categories: readonly Category[]; limitations: readonly string[] };
  diagnostics: EngineDiagnostics;
};

export type SemanticRuntime = {
  initialize(signal: AbortSignal): Promise<void>;
  predict(candidates: readonly SemanticCandidate[], signal: AbortSignal): Promise<unknown>;
  failure(): OperationalFailure | null;
  peakRssKiB(): number | null;
  close(): void | Promise<void>;
};
