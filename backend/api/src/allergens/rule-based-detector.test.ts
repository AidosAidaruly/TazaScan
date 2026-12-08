import { describe, expect, it } from 'vitest';
import { fingerprintIngredientInput } from './ingredient-source';
import { analyzeAllergensWithRules, ruleBasedMethodologyVersion } from './rule-based-detector';
import { allergenCategories } from './taxonomy';
import type { AllergenAnalysisInput, AllergenFinding } from './types';

function product(text: string | null, extra: Partial<AllergenAnalysisInput> = {}): AllergenAnalysisInput {
  return {
    productId: 'demo-product', ingredientsTextOriginal: text,
    ingredientsTextOriginalLanguage: null, ingredientsTextRu: null, ingredientsTextTranslatedRu: null,
    ingredients: [], source: null, dataStatus: 'community', lastVerifiedAt: null, ...extra
  };
}

function results(input: AllergenAnalysisInput) {
  const result = analyzeAllergensWithRules(input);
  for (const finding of result.findings) {
    expect(finding.method).toBe('rule');
    expect(finding.methodologyVersion).toBe(ruleBasedMethodologyVersion);
    expect(finding.evidence[0].role).toBe('mention');
    if (finding.statement === 'precautionary') expect(finding.evidence[1].role).toBe('qualifier');
    for (const span of finding.evidence) {
      const original = span.field === 'ingredients' ? input.ingredients[span.index] : input[span.field];
      expect(span.field).toBe(finding.evidence[0].field);
      if (span.field === 'ingredients') {
        expect(Number.isSafeInteger(span.index)).toBe(true);
        expect(span.index).toBeGreaterThanOrEqual(0);
        expect(span.index).toBeLessThan(input.ingredients.length);
      }
      expect(Number.isSafeInteger(span.start) && Number.isSafeInteger(span.end)).toBe(true);
      expect(span.start).toBeGreaterThanOrEqual(0);
      expect(span.end).toBeGreaterThan(span.start);
      expect(span.end).toBeLessThanOrEqual(original!.length);
      expect(span.quote).toBe(original!.slice(span.start, span.end));
    }
  }
  return result;
}

function labels(findings: readonly AllergenFinding[]) {
  return findings.map(({ categoryId, statement }) => [categoryId, statement]);
}

describe('direct allergen statements', () => {
  it.each([
    ['Milk powder', 'milk'], ['Whey', 'milk'], ['Sodium caseinate', 'milk'],
    ['соевый лецитин', 'soy'], ['Soybean', 'soy'], ['lecithin (soy)', 'soy'],
    ['Egg white powder', 'egg'], ['яичный порошок', 'egg'],
    ['пшеничная мука', 'gluten_cereals'], ['rye', 'gluten_cereals'], ['barley malt', 'gluten_cereals'],
    ['Groundnut', 'peanut'], ['содержит арахис', 'peanut'],
    ['Құрғақ сүт', 'milk'], ['соя лецитині', 'soy'], ['тауық жұмыртқасы', 'egg'], ['қара бидай', 'gluten_cereals'],
    ['жержаңғақ', 'peanut']
  ])('links %s to %s', (text, categoryId) => {
    const result = results(product(text));
    expect(result.status).toBe('completed');
    expect(labels(result.findings)).toEqual([[categoryId, 'direct']]);
  });

  it('matches case, nonbreaking spaces, nesting, numerical values, and several categories', () => {
    const result = results(product('Начинка (САХАР, эмульгатор (СОЕВЫЙ ЛЕЦИТИН), СУХОЕ  МОЛОКО 12.5%), яйцо, бидай ұны, peanut.'));
    expect(result.status).toBe('completed');
    expect(labels(result.findings)).toEqual([
      ['soy', 'direct'], ['milk', 'direct'], ['egg', 'direct'], ['gluten_cereals', 'direct'], ['peanut', 'direct']
    ]);
    expect(result.findings[0]?.evidence[0].quote).toBe('СОЕВЫЙ ЛЕЦИТИН');
  });

  it('uses one specific span per mention and groups distinct repeated mentions', () => {
    const result = results(product('Milk powder, whey, milk powder'));
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.evidence.map(({ quote, start }) => [quote, start])).toEqual([
      ['Milk powder', 0], ['whey', 13], ['milk powder', 19]
    ]);
  });

  it('returns an empty completed result only within the stated baseline coverage', () => {
    expect(results(product('Sugar, cocoa, water.'))).toMatchObject({
      status: 'completed', findings: [], reasons: [], coverage: { input: 'recognized_vocabulary' }
    });
  });
});

describe('precautionary scope', () => {
  it.each([
    ['may contain peanuts', 'may contain', ['peanut']],
    ['May contain traces of milk', 'May contain traces of', ['milk']],
    ['possible traces of egg', 'possible traces of', ['egg']],
    ['Sugar, cocoa. May contain milk, soy, and peanuts.', 'May contain', ['milk', 'soy', 'peanut']],
    ['Сахар, какао. Может содержать следы молока, сои и арахиса.', 'Может содержать следы', ['milk', 'soy', 'peanut']],
    ['May contain soy or egg.', 'May contain', ['soy', 'egg']],
    ['Құрамында сүт болуы мүмкін.', 'болуы мүмкін', ['milk']],
    ['Сүт іздері болуы мүмкін.', 'іздері болуы мүмкін', ['milk']]
  ] satisfies [string, string, string[]][])('retains the exact qualifier in %s', (text, qualifier, categories) => {
    const result = results(product(text));
    expect(result.status).toBe('completed');
    expect(labels(result.findings)).toEqual(categories.map((category) => [category, 'precautionary']));
    expect(result.findings.every((finding) => finding.evidence[1]?.quote === qualifier)).toBe(true);
  });

  it.each([
    'Contains milk. May contain milk; contains peanuts.',
    'Contains milk. May contain milk, contains peanuts.',
    'Contains milk (may contain milk), peanuts.',
    'Contains milk\nMay contain milk\npeanuts.'
  ])('ends or restores scope at boundaries in %s', (text) => {
    expect(labels(results(product(text)).findings)).toEqual([
      ['milk', 'direct'], ['milk', 'precautionary'], ['peanut', 'direct']
    ]);
  });

  it('preserves separate direct and precautionary findings in the required example', () => {
    expect(labels(results(product('Contains milk. May contain peanuts.')).findings)).toEqual([
      ['milk', 'direct'], ['peanut', 'precautionary']
    ]);
  });

  it.each([
    ['may contain milk,', 'soy,', 'and peanuts.'],
    ['may contain', 'milk,', 'soy, and peanuts.']
  ])('carries a qualifier across explicit array continuations (%j)', (...ingredients) => {
    const result = results(product(null, { ingredients }));
    expect(labels(result.findings)).toEqual([['milk', 'precautionary'], ['soy', 'precautionary'], ['peanut', 'precautionary']]);
    const peanut = result.findings[2]!;
    expect(peanut.evidence[0]).toMatchObject({ field: 'ingredients', index: 2, quote: 'peanuts' });
    expect(peanut.evidence[1]).toMatchObject({ field: 'ingredients', index: 0, quote: 'may contain' });
  });

  it('marks bare entries after a warning as ambiguous even if a later entry has a comma', () => {
    const result = results(product(null, { ingredients: ['may contain milk', 'soy,', 'and peanuts', 'contains egg'] }));
    expect(result.status).toBe('needs_review');
    expect(result.reasons).toContain('precautionary_scope_unclear');
    expect(labels(result.findings)).toEqual([
      ['milk', 'precautionary'], ['soy', 'ambiguous'], ['peanut', 'ambiguous'], ['egg', 'direct']
    ]);
  });

  it('flags a missing target and dropped entries instead of assuming continuation', () => {
    expect(results(product('May contain'))).toMatchObject({ status: 'needs_review', reasons: ['precautionary_scope_unclear'] });
    const result = results(product(null, { ingredients: ['may contain milk,', '', 'peanuts'] }));
    expect(result.reasons).toEqual(expect.arrayContaining(['partial_ingredient_information', 'precautionary_scope_unclear']));
    expect(result.findings[1]).toMatchObject({ statement: 'ambiguous', evidence: [{ index: 2 }, { index: 0 }] });
  });

  it.each([
    ['Сахар. May contain milk, соя болуы мүмкін, egg.', [['milk', 'precautionary'], ['soy', 'ambiguous'], ['egg', 'ambiguous']]],
    ['May contain milk, болуы мүмкін, egg, peanuts.', [['milk', 'precautionary'], ['egg', 'ambiguous'], ['peanut', 'ambiguous']]],
    ['May contain milk, chocolate (болуы мүмкін), egg.', [['milk', 'precautionary'], ['egg', 'ambiguous']]],
    ['May contain milk, соя болуы мүмкін, contains egg.', [['milk', 'precautionary'], ['soy', 'ambiguous'], ['egg', 'direct']]],
    ['May contain milk, соя болуы мүмкін. Может содержать следы яиц.', [['milk', 'precautionary'], ['soy', 'ambiguous'], ['egg', 'precautionary']]],
    ['May contain milk, болуы мүмкін. Құрамында жұмыртқа болуы мүмкін.', [['milk', 'precautionary'], ['egg', 'precautionary']]],
    ['May contain milk, соя іздері болуы мүмкін, egg.', [['milk', 'precautionary'], ['soy', 'ambiguous'], ['egg', 'ambiguous']]]
  ] satisfies [string, string[][]][])('reconciles scope at unresolved wording in %s', (text, expected) => {
    const result = results(product(text));
    expect(result.status).toBe('needs_review');
    expect(result.reasons).toContain('unrecognized_clause_content');
    if (expected.some(([, statement]) => statement === 'ambiguous')) {
      expect(result.reasons).toContain('precautionary_scope_unclear');
    }
    expect(labels(result.findings)).toEqual(expected);
  });
});

describe('negation, ambiguous terms, and exclusions', () => {
  it.each(['milk-free', 'без молока', 'does not contain peanuts', 'Free from egg and milk', 'не содержит сои'])('does not promote %s to a finding', (text) => {
    expect(results(product(text)).findings).toEqual([]);
  });

  it('separates negation from later precautionary statements', () => {
    expect(labels(results(product('Без молока. Может содержать следы арахиса.')).findings)).toEqual([['peanut', 'precautionary']]);
    expect(labels(results(product('Does not contain peanuts. May contain peanuts.')).findings)).toEqual([['peanut', 'precautionary']]);
  });

  it('distinguishes lactose-free milk from an absence of milk', () => {
    expect(labels(results(product('Lactose-free milk, soy-free flour.')).findings)).toEqual([['milk', 'direct']]);
    expect(labels(results(product('Milk free from soy.')).findings)).toEqual([['milk', 'direct']]);
  });

  it.each(['lecithin', 'vegetable oil', 'albumin'])('reports unspecified origin for %s without assigning a category', (text) => {
    expect(results(product(text))).toMatchObject({ status: 'needs_review', reasons: ['ambiguous_ingredient'], findings: [] });
  });

  it.each([
    ['milk or vegetable substitute', 'milk'], ['egg or egg substitute', 'egg'],
    ['lecithin (sunflower and/or soy)', 'soy'], ['wheat starch', 'gluten_cereals'], ['peanut oil', 'peanut'],
    ['peanut-flavoured cocoa', 'peanut'], ['milk flavour', 'milk']
  ])('keeps %s ambiguous', (text, categoryId) => {
    const result = results(product(text));
    expect(result.status).toBe('needs_review');
    expect(labels(result.findings)).toEqual([[categoryId, 'ambiguous']]);
  });

  it('avoids substring false positives and distinguishes named plant milk', () => {
    expect(results(product('milkshake, eggplant, ryegrass, peanutness, soylent')).findings).toEqual([]);
    expect(labels(results(product('Coconut milk, cocoa butter, soy milk')).findings)).toEqual([['soy', 'direct']]);
  });

  it('marks unresolved negation across array boundaries for review', () => {
    expect(results(product(null, { ingredients: ['does not contain', 'milk'] }))).toMatchObject({
      status: 'needs_review', findings: [{ categoryId: 'milk', statement: 'ambiguous' }]
    });
  });

  it.each([
    ['Free of milk.', []],
    ['Milk free of soy.', [['milk', 'direct']]],
    ['Free of milk and eggs.', []],
    ['Free of milk. May contain peanuts.', [['peanut', 'precautionary']]],
    ['Milk-free. May contain milk.', [['milk', 'precautionary']]],
    ['Lactose-free milk.', [['milk', 'direct']]],
    ['Peanut-free chocolate.', []],
    ['No milk, soy, or peanuts.', []],
    ['Free of milk, soy, and peanuts.', []],
    ['Does not contain milk, soy, or eggs.', []],
    ['Не содержит молока, сои и арахиса.', []],
    ['Без молока, сои и яиц.', []],
    ['No milk, soy, or peanuts. Contains egg.', [['egg', 'direct']]],
    ['Не содержит молока, сои и арахиса; может содержать следы молока.', [['milk', 'precautionary']]]
  ] satisfies [string, string[][]][])('scopes explicit absence in %s', (text, expected) => {
    const result = results(product(text));
    expect(result.status).toBe('completed');
    expect(labels(result.findings)).toEqual(expected);
  });

  it.each([
    ['No milk, soy, peanuts.', [['soy', 'ambiguous'], ['peanut', 'ambiguous']]],
    ['No milk, soy, or peanuts, egg.', [['egg', 'ambiguous']]]
  ] satisfies [string, string[][]][])('preserves unclear comma-separated mentions in %s for review', (text, expected) => {
    const result = results(product(text));
    expect(result.status).toBe('needs_review');
    expect(result.reasons).toContain('ambiguous_ingredient');
    expect(labels(result.findings)).toEqual(expected);
  });
});

describe('sources, runtime coverage, and evidence', () => {
  it.each([
    [null, {}, 'missing_ingredients'], ['Состав:', {}, 'placeholder_only'],
    ['--', {}, 'unusable_ingredient_information'], [null, { ingredientsTextTranslatedRu: 'Молоко' }, 'generated_translation_only']
  ] satisfies [string | null, Partial<AllergenAnalysisInput>, string][])('reports unavailable input %j as %s', (text, extra, reason) => {
    expect(results(product(text, extra))).toMatchObject({ status: 'insufficient_data', reasons: [reason], findings: [], coverage: { input: 'unavailable' } });
  });

  it('retains conflicting primary evidence without merging an alternate ingredient list', () => {
    const result = results(product('Молоко', { ingredientsTextOriginalLanguage: 'ru', ingredientsTextRu: 'Соя' }));
    expect(result).toMatchObject({ status: 'needs_review', reasons: ['source_conflict'], coverage: { sourceField: 'ingredientsTextOriginal' } });
    expect(labels(result.findings)).toEqual([['milk', 'ambiguous']]);
  });

  it('uses source Russian as a separate fallback when the original is unrecognized', () => {
    const result = results(product('Şeker, süt', { ingredientsTextOriginalLanguage: 'tr', ingredientsTextRu: 'Сахар, молоко' }));
    expect(result).toMatchObject({ status: 'needs_review', coverage: { sourceField: 'ingredientsTextRu', input: 'partial_or_uncertain' } });
    expect(result.reasons).toEqual(expect.arrayContaining(['source_equivalence_unverified', 'unsupported_clause_language']));
    expect(result.findings[0]).toMatchObject({ categoryId: 'milk', statement: 'direct', evidence: [{ field: 'ingredientsTextRu' }] });
  });

  it('preserves an original warning and qualifier alongside distinct Russian fallback evidence', () => {
    const input = product('Şeker, süt. May contain peanuts.', {
      ingredientsTextOriginalLanguage: 'tr', ingredientsTextRu: 'Сахар, молоко', ingredientsTextTranslatedRu: 'Яйца'
    });
    const result = results(input);
    expect(result).toMatchObject({ status: 'needs_review', coverage: { sourceField: 'ingredientsTextRu', input: 'partial_or_uncertain' } });
    expect(result.reasons).toEqual(expect.arrayContaining(['unsupported_clause_language', 'source_equivalence_unverified']));
    expect(labels(result.findings)).toEqual([['peanut', 'ambiguous'], ['milk', 'direct']]);
    expect(result.findings[0]?.evidence).toEqual([
      { field: 'ingredientsTextOriginal', start: 24, end: 31, quote: 'peanuts', role: 'mention' },
      { field: 'ingredientsTextOriginal', start: 12, end: 23, quote: 'May contain', role: 'qualifier' }
    ]);
    expect(result.findings[1]?.evidence).toEqual([
      { field: 'ingredientsTextRu', start: 7, end: 13, quote: 'молоко', role: 'mention' }
    ]);
    expect(results(input)).toEqual(result);
  });

  it('keeps both sources when their matching warnings remain unverified', () => {
    const result = results(product('Şeker. May contain milk.', {
      ingredientsTextOriginalLanguage: 'tr', ingredientsTextRu: 'Сахар. Может содержать молоко.'
    }));
    expect(result).toMatchObject({ status: 'needs_review' });
    expect(result.reasons).toContain('source_equivalence_unverified');
    expect(labels(result.findings)).toEqual([['milk', 'ambiguous'], ['milk', 'precautionary']]);
    expect(result.findings.map((finding) => finding.evidence.map(({ field }) => field))).toEqual([
      ['ingredientsTextOriginal', 'ingredientsTextOriginal'], ['ingredientsTextRu', 'ingredientsTextRu']
    ]);
  });

  it.each([
    ['Şeker. May contain milk.', 'Сахар, молоко', [['milk', 'ambiguous'], ['milk', 'ambiguous']]],
    ['Şeker. Free of milk.', 'Сахар, молоко', [['milk', 'ambiguous']]]
  ] satisfies [string, string, string[][]][])('marks disagreeing fallback statements for review in %s', (text, russian, expected) => {
    const result = results(product(text, { ingredientsTextOriginalLanguage: 'tr', ingredientsTextRu: russian }));
    expect(result.status).toBe('needs_review');
    expect(result.reasons).toEqual(expect.arrayContaining(['source_conflict', 'source_equivalence_unverified']));
    expect(labels(result.findings)).toEqual(expected);
    expect(result.findings.at(-1)?.evidence[0].field).toBe('ingredientsTextRu');
  });

  it('keeps source provenance and product identity independent of generated or related sources', () => {
    const input = { ...product('Sugar', { ingredientsTextTranslatedRu: 'Соя' }), canonicalProductFamily: { ingredients: ['milk'] } };
    const result = results(input);
    expect(result).toMatchObject({ productId: 'demo-product', inputRevision: fingerprintIngredientInput(input), mode: 'rules', findings: [] });
  });

  it('reports tested coverage separately from mixed scripts and stored hints', () => {
    const result = results(product('Молоко, SOY, жұмыртқа', { ingredientsTextOriginalLanguage: 'unknown' }));
    expect(result.coverage).toEqual({
      categoryIds: ['milk', 'soy', 'egg', 'gluten_cereals', 'peanut'],
      languageCapabilities: ['en', 'ru', 'kk'].map((language) => ({ language, coverage: 'limited' })),
      input: 'recognized_vocabulary', sourceField: 'ingredientsTextOriginal',
      languageHints: ['unknown'], observedScripts: ['cyrillic', 'latin']
    });
    expect(Object.keys(allergenCategories)).toHaveLength(14);
  });

  it.each(['Suiker, zout', '砂糖, 水', 'Şeker, süt'])('keeps unrecognized input %s under review', (text) => {
    expect(results(product(text))).toMatchObject({
      status: 'needs_review', findings: [], reasons: ['unrecognized_clause_content'], coverage: { input: 'unrecognized', languageHints: [] }
    });
  });

  it('treats unfamiliar and deferred-category terms as content uncertainty in a supported language', () => {
    expect(results(product('May contain nuts.', { ingredientsTextOriginalLanguage: 'en' }))).toMatchObject({
      status: 'needs_review', findings: [], reasons: ['unrecognized_clause_content']
    });
  });

  it('downgrades a recognized alias in unsupported or uncertain local wording', () => {
    expect(results(product('sans milk', { ingredientsTextOriginalLanguage: 'fr' }))).toMatchObject({
      status: 'needs_review', coverage: { input: 'partial_or_uncertain' }, findings: [{ statement: 'ambiguous' }]
    });
    expect(results(product('milk içermez'))).toMatchObject({ status: 'needs_review', findings: [{ statement: 'ambiguous' }] });
  });

  it('maps original UTF-16 locations past surrogate pairs and rejects a split grapheme', () => {
    expect(results(product('🥛 MILK  POWDER')).findings[0]?.evidence[0]).toMatchObject({
      start: 3, end: 15, quote: 'MILK  POWDER'
    });
    expect(results(product('Milk\u200D'))).toMatchObject({ status: 'needs_review', reasons: ['evidence_unmappable'], findings: [] });
  });

  it('is deterministic and retains input revision and versioning', () => {
    const input = product('Milk. May contain soy.');
    const first = results(input);
    expect(results(input)).toEqual(first);
    expect(first).toMatchObject({ methodologyVersion: 'rules-v2/eaeu-allergens-v1/demo-dictionary-v1', inputRevision: fingerprintIngredientInput(input) });
    expect(results(product('Milk. May contain peanuts.')).inputRevision).not.toBe(first.inputRevision);
  });
});
