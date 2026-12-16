import type { Category } from '../contracts';
import type { IngredientAnalysisInput } from '../engine/contracts';

export type Language = 'en' | 'ru' | 'kk' | 'mixed';
export type Expected = readonly [phrase: string, category: Category, scope?: 'direct' | 'precautionary'];
type Diagnostic = {
  id: string; language: Language; input: IngredientAnalysisInput; condition: string;
  supported: readonly Expected[]; unresolved: readonly string[]; assessable: boolean;
};

/** AI-assisted synthetic development material. The input argument alone enters inference. */
function sample(id: string, language: Language, text: string | readonly string[] | null, condition: string,
  supported: readonly Expected[] = [], unresolved: readonly string[] = [],
  options: { assessable?: boolean; russian?: string } = {}): Diagnostic {
  return {
    id, language, condition, supported, unresolved, assessable: options.assessable ?? true,
    input: {
      productId: `stage-9.6-${id}`, ingredients: typeof text === 'string' || text === null ? [] : text,
      ingredientsTextOriginal: typeof text === 'string' ? text : null,
      ingredientsTextOriginalLanguage: language === 'mixed' ? 'mul' : language,
      ingredientsTextRu: options.russian ?? null, ingredientsTextTranslatedRu: null, source: 'synthetic-ai-assisted-development',
      dataStatus: 'unverified', lastVerifiedAt: null,
    },
  };
}

export const diagnostics: readonly Diagnostic[] = [
  sample('en-identity', 'en', 'Pasteurized cow milk', 'explicit_source', [['Pasteurized cow milk', 'milk']]),
  sample('en-derivative', 'en', 'Unflavoured whey protein isolate', 'derivative', [['Unflavoured whey protein isolate', 'milk']]),
  sample('en-plant', 'en', 'Coconut milk', 'plant_substitute'),
  sample('en-generic', 'en', 'Lecithin', 'generic_origin', [], ['Lecithin']),
  sample('en-qualified', 'en', 'Soybean lecithin, pear juice', 'qualified_additive', [['Soybean lecithin', 'soy']]),
  sample('en-control', 'en', 'Roasted beetroot, pear juice', 'unrelated'),
  sample('en-alternative', 'en', 'Soy or sunflower lecithin', 'alternative_origin', [], ['Soy or sunflower lecithin']),
  sample('en-warning', 'en', 'May contain dried egg white.', 'warning', [['dried egg white', 'egg', 'precautionary']]),
  sample('en-neighbors', 'en', 'Does not contain milk. Coating (rice flour, roasted peanuts); pear pulp.', 'negated_nested_neighbors', [['roasted peanuts', 'peanut']]),

  sample('ru-identity', 'ru', 'Коровье молоко', 'explicit_source', [['Коровье молоко', 'milk']]),
  sample('ru-derivative', 'ru', 'Казеинат натрия пищевой', 'derivative', [['Казеинат натрия пищевой', 'milk']]),
  sample('ru-plant', 'ru', 'Кокосовое молоко', 'plant_substitute'),
  sample('ru-generic', 'ru', 'Эмульгатор, лецитин', 'generic_origin', [], ['Эмульгатор', 'лецитин']),
  sample('ru-qualified', 'ru', 'Лецитин соевый', 'qualified_additive', [['Лецитин соевый', 'soy']]),
  sample('ru-control', 'ru', 'Грушевое пюре, кукурузный крахмал', 'unrelated'),
  sample('ru-alternative', 'ru', 'Молоко или рисовый напиток', 'alternative_origin', [], ['Молоко или рисовый напиток']),
  sample('ru-warning', 'ru', 'Может содержать следы яиц.', 'warning', [['яиц', 'egg', 'precautionary']]),
  sample('ru-negated', 'ru', 'Не содержит молоко. Начинка (пюре, пшеничная мука)', 'negated_nested_neighbors', [['пшеничная мука', 'gluten_cereals']]),

  sample('kk-identity', 'kk', 'Сиыр сүті', 'explicit_source', [['Сиыр сүті', 'milk']]),
  sample('kk-derivative', 'kk', 'Сүт сарысуы ұнтағы', 'derivative_draft', [['Сүт сарысуы ұнтағы', 'milk']]),
  sample('kk-plant', 'kk', 'Кокос сүті', 'plant_substitute_draft'),
  sample('kk-generic', 'kk', 'Өсімдік ақуызы', 'generic_origin_draft', [], ['Өсімдік ақуызы']),
  sample('kk-qualified', 'kk', 'Соя лецитині', 'qualified_additive_draft', [['Соя лецитині', 'soy']]),
  sample('kk-control', 'kk', 'Алма, су, тұз', 'unrelated'),
  sample('kk-alternative', 'kk', 'Сүт немесе күріш сусыны', 'alternative_origin_draft', [], ['Сүт немесе күріш сусыны']),
  sample('kk-warning', 'kk', 'Жұмыртқа іздері болуы мүмкін.', 'warning_draft', [['Жұмыртқа', 'egg', 'precautionary']]),
  sample('kk-ocr', 'kk', 'Ұн қоспасы (күріш ұны, жержаңғaқ)', 'ocr_synthetic_draft', [['жержаңғaқ', 'peanut']]),

  sample('mix-identity', 'mixed', 'Тұз, wheat flour', 'explicit_source', [['wheat flour', 'gluten_cereals']]),
  sample('mix-plant', 'mixed', 'Кокосовое молоко; pear pulp', 'plant_substitute'),
  sample('mix-qualified', 'mixed', 'Coating (соя лецитині, pear pulp)', 'nested_qualified_additive_draft', [['соя лецитині', 'soy']]),
  sample('mix-warning', 'mixed', 'Cream, тұз. Может содержать следы peanuts.', 'mixed_warning_draft', [['Cream', 'milk'], ['peanuts', 'peanut', 'precautionary']]),
  sample('mix-array', 'mixed', ['rice flour', '', 'May contain egg'], 'incomplete_array', [['egg', 'egg', 'precautionary']], [], { assessable: false }),
  sample('mix-conflict', 'mixed', 'Milk, тұз', 'competing_representations', [], [], { assessable: false, russian: 'Соя, соль' }),
  sample('mix-missing', 'mixed', null, 'missing_ingredients', [], [], { assessable: false }),
  sample('mix-ocr', 'mixed', 'Milk chocolate (salt, mіlk powder); су', 'ocr_synthetic_draft', [['mіlk powder', 'milk']], ['Milk chocolate']),
  sample('mix-scope', 'mixed', ['May contain', 'соя', 'sucre'], 'split_entry_warning', [], [], { assessable: false }),
];
