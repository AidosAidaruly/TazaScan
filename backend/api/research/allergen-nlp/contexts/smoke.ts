import { parseDevelopmentDataset } from '../diagnostics/development-input';

// Independently constructed engineering checks. Empty masks prevent these examples from
// adding scored cells or implying annotation of real ingredients.
const cases = [
  ['en', 'coconut-and-neighbor', 'Coconut milk, roasted oats, sugar. May contain soy lecithin.'],
  ['en', 'plant-replacement', 'Pea-based milk alternative, eggplant, vegetable protein.'],
  ['en', 'nested-whey', 'Fruit coating (orange peel, whey protein isolate), brown sugar.'],
  ['ru', 'dairy-and-negation', 'Без молока. Кокосовое молоко, сухая молочная сыворотка, соевый лецитин.'],
  ['ru', 'protein-and-warning', 'Растительный белок. Может содержать следы яиц.'],
  ['kk', 'ocr-and-warning', 'Құрамы: сyт ұнтағы, су, өсімдік ақуызы. Құрамында соя болуы мүмкін.'],
  ['kk', 'plant-and-dairy', 'Кокос сүті, құрғақ сүт, жұмыртқа ұнтағы.'],
  ['mixed', 'mixed-list', 'No milk. Құрамы: кокос сүті, соевый лецитин. May contain egg.'],
] as const;

export const adversarial = parseDevelopmentDataset({
  schemaVersion: 'multilingual-development-input-v1', classification: 'synthetic_smoke',
  datasetId: 'bounded-context-adversarial-v1',
  records: cases.map(([language, id, text]) => ({
    id: 'context-smoke-' + id, language, scenarios: [],
    input: { productId: id, ingredients: [], ingredientsTextOriginal: text,
      ingredientsTextOriginalLanguage: language === 'mixed' ? 'mul' : language, ingredientsTextRu: null,
      ingredientsTextTranslatedRu: null, source: 'synthetic', dataStatus: 'unverified', lastVerifiedAt: null },
    provenance: { sourceId: id, familyId: id, sourceType: 'synthetic' },
    reviewStatus: 'synthetic_unreviewed', exposureStatus: 'development_exposed', expected: [], assessable: [],
  })),
});
