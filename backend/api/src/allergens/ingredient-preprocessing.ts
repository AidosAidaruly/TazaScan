import type { IngredientSource } from './ingredient-source';
import type { AllergenEvidenceLocation } from './types';

type IngredientScript = 'latin' | 'cyrillic' | 'other';

export type PreprocessedIngredientSource = {
  readonly source: IngredientSource;
  readonly normalizedText: string;
  readonly scripts: readonly IngredientScript[];
  /** Only the boundaries of complete normalized units map to source offsets. */
  readonly originalOffsets: readonly (number | undefined)[];
};

const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' });
const whitespace = /^[\p{White_Space}\uFEFF]+$/u;
const lineBreak = /[\r\n\v\f\u0085\u2028\u2029]/u;

export function preprocessIngredientSource(source: IngredientSource): PreprocessedIngredientSource {
  const parts: string[] = [];
  const originalOffsets: (number | undefined)[] = [];
  let normalizedLength = 0;
  let whitespaceStart: number | undefined;
  let whitespaceHasLineBreak = false;

  for (const { segment, index } of graphemes.segment(source.originalText)) {
    if (whitespace.test(segment)) {
      whitespaceStart ??= index;
      whitespaceHasLineBreak ||= lineBreak.test(segment);
      continue;
    }

    if (whitespaceStart !== undefined && normalizedLength > 0) {
      append(whitespaceHasLineBreak ? '\n' : ' ', whitespaceStart, index);
    }
    whitespaceStart = undefined;
    whitespaceHasLineBreak = false;
    append(normalizeGrapheme(segment), index, index + segment.length);
  }

  const normalizedText = parts.join('');
  return { source, normalizedText, scripts: collectScripts(normalizedText), originalOffsets };

  function append(text: string, start: number, end: number) {
    originalOffsets[normalizedLength] = start;
    parts.push(text);
    normalizedLength += text.length;
    originalOffsets[normalizedLength] = end;
  }
}

export function mapIngredientEvidence(
  ingredient: PreprocessedIngredientSource,
  start: number,
  end: number
): (AllergenEvidenceLocation & { quote: string }) | null {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > ingredient.normalizedText.length) {
    return null;
  }

  const originalStart = ingredient.originalOffsets[start];
  const originalEnd = ingredient.originalOffsets[end];
  const { reference, originalText } = ingredient.source;
  if (originalStart === undefined || originalEnd === undefined || originalStart < 0 || originalEnd <= originalStart || originalEnd > originalText.length) {
    return null;
  }

  return { ...reference, start: originalStart, end: originalEnd, quote: originalText.slice(originalStart, originalEnd) };
}

function normalizeGrapheme(grapheme: string): string {
  return grapheme
    .replace(/[\uFF01-\uFF5E]/gu, (character) => String.fromCharCode(character.charCodeAt(0) - 0xFEE0))
    .replace(/[\u2018\u2019]/gu, "'")
    .replace(/[\u201C\u201D]/gu, '"')
    .replace(/[\u2010\u2011]/gu, '-')
    .toLowerCase()
    .normalize('NFC');
}

function collectScripts(text: string): IngredientScript[] {
  const scripts = new Set<IngredientScript>();
  for (const letter of text.matchAll(/\p{L}/gu)) {
    if (/\p{Script=Latin}/u.test(letter[0])) scripts.add('latin');
    else if (/\p{Script=Cyrillic}/u.test(letter[0])) scripts.add('cyrillic');
    else scripts.add('other');
  }
  return [...scripts];
}
