import { describe, expectTypeOf, it } from 'vitest';
import type {
  AllergenAnalysisError,
  AllergenAnalysisResponse,
  AllergenAnalysisResult,
  AllergenEvidenceLocation,
  AllergenFinding
} from './types';

describe('allergen analysis contracts', () => {
  it('anchors evidence to unchanged source text or an indexed ingredient entry', () => {
    expectTypeOf<{ field: 'ingredientsTextOriginal'; start: 0; end: 4 }>()
      .toExtend<AllergenEvidenceLocation>();
    expectTypeOf<{ field: 'ingredients'; index: 0; start: 0; end: 4 }>()
      .toExtend<AllergenEvidenceLocation>();
    expectTypeOf<{ field: 'ingredients'; start: 0; end: 4 }>()
      .not.toExtend<AllergenEvidenceLocation>();
    expectTypeOf<{ field: 'ingredientsTextTranslatedRu'; start: 0; end: 4 }>()
      .not.toExtend<AllergenEvidenceLocation>();
  });

  it('requires mention evidence and a qualifier for precautionary findings', () => {
    type PrecautionaryEvidence = Extract<AllergenFinding, { statement: 'precautionary' }>['evidence'];
    expectTypeOf<AllergenFinding['evidence'][0]['role']>().toEqualTypeOf<'mention'>();
    expectTypeOf<PrecautionaryEvidence[1]['role']>().toEqualTypeOf<'qualifier'>();
    expectTypeOf<[]>().not.toExtend<AllergenFinding['evidence']>();
    expectTypeOf<[PrecautionaryEvidence[0]]>().not.toExtend<PrecautionaryEvidence>();
  });

  it('distinguishes an empty completed result from review, missing data and operational failure', () => {
    type Completed = Extract<AllergenAnalysisResult, { status: 'completed' }>;
    type Review = Extract<AllergenAnalysisResult, { status: 'needs_review' }>;
    type Insufficient = Extract<AllergenAnalysisResult, { status: 'insufficient_data' }>;
    expectTypeOf<[]>().toExtend<Completed['findings']>();
    expectTypeOf<Completed['findings'][number]['statement']>().toEqualTypeOf<'direct' | 'precautionary'>();
    expectTypeOf<Review['findings'][number]['statement']>().toEqualTypeOf<'direct' | 'precautionary' | 'ambiguous'>();
    expectTypeOf<[]>().not.toExtend<Review['reasons']>();
    expectTypeOf<Insufficient['findings']>().toEqualTypeOf<[]>();
    expectTypeOf<[]>().not.toExtend<Insufficient['reasons']>();
    expectTypeOf<{ error: AllergenAnalysisError }>().toExtend<AllergenAnalysisResponse>();
    expectTypeOf<{ data: Completed; error: AllergenAnalysisError }>().not.toExtend<AllergenAnalysisResponse>();
  });
});
