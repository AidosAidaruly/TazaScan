import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  allergenCategories,
  allergenTaxonomyVersion,
  phenylalanineSourceNotice,
  plannedDemonstrationCategoryIds,
  type AllergenCategoryId
} from './taxonomy';

describe('EAEU allergen taxonomy', () => {
  it('accounts for every regulatory item with stable category IDs and a separate notice', () => {
    expect(allergenTaxonomyVersion).toBe('eaeu-allergens-v1');
    expect(Object.fromEntries(Object.entries(allergenCategories).map(([id, category]) => [id, category.regulatoryItem])))
      .toEqual({
        peanut: 1,
        mustard: 3,
        sulphur_dioxide_sulphites: 4,
        gluten_cereals: 5,
        sesame: 6,
        lupin: 7,
        molluscs: 8,
        milk: 9,
        nuts: 10,
        crustaceans: 11,
        fish: 12,
        celery: 13,
        soy: 14,
        egg: 15
      });
    expect(phenylalanineSourceNotice).toEqual({ id: 'phenylalanine_source', regulatoryItem: 2 });
    expectTypeOf<typeof phenylalanineSourceNotice.id>().not.toExtend<AllergenCategoryId>();
  });

  it('provides a nonblank display name in English, Russian and Kazakh for each category', () => {
    for (const { names } of Object.values(allergenCategories)) {
      expect(Object.keys(names).sort()).toEqual(['en', 'kk', 'ru']);
      for (const name of Object.values(names)) {
        expect(name.trim()).not.toBe('');
      }
    }
  });
});

describe('planned demonstration categories', () => {
  it('designates exactly the five agreed category IDs', () => {
    expect([...plannedDemonstrationCategoryIds].sort()).toEqual([
      'egg', 'gluten_cereals', 'milk', 'peanut', 'soy'
    ]);
  });

  it('uses unique IDs from the registered taxonomy', () => {
    const uniqueIds = new Set(plannedDemonstrationCategoryIds);

    expect(uniqueIds.size).toBe(plannedDemonstrationCategoryIds.length);
    for (const id of uniqueIds) {
      expect(Object.hasOwn(allergenCategories, id)).toBe(true);
    }
  });

  it('keeps the other nine categories registered for planned full coverage', () => {
    const demonstrationIds = new Set<string>(plannedDemonstrationCategoryIds);
    const remainingIds = Object.keys(allergenCategories)
      .filter((id) => !demonstrationIds.has(id))
      .sort();

    expect(remainingIds).toEqual([
      'celery', 'crustaceans', 'fish', 'lupin', 'molluscs', 'mustard', 'nuts',
      'sesame', 'sulphur_dioxide_sulphites'
    ]);
  });
});
