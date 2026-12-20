import type { AllergenAnalysisInput, AllergenEvidenceLocation } from '../../src/allergens/types';
import type { SnapshotQuality } from './hybrid/contracts';

export const categories = ['milk', 'soy', 'egg', 'gluten_cereals', 'peanut'] as const;
export const statements = ['direct', 'precautionary', 'ambiguous'] as const;
export type Category = typeof categories[number];
export type Statement = typeof statements[number];
export type Language = 'en' | 'ru' | 'kk' | 'mixed';
export type Span = AllergenEvidenceLocation & { readonly quote: string };

export type Scope =
  | { readonly kind: 'direct' | 'ambiguous' | 'negated' | 'unclear' }
  | { readonly kind: 'precautionary'; readonly qualifier: Span };

export type Candidate = {
  readonly id: string;
  readonly span: Span;
  readonly context: Span;
  readonly normalizedText: string;
  readonly languageHint: string | null;
  readonly scope: Scope;
};

export type AdapterMetadata = {
  readonly id: string;
  readonly revision: string;
  readonly configuration: string;
  readonly category: 'match' | 'rank' | 'classify';
  readonly predictsStatement: boolean;
  readonly scoreKind: 'lexical-match' | 'cosine-similarity' | 'nli-score' | 'model-score' | 'none';
  readonly artifactBytes: number | null;
};

export type Prediction = {
  readonly candidateId: string;
  readonly category: Category;
  readonly statement?: Statement | undefined;
  readonly score?: number | undefined;
  /** A rank-only adapter must explicitly select a candidate before it can become a finding. */
  readonly selected?: boolean | undefined;
};

export type AdapterResponse =
  | { readonly status: 'ok'; readonly predictions: readonly Prediction[] }
  | { readonly status: 'abstained' }
  | { readonly status: 'failed'; readonly reason: 'unavailable' | 'inference' | 'invalid_response' | 'timeout' };

export interface ModelAdapter {
  readonly metadata: AdapterMetadata;
  predict(candidates: readonly Candidate[], signal: AbortSignal): Promise<AdapterResponse>;
}

export type Finding = {
  readonly category: Category;
  readonly statement: Statement;
  readonly mention: Span;
  readonly qualifier?: Span;
};

export type Cell = { readonly category: Category; readonly statement: Statement };

export type Fixture = {
  readonly id: string;
  readonly language: Language;
  readonly scenarios: readonly string[];
  readonly input: AllergenAnalysisInput;
  readonly quality?: SnapshotQuality;
  readonly expected: readonly Finding[];
  /** Cells with sufficient source coverage for this development evaluation. */
  readonly assessable: readonly Cell[];
};

export function sameSpan(left: Span, right: Span): boolean {
  return left.field === right.field && left.index === right.index &&
    left.start === right.start && left.end === right.end && left.quote === right.quote;
}
