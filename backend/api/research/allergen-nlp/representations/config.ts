import { createHash } from 'node:crypto';
import type { AllergenAnalysisInput } from '../../../src/allergens/types';
import { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import { categories } from '../contracts';
import type { Category } from '../contracts';
import { e5Artifact, e5Descriptions, normalize } from '../e5';
import type { Embedding } from '../e5';

export const armIds = ['A', 'B', 'C', 'D', 'E'] as const;
export type Arm = typeof armIds[number];
export const languages = ['en', 'ru', 'kk'] as const;
type PrototypeLanguage = typeof languages[number];

const ru = {
  milk: 'Молоко млекопитающих и молочные ингредиенты, такие как сливки, сливочное масло, сыр, сыворотка, казеин и молочный белок.',
  soy: 'Соевые бобы и ингредиенты из соевых бобов, включая тофу, соевый белок, соевую муку и соевый лецитин.',
  egg: 'Яйца птиц и яичные ингредиенты, такие как яичный белок, желток, сушёное яйцо и яичный альбумин.',
  gluten_cereals: 'Пшеница, рожь, ячмень, овёс и их гибриды, а также продукты из этих злаков, такие как пшеничная мука, манная крупа и ячменный солод.',
  peanut: 'Арахис, или земляной орех, включая арахисовую муку, арахисовую пасту и другие ингредиенты из арахиса.',
} satisfies Record<Category, string>;
const kk = {
  milk: 'Сүтқоректілердің сүті және кілегей, сары май, ірімшік, сүт сарысуы, казеин және сүт ақуызы сияқты сүт ингредиенттері.',
  soy: 'Соя бұршақтары және олардан алынатын тофу, соя ақуызы, соя ұны және соя лецитині сияқты ингредиенттер.',
  egg: 'Құс жұмыртқалары және жұмыртқаның ақуызы, сарыуызы, кептірілген жұмыртқа және жұмыртқа альбумині сияқты ингредиенттер.',
  gluten_cereals: 'Бидай, қарабидай, арпа, сұлы және олардың будандары, сондай-ақ бидай ұны, ұнтақ жарма және арпа уыты сияқты осы дәнді дақылдардан алынатын ингредиенттер.',
  peanut: 'Жержаңғақ, оның ішінде жержаңғақ ұны, жержаңғақ пастасы және жержаңғақтан алынатын басқа ингредиенттер.',
} satisfies Record<Category, string>;

export const descriptions = {
  en: { categories: e5Descriptions.categories, confounders: e5Descriptions.confounders, status: 'frozen-original' },
  ru: { categories: ru, confounders: [
    'Растительный заменитель молока или яиц, включая напитки и сливки из кокоса, риса или миндаля.',
    'Эмульгатор, растительное масло, крахмал или белок без указания растительного источника.',
    'Другие орехи или семена, например миндаль, фундук, грецкий орех, кешью и кунжут.',
    'Фрукты, овощи, зелень, соль, сахар или вода как обычные пищевые ингредиенты.',
  ], status: 'ai-assisted-unreviewed' },
  kk: { categories: kk, confounders: [
    'Сүттің немесе жұмыртқаның өсімдік негізіндегі баламасы, оның ішінде кокос, күріш немесе бадамнан жасалған сусындар мен кілегей.',
    'Өсімдік көзі аталмаған эмульгатор, өсімдік майы, крахмал немесе ақуыз.',
    'Бадам, орман жаңғағы, грек жаңғағы, кешью және күнжіт сияқты басқа жаңғақтар немесе тұқымдар.',
    'Кәдімгі тағам ингредиенттері ретінде қолданылатын жемістер, көкөністер, шөптер, тұз, қант немесе су.',
  ], status: 'ai-assisted-unreviewed' },
} as const;

export const provenance = {
  original: e5Descriptions.version,
  translation: 'AI-assisted adaptations of the frozen English descriptions. No native-speaker or expert review.',
  terminologySources: [
    'https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11',
    'https://old.adilet.zan.kz/kaz/docs/V2500035778',
    'https://inspection.canada.ca/en/food-labels/labelling/industry/food-allergen-labelling',
  ],
} as const;

export const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const descriptionBatch = (language: PrototypeLanguage) =>
  [...categories.map(category => descriptions[language].categories[category]), ...descriptions[language].confounders];

export function selectLanguage(input: AllergenAnalysisInput): PrototypeLanguage {
  const selection = selectIngredientSources(input);
  const hint = selection.status === 'selected' ? selection.primary.sources[0]?.languageHint?.trim() : null;
  const language = /^(en|ru|kk)(?:-|$)/i.exec(hint ?? '')?.[1]?.toLowerCase();
  return language === 'ru' || language === 'kk' ? language : 'en';
}

export function representation(arm: Arm, language: PrototypeLanguage) {
  if (!armIds.includes(arm) || !languages.includes(language)) throw new Error('Unknown representation arm or language');
  const positive = arm === 'E' ? languages : [arm === 'B' || arm === 'D' ? language : 'en'] as const;
  const negative = arm === 'E' ? languages : [arm === 'C' || arm === 'D' ? language : 'en'] as const;
  const identity = {
    id: `multilingual-representation-v1-${arm}-${arm === 'A' || arm === 'E' ? 'all' : language}`,
    categoryLanguages: positive, confounderLanguages: negative,
    construction: 'independent-nine-slot-language-batches-v1',
    aggregation: arm === 'E' ? 'l2-normalized-mean-of-unit-prototypes' : 'single-prototype-per-slot',
  };
  return { ...identity, sha256: hash([identity, positive.map(descriptionBatch), negative.map(descriptionBatch)]) };
}

type Bank = Record<PrototypeLanguage, readonly Embedding[]>;
export function constructPrototypes(config: ReturnType<typeof representation>, bank: Bank): readonly Embedding[] {
  const slots = descriptionBatch('en').length;
  return Array.from({ length: slots }, (_, slot) => {
    const group = slot < categories.length ? config.categoryLanguages : config.confounderLanguages;
    const vectors = group.map(language => {
      const vector = bank[language][slot];
      if (!vector || vector.length !== e5Artifact.dimensions) throw new Error('Invalid language prototype bank');
      return vector;
    });
    if (vectors.length === 1) return vectors[0]!;
    const units = vectors.map(normalize);
    return normalize(Float64Array.from({ length: e5Artifact.dimensions },
      (_, dimension) => units.reduce((total, vector) => total + vector[dimension]!, 0) / units.length));
  });
}
