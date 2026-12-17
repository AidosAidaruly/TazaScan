import type { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import type { AllergenAnalysisCoverage, AllergenAnalysisInput, AllergenAnalysisResult } from '../../../src/allergens/types';
import type { OperationalFailure, SemanticAnalysisRequest, SemanticAnalysisResult } from '../engine/contracts';

export const hybridFoundationVersion = 'hybrid-foundation-v1';
export const hybridSnapshotVersion = 'hybrid-snapshot-v1';

type Completeness = 'complete' | 'partial' | 'unknown';
export type SnapshotQuality = Readonly<{
  ingredients: Completeness;
  warnings: Completeness;
  sourceConflict: 'none' | 'unverified' | 'confirmed' | 'unknown';
}>;

export type HybridSnapshot = Readonly<{
  version: typeof hybridSnapshotVersion;
  productId: string;
  inputRevision: string;
  snapshotId: string;
  input: AllergenAnalysisInput;
  selection: ReturnType<typeof selectIngredientSources>;
  quality: SnapshotQuality;
}>;

export type HybridAnalysisRequest = Readonly<{
  input: AllergenAnalysisInput;
  quality?: Partial<SnapshotQuality>;
  signal?: AbortSignal;
}>;

export type RuleDetector = (input: AllergenAnalysisInput) => AllergenAnalysisResult;
export type SemanticDetector = (request: SemanticAnalysisRequest) => Promise<SemanticAnalysisResult>;

export type SnapshotError = 'invalid_input' | 'source_limit' | 'invalid_quality';
export type IntegrityFault = 'product_id_mismatch' | 'input_revision_mismatch' | 'method_identity_mismatch';

type NotReturned =
  | { state: 'skipped'; reason: 'invalid_snapshot' | 'caller_cancelled' }
  | { state: 'invalid_identity'; faults: readonly IntegrityFault[] }
  | { state: 'failed'; reason: 'detector_exception' | 'invalid_detector_response' };
type Returned<T> = { state: 'returned'; snapshotId: string; output: T };
type SemanticFailure = Extract<SemanticAnalysisResult, { status: 'failed' }>;
type UnsupportedSemantic = Extract<SemanticAnalysisResult, { status: 'unsupported_input' }>;

export type RulePhase = NotReturned | Returned<AllergenAnalysisResult>;
export type SemanticPhase = NotReturned
  | Returned<Exclude<SemanticAnalysisResult, SemanticFailure | UnsupportedSemantic>>
  | { state: 'unsupported'; output: UnsupportedSemantic; identity: 'matched' | 'unavailable' }
  | { state: 'failed'; reason: OperationalFailure; output: SemanticFailure; identity: 'matched' | 'unavailable' }
  | { state: 'cancelled'; reason: 'caller_cancelled' };

export type HybridCoverage = Readonly<{
  rules: AllergenAnalysisCoverage | null;
  semantic: SemanticAnalysisResult['coverage'] | null;
  semanticEligibility: 'eligible' | 'ineligible' | 'unknown';
  sourceComparison: 'same_field' | 'different_fields' | 'not_comparable';
}>;

export type HybridFoundationResult = Readonly<{
  version: typeof hybridFoundationVersion;
  input: { status: 'valid'; snapshot: HybridSnapshot } | { status: 'invalid'; reason: SnapshotError };
  status: 'phases_returned' | 'native_fallback' | 'failed' | 'cancelled' | 'invalid_input' | 'integrity_fault';
  rules: RulePhase;
  semantic: SemanticPhase;
  semanticUse: 'review_only';
  fusion: 'not_implemented';
  coverage: HybridCoverage;
  diagnostics: Readonly<{
    semanticInvoked: boolean;
    nativeFallback: boolean;
    rulesMs: number | null;
    semanticMs: number | null;
    totalMs: number;
  }>;
}>;
