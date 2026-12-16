import { selectIngredientSources } from '../../src/allergens/ingredient-source';
import { mapIngredientEvidence, preprocessIngredientSource } from '../../src/allergens/ingredient-preprocessing';
import type { AllergenAnalysisInput } from '../../src/allergens/types';
import { inspectClause, inspectPhrase } from './scope';
import type { Range, ScopeRange } from './scope';
import type { Candidate, Scope, Span } from './contracts';

export type CandidatePhrase = { span: Span; normalizedText: string };

export const candidateLimits = {
  sourceLength: 10_000,
  sourceCount: 300,
  totalSourceLength: 32_000,
  candidates: 512,
  spanLength: 180,
  contextLength: 480,
  depth: 8,
  words: 4,
} as const;

const closes: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
const closing = new Set(Object.values(closes));
const words = /[\p{L}\p{M}\p{N}]+(?:['-][\p{L}\p{M}\p{N}]+)*/gu;

function trim(text: string, { start, end }: Range): Range {
  while (start < end && /[\s:]/u.test(text[start]!)) start++;
  while (end > start && /[\s:]/u.test(text[end - 1]!)) end--;
  return { start, end };
}

/** Split only outside brackets and preserve decimal punctuation within ingredient quantities. */
function split(text: string, range: Range, separators: string) {
  const result: Range[] = [];
  const stack: string[] = [];
  let start = range.start;
  let balanced = true;
  for (let index = start; index < range.end; index++) {
    const char = text[index]!;
    const close = closes[char];
    if (close) stack.push(close);
    else if (closing.has(char)) {
      if (stack.pop() !== char) balanced = false;
    } else if (stack.length === 0 && separators.includes(char)) {
      if ((char === '.' || char === ',') && /\d/u.test(text[index - 1] ?? '') && /\d/u.test(text[index + 1] ?? '')) continue;
      result.push(trim(text, { start, end: index }));
      start = index + 1;
    }
  }
  result.push(trim(text, { start, end: range.end }));
  return { ranges: result.filter(({ start, end }) => start < end), balanced: balanced && stack.length === 0 };
}

export function withinSourceLimits(input: AllergenAnalysisInput): boolean {
  if (input.ingredients.length > candidateLimits.sourceCount) return false;
  const rawSources = [input.ingredientsTextOriginal, input.ingredientsTextRu, input.ingredientsTextTranslatedRu, ...input.ingredients];
  return rawSources.every(source => (source?.length ?? 0) <= candidateLimits.sourceLength) &&
    rawSources.reduce((size, source) => size + (source?.length ?? 0), 0) <= candidateLimits.totalSourceLength;
}

export function enumerateCandidates(input: AllergenAnalysisInput, selected?: ReturnType<typeof selectIngredientSources>,
  phrases?: Map<string, CandidatePhrase>) {
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  const issues = new Set<string>();
  if (!withinSourceLimits(input)) return { candidates, issues: ['source_limit'], unavailable: false, sourceConflict: false };

  const selection = selected ?? selectIngredientSources(input);
  if (selection.status === 'unavailable') {
    return { candidates, issues: [selection.reason], unavailable: true, sourceConflict: false };
  }
  const sourceConflict = selection.alternatives.length > 0;
  if (sourceConflict) issues.add('source_equivalence_or_conflict');
  if (selection.primary.incomplete) issues.add('partial_array');
  let uncertainContinuation = false;
  for (const source of selection.primary.sources) {
    const hint = source.languageHint?.trim();
    const unsupportedHint = !!hint && !/^(?:en|ru|kk|mul|und|unknown)(?:-|$)/iu.test(hint);
    if (unsupportedHint) issues.add('unsupported_language_hint');
    const prepared = preprocessIngredientSource(source);
    const text = prepared.normalizedText;
    const clauses = split(text, { start: 0, end: text.length }, ';.!?\n');
    if (!clauses.balanced) issues.add('unbalanced_brackets');
    for (const [index, clause] of clauses.ranges.entries()) {
      if (candidates.length >= candidateLimits.candidates) {
        issues.add('candidate_limit');
        break;
      }
      const annotation = inspectClause(text, clause, index === 0 && uncertainContinuation);
      const mappedContext = mapIngredientEvidence(prepared, clause.start, clause.end);
      uncertainContinuation = annotation.continues && !/[.!?;]$/u.test(text);
      if (clause.end - clause.start > candidateLimits.contextLength || !mappedContext) {
        issues.add(mappedContext ? 'context_limit' : 'unmappable_boundary');
        continue;
      }
      const context = mappedContext;
      const baseScope: ScopeRange = clauses.balanced && !unsupportedHint ? annotation.scope : { kind: 'unclear' };
      enumerateList(annotation.range, baseScope, 0);

      function enumerateList(range: Range, inherited: ScopeRange, depth: number) {
        const list = split(text, range, ',');
        for (const phrase of list.ranges) {
          if (candidates.length >= candidateLimits.candidates) {
            issues.add('candidate_limit');
            break;
          }
          const value = text.slice(phrase.start, phrase.end);
          const scope = inspectPhrase(value, inherited);
          const nested: Range[] = [];
          const stack: string[] = [];
          let open = -1;
          for (let at = phrase.start; at < phrase.end; at++) {
            const char = text[at]!;
            if (closes[char]) {
              if (stack.length === 0) open = at;
              stack.push(closes[char]!);
            } else if (stack.at(-1) === char) {
              stack.pop();
              if (stack.length === 0) nested.push({ start: open, end: at + 1 });
            }
          }
          // A parent span can include a nested qualifier or negation. Retain it for
          // diagnostics and score its independently scoped fragments for findings.
          const phraseContext = nested.length ? undefined : phrase;
          add(phrase, nested.length ? { kind: 'unclear' } : scope, phraseContext);
          // Substring windows stay inside one ingredient fragment and outside nested brackets.
          let cursor = phrase.start;
          for (const block of [...nested, { start: phrase.end, end: phrase.end }]) {
            const fragment = trim(text, { start: cursor, end: block.start });
            const tokens = [...text.slice(fragment.start, fragment.end).matchAll(words)];
            for (const [first, token] of tokens.entries()) {
              const start = fragment.start + token.index;
              for (let last = first; last < Math.min(tokens.length, first + candidateLimits.words); last++) {
                const item = tokens[last]!;
                const previous = tokens[last - 1];
                if (last > first && previous &&
                    !/^\s+$/u.test(text.slice(fragment.start + previous.index + previous[0].length, fragment.start + item.index))) break;
                add({ start, end: fragment.start + item.index + item[0].length }, scope, phraseContext);
              }
            }
            if (block.end > block.start) {
              if (depth < candidateLimits.depth) {
                const inner = trim(text, { start: block.start + 1, end: block.end - 1 });
                const local = inspectClause(text, inner, false);
                const useLocal = scope.kind === 'direct' && local.explicit;
                enumerateList(useLocal ? local.range : inner, useLocal ? local.scope : scope, depth + 1);
              } else issues.add('nesting_limit');
            }
            cursor = block.end;
          }
        }
      }

      function add(range: Range, definition: ScopeRange, phrase?: Range) {
        if (candidates.length >= candidateLimits.candidates) {
          issues.add('candidate_limit');
          return;
        }
        const normalizedText = text.slice(range.start, range.end);
        if (!/\p{L}/u.test(normalizedText)) return;
        if (range.end - range.start > candidateLimits.spanLength) {
          issues.add('span_limit');
          return;
        }
        const span = mapIngredientEvidence(prepared, range.start, range.end);
        if (!span) {
          issues.add('unmappable_boundary');
          return;
        }
        const id = [span.field, span.index ?? '-', span.start, span.end].join(':');
        if (seen.has(id)) return;
        let scope: Scope = { kind: definition.kind === 'precautionary' ? 'unclear' : definition.kind };
        if (definition.kind === 'precautionary') {
          const qualifier = mapIngredientEvidence(prepared, definition.qualifier.start, definition.qualifier.end);
          if (qualifier) scope = { kind: 'precautionary', qualifier };
          else issues.add('unmappable_boundary');
        }
        seen.add(id);
        candidates.push({ id, span, context, normalizedText, languageHint: source.languageHint, scope });
        if (phrases && phrase && phrase.end - phrase.start <= candidateLimits.spanLength) {
          const mapped = mapIngredientEvidence(prepared, phrase.start, phrase.end);
          if (mapped) phrases.set(id, { span: mapped, normalizedText: text.slice(phrase.start, phrase.end) });
        }
      }
    }
  }
  return { candidates, issues: [...issues], unavailable: false, sourceConflict };
}
