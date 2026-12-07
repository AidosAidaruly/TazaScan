export const allergenTaxonomyVersion = 'eaeu-allergens-v1';

type AllergenCategory = {
  readonly regulatoryItem: number;
  readonly names: Readonly<Record<'en' | 'ru' | 'kk', string>>;
};

// TR CU 022/2011, Article 4, Part 4.4, Point 14. Names are display labels.
export const allergenCategories = {
  peanut: {
    regulatoryItem: 1,
    names: { en: 'Peanut', ru: 'Арахис', kk: 'Жержаңғақ' }
  },
  mustard: {
    regulatoryItem: 3,
    names: { en: 'Mustard', ru: 'Горчица', kk: 'Қыша' }
  },
  sulphur_dioxide_sulphites: {
    regulatoryItem: 4,
    names: {
      en: 'Sulfur dioxide and sulfites',
      ru: 'Диоксид серы и сульфиты',
      kk: 'Күкірт диоксиді және сульфиттер'
    }
  },
  gluten_cereals: {
    regulatoryItem: 5,
    names: {
      en: 'Cereals containing gluten',
      ru: 'Злаки, содержащие глютен',
      kk: 'Құрамында глютен бар дәнді дақылдар'
    }
  },
  sesame: {
    regulatoryItem: 6,
    names: { en: 'Sesame', ru: 'Кунжут', kk: 'Күнжіт' }
  },
  lupin: {
    regulatoryItem: 7,
    names: { en: 'Lupin', ru: 'Люпин', kk: 'Люпин' }
  },
  molluscs: {
    regulatoryItem: 8,
    names: { en: 'Molluscs', ru: 'Моллюски', kk: 'Моллюскалар' }
  },
  milk: {
    regulatoryItem: 9,
    names: { en: 'Milk', ru: 'Молоко', kk: 'Сүт' }
  },
  nuts: {
    regulatoryItem: 10,
    names: { en: 'Nuts', ru: 'Орехи', kk: 'Жаңғақтар' }
  },
  crustaceans: {
    regulatoryItem: 11,
    names: { en: 'Crustaceans', ru: 'Ракообразные', kk: 'Шаян тәрізділер' }
  },
  fish: {
    regulatoryItem: 12,
    names: { en: 'Fish', ru: 'Рыба', kk: 'Балық' }
  },
  celery: {
    regulatoryItem: 13,
    names: { en: 'Celery', ru: 'Сельдерей', kk: 'Балдыркөк' }
  },
  soy: {
    regulatoryItem: 14,
    names: { en: 'Soy', ru: 'Соя', kk: 'Соя' }
  },
  egg: {
    regulatoryItem: 15,
    names: { en: 'Egg', ru: 'Яйца', kk: 'Жұмыртқа' }
  }
} as const satisfies Record<string, AllergenCategory>;

export type AllergenCategoryId = keyof typeof allergenCategories;

// Planned demonstration scope for the future rule baseline.
export const plannedDemonstrationCategoryIds = [
  'milk',
  'soy',
  'egg',
  'gluten_cereals',
  'peanut'
] as const satisfies readonly AllergenCategoryId[];

// Point 15 defines a separate labeling notice for the substances in item 2.
export const phenylalanineSourceNotice = {
  id: 'phenylalanine_source',
  regulatoryItem: 2
} as const;
