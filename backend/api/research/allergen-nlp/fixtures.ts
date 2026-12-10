import type { AllergenAnalysisInput } from '../../src/allergens/types';
import { categories, statements } from './contracts';
import type { Category, Finding, Fixture, Language, Span, Statement } from './contracts';

export const fixtureProvenance = 'synthetic-ai-assisted-development-only';
type Anchor = string | { quote: string; index?: number; occurrence?: number };
type Expected = readonly [Category, Statement, Anchor, Anchor?];
type Options = {
  readonly russian?: string;
  readonly generatedRussian?: string;
  readonly assessableStatements?: readonly Statement[];
  readonly masked?: readonly string[];
};

function fictional(
  id: string, language: Language, inputText: string | readonly string[] | null,
  scenarios: readonly string[], labels: readonly Expected[] = [], options: Options = {},
): Fixture {
  const input: AllergenAnalysisInput = {
    productId: 'fictional-' + id,
    ingredients: typeof inputText === 'string' || inputText === null ? [] : inputText,
    ingredientsTextOriginal: typeof inputText === 'string' ? inputText : null,
    ingredientsTextOriginalLanguage: language === 'mixed' ? 'mul' : language,
    ingredientsTextRu: options.russian ?? null,
    ingredientsTextTranslatedRu: options.generatedRussian ?? null,
    source: fixtureProvenance,
    dataStatus: 'unverified',
    lastVerifiedAt: null,
  };
  const assessable = categories.flatMap(category => (options.assessableStatements ?? statements)
    .filter(statement => !options.masked?.includes(category + ':' + statement))
    .map(statement => ({ category, statement })));
  const expected: Finding[] = labels.map(([category, statement, mention, qualifier]) => ({
    category, statement, mention: span(mention), ...(qualifier ? { qualifier: span(qualifier) } : {}),
  }));
  return { id, language, input, scenarios, expected, assessable };

  function span(value: Anchor): Span {
    const { quote, index, occurrence = 1 } = typeof value === 'string' ? { quote: value } : value;
    const raw = index === undefined ? (input.ingredientsTextOriginal ?? input.ingredientsTextRu) : input.ingredients[index];
    let start = -1;
    for (let i = 0; i < occurrence; i++) {
      start = raw?.indexOf(quote, start + 1) ?? -1;
      if (start < 0) throw new Error('Invalid synthetic fixture anchor: ' + id);
    }
    const location = { quote, start, end: start + quote.length };
    return index === undefined ?
      { ...location, field: input.ingredientsTextOriginal === null ? 'ingredientsTextRu' : 'ingredientsTextOriginal' } :
      { ...location, field: 'ingredients', index };
  }
}

const noCells = { assessableStatements: [] } as const;
const directOnly = { assessableStatements: ['direct'] } as const;

export const fixtures = [
  fictional('en-01', 'en', 'Ingredients: quince flakes, milk.', ['explicit'], [['milk', 'direct', 'milk']]),
  fictional('en-02', 'en', 'Glaze (orange zest, whey protein isolate), millet.', ['derivative', 'nested'], [['milk', 'direct', 'whey protein isolate']]),
  fictional('en-03', 'en', 'Coconut milk, cinnamon, pear.', ['hard-negative']),
  fictional('en-04', 'en', 'No egg or peanut. Ingredients: plums.', ['negation']),
  fictional('en-05', 'en', 'Dried apple. May contain traces of soy, egg.', ['warning', 'list'], [
    ['soy', 'precautionary', 'soy', 'May contain traces of'], ['egg', 'precautionary', 'egg', 'May contain traces of'],
  ]),
  fictional('en-06', 'en', 'Ingredients: steamed wheat, plum. May contain wheat.', ['coexistence', 'warning'], [
    ['gluten_cereals', 'direct', { quote: 'wheat', occurrence: 1 }],
    ['gluten_cereals', 'precautionary', { quote: 'wheat', occurrence: 2 }, 'May contain'],
  ]),
  fictional('en-07', 'en', 'Ingredients: coating (pepper, soy or sunflower lecithin).', ['ambiguous', 'nested'], [
    ['soy', 'ambiguous', 'soy'],
  ], { masked: ['soy:direct'] }),
  fictional('en-08', 'en', 'Ingredients: dried mi1k, date pieces.', ['ocr'], [['milk', 'direct', 'mi1k']]),
  fictional('en-09', 'en', 'Ingredients: oats, dried egg.', ['missing-warnings'], [['egg', 'direct', 'egg']],
    { ...directOnly, masked: ['gluten_cereals:direct'] }),
  fictional('en-10', 'en', ['toasted buckwheat', '', 'May contain peanut'], ['array', 'warning'], [
    ['peanut', 'precautionary', { quote: 'peanut', index: 2 }, { quote: 'May contain', index: 2 }],
  ]),
  fictional('en-11', 'en', 'Ingredients: milk, millet.', ['source-conflict'], [],
    { ...noCells, russian: 'Состав: рис, яйцо.' }),
  fictional('en-12', 'en', 'Generic emulsifier of unspecified botanical origin.', ['unsupported-prediction'], [],
    { assessableStatements: ['precautionary'] }),
  fictional('en-13', 'en', null, ['missing-data'], [], noCells),
  fictional('en-14', 'en', 'Ingredients: ＷＨＥＡＴ, dried rosehip.', ['unicode'], [['gluten_cereals', 'direct', 'ＷＨＥＡＴ']]),

  fictional('ru-01', 'ru', 'Состав: соя, пастернак, соль.', ['explicit'], [['soy', 'direct', 'соя']]),
  fictional('ru-02', 'ru', 'Начинка (пюре груши, казеинат натрия), рис.', ['derivative', 'nested'], [['milk', 'direct', 'казеинат натрия']]),
  fictional('ru-03', 'ru', 'Кокосовое молоко, рисовая крупа, тмин.', ['hard-negative']),
  fictional('ru-04', 'ru', 'Не содержит яйцо или арахис. Состав: груша, просо.', ['negation']),
  fictional('ru-05', 'ru', 'Состав: персики. Может содержать следы арахиса, сои.', ['warning', 'list'], [
    ['peanut', 'precautionary', 'арахиса', 'Может содержать следы'],
    ['soy', 'precautionary', 'сои', 'Может содержать следы'],
  ]),
  fictional('ru-06', 'ru', 'Состав: яйцо, соль. Может содержать яйцо.', ['coexistence', 'warning'], [
    ['egg', 'direct', { quote: 'яйцо', occurrence: 1 }],
    ['egg', 'precautionary', { quote: 'яйцо', occurrence: 2 }, 'Может содержать'],
  ]),
  fictional('ru-07', 'ru', 'Наполнитель (пшеница или рис), тмин.', ['ambiguous', 'nested'], [
    ['gluten_cereals', 'ambiguous', 'пшеница'],
  ], { masked: ['gluten_cereals:direct'] }),
  fictional('ru-08', 'ru', 'Состав: мoлоко, просо.', ['ocr'], [['milk', 'direct', 'мoлоко']]),
  fictional('ru-09', 'ru', 'Состав: ячменный солод, яблоко.', ['missing-warnings', 'derivative'], [
    ['gluten_cereals', 'direct', 'ячменный солод'],
  ], directOnly),
  fictional('ru-10', 'ru', ['морковь', 'арахисовая паста', ''], ['array', 'derivative'], [
    ['peanut', 'direct', { quote: 'арахисовая паста', index: 1 }],
  ], directOnly),
  fictional('ru-11', 'ru', 'Состав: картофель, рис.', ['source-conflict'], [],
    { ...noCells, russian: 'Состав: картофель, молоко.' }),
  fictional('ru-12', 'ru', null, ['source-russian', 'derivative'], [['egg', 'direct', 'яичный белок']],
    { russian: 'Состав: яичный белок, черника.' }),
  fictional('ru-13', 'ru', 'см. упаковку', ['missing-data'], [], noCells),
  fictional('ru-14', 'ru', 'Состав: МОЛОКО, зелёное яблоко.', ['unicode'], [['milk', 'direct', 'МОЛОКО']]),

  fictional('kk-01', 'kk', 'Құрамы: қарақұмық, сүт, тұз.', ['explicit'], [['milk', 'direct', 'сүт']]),
  fictional('kk-02', 'kk', 'Салма (алма езбесі, сүт сарысуы), күріш.', ['derivative', 'nested'], [['milk', 'direct', 'сүт сарысуы']]),
  fictional('kk-03', 'kk', 'Құрамы: жүгері ұны, какао майы, тұз.', ['hard-negative']),
  fictional('kk-04', 'kk', 'Жұмыртқа қосылмаған. Құрамы: алма, тұз.', ['negation']),
  fictional('kk-05', 'kk', 'Құрамы: тары. Сүт іздері болуы мүмкін.', ['warning', 'postfix'], [['milk', 'precautionary', 'Сүт', 'іздері болуы мүмкін']]),
  fictional('kk-06', 'kk', 'Құрамы: жержаңғақ, бал. Жержаңғақ іздері болуы мүмкін.', ['coexistence', 'warning'], [
    ['peanut', 'direct', 'жержаңғақ'], ['peanut', 'precautionary', 'Жержаңғақ', 'іздері болуы мүмкін'],
  ]),
  fictional('kk-07', 'kk', 'Құрамы: соя немесе күнбағыс майы.', ['ambiguous'], [
    ['soy', 'ambiguous', 'соя'],
  ], { masked: ['soy:direct'] }),
  fictional('kk-08', 'kk', 'Құрамы: жержаңғаk, алма.', ['ocr'], [['peanut', 'direct', 'жержаңғаk']]),
  fictional('kk-09', 'kk', 'Құрамы: арпа ұны, тұз.', ['missing-warnings', 'derivative'], [
    ['gluten_cereals', 'direct', 'арпа ұны'],
  ], directOnly),
  fictional('kk-10', 'kk', ['алмұрт', '', 'жұмыртқа ұнтағы'], ['array', 'derivative'], [
    ['egg', 'direct', { quote: 'жұмыртқа ұнтағы', index: 2 }],
  ], directOnly),
  fictional('kk-11', 'kk', 'Құрамы: күріш, сүт.', ['source-conflict'], [],
    { ...noCells, russian: 'Состав: рис, яичный белок.' }),
  fictional('kk-12', 'kk', 'Құрамы: алма, соя лецитині.', ['derivative'], [['soy', 'direct', 'соя лецитині']]),
  fictional('kk-13', 'kk', null, ['missing-data', 'generated-translation'], [],
    { ...noCells, generatedRussian: 'Состав: молоко.' }),
  fictional('kk-14', 'kk', 'Құрамы: СҮТ , тары.', ['unicode'], [['milk', 'direct', 'СҮТ']]),

  fictional('mix-01', 'mixed', 'Құрамы: күріш, egg. Может содержать следы soy.', ['mixed', 'warning'], [
    ['egg', 'direct', 'egg'], ['soy', 'precautionary', 'soy', 'Может содержать следы'],
  ]),
  fictional('mix-02', 'mixed', ['May contain:', '', 'сүт'], ['mixed', 'array', 'unclear-warning'], [], noCells),
  fictional('mix-03', 'mixed', 'Состав: тары, жержаңғақ. Without added egg.', ['mixed', 'negation'], [
    ['peanut', 'direct', 'жержаңғақ'],
  ]),
] as const satisfies readonly Fixture[];
