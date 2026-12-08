import type { Express } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fingerprintIngredientInput } from '../allergens/ingredient-source';
import { analyzeAllergensWithRules } from '../allergens/rule-based-detector';
import type { AllergenAnalysisResult } from '../allergens/types';
import type { Product } from '../generated/prisma/client';
import { textLimits } from '../schemas/text-limits';

// Exercise createApp, real routes, repository selection, service and detector
// over HTTP. Only the Prisma client is mocked, except for the detector failure case.
const database = vi.hoisted(() => ({
  product: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  $transaction: vi.fn()
}));
vi.mock('../prisma/client', () => ({ prisma: database }));
vi.mock('../allergens/rule-based-detector', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../allergens/rule-based-detector')>();
  return { ...actual, analyzeAllergensWithRules: vi.fn(actual.analyzeAllergensWithRules) };
});

const id = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const barcode = '5449000131836';
const now = new Date('2026-12-01T08:00:00Z');
const methodology = 'rules-v2/eaeu-allergens-v1/demo-dictionary-v1';
const categories = ['milk', 'soy', 'egg', 'gluten_cereals', 'peanut'];
const path = `/products/${id}/allergen-analysis`;
const ingredientSelect = {
  id: true, ingredients: true, ingredientsTextOriginal: true, ingredientsTextOriginalLanguage: true,
  ingredientsTextRu: true, ingredientsTextTranslatedRu: true, source: true, dataStatus: true, lastVerifiedAt: true
} as const;
let app: Express;

function product(overrides: Partial<Product> = {}): Product {
  return {
    id, barcode, name: 'Example product', brand: null, category: 'General food',
    ingredients: [], ingredientsTextOriginal: null, ingredientsTextOriginalLanguage: null,
    ingredientsTextRu: null, ingredientsTextTranslatedRu: null, ingredientsTranslationSource: null,
    ingredientsTranslatedAt: null, source: 'test label', dataStatus: 'community', lastVerifiedAt: now,
    servingType: 'per100g', energyKcal: 100, protein: 2, carbohydrates: 20, sugars: 4,
    fat: 4, saturatedFat: 1, fiber: 2, salt: 0.1, officialNutriScoreCategory: 'general_food',
    fruitVegetableLegumePercent: null, containsNonSugarSweeteners: null, healthScore: 0,
    calculatedScore: null, calculatedGrade: null, scoreStatus: 'insufficient_data',
    scoreAlgorithm: null, scoreVersion: null, scoreCalculatedAt: null, scoreDetails: null,
    manualScoreOverride: null, manualOverrideReason: null, manualOverrideAt: null,
    imageUrl: null, canonicalProductFamilyId: null, createdAt: now, updatedAt: now,
    ...overrides
  };
}

function storedProducts(...rows: Product[]) {
  database.product.findUnique.mockImplementation(async ({ where, select }) => {
    const row = rows.find((value) => value.id === where.id || value.barcode === where.barcode);
    if (!row || !select) return row ?? null;
    return Object.fromEntries(Object.keys(select).map((key) => [key, row[key as keyof Product]]));
  });
  database.product.findMany.mockResolvedValue(rows);
  database.product.count.mockResolvedValue(rows.length);
  database.$transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));
}

function checkEvidence(data: AllergenAnalysisResult, row: Product) {
  for (const finding of data.findings) {
    expect(finding.methodologyVersion).toBe(methodology);
    expect(finding.evidence[0].role).toBe('mention');
    if (finding.statement === 'precautionary') expect(finding.evidence[1].role).toBe('qualifier');
    for (const evidence of finding.evidence) {
      const source = evidence.field === 'ingredients' ? row.ingredients[evidence.index] : row[evidence.field];
      expect(typeof source).toBe('string');
      expect(Number.isSafeInteger(evidence.start) && Number.isSafeInteger(evidence.end)).toBe(true);
      expect(evidence.start).toBeGreaterThanOrEqual(0);
      expect(evidence.end).toBeGreaterThan(evidence.start);
      expect(evidence.end).toBeLessThanOrEqual(source!.length);
      expect(source!.slice(evidence.start, evidence.end)).toBe(evidence.quote);
    }
  }
}

beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/tazascan_mocked');
  vi.stubEnv('JWT_SECRET', 'unit-test-jwt-secret-not-for-production-4fa8e381');
  vi.stubEnv('TRUST_PROXY_HOPS', '0');
  vi.stubEnv('STORAGE_DRIVER', 'local');
  const { createApp } = await import('../app.js');
  app = createApp();
});

beforeEach(() => {
  vi.clearAllMocks();
  storedProducts(product());
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());
afterAll(() => vi.unstubAllEnvs());

describe('GET /products/:id/allergen-analysis with mocked Prisma', () => {
  it('returns direct evidence, product identity, a mapped input revision and limited runtime coverage', async () => {
    const row = product({ ingredientsTextOriginal: '🥛 MILK  POWDER.', ingredientsTextOriginalLanguage: 'en' });
    storedProducts(row);
    const { body } = await request(app).get(path).expect(200);

    expect(body).toEqual({ data: {
      productId: id, inputRevision: fingerprintIngredientInput({
        productId: id, ingredients: [], ingredientsTextOriginal: row.ingredientsTextOriginal,
        ingredientsTextOriginalLanguage: 'en', ingredientsTextRu: null, ingredientsTextTranslatedRu: null,
        source: 'test label', dataStatus: 'community', lastVerifiedAt: now.toISOString()
      }), methodologyVersion: methodology, mode: 'rules', status: 'completed', reasons: [],
      findings: [{ categoryId: 'milk', statement: 'direct', method: 'rule', methodologyVersion: methodology,
        evidence: [{ field: 'ingredientsTextOriginal', start: 3, end: 15, quote: 'MILK  POWDER', role: 'mention' }] }],
      coverage: {
        categoryIds: categories, input: 'recognized_vocabulary', sourceField: 'ingredientsTextOriginal',
        languageHints: ['en'], observedScripts: ['latin'],
        languageCapabilities: ['en', 'ru', 'kk'].map((language) => ({ language, coverage: 'limited' }))
      }
    } });
    checkEvidence(body.data, row);
    expect(database.product.findUnique).toHaveBeenCalledExactlyOnceWith({ where: { id }, select: ingredientSelect });
  });

  it('keeps direct and precautionary findings for several categories with exact array indexes', async () => {
    const row = product({ ingredients: ['Milk powder, soy', 'May contain peanuts'] });
    storedProducts(row);
    const { body } = await request(app).get(path).expect(200);
    expect(body.data.findings).toMatchObject([
      { categoryId: 'milk', statement: 'direct', evidence: [{ field: 'ingredients', index: 0 }] },
      { categoryId: 'soy', statement: 'direct', evidence: [{ field: 'ingredients', index: 0 }] },
      { categoryId: 'peanut', statement: 'precautionary', evidence: [
        { field: 'ingredients', index: 1, quote: 'peanuts' },
        { field: 'ingredients', index: 1, quote: 'May contain', role: 'qualifier' }
      ] }
    ]);
    checkEvidence(body.data, row);
  });

  it('preserves distinct original and Russian-source evidence in a needs-review result', async () => {
    const row = product({
      ingredientsTextOriginal: 'Şeker, süt. May contain peanuts.', ingredientsTextOriginalLanguage: 'tr',
      ingredientsTextRu: 'Сахар, молоко', ingredientsTextTranslatedRu: 'Яйца'
    });
    storedProducts(row);
    const { body } = await request(app).get(path).expect(200);
    expect(body.data.status).toBe('needs_review');
    expect(body.data.reasons).toContain('source_equivalence_unverified');
    expect(body.data.findings).toMatchObject([
      { categoryId: 'peanut', statement: 'ambiguous', evidence: [
        { field: 'ingredientsTextOriginal', quote: 'peanuts' }, { field: 'ingredientsTextOriginal', quote: 'May contain' }
      ] },
      { categoryId: 'milk', statement: 'direct', evidence: [{ field: 'ingredientsTextRu', quote: 'молоко' }] }
    ]);
    checkEvidence(body.data, row);
  });

  it('returns a scoped completed result with empty findings for recognized text', async () => {
    storedProducts(product({ ingredientsTextOriginal: 'Sugar, cocoa, water.' }));
    const { body } = await request(app).get(path).expect(200);
    expect(body.data).toMatchObject({ status: 'completed', reasons: [], findings: [], coverage: { categoryIds: categories } });
    expect(body.data).not.toHaveProperty('isSafe');
  });

  it('ignores the canonical product and generated translation when the requested row lacks source ingredients', async () => {
    const canonical = product({ id: otherId, barcode: '5449000000996', ingredients: ['Milk'] });
    const selected = product({ canonicalProductFamilyId: 'family', ingredientsTextTranslatedRu: 'Яйца' });
    storedProducts(selected, canonical);
    const { body } = await request(app).get(path).expect(200);
    expect(body.data).toMatchObject({ productId: id, status: 'insufficient_data', reasons: ['generated_translation_only'], findings: [],
      coverage: { categoryIds: categories, input: 'unavailable', sourceField: null } });
    expect(database.product.findUnique).toHaveBeenCalledExactlyOnceWith({ where: { id }, select: ingredientSelect });
    expect(vi.mocked(analyzeAllergensWithRules).mock.calls[0]?.[0]).not.toHaveProperty('canonicalProductFamilyId');
  });

  it('uses the same public catalog visibility as the product detail route for unverified rows', async () => {
    storedProducts(product({ dataStatus: 'unverified', ingredients: ['Milk'] }));
    await request(app).get(`/products/${id}`).expect(200);
    const { body } = await request(app).get(path).expect(200);
    expect(body.data).toMatchObject({ status: 'completed', findings: [{ categoryId: 'milk' }] });
  });

  it('returns insufficient data for a row with no ingredients', async () => {
    const { body } = await request(app).get(path).expect(200);
    expect(body.data).toMatchObject({ status: 'insufficient_data', reasons: ['missing_ingredients'], findings: [] });
  });

  it('returns a typed 404 for a missing product without invoking the detector', async () => {
    const { body } = await request(app).get(`/products/${otherId}/allergen-analysis`).expect(404);
    expect(body).toEqual({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found', retryable: false } });
    expect(analyzeAllergensWithRules).not.toHaveBeenCalled();
  });

  it.each([
    '/products/invalid-id/allergen-analysis', `${path}?mode=hybrid`, `${path}?mode=rules`, `${path}?unexpected=1`
  ])('rejects %s before reading the product', async (url) => {
    const { body } = await request(app).get(url).expect(400);
    expect(body.error.message).toBe('Validation failed');
    expect(database.product.findUnique).not.toHaveBeenCalled();
  });

  it('separates an unexpected database error from findings and redacts its message', async () => {
    database.product.findUnique.mockRejectedValueOnce(new Error('secret connection string'));
    const response = await request(app).get(path).expect(500);
    expect(response.body).toEqual({ error: { code: 'ANALYSIS_FAILED', message: 'Allergen analysis failed', retryable: true } });
    expect(response.text).not.toContain('secret connection string');
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"stage":"database"'));
    expect(analyzeAllergensWithRules).not.toHaveBeenCalled();
  });

  it('separates an unexpected detector failure from findings and redacts its message', async () => {
    vi.mocked(analyzeAllergensWithRules).mockImplementationOnce(() => { throw new Error('private detector internals'); });
    const response = await request(app).get(path).expect(500);
    expect(response.body).toEqual({ error: { code: 'ANALYSIS_FAILED', message: 'Allergen analysis failed', retryable: false } });
    expect(response.text).not.toContain('private detector internals');
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"stage":"analysis"'));
  });

  it('preserves evidence at the end of an original label at the supported size limit', async () => {
    const text = `${'a'.repeat(textLimits.ingredientsText - 6)}, Milk`;
    const row = product({ ingredientsTextOriginal: text });
    storedProducts(row);
    const { body } = await request(app).get(path).expect(200);
    expect(body.data.findings[0].evidence[0]).toMatchObject({ start: text.length - 4, end: text.length, quote: 'Milk' });
    checkEvidence(body.data, row);
  });

  it.each([
    { ingredientsTextOriginal: 'x'.repeat(textLimits.ingredientsText + 1) },
    { ingredients: Array<string>(textLimits.ingredientCount + 1).fill('Milk') },
    { ingredients: ['x'.repeat(textLimits.ingredient + 1)] }
  ] satisfies Partial<Product>[])('rejects an oversized stored representation without truncating it', async (fields) => {
    storedProducts(product(fields));
    const { body } = await request(app).get(path).expect(500);
    expect(body).toEqual({ error: { code: 'ANALYSIS_FAILED', message: 'Stored ingredient input exceeds analysis limits', retryable: false } });
    expect(analyzeAllergensWithRules).not.toHaveBeenCalled();
  });

  it('keeps detail, barcode, list, text search, score preview and photo search independent', async () => {
    storedProducts(product({ ingredients: ['Milk'] }));
    for (const url of [`/products/${id}`, `/products/barcode/${barcode}`, '/products', '/products?q=example']) {
      const { body } = await request(app).get(url).expect(200);
      const data = Array.isArray(body.data) ? body.data[0] : body.data;
      expect(data).toMatchObject({ id, barcode, ingredients: ['Milk'] });
      expect(data).not.toHaveProperty('allergenAnalysis');
    }
    const score = await request(app).get(`/products/${id}/score-preview`).expect(200);
    expect(score.body.data).toHaveProperty('tazaScore');
    const photo = await request(app).post('/products/photo-search').expect(400);
    expect(photo.body.error.message).toBe('Image is required');
    expect(analyzeAllergensWithRules).not.toHaveBeenCalled();
  });

  it('rate-limits analysis separately from product detail reads', async () => {
    // Key this test's requests separately from the local Supertest traffic above.
    app.set('trust proxy', 1);
    const clientIp = '192.0.2.21';
    for (let index = 0; index < 60; index++) {
      await request(app).get(path).set('X-Forwarded-For', clientIp).expect(200);
    }
    const limited = await request(app).get(path).set('X-Forwarded-For', clientIp).expect(429);
    expect(limited.body).toEqual({ error: { message: 'Too many allergen analyses. Try again later.' } });
    expect(database.product.findUnique).toHaveBeenCalledTimes(60);
    await request(app).get(`/products/${id}`).set('X-Forwarded-For', clientIp).expect(200);
  }, 15_000);
});
