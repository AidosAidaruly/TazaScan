import { preprocessIngredientSource } from '../../../src/allergens/ingredient-preprocessing';
import { scanIngredientStatements } from '../../../src/allergens/ingredient-statements';
import type { ArrayStatementContinuation, IngredientMention } from '../../../src/allergens/ingredient-statements';
import { ruleBasedMethodologyVersion } from '../../../src/allergens/rule-based-detector';
import type { AllergenAnalysisResult } from '../../../src/allergens/types';
import { categories, sameSpan } from '../contracts';
import type { Cell, Span } from '../contracts';
import { verifySpan } from '../evidence';
import type { HybridSnapshot } from './contracts';
import { projectionVersion } from './fusion-contracts';
import type { EvidenceOccurrence, NativeEvidenceIssue, Projection, ScopedOccurrence } from './fusion-contracts';

export const sameSource = (a: Span, b: Span) => a.field === b.field && a.index === b.index;
export const containsSpan = (outer: Span, inner: Span) =>
  sameSource(outer, inner) && outer.start <= inner.start && inner.end <= outer.end;
export const overlaps = (a: Span, b: Span) => sameSource(a, b) && a.start < b.end && b.start < a.end;
export const spanKey = (span: Span) => [span.field, span.index ?? '-', span.start, span.end].join(':');
export const sameQualifier = (a?: Span, b?: Span) => a && b ? sameSpan(a, b) : a === b;

export function isOriginalSpan(snapshot: HybridSnapshot, span: Span): boolean {
  if (!span || (span.field !== 'ingredientsTextOriginal' && span.field !== 'ingredientsTextRu' && span.field !== 'ingredients')) {
    return false;
  }
  if (span.field === 'ingredients' ? !Number.isSafeInteger(span.index) || span.index < 0 : span.index !== undefined) {
    return false;
  }
  return verifySpan(snapshot.input, span);
}

export function occursTogether(a: ScopedOccurrence, b: ScopedOccurrence): boolean {
  return overlaps(a.mention, b.mention) ||
    (!!a.phrase && containsSpan(a.phrase, b.mention)) ||
    (!!b.phrase && containsSpan(b.phrase, a.mention));
}

function scannedMentions(snapshot: HybridSnapshot, rules: AllergenAnalysisResult): IngredientMention[] {
  if (snapshot.selection.status !== 'selected') return [];
  const { primary, alternatives } = snapshot.selection;
  // rules-v2 can retain the primary representation and a selected source-provided Russian fallback.
  const fallback = rules.coverage.sourceField === 'ingredientsTextRu'
    ? alternatives.find(source => source.representation.field === 'ingredientsTextRu')?.representation
    : undefined;
  return [primary, ...(fallback ? [fallback] : [])].flatMap(representation => {
    let previousIndex: number | undefined;
    let continuation: ArrayStatementContinuation | undefined;
    return representation.sources.flatMap(source => {
      const index = source.reference.index;
      const adjacent = index !== undefined && previousIndex !== undefined && index === previousIndex + 1;
      const scan = scanIngredientStatements(preprocessIngredientSource(source), continuation, adjacent);
      previousIndex = index;
      continuation = scan.continuation;
      return scan.mentions;
    });
  });
}

export function collectNativeOccurrences(snapshot: HybridSnapshot, rules: AllergenAnalysisResult) {
  const mentions = scannedMentions(snapshot, rules);
  const occurrences: EvidenceOccurrence[] = [];
  const issues: NativeEvidenceIssue[] = [];
  for (const [nativeGroup, finding] of rules.findings.entries()) {
    const category = categories.find(id => id === finding.categoryId);
    if (!category || finding.method !== 'rule' || finding.methodologyVersion !== ruleBasedMethodologyVersion) {
      issues.push({ nativeGroup, reason: 'method_identity_mismatch' });
      continue;
    }
    const verified = finding.evidence.filter((span, evidenceIndex) => {
      if (isOriginalSpan(snapshot, span)) return true;
      issues.push({ nativeGroup, evidenceIndex, reason: 'invalid_source_slice' });
      return false;
    });
    for (const [evidenceIndex, mention] of finding.evidence.entries()) {
      if (mention?.role !== 'mention' || !verified.includes(mention)) continue;
      const match = mentions.find(item => item.categoryId === category && sameSpan(item.mention, mention) &&
        (item.statement === finding.statement || finding.statement === 'ambiguous') &&
        (!item.qualifier || verified.some(span => span.role === 'qualifier' && sameSpan(span, item.qualifier!))));
      if (!match || (finding.statement === 'precautionary' && !match.qualifier)) {
        issues.push({ nativeGroup, evidenceIndex, reason: 'unverified_native_scope' });
        continue;
      }
      const link = match.qualifier ? { qualifier: match.qualifier } : {};
      occurrences.push({ category, statement: finding.statement, mention, ...link,
        evidence: [{ method: 'rule', nativeGroup, anchor: mention, ...link }] });
    }
  }
  return { occurrences, issues };
}

export function mergeOccurrences(occurrences: readonly EvidenceOccurrence[]): EvidenceOccurrence[] {
  const byKey = new Map<string, EvidenceOccurrence>();
  for (const occurrence of occurrences) {
    const key = [occurrence.category, occurrence.statement, spanKey(occurrence.mention),
      occurrence.qualifier ? spanKey(occurrence.qualifier) : '-'].join('/');
    const existing = byKey.get(key);
    const phrase = existing?.phrase ?? occurrence.phrase;
    const evidence = [...new Map([...(existing?.evidence ?? []), ...occurrence.evidence]
      .map(item => [JSON.stringify(item), item])).values()];
    byKey.set(key, { ...(existing ?? occurrence), ...(phrase ? { phrase } : {}), evidence });
  }
  return [...byKey.values()].sort((a, b) => compareSpans(a.mention, b.mention) ||
    compareText(a.category, b.category) || compareText(a.statement, b.statement));
}

const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const compareSpans = (a: Span, b: Span) => compareText(a.field, b.field) ||
  (a.index ?? -1) - (b.index ?? -1) || a.start - b.start || a.end - b.end;

export function project(occurrences: readonly EvidenceOccurrence[]): Projection {
  const merged = mergeOccurrences(occurrences);
  const cells = new Map<string, Cell>();
  for (const { category, statement } of merged) cells.set(`${category}:${statement}`, { category, statement });
  return { status: 'projected', version: projectionVersion, reviewRequired: true, occurrences: merged, cells: [...cells.values()] };
}
