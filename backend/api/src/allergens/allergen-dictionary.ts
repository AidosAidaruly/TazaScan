import type { AllergenCategoryId } from './taxonomy';

export const allergenDictionaryVersion = 'demo-dictionary-v1';

type DictionaryRule = {
  readonly id: string;
  readonly categoryId: AllergenCategoryId;
  readonly language: 'en' | 'ru' | 'kk';
  readonly terms: readonly string[];
};

export const allergenDictionary = [
  { id: 'milk-en', categoryId: 'milk', language: 'en', terms: [
    'milk', 'milk powder', 'skimmed milk powder', 'whole milk powder', 'whey', 'whey powder', 'casein', 'sodium caseinate'
  ] },
  { id: 'milk-ru', categoryId: 'milk', language: 'ru', terms: [
    'молоко', 'молока', 'сухое молоко', 'молоко сухое', 'молоко сухое обезжиренное', 'молоко сухое цельное',
    'молочная сыворотка', 'молочной сыворотки', 'сыворотка молочная сухая', 'сухая молочная сыворотка', 'казеин'
  ] },
  { id: 'milk-kk', categoryId: 'milk', language: 'kk', terms: ['сүт', 'құрғақ сүт'] },
  { id: 'soy-en', categoryId: 'soy', language: 'en', terms: [
    'soy', 'soya', 'soybean', 'soybeans', 'soy lecithin', 'soya lecithin', 'soy flour', 'soy protein', 'soy milk', 'soya milk'
  ] },
  { id: 'soy-ru', categoryId: 'soy', language: 'ru', terms: [
    'соя', 'сои', 'сою', 'соевые бобы', 'соевый лецитин', 'лецитин соевый', 'соевая мука', 'соевый белок', 'соевое молоко'
  ] },
  { id: 'soy-kk', categoryId: 'soy', language: 'kk', terms: ['соя', 'соя бұршақтары', 'соя лецитині'] },
  { id: 'egg-en', categoryId: 'egg', language: 'en', terms: [
    'egg', 'eggs', 'egg powder', 'egg white', 'egg whites', 'egg yolk', 'egg yolks', 'egg white powder'
  ] },
  { id: 'egg-ru', categoryId: 'egg', language: 'ru', terms: [
    'яйцо', 'яйца', 'яиц', 'яичный порошок', 'яичный белок', 'яичный желток', 'меланж яичный сухой'
  ] },
  { id: 'egg-kk', categoryId: 'egg', language: 'kk', terms: ['жұмыртқа', 'тауық жұмыртқасы', 'жұмыртқа өнімдері'] },
  { id: 'gluten-cereals-en', categoryId: 'gluten_cereals', language: 'en', terms: [
    'wheat', 'wheat flour', 'rye', 'rye flour', 'barley', 'barley malt', 'wheat gluten'
  ] },
  { id: 'gluten-cereals-ru', categoryId: 'gluten_cereals', language: 'ru', terms: [
    'пшеница', 'пшеницы', 'пшеницу', 'пшеничная мука', 'мука пшеничная', 'рожь', 'ржи', 'ржаная мука',
    'ячмень', 'ячменя', 'ячменный солод', 'пшеничный глютен'
  ] },
  { id: 'gluten-cereals-kk', categoryId: 'gluten_cereals', language: 'kk', terms: ['бидай', 'бидай ұны', 'қара бидай', 'арпа'] },
  { id: 'peanut-en', categoryId: 'peanut', language: 'en', terms: [
    'peanut', 'peanuts', 'groundnut', 'groundnuts', 'peanut butter', 'peanut flour'
  ] },
  { id: 'peanut-ru', categoryId: 'peanut', language: 'ru', terms: ['арахис', 'арахиса', 'арахисовая паста', 'арахисовая мука'] },
  { id: 'peanut-kk', categoryId: 'peanut', language: 'kk', terms: ['жержаңғақ'] }
] as const satisfies readonly DictionaryRule[];

export const implementedRuleCategories = [...new Set(allergenDictionary.map((rule) => rule.categoryId))];
export const implementedRuleLanguages = [...new Set(allergenDictionary.map((rule) => rule.language))];

const termsByFirstWord = new Map<string, { words: string[]; categoryId: AllergenCategoryId }[]>();
for (const rule of allergenDictionary) {
  for (const term of rule.terms) {
    const words = term.split(' ');
    const first = words[0]!;
    const entries = termsByFirstWord.get(first) ?? [];
    entries.push({ words, categoryId: rule.categoryId });
    termsByFirstWord.set(first, entries);
  }
}
for (const entries of termsByFirstWord.values()) {
  entries.sort((left, right) => right.words.length - left.words.length);
}

export function matchAllergenTerm(tokenValues: readonly string[], index: number) {
  return termsByFirstWord.get(tokenValues[index] ?? '')?.find(({ words }) =>
    words.every((word, offset) => tokenValues[index + offset] === word)
  );
}
