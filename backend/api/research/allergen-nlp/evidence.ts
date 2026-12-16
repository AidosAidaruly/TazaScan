import type { AllergenAnalysisInput } from '../../src/allergens/types';
import type { Span } from './contracts';

const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' });

export function verifySpan(input: AllergenAnalysisInput, span: Span): boolean {
  const raw = span.field === 'ingredients' ? input.ingredients[span.index] : input[span.field];
  if (typeof raw !== 'string' || !Number.isSafeInteger(span.start) || !Number.isSafeInteger(span.end) ||
      span.start < 0 || span.end <= span.start || span.end > raw.length ||
      raw.slice(span.start, span.end) !== span.quote || !span.quote.isWellFormed()) return false;
  const boundaries = graphemes.segment(raw);
  return boundaries.containing(span.start)?.index === span.start &&
    (span.end === raw.length || boundaries.containing(span.end)?.index === span.end);
}
