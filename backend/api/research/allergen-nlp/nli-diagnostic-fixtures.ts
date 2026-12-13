import type { Category } from './contracts';
import type { NliPair } from './mdeberta';

type Language = 'en' | 'ru' | 'kk';
type Kind = 'source' | 'derivative' | 'unrelated' | 'plant-alternative' | 'ambiguous' | 'distractor';
export type DiagnosticItem = {
  id: string;
  language: Language;
  term: string;
  kind: Kind;
  expected: Category | null;
  context?: string;
  distractor?: Category;
};

// Synthetic, AI-assisted development material. No independently verified human labels.
// Origin names follow §4.4 of TR CU 022/2011. Derivative examples use CFIA
// ingredient references or explicitly state their source. See the diagnostics report.
export const diagnosticItems: readonly DiagnosticItem[] = [
  { id: 'en01', language: 'en', term: 'cow’s milk', kind: 'source', expected: 'milk' },
  { id: 'en02', language: 'en', term: 'whole soybeans', kind: 'source', expected: 'soy' },
  { id: 'en03', language: 'en', term: 'whole hen eggs', kind: 'source', expected: 'egg' },
  { id: 'en04', language: 'en', term: 'rye grain', kind: 'source', expected: 'gluten_cereals' },
  { id: 'en05', language: 'en', term: 'roasted groundnuts', kind: 'source', expected: 'peanut' },
  { id: 'en06', language: 'en', term: 'potassium caseinate', kind: 'derivative', expected: 'milk' },
  { id: 'en07', language: 'en', term: 'liquid egg albumen', kind: 'derivative', expected: 'egg' },
  { id: 'en08', language: 'en', term: 'peanut flour', kind: 'derivative', expected: 'peanut' },
  { id: 'en09', language: 'en', term: 'caraway seeds', kind: 'unrelated', expected: null },
  { id: 'en10', language: 'en', term: 'almond milk', kind: 'plant-alternative', expected: null },
  { id: 'en11', language: 'en', term: 'lecithin from soy or rapeseed', kind: 'ambiguous', expected: null },
  { id: 'en12', language: 'en', term: 'fig purée', context: 'fig purée, buttermilk, lemon zest', distractor: 'milk', kind: 'distractor', expected: null },
  { id: 'ru01', language: 'ru', term: 'козье молоко', kind: 'source', expected: 'milk' },
  { id: 'ru02', language: 'ru', term: 'жареные соевые бобы', kind: 'source', expected: 'soy' },
  { id: 'ru03', language: 'ru', term: 'куриные яйца', kind: 'source', expected: 'egg' },
  { id: 'ru04', language: 'ru', term: 'зёрна ржи', kind: 'source', expected: 'gluten_cereals' },
  { id: 'ru05', language: 'ru', term: 'обжаренный арахис', kind: 'source', expected: 'peanut' },
  { id: 'ru06', language: 'ru', term: 'концентрат сывороточного белка из молока', kind: 'derivative', expected: 'milk' },
  { id: 'ru07', language: 'ru', term: 'порошок из яичных желтков', kind: 'derivative', expected: 'egg' },
  { id: 'ru08', language: 'ru', term: 'мука из соевых бобов', kind: 'derivative', expected: 'soy' },
  { id: 'ru09', language: 'ru', term: 'семена кориандра', kind: 'unrelated', expected: null },
  { id: 'ru10', language: 'ru', term: 'рисовое молоко', kind: 'plant-alternative', expected: null },
  { id: 'ru11', language: 'ru', term: 'мука из пшеницы или кукурузы', kind: 'ambiguous', expected: null },
  { id: 'ru12', language: 'ru', term: 'тыквенное пюре', context: 'тыквенное пюре, арахисовая мука, куркума', distractor: 'peanut', kind: 'distractor', expected: null },
  { id: 'kk01', language: 'kk', term: 'сиыр сүті', kind: 'source', expected: 'milk' },
  { id: 'kk02', language: 'kk', term: 'кептірілген соя бұршақтары', kind: 'source', expected: 'soy' },
  { id: 'kk03', language: 'kk', term: 'тауық жұмыртқасы', kind: 'source', expected: 'egg' },
  { id: 'kk04', language: 'kk', term: 'қара бидай дәні', kind: 'source', expected: 'gluten_cereals' },
  { id: 'kk05', language: 'kk', term: 'қуырылған жержаңғақ', kind: 'source', expected: 'peanut' },
  { id: 'kk06', language: 'kk', term: 'сиыр сүтінен жасалған йогурт', kind: 'derivative', expected: 'milk' },
  { id: 'kk07', language: 'kk', term: 'бидайдан жасалған ұн', kind: 'derivative', expected: 'gluten_cereals' },
  { id: 'kk08', language: 'kk', term: 'жұмыртқа сарысынан жасалған ұнтақ', kind: 'derivative', expected: 'egg' },
  { id: 'kk09', language: 'kk', term: 'жасымық', kind: 'unrelated', expected: null },
  { id: 'kk10', language: 'kk', term: 'бадам сүті', kind: 'plant-alternative', expected: null },
  { id: 'kk11', language: 'kk', term: 'бидай немесе күріш ұны', kind: 'ambiguous', expected: null },
  { id: 'kk12', language: 'kk', term: 'алмұрт езбесі', context: 'алмұрт езбесі, тауық жұмыртқасы, лимон қабығы', distractor: 'egg', kind: 'distractor', expected: null },
];

export const nliControls: readonly (NliPair & { expected: 'entailment' | 'neutral' | 'contradiction' })[] = [
  { premise: 'Three cyclists waited at the gate.', hypothesis: 'Some cyclists waited at the gate.', expected: 'entailment' },
  { premise: 'Three cyclists waited at the gate.', hypothesis: 'The cyclists were wearing blue shirts.', expected: 'neutral' },
  { premise: 'Three cyclists waited at the gate.', hypothesis: 'Nobody waited at the gate.', expected: 'contradiction' },
];

// Frozen multilingual subset for the batching and unquantized comparison.
export const parityItemIds = ['en01', 'en10', 'ru06', 'ru12', 'kk07', 'kk11'] as const;
