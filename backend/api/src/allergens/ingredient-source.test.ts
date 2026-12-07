import { describe, expect, it } from 'vitest';
import { fingerprintIngredientInput, selectIngredientSources } from './ingredient-source';
import type { AllergenAnalysisInput } from './types';

function input(overrides: Partial<AllergenAnalysisInput> = {}): AllergenAnalysisInput {
  return {
    productId: 'selected-product',
    ingredients: [],
    ingredientsTextOriginal: null,
    ingredientsTextOriginalLanguage: null,
    ingredientsTextRu: null,
    ingredientsTextTranslatedRu: null,
    source: 'physical product label',
    dataStatus: 'verified',
    lastVerifiedAt: '2026-12-01T00:00:00Z',
    ...overrides
  };
}

describe('ingredient source selection', () => {
  it('prefers the exact original and retains its language hint and product provenance', () => {
    const original = '  Сахар, молоко  ';
    const selected = selectIngredientSources(input({
      ingredientsTextOriginal: original,
      ingredientsTextOriginalLanguage: 'ru',
      ingredientsTextRu: 'сахар, молоко',
      ingredientsTextTranslatedRu: 'молоко',
      ingredients: ['Сахар', 'молоко']
    }));

    expect(selected).toMatchObject({
      status: 'selected', productId: 'selected-product',
      provenance: { source: 'physical product label', dataStatus: 'verified', lastVerifiedAt: '2026-12-01T00:00:00Z' },
      primary: {
        field: 'ingredientsTextOriginal', incomplete: false,
        sources: [{ reference: { field: 'ingredientsTextOriginal' }, originalText: original, languageHint: 'ru' }]
      },
      alternatives: []
    });
  });

  it('uses source Russian ahead of a legacy array when the original is unusable', () => {
    expect(selectIngredientSources(input({
      ingredientsTextOriginal: 'Состав:', ingredientsTextRu: 'Молоко сухое', ingredients: ['Молоко сухое']
    }))).toMatchObject({
      status: 'selected',
      primary: {
        field: 'ingredientsTextRu',
        sources: [{ reference: { field: 'ingredientsTextRu' }, originalText: 'Молоко сухое', languageHint: 'ru' }]
      }
    });
  });

  it('keeps valid array entries verbatim and retains their original indexes and gaps', () => {
    const ingredients = ['\u00A0', '  wheat flour ', '???', 'May contain soy'];
    expect(selectIngredientSources(input({ ingredients }))).toMatchObject({
      status: 'selected',
      primary: {
        field: 'ingredients', incomplete: true,
        sources: [
          { reference: { field: 'ingredients', index: 1 }, originalText: '  wheat flour ', languageHint: null },
          { reference: { field: 'ingredients', index: 3 }, originalText: 'May contain soy', languageHint: null }
        ]
      }
    });
    expect(ingredients).toEqual(['\u00A0', '  wheat flour ', '???', 'May contain soy']);
  });

  it.each([
    ['absent fields', {}, 'missing_ingredients'],
    ['blank fields', { ingredientsTextOriginal: '', ingredientsTextRu: '\u0085\t\u00A0\r\n', ingredients: [' '] }, 'missing_ingredients'],
    ['placeholders', { ingredientsTextOriginal: 'See packaging.', ingredientsTextRu: 'нет данных', ingredients: ['Құрамы:'] }, 'placeholder_only'],
    ['non-ingredient symbols or numbers', { ingredientsTextOriginal: '... 100%', ingredients: ['???'] }, 'unusable_ingredient_information'],
    ['only a generated translation', { ingredientsTextOriginal: 'N/A', ingredientsTextTranslatedRu: 'Сыворотка' }, 'generated_translation_only']
  ] satisfies [string, Partial<AllergenAnalysisInput>, string][])('classifies %s', (_name, fields, reason) => {
    expect(selectIngredientSources(input(fields))).toMatchObject({ status: 'unavailable', reason });
  });

  it('retains differing same-language and array representations individually for review', () => {
    expect(selectIngredientSources(input({
      ingredientsTextOriginal: 'Молоко. Может содержать сою.', ingredientsTextOriginalLanguage: 'RU-KZ',
      ingredientsTextRu: 'Молоко, соя', ingredients: ['Молоко', 'соя']
    }))).toMatchObject({
      status: 'selected', primary: { field: 'ingredientsTextOriginal' },
      alternatives: [
        { comparison: 'possible_conflict', representation: { field: 'ingredientsTextRu' } },
        { comparison: 'possible_conflict', representation: { field: 'ingredients' } }
      ]
    });
  });

  it('retains cross-language text as a separate alternative with unverified equivalence', () => {
    const original = 'Şeker, süt';
    expect(selectIngredientSources(input({
      ingredientsTextOriginal: original, ingredientsTextOriginalLanguage: 'tr', ingredientsTextRu: 'Сахар, молоко'
    }))).toMatchObject({
      status: 'selected', primary: { sources: [{ originalText: original, languageHint: 'tr' }] },
      alternatives: [{ comparison: 'unverified_equivalence', representation: { field: 'ingredientsTextRu' } }]
    });
  });

  it('ignores ingredients from related products and retains unknown-language source text', () => {
    const related = { canonicalProductFamily: { canonicalProduct: { ingredientsTextOriginal: 'Milk' } } };
    expect(selectIngredientSources({ ...input(), ...related })).toMatchObject({ status: 'unavailable', reason: 'missing_ingredients' });
    expect(selectIngredientSources(input({ ingredientsTextOriginal: '原材料：砂糖' }))).toMatchObject({
      status: 'selected', primary: { sources: [{ originalText: '原材料：砂糖' }] }
    });
  });
});

describe('ingredient input revision', () => {
  it('is stable for identical values', () => {
    const first = input({ ingredients: ['Sugar', 'Water'] });
    const second = input({ ingredients: ['Sugar', 'Water'] });
    expect(fingerprintIngredientInput(first)).toMatch(/^[a-f0-9]{64}$/u);
    expect(fingerprintIngredientInput(first)).toBe(fingerprintIngredientInput(second));
  });

  it.each([
    { ingredientsTextOriginal: 'milk' },
    { ingredientsTextOriginalLanguage: 'en' },
    { ingredientsTextRu: 'молоко' },
    { ingredientsTextTranslatedRu: 'молоко' },
    { ingredients: ['', 'Salt'] },
    { source: 'Open Food Facts' },
    { dataStatus: 'community' },
    { lastVerifiedAt: null }
  ] satisfies Partial<AllergenAnalysisInput>[])('changes when relevant fields change (%j)', (fields) => {
    expect(fingerprintIngredientInput(input(fields))).not.toBe(fingerprintIngredientInput(input()));
  });

  it('includes original whitespace and ordered array positions', () => {
    expect(fingerprintIngredientInput(input({ ingredients: ['Milk', 'Salt'] })))
      .not.toBe(fingerprintIngredientInput(input({ ingredients: ['Salt', 'Milk'] })));
    expect(fingerprintIngredientInput(input({ ingredientsTextOriginal: 'Milk' })))
      .not.toBe(fingerprintIngredientInput(input({ ingredientsTextOriginal: ' Milk' })));
  });

  it('excludes product identity and unrelated product fields', () => {
    const first = { ...input(), name: 'Product A', score: 1 };
    const second = { ...input({ productId: 'other-product' }), name: 'Product B', score: 99 };
    expect(fingerprintIngredientInput(first)).toBe(fingerprintIngredientInput(second));
  });
});
