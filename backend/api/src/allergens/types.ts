import type { AllergenCategoryId } from './taxonomy';

/** Stored ingredient representations and provenance from the selected product. */
export type AllergenAnalysisInput = {
  readonly productId: string;
  readonly ingredients: readonly string[];
  readonly ingredientsTextOriginal: string | null;
  /** Stored language hint. The text can be mixed, unknown, or mislabeled. */
  readonly ingredientsTextOriginalLanguage: string | null;
  readonly ingredientsTextRu: string | null;
  /** Available for display assistance only. Evidence locations exclude this field. */
  readonly ingredientsTextTranslatedRu: string | null;
  readonly source: string | null;
  readonly dataStatus: 'unverified' | 'community' | 'verified';
  /** ISO 8601 timestamp when verification was recorded. */
  readonly lastVerifiedAt: string | null;
};

export type AllergenAnalysisMode = 'rules' | 'hybrid';
export type AllergenDetectionMethod = 'rule' | 'nlp' | 'both';

export type AllergenEvidenceLocation = {
  /** Zero-based, inclusive UTF-16 offset in the unchanged source string. */
  start: number;
  /** Exclusive UTF-16 offset in the same string. */
  end: number;
} & (
  | { field: 'ingredientsTextOriginal' | 'ingredientsTextRu'; index?: never }
  | { field: 'ingredients'; index: number }
);

export type AllergenEvidence<Role extends 'mention' | 'qualifier' | 'context' = 'mention' | 'qualifier' | 'context'> =
  AllergenEvidenceLocation & {
    /** Exact source slice from start to end, before any normalization. */
    quote: string;
    role: Role;
  };

type AllergenFindingDetails = {
  categoryId: AllergenCategoryId;
  method: AllergenDetectionMethod;
  methodologyVersion: string;
};

type SupportedAllergenFinding = AllergenFindingDetails & (
  | { statement: 'direct'; evidence: [AllergenEvidence<'mention'>, ...AllergenEvidence[]] }
  | {
      statement: 'precautionary';
      evidence: [AllergenEvidence<'mention'>, AllergenEvidence<'qualifier'>, ...AllergenEvidence[]];
    }
);

export type AllergenFinding = SupportedAllergenFinding | (AllergenFindingDetails & {
  statement: 'ambiguous';
  evidence: [AllergenEvidence<'mention'>, ...AllergenEvidence[]];
});

export type AllergenReviewReason =
  | 'source_conflict'
  | 'source_equivalence_unverified'
  | 'alternative_ingredient'
  | 'ambiguous_ingredient'
  | 'precautionary_scope_unclear'
  | 'partial_ingredient_information'
  | 'unsupported_clause_language'
  | 'unrecognized_clause_content'
  | 'evidence_unmappable'
  | 'threshold_unknown';

export type InsufficientIngredientReason =
  | 'missing_ingredients'
  | 'placeholder_only'
  | 'generated_translation_only'
  | 'unusable_ingredient_information';

export type AllergenAnalysisCoverage = {
  readonly categoryIds: readonly AllergenCategoryId[];
  readonly languageCapabilities: readonly { language: 'en' | 'ru' | 'kk'; coverage: 'limited' }[];
  readonly input: 'unavailable' | 'recognized_vocabulary' | 'partial_or_uncertain' | 'unrecognized';
  readonly sourceField: AllergenEvidenceLocation['field'] | null;
  readonly languageHints: readonly string[];
  readonly observedScripts: readonly ('latin' | 'cyrillic' | 'other')[];
};

export type AllergenAnalysisResult = {
  productId: string;
  /** Fingerprint of the ingredient inputs used for this result. */
  inputRevision: string;
  mode: AllergenAnalysisMode;
  methodologyVersion: string;
  coverage: AllergenAnalysisCoverage;
} & (
  // An empty completed result describes the supported analysis of the supplied text.
  | { status: 'completed'; findings: SupportedAllergenFinding[]; reasons: [] }
  | { status: 'needs_review'; findings: AllergenFinding[]; reasons: [AllergenReviewReason, ...AllergenReviewReason[]] }
  | { status: 'insufficient_data'; findings: []; reasons: [InsufficientIngredientReason, ...InsufficientIngredientReason[]] }
);

export type AllergenAnalysisError = {
  code: 'PRODUCT_NOT_FOUND' | 'NLP_UNAVAILABLE' | 'ANALYSIS_FAILED';
  message: string;
  retryable: boolean;
};

export type AllergenAnalysisResponse =
  | { data: AllergenAnalysisResult; error?: never }
  | { error: AllergenAnalysisError; data?: never };
