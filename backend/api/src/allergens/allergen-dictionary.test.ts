import { describe, expect, it } from 'vitest';
import { allergenDictionary, allergenDictionaryVersion, implementedRuleCategories, implementedRuleLanguages, matchAllergenTerm } from './allergen-dictionary';
import { allergenCategories, plannedDemonstrationCategoryIds } from './taxonomy';

describe('rule baseline dictionary', () => {
  it('versions the dictionary and uses stable unique rule IDs for each category and language', () => {
    expect(allergenDictionaryVersion).toBe('demo-dictionary-v1');
    const expected = ['milk', 'soy', 'egg', 'gluten-cereals', 'peanut']
      .flatMap((category) => ['en', 'ru', 'kk'].map((language) => `${category}-${language}`));
    expect(allergenDictionary.map(({ id }) => id)).toEqual(expected);
    for (const rule of allergenDictionary) {
      expect(rule.id).toBe(`${rule.categoryId.replace('_', '-')}-${rule.language}`);
      expect(Object.hasOwn(allergenCategories, rule.categoryId)).toBe(true);
    }
  });

  it('derives exactly five implemented categories from the dictionary and keeps all fourteen registered', () => {
    expect(implementedRuleCategories).toEqual(plannedDemonstrationCategoryIds);
    expect(Object.keys(allergenCategories)).toHaveLength(14);
    expect(implementedRuleLanguages).toEqual(['en', 'ru', 'kk']);
  });

  it('allows a shared spelling only when it maps to the same category across languages', () => {
    const categoryByTerm = new Map<string, string>();
    for (const rule of allergenDictionary) {
      expect(new Set(rule.terms).size).toBe(rule.terms.length);
      for (const term of rule.terms) {
        expect(term).toMatch(/^[\p{L}]+(?: [\p{L}]+)*$/u);
        expect(term.normalize('NFC').toLowerCase()).toBe(term);
        expect(categoryByTerm.get(term) ?? rule.categoryId).toBe(rule.categoryId);
        categoryByTerm.set(term, rule.categoryId);
      }
    }
    expect(allergenDictionary.filter(({ terms }) => (terms as readonly string[]).includes('соя')).map(({ language }) => language))
      .toEqual(['ru', 'kk']);
  });

  it('chooses the longest overlapping term and respects Unicode token boundaries', () => {
    expect(matchAllergenTerm(['milk', 'powder'], 0)?.words).toEqual(['milk', 'powder']);
    expect(matchAllergenTerm(['egg', 'white', 'powder'], 0)?.words).toEqual(['egg', 'white', 'powder']);
    expect(matchAllergenTerm(['қара', 'бидай'], 0)?.words).toEqual(['қара', 'бидай']);
    expect(matchAllergenTerm(['milkshake'], 0)).toBeUndefined();
  });
});
