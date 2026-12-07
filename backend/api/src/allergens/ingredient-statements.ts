import { matchAllergenTerm } from './allergen-dictionary';
import { mapIngredientEvidence, type PreprocessedIngredientSource } from './ingredient-preprocessing';
import type { AllergenCategoryId } from './taxonomy';
import type { AllergenEvidence, AllergenReviewReason } from './types';

type Token = { value: string; start: number; end: number };
type Scope =
  | { kind: 'direct' | 'uncertain_negation' }
  | { kind: 'negated'; coordinatedEnd: number }
  | { kind: 'precautionary' | 'uncertain_precaution'; qualifier: AllergenEvidence<'qualifier'> | null };

export type ArrayStatementContinuation =
  | { readonly kind: 'negative' }
  | {
      readonly kind: 'precaution';
      readonly qualifier: AllergenEvidence<'qualifier'> | null;
      readonly established: boolean;
      readonly explicitContinuation: boolean;
    };

type MentionDetails = {
  categoryId: AllergenCategoryId;
  mention: AllergenEvidence<'mention'>;
  context?: AllergenEvidence<'context'>;
};

export type IngredientMention = MentionDetails & (
  | { statement: 'direct' | 'ambiguous'; qualifier?: AllergenEvidence<'qualifier'> }
  | { statement: 'precautionary'; qualifier: AllergenEvidence<'qualifier'> }
);

const markers = [
  ['may contain traces of', 'precautionary'], ['may also contain', 'precautionary'], ['may contain', 'precautionary'],
  ['possible traces of', 'precautionary'], ['traces of', 'precautionary'],
  ['может содержать следы', 'precautionary'], ['могут содержать следы', 'precautionary'],
  ['может содержать', 'precautionary'], ['могут содержать', 'precautionary'],
  ['возможны следы', 'precautionary'], ['следы', 'precautionary'],
  ['does not contain', 'negated'], ['do not contain', 'negated'], ['free from', 'negated'], ['free of', 'negated'],
  ['не содержит', 'negated'], ['без', 'negated'], ['no', 'negated'],
  ['contains', 'direct'], ['содержит', 'direct'], ['ingredients', 'direct'],
  ['состав', 'direct'], ['ингредиенты', 'direct'], ['құрамы', 'direct'], ['құрамында', 'direct']
] as const;
const markerPhrases = markers.map(([phrase, kind]) => ({ words: phrase.split(' '), kind }));

const plantMilk = [
  'coconut milk', 'almond milk', 'oat milk', 'rice milk',
  'кокосовое молоко', 'миндальное молоко', 'овсяное молоко', 'рисовое молоко'
].map((phrase) => phrase.split(' '));

const uncertainDerivatives: readonly { words: string[]; categoryId: AllergenCategoryId }[] = ([
  ['peanut oil', 'peanut'], ['groundnut oil', 'peanut'], ['арахисовое масло', 'peanut'],
  ['soy oil', 'soy'], ['soybean oil', 'soy'], ['соевое масло', 'soy'],
  ['wheat starch', 'gluten_cereals'], ['пшеничный крахмал', 'gluten_cereals']
] satisfies [string, AllergenCategoryId][]).map(([phrase, categoryId]) => ({ words: phrase.split(' '), categoryId }));

const unspecifiedIngredients = [
  'lecithin', 'e322', 'е322', 'vegetable oil', 'vegetable protein', 'albumin',
  'лецитин', 'растительное масло', 'масло растительное', 'растительный белок', 'альбумин', 'өсімдік майы'
].map((phrase) => phrase.split(' '));

const contextWords = new Set((
  'sugar cocoa cacao water salt corn rice starch flour oil butter vegetable sunflower palm sea ' +
  'natural flavour flavor flavouring flavoring flavoured flavored emulsifier emulsifiers filling chocolate non from ' +
  'organic skimmed whole dried roasted powdered lactose gluten free of and or substitute alternative ' +
  'сахар соль вода какао масло крахмал кукурузный рис мука растительный подсолнечный пальмовый ' +
  'натуральный ароматизатор эмульгатор эмульгаторы начинка шоколад шоколадная сухое сухой ' +
  'обезжиренное цельное лактоза глютен заменитель заменителя и или либо ' +
  'қант су тұз какао майы ұны крахмал ұнтағы және немесе'
).split(' '));
const alternativeWords = new Set(['or', 'или', 'либо', 'немесе']);
const conjunctions = new Set(['and', 'и', 'және', ...alternativeWords]);
const substituteWords = new Set(['substitute', 'alternative', 'заменитель', 'заменителя']);
const flavourWords = new Set(['flavour', 'flavor', 'flavouring', 'flavoring', 'flavoured', 'flavored']);
const closingBrackets: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

export function scanIngredientStatements(
  source: PreprocessedIngredientSource,
  carried?: ArrayStatementContinuation,
  adjacent = true
) {
  const tokens = tokenize(source.normalizedText);
  const values = tokens.map((token) => token.value);
  const suffixScopes = findKazakhSuffixScopes(tokens, values);
  const mentions: { finding: IngredientMention; first: number; next: number }[] = [];
  const negatedCategories = new Set<AllergenCategoryId>();
  const reasons = new Set<AllergenReviewReason>();
  const stack: { bracket: string; scope: Scope }[] = [];
  const unknown = new Set<number>();
  let recognizedWords = 0;
  let pendingQualifier = false;
  let scope: Scope = initialScope(carried, adjacent, values[0]);

  for (let index = 0; index < tokens.length;) {
    const token = tokens[index]!;
    const marker = markerPhrases.find(({ words }) => startsWith(values, index, words));
    if (marker) {
      if (marker.kind === 'precautionary') {
        scope = { kind: 'precautionary', qualifier: evidence(index, marker.words.length, 'qualifier') };
      } else if (marker.kind === 'negated') {
        scope = { kind: 'negated', coordinatedEnd: coordinatedNegationEnd(values, index + marker.words.length) };
      } else {
        scope = { kind: 'direct' };
      }
      pendingQualifier = marker.kind === 'precautionary';
      recognizedWords += marker.words.length;
      index += marker.words.length;
      continue;
    }

    const suffix = suffixScopes.find(({ start, end }) => index >= start && index <= end);
    if (suffix && index === suffix.qualifierStart) {
      scope = { kind: 'uncertain_precaution', qualifier: evidence(index, suffix.end - index + 1, 'qualifier') };
      recognizedWords += suffix.end - index + 1;
      index = suffix.end + 1;
      continue;
    }

    if (isHardBoundary(tokens, index)) {
      if (pendingQualifier) reasons.add('precautionary_scope_unclear');
      scope = { kind: 'direct' };
      pendingQualifier = false;
    } else if ('([{'.includes(token.value) && token.value.length === 1) {
      stack.push({ bracket: token.value, scope });
    } else if (closingBrackets[token.value]) {
      const parent = stack.pop();
      if (parent?.bracket !== closingBrackets[token.value]) reasons.add('partial_ingredient_information');
      scope = parent?.scope ?? { kind: 'direct' };
      pendingQualifier = false;
    } else if (token.value === ',' && scope.kind === 'negated' && index >= scope.coordinatedEnd) {
      scope = { kind: 'uncertain_negation' };
    }

    const exclusion = plantMilk.find((words) => startsWith(values, index, words));
    const derivative = uncertainDerivatives.find(({ words }) => startsWith(values, index, words));
    const match = derivative ?? (!exclusion ? matchAllergenTerm(values, index) : undefined);
    if (match) {
      const next = index + match.words.length;
      const isNegated = scope.kind === 'negated' || isFreeSuffix(values, next) || startsWith(values, index - 2, ['non', '-']);
      if (isNegated) {
        negatedCategories.add(match.categoryId);
      } else {
        const localScope = suffix ? {
          kind: 'precautionary' as const,
          qualifier: evidence(suffix.qualifierStart, suffix.end - suffix.qualifierStart + 1, 'qualifier')
        } : scope;
        const context = localScope.kind === 'precautionary' && !substituteWords.has(values[next] ?? '')
          ? undefined : alternativeNear(values, index, next);
        const flavourIndex = flavourContext(values, next);
        recordMention(index, match.words.length, match.categoryId, localScope, context, Boolean(derivative), flavourIndex);
      }
      pendingQualifier = false;
      recognizedWords += match.words.length;
      index = next;
      continue;
    }

    const unspecified = unspecifiedIngredients.find((words) => startsWith(values, index, words));
    if (unspecified && scope.kind !== 'negated' && !isFreeSuffix(values, index + unspecified.length) &&
        !hasExplicitParentheticalSource(values, index + unspecified.length)) {
      reasons.add('ambiguous_ingredient');
    }
    const consumed = exclusion ?? unspecified;
    if (consumed) {
      recognizedWords += consumed.length;
      pendingQualifier = false;
      index += consumed.length;
      continue;
    }

    if (/\p{L}/u.test(token.value)) {
      if (contextWords.has(token.value)) recognizedWords += 1;
      else {
        unknown.add(index);
        if (scope.kind === 'precautionary') {
          const previous = scope;
          scope = { kind: 'uncertain_precaution', qualifier: previous.qualifier };
          // Parentheses can restore an independent outer qualifier, but cannot
          // restore the same inherited qualifier after its scope became unclear.
          for (const parent of stack) {
            if (parent.scope.kind === 'precautionary' && parent.scope.qualifier === previous.qualifier) parent.scope = scope;
          }
        } else if (scope.kind === 'negated') {
          scope = { kind: 'uncertain_negation' };
        }
      }
      pendingQualifier = pendingQualifier && conjunctions.has(token.value);
    }
    index += 1;
  }

  if (stack.length) reasons.add('partial_ingredient_information');
  const last = values[values.length - 1];
  const continuation = continuationScope(scope, pendingQualifier || last === ',' || conjunctions.has(last ?? ''));
  return {
    mentions: mentions.map(({ finding, first, next }) => {
      if (unknown.has(first - 1) || unknown.has(next)) {
        if (finding.statement === 'precautionary') reasons.add('precautionary_scope_unclear');
        return { ...finding, statement: 'ambiguous' as const };
      }
      return finding;
    }), negatedCategories, reasons, recognizedWords, unknownWords: unknown.size,
    continuation, pendingQualifier
  };

  function evidence<Role extends 'mention' | 'qualifier' | 'context'>(index: number, length: number, role: Role): AllergenEvidence<Role> | null {
    const slice = mapIngredientEvidence(source, tokens[index]!.start, tokens[index + length - 1]!.end);
    if (slice) return { ...slice, role };
    reasons.add('evidence_unmappable');
    return null;
  }

  function recordMention(
    index: number, length: number, categoryId: AllergenCategoryId,
    localScope: Scope, alternativeIndex: number | undefined, derivative: boolean, flavourIndex: number | undefined
  ) {
    const mention = evidence(index, length, 'mention');
    if (!mention) return;

    const contextIndex = alternativeIndex ?? flavourIndex;
    const context = contextIndex === undefined ? null : evidence(contextIndex, 1, 'context');
    const details = { categoryId, mention, ...(context ? { context } : {}) };
    const qualifier = 'qualifier' in localScope ? localScope.qualifier : null;
    if (alternativeIndex !== undefined) reasons.add('alternative_ingredient');
    const ambiguousOrigin = derivative || flavourIndex !== undefined;
    if (ambiguousOrigin || localScope.kind === 'uncertain_negation') reasons.add('ambiguous_ingredient');
    if (localScope.kind === 'uncertain_precaution') reasons.add('precautionary_scope_unclear');

    if (alternativeIndex !== undefined || ambiguousOrigin || localScope.kind === 'uncertain_negation' ||
        localScope.kind === 'uncertain_precaution' || (localScope.kind === 'precautionary' && !qualifier)) {
      addMention({ ...details, statement: 'ambiguous', ...(qualifier ? { qualifier } : {}) });
    } else if (localScope.kind === 'precautionary' && qualifier) {
      addMention({ ...details, statement: 'precautionary', qualifier });
    } else {
      addMention({ ...details, statement: 'direct' });
    }

    function addMention(finding: IngredientMention) {
      mentions.push({ finding, first: index, next: index + length });
    }
  }
}

function initialScope(carried: ArrayStatementContinuation | undefined, adjacent: boolean, first: string | undefined): Scope {
  if (!carried) return { kind: 'direct' };
  if (carried.kind === 'negative') return { kind: 'uncertain_negation' };
  return {
    kind: adjacent && carried.established && (carried.explicitContinuation || conjunctions.has(first ?? ''))
      ? 'precautionary' : 'uncertain_precaution',
    qualifier: carried.qualifier
  };
}

function continuationScope(scope: Scope, explicitContinuation: boolean): ArrayStatementContinuation | undefined {
  if (scope.kind === 'precautionary' || scope.kind === 'uncertain_precaution') {
    return { kind: 'precaution', qualifier: scope.qualifier, established: scope.kind === 'precautionary', explicitContinuation };
  }
  if (scope.kind === 'negated' || scope.kind === 'uncertain_negation') return { kind: 'negative' };
  return undefined;
}

function tokenize(text: string): Token[] {
  return Array.from(text.matchAll(/[\p{L}\p{M}\p{N}\p{Pc}]+|[^\s]|\n/gu), (match) => ({
    value: match[0], start: match.index, end: match.index + match[0].length
  }));
}

function startsWith(values: readonly string[], index: number, words: readonly string[]) {
  return words.every((word, offset) => values[index + offset] === word);
}

function coordinatedNegationEnd(values: readonly string[], first: number): number {
  // Only a run of complete dictionary terms joined by a conjunction establishes
  // coordinated absence. A bare comma list stays uncertain beyond its first term.
  let cursor = first + Number(values[first] === ':');
  const initial = matchAllergenTerm(values, cursor);
  if (!initial) return first;
  cursor += initial.words.length;
  let confirmedEnd = first;
  while (cursor < values.length) {
    const comma = values[cursor] === ',';
    const next = cursor + Number(comma);
    const joined = conjunctions.has(values[next] ?? '');
    if (!comma && !joined) break;
    const termStart = next + Number(joined);
    const term = matchAllergenTerm(values, termStart);
    if (!term) break;
    cursor = termStart + term.words.length;
    if (joined) confirmedEnd = cursor;
  }
  return confirmedEnd;
}

function hasExplicitParentheticalSource(values: readonly string[], index: number) {
  if (values[index] !== '(') return false;
  const following = matchAllergenTerm(values, index + 1);
  return following !== undefined && values[index + 1 + following.words.length] === ')';
}

function isFreeSuffix(values: readonly string[], index: number) {
  return (values[index] === 'free' && !['from', 'of'].includes(values[index + 1] ?? '')) ||
    (['-', '–', '—'].includes(values[index] ?? '') && values[index + 1] === 'free');
}

function flavourContext(values: readonly string[], index: number) {
  if (flavourWords.has(values[index] ?? '')) return index;
  if (values[index] === '-' && flavourWords.has(values[index + 1] ?? '')) return index + 1;
  return undefined;
}

function alternativeNear(values: readonly string[], first: number, next: number) {
  if (alternativeWords.has(values[first - 1] ?? '')) return first - 1;
  if (alternativeWords.has(values[next] ?? '') || substituteWords.has(values[next] ?? '')) return next;
  if (values[next + 1] === '/' && conjunctions.has(values[next] ?? '') && alternativeWords.has(values[next + 2] ?? '')) return next + 2;
  if (values[first - 1] === '/' && conjunctions.has(values[first - 2] ?? '')) return first - 1;
  return undefined;
}

function isHardBoundary(tokens: readonly Token[], index: number) {
  const token = tokens[index]!;
  if (['!', '?', ';', '\n', '…'].includes(token.value)) return true;
  if (token.value !== '.') return false;
  const before = tokens[index - 1];
  const after = tokens[index + 1];
  return !(before && after && /\d$/u.test(before.value) && /^\d/u.test(after.value) &&
    before.end === token.start && token.end === after.start);
}

function findKazakhSuffixScopes(tokens: readonly Token[], values: readonly string[]) {
  const scopes: { start: number; qualifierStart: number; end: number }[] = [];
  let start = 0;
  let hasOtherCue = false;
  for (let index = 0; index < tokens.length; index += 1) {
    const value = values[index]!;
    if (isHardBoundary(tokens, index) || ['(', ')', '[', ']', '{', '}'].includes(value)) {
      start = index + 1;
      hasOtherCue = false;
    }
    if (value === 'құрамында') {
      start = index;
      hasOtherCue = false;
    } else if (markerPhrases.some(({ words }) => startsWith(values, index, words))) {
      hasOtherCue = true;
    }
    if (value !== 'болуы' || values[index + 1] !== 'мүмкін') continue;
    const hasTraces = values[index - 1] === 'іздері';
    // A complete local construction is required for the postfix qualifier.
    if (!hasOtherCue && (hasTraces || values[start] === 'құрамында')) {
      scopes.push({ start, qualifierStart: hasTraces ? index - 1 : index, end: index + 1 });
    }
    start = index + 2;
    hasOtherCue = false;
  }
  return scopes;
}
