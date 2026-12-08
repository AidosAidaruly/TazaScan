import { analyzeAllergensWithRules } from '../allergens/rule-based-detector';
import type { AllergenAnalysisResponse } from '../allergens/types';
import type { ProductRepository } from '../repositories/product.repository';
import { textLimits } from '../schemas/text-limits';

export class ProductAllergenAnalysisService {
  constructor(private readonly products: Pick<ProductRepository, 'findAllergenAnalysisProduct'>) {}

  async getById(id: string): Promise<AllergenAnalysisResponse> {
    let stage: 'database' | 'analysis' = 'database';
    try {
      const product = await this.products.findAllergenAnalysisProduct(id);
      if (!product) {
        return { error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found', retryable: false } };
      }

      stage = 'analysis';
      const texts = [product.ingredientsTextOriginal, product.ingredientsTextRu, product.ingredientsTextTranslatedRu];
      // Stored legacy rows can bypass the write validators. Keep evidence intact by
      // rejecting over-limit input before running the synchronous detector.
      if (texts.some((text) => text !== null && text.length > textLimits.ingredientsText) ||
          product.ingredients.length > textLimits.ingredientCount ||
          product.ingredients.some((entry) => entry.length > textLimits.ingredient)) {
        return {
          error: { code: 'ANALYSIS_FAILED', message: 'Stored ingredient input exceeds analysis limits', retryable: false }
        };
      }

      const { id: productId, lastVerifiedAt, ...ingredientFields } = product;
      return { data: analyzeAllergensWithRules({
        ...ingredientFields,
        productId,
        lastVerifiedAt: lastVerifiedAt?.toISOString() ?? null
      }) };
    } catch {
      console.error(JSON.stringify({ level: 'error', event: 'product_allergen_analysis_failed', stage }));
      return {
        error: { code: 'ANALYSIS_FAILED', message: 'Allergen analysis failed', retryable: stage === 'database' }
      };
    }
  }
}
