import { describe, expect, it } from 'vitest';
import { mapIngredientEvidence, preprocessIngredientSource } from './ingredient-preprocessing';
import { selectIngredientSources, type IngredientSource } from './ingredient-source';

function preprocess(originalText: string) {
  return preprocessIngredientSource({ reference: { field: 'ingredientsTextOriginal' }, originalText, languageHint: null });
}

describe('ingredient text preprocessing', () => {
  it.each([
    ['Russian', 'МОЛОКО, СОЯ.', 'молоко, соя.', ['cyrillic']],
    ['Kazakh', 'ҚҰРАМЫ: СҮТ, КҮНЖІТ.', 'құрамы: сүт, күнжіт.', ['cyrillic']],
    ['English', 'Milk, SOY.', 'milk, soy.', ['latin']],
    ['mixed text', 'СҮТ / Milk; соя or soy.', 'сүт / milk; соя or soy.', ['cyrillic', 'latin']],
    ['other scripts', '原材料：砂糖', '原材料:砂糖', ['other']]
  ] satisfies [string, string, string, string[]][])('prepares %s without changing the source string', (_language, originalText, normalizedText, scripts) => {
    expect(preprocess(originalText)).toMatchObject({ source: { originalText }, normalizedText, scripts });
  });

  it('preserves nested structure, ingredient alternatives and percentages', () => {
    const text = 'FILLING（сахар, эмульгатор(соевый и/или подсолнечный)）, какао １２,５％; соль';
    expect(preprocess(text).normalizedText)
      .toBe('filling(сахар, эмульгатор(соевый и/или подсолнечный)), какао 12,5%; соль');
  });

  it('normalizes spacing but retains the boundaries of negated and precautionary statements', () => {
    const text = '  САХАР,\t  БЕЗ\u00A0МОЛОКА. \r\n  Құрамында сүт болуы мүмкін.\u2028  May contain soy.  ';
    expect(preprocess(text).normalizedText)
      .toBe('сахар, без молока.\nқұрамында сүт болуы мүмкін.\nmay contain soy.');
  });

  it('folds common typographic quotes and hyphens and composes Unicode text', () => {
    expect(preprocess('“CAFE\u0301” and SOY\u2011BASED').normalizedText).toBe('"café" and soy-based');
  });

  it.each(['', ' \u0085\t\u00A0\u2028 '])('handles empty normalized input (%j)', (text) => {
    const result = preprocess(text);
    expect(result).toMatchObject({ normalizedText: '', originalOffsets: [], scripts: [] });
    expect(mapIngredientEvidence(result, 0, 1)).toBeNull();
  });
});

describe('ingredient evidence reconstruction', () => {
  it('returns the exact original case and whitespace within and around a matched phrase', () => {
    const result = preprocess('  СУХОЕ\u00A0 \tМОЛОКО  ');
    expect(mapIngredientEvidence(result, 0, result.normalizedText.length)).toEqual({
      field: 'ingredientsTextOriginal', start: 2, end: 16, quote: 'СУХОЕ\u00A0 \tМОЛОКО'
    });
    expect(mapIngredientEvidence(result, 5, 6)).toMatchObject({ start: 7, end: 10, quote: '\u00A0 \t' });
  });

  it('maps a collapsed line break back to the full original whitespace run', () => {
    const result = preprocess('Salt \r\n  May contain soy.');
    expect(mapIngredientEvidence(result, 4, 5)).toMatchObject({ start: 4, end: 9, quote: ' \r\n  ' });
    expect(mapIngredientEvidence(result, 5, 16)).toMatchObject({ start: 9, end: 20, quote: 'May contain' });
  });

  it('maps canonical composition to both original UTF-16 code units', () => {
    const result = preprocess('CAFE\u0301, milk');
    expect(mapIngredientEvidence(result, 3, 4)).toMatchObject({ start: 3, end: 5, quote: 'E\u0301' });
    expect(mapIngredientEvidence(result, 6, 10)).toMatchObject({ start: 7, end: 11, quote: 'milk' });
  });

  it('maps lowercase expansion and rejects spans inside the expanded unit', () => {
    const result = preprocess('İ, Milk');
    expect(result.normalizedText).toBe('i\u0307, milk');
    expect(mapIngredientEvidence(result, 0, 2)).toMatchObject({ start: 0, end: 1, quote: 'İ' });
    expect(mapIngredientEvidence(result, 0, 1)).toBeNull();
    expect(mapIngredientEvidence(result, 1, 2)).toBeNull();
    expect(mapIngredientEvidence(result, 4, 8)).toMatchObject({ start: 3, end: 7, quote: 'Milk' });
  });

  it('counts surrogate pairs in UTF-16 and rejects split pairs and graphemes', () => {
    const result = preprocess('🥛👩‍🍳 Milk');
    expect(mapIngredientEvidence(result, 0, 2)).toMatchObject({ start: 0, end: 2, quote: '🥛' });
    expect(mapIngredientEvidence(result, 2, 7)).toMatchObject({ start: 2, end: 7, quote: '👩‍🍳' });
    expect(mapIngredientEvidence(result, 0, 1)).toBeNull();
    expect(mapIngredientEvidence(result, 2, 4)).toBeNull();
    expect(mapIngredientEvidence(result, 8, 12)).toMatchObject({ start: 8, end: 12, quote: 'Milk' });
  });

  it('keeps evidence inside each selected array entry and retains the stored index', () => {
    const selected = selectIngredientSources({
      productId: 'sample', ingredients: [' ', 'May contain', '\u00A0SOY'],
      ingredientsTextOriginal: null, ingredientsTextOriginalLanguage: null,
      ingredientsTextRu: null, ingredientsTextTranslatedRu: null, source: null,
      dataStatus: 'community', lastVerifiedAt: null
    });
    if (selected.status !== 'selected') throw new Error('Expected selected ingredient sources');

    const quotes = selected.primary.sources.map((source) => {
      const result = preprocessIngredientSource(source);
      expect(mapIngredientEvidence(result, 0, result.normalizedText.length + 1)).toBeNull();
      return mapIngredientEvidence(result, 0, result.normalizedText.length);
    });
    expect(quotes).toEqual([
      { field: 'ingredients', index: 1, start: 0, end: 11, quote: 'May contain' },
      { field: 'ingredients', index: 2, start: 1, end: 4, quote: 'SOY' }
    ]);
  });

  it('preserves the source Russian field and hint in mapped evidence', () => {
    const source: IngredientSource = {
      reference: { field: 'ingredientsTextRu' }, originalText: 'Молоко', languageHint: 'ru'
    };
    const result = preprocessIngredientSource(source);
    expect(result.source.languageHint).toBe('ru');
    expect(mapIngredientEvidence(result, 0, 6)).toEqual({ field: 'ingredientsTextRu', start: 0, end: 6, quote: 'Молоко' });
  });

  it.each([[-1, 2], [0, 0], [2, 1], [0, 5], [0.5, 2], [0, Infinity], [NaN, 2]])(
    'rejects invalid span %s to %s', (start, end) => {
      expect(mapIngredientEvidence(preprocess('Milk'), start, end)).toBeNull();
    }
  );
});
