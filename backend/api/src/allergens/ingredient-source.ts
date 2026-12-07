import { createHash } from 'node:crypto';
import type { AllergenAnalysisInput, InsufficientIngredientReason } from './types';

export type IngredientSourceReference =
  | { readonly field: 'ingredientsTextOriginal' | 'ingredientsTextRu'; readonly index?: never }
  | { readonly field: 'ingredients'; readonly index: number };

export type IngredientSource = {
  readonly reference: IngredientSourceReference;
  readonly originalText: string;
  readonly languageHint: string | null;
};

type IngredientRepresentation = {
  readonly field: IngredientSourceReference['field'];
  readonly sources: readonly IngredientSource[];
  readonly incomplete: boolean;
};

type IngredientSelection = {
  readonly productId: string;
  readonly inputRevision: string;
  readonly provenance: Pick<AllergenAnalysisInput, 'source' | 'dataStatus' | 'lastVerifiedAt'>;
} & (
  | {
      readonly status: 'selected';
      readonly primary: IngredientRepresentation;
      readonly alternatives: readonly {
        readonly representation: IngredientRepresentation;
        readonly comparison: 'possible_conflict' | 'unverified_equivalence';
      }[];
    }
  | { readonly status: 'unavailable'; readonly reason: InsufficientIngredientReason }
);

type TextQuality = 'missing' | 'placeholder' | 'unusable' | 'usable';

const placeholders = new Set([
  'unknown', 'not available', 'n/a', 'na', 'ingredients', 'no ingredients', 'see packaging',
  'состав', 'ингредиенты', 'нет данных', 'не указано', 'см. упаковку',
  'құрамы', 'мәлімет жоқ', 'деректер жоқ', 'құрамы көрсетілмеген'
]);

export function selectIngredientSources(input: AllergenAnalysisInput): IngredientSelection {
  const metadata = {
    productId: input.productId,
    inputRevision: fingerprintIngredientInput(input),
    provenance: { source: input.source, dataStatus: input.dataStatus, lastVerifiedAt: input.lastVerifiedAt }
  };
  const qualities: TextQuality[] = [];
  const representations: IngredientRepresentation[] = [];
  collectText('ingredientsTextOriginal', input.ingredientsTextOriginal, input.ingredientsTextOriginalLanguage);
  collectText('ingredientsTextRu', input.ingredientsTextRu, 'ru');

  const arraySources: IngredientSource[] = [];
  input.ingredients.forEach((originalText, index) => {
    const quality = classifyText(originalText);
    qualities.push(quality);
    if (quality === 'usable') {
      arraySources.push({ reference: { field: 'ingredients', index }, originalText, languageHint: null });
    }
  });
  if (arraySources.length) {
    representations.push({
      field: 'ingredients', sources: arraySources, incomplete: arraySources.length !== input.ingredients.length
    });
  }

  const [primary, ...rest] = representations;
  if (!primary) {
    return { ...metadata, status: 'unavailable', reason: unavailableReason(qualities, input.ingredientsTextTranslatedRu) };
  }

  const primaryText = comparableRepresentation(primary);
  const alternatives = rest.flatMap((representation) => {
    if (!representation.incomplete && comparableRepresentation(representation) === primaryText) return [];
    return [{ representation, comparison: compareSourceKinds(primary, representation) }];
  });
  return { ...metadata, status: 'selected', primary, alternatives };

  function collectText(field: 'ingredientsTextOriginal' | 'ingredientsTextRu', originalText: string | null, languageHint: string | null) {
    const quality = classifyText(originalText);
    qualities.push(quality);
    if (originalText !== null && quality === 'usable') {
      representations.push({ field, incomplete: false, sources: [{ reference: { field }, originalText, languageHint }] });
    }
  }
}

export function fingerprintIngredientInput(input: AllergenAnalysisInput): string {
  return createHash('sha256').update(JSON.stringify([
    input.ingredientsTextOriginal,
    input.ingredientsTextOriginalLanguage,
    input.ingredientsTextRu,
    input.ingredientsTextTranslatedRu,
    input.ingredients,
    input.source,
    input.dataStatus,
    input.lastVerifiedAt
  ])).digest('hex');
}

function classifyText(value: string | null): TextQuality {
  const comparable = value === null ? '' : comparableText(value).replace(/\p{White_Space}+/gu, ' ').trim();
  if (!comparable) return 'missing';
  if (placeholders.has(comparable.replace(/[.!…:]+$/u, '').trimEnd())) return 'placeholder';
  return /\p{L}/u.test(comparable) ? 'usable' : 'unusable';
}

function unavailableReason(qualities: readonly TextQuality[], translation: string | null): InsufficientIngredientReason {
  const translationQuality = classifyText(translation);
  if (translationQuality === 'usable') return 'generated_translation_only';
  const allQualities = [...qualities, translationQuality];
  if (allQualities.includes('unusable')) return 'unusable_ingredient_information';
  if (allQualities.includes('placeholder')) return 'placeholder_only';
  return 'missing_ingredients';
}

function comparableText(value: string): string {
  return value.normalize('NFC').toLowerCase()
    .replace(/[\p{Zs}\t\uFEFF]+/gu, ' ')
    .replace(/^[\p{White_Space}]+|[\p{White_Space}]+$/gu, '');
}

function comparableRepresentation(representation: IngredientRepresentation): string {
  // Comma joining is only for comparison. Analysis and evidence retain each entry.
  return representation.sources.map((source) => comparableText(source.originalText)).join(', ');
}

function compareSourceKinds(primary: IngredientRepresentation, alternative: IngredientRepresentation) {
  if (primary.field === 'ingredientsTextOriginal' && alternative.field === 'ingredientsTextRu') {
    const languageHint = primary.sources[0]?.languageHint?.trim().toLowerCase();
    if (!languageHint || !/^ru(?:-|$)/u.test(languageHint)) return 'unverified_equivalence' as const;
  }
  return 'possible_conflict' as const;
}
