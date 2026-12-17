import { describe, expect, it, vi } from 'vitest';
import { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import { analyzeAllergensWithRules } from '../../../src/allergens/rule-based-detector';
import type { AllergenAnalysisInput } from '../../../src/allergens/types';
import { enumerateCandidates } from '../candidates';
import { categories } from '../contracts';
import { engineVersion, modelIdentity } from '../engine/contracts';
import type { SemanticAnalysisResult, SemanticOutcome, SemanticProposal } from '../engine/contracts';
import { createControlledFusion, preserveReferenceProjection } from './controlled';
import type { RuleDetector, SemanticDetector } from './contracts';
import type { Projection } from './fusion-contracts';
import { project } from './occurrences';

const sample = (text: string, extra: Partial<AllergenAnalysisInput> = {}): AllergenAnalysisInput => ({
  productId: 'controlled-test', ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
  ingredientsTextRu: null, ingredientsTextTranslatedRu: null, ingredients: [], source: 'synthetic',
  dataStatus: 'unverified', lastVerifiedAt: null, ...extra,
});

function raw(input: AllergenAnalysisInput, outcome: SemanticOutcome): SemanticAnalysisResult {
  const selected = selectIngredientSources(input);
  return { ...outcome, productId: selected.productId, inputRevision: selected.inputRevision, engineVersion,
    model: modelIdentity, availability: { state: 'ready', initializationMs: 0, childPeakRssKiB: null },
    coverage: { categories, limitations: [], source: selected.status === 'selected'
      ? { field: selected.primary.field, incomplete: selected.primary.incomplete, provenance: selected.provenance,
        entries: selected.primary.sources.map(({ reference, languageHint }) => ({ reference, languageHint })) } : null },
    diagnostics: { enumeratedCandidates: 0, eligibleCandidates: 0, acceptedProposals: 0, abstainedCandidates: 0,
      queueWaitMs: 0, inferenceMs: 0, totalMs: 0,
      rejected: { negated_scope: 0, unclear_scope: 0, invalid_evidence: 0, invalid_model_response: 0 } } };
}

function suggest(input: AllergenAnalysisInput, quote: string, category: SemanticProposal['category'], index = 0): SemanticProposal {
  const candidate = enumerateCandidates(input).candidates.filter(item => item.span.quote === quote)[index];
  if (!candidate) throw Error('Missing authored candidate ' + quote);
  return { kind: 'semantic_proposal', reviewRequired: true, anchor: candidate.span, category, candidateId: candidate.id,
    score: { kind: 'cosine-similarity', native: 0.99, categoryRank: 1 },
    scope: candidate.scope.kind === 'precautionary' ? candidate.scope :
      { kind: candidate.scope.kind === 'ambiguous' ? 'ambiguous' : 'direct' },
    modelRevision: modelIdentity.revision, configurationVersion: modelIdentity.configurationVersion };
}

const emit = (first: SemanticProposal, ...rest: SemanticProposal[]): SemanticDetector => async ({ input }) =>
  raw(input, { status: 'proposals', proposals: [first, ...rest] });
const abstain: SemanticDetector = async ({ input }) => raw(input, { status: 'abstained', proposals: [], reason: 'model_abstained' });
const fusion = (semantic: SemanticDetector, rules: RuleDetector = analyzeAllergensWithRules) => createControlledFusion({ rules, semantic });
const projected = (value: Projection) => {
  if (value.status !== 'projected') throw Error(value.reason);
  return value;
};

describe('reference-preserving research fusion', () => {
  const whey = sample('Glaze (orange zest, whey protein isolate), sugar.');

  it('preserves the deterministic whey result during semantic abstention without modifying native ambiguity', async () => {
    const detector = vi.fn(abstain);
    const result = await fusion(detector).analyze({ input: whey });
    expect(detector).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ semanticAvailability: 'returned', semanticOutcome: 'abstained', projectionUse: 'deterministic_only' });
    expect(result.historical.foundation.rules).toMatchObject({ output: analyzeAllergensWithRules(whey) });
    expect(projected(result.projection).cells).toContainEqual({ category: 'milk', statement: 'direct' });
    expect(projected(result.projection).cells).toContainEqual({ category: 'milk', statement: 'ambiguous' });
    expect(projected(result.historical.hybrid).cells).not.toContainEqual({ category: 'milk', statement: 'direct' });
  });

  it('distinguishes reference-backed retrieval from new typed recovery', async () => {
    const input = sample('Potassium caseinate');
    const rawProposal = suggest(input, 'caseinate', 'milk');
    const result = await fusion(emit(rawProposal)).analyze({ input });
    expect(result.attribution).toMatchObject([{ kind: 'nlp_retrieves_reference' }]);
    expect(result.historical.foundation.semantic).toMatchObject({ output: { proposals: [rawProposal] } });
    expect(projected(result.projection).cells).toEqual(projected(result.historical.referenceOnly).cells);
    expect(projected(result.projection).occurrences[0]?.evidence).toMatchObject([
      { method: 'reference', referenceId: 'caseinate-salts' }, { method: 'nlp', referenceId: 'caseinate-salts' },
    ]);
  });

  it('keeps exact warning qualifiers and repeated occurrences while deduplicating typed cells', async () => {
    const input = sample('🥛, Soy lecithin. May contain soy lecithin. May contain soy lecithin.');
    const values = [suggest(input, 'Soy lecithin', 'soy'), suggest(input, 'soy lecithin', 'soy'), suggest(input, 'soy lecithin', 'soy', 1)];
    const result = await fusion(emit(values[0]!, ...values.slice(1))).analyze({ input });
    const { occurrences, cells } = projected(result.projection);
    expect(cells).toHaveLength(2);
    expect(occurrences).toHaveLength(3);
    expect(result.attribution.map(a => a.kind)).toEqual(Array(3).fill('nlp_supports_native'));
    expect(occurrences.slice(1).map(x => x.qualifier?.quote)).toEqual(['May contain', 'May contain']);
    expect(occurrences[1]?.qualifier?.start).not.toBe(occurrences[2]?.qualifier?.start);
    for (const item of occurrences) for (const evidence of item.evidence) {
      expect(input.ingredientsTextOriginal!.slice(evidence.anchor.start, evidence.anchor.end)).toBe(evidence.anchor.quote);
    }
  });

  it.each([
    ['Coconut milk', 'milk', 'milk', 'plant_source_conflict', 'rejected'],
    ['Pea drink, eggplant', 'eggplant', 'egg', 'positive_support_missing', 'unsupported'],
    ['Lecithin', 'Lecithin', 'soy', 'unresolved_origin', 'unresolved'],
    ['Vegetable protein', 'protein', 'soy', 'unresolved_origin', 'unresolved'],
    ['Milk or substitute', 'Milk', 'milk', 'ambiguous_scope', 'unresolved'],
    ['No milk', 'milk', 'milk', 'negated_scope', 'rejected'],
  ] as const)('keeps the unsafe or unsupported candidate in %s out of the typed result', async (text, span, category, reason, kind) => {
    const input = sample(text);
    const result = await fusion(emit(suggest(input, span, category))).analyze({ input });
    expect(result.attribution).toMatchObject([{ kind, decision: { reason } }]);
    expect(projected(result.projection).cells).not.toContainEqual({ category, statement: 'direct' });
  });

  it('keeps a separate warning when a nested negated occurrence is rejected', async () => {
    const input = sample('Free of (milk). May contain milk.');
    const result = await fusion(emit(suggest(input, 'milk', 'milk'), suggest(input, 'milk', 'milk', 1))).analyze({ input });
    expect(result.attribution.map(a => a.kind)).toEqual(['rejected', 'nlp_supports_native']);
    expect(projected(result.projection).cells).toEqual([{ category: 'milk', statement: 'precautionary' }]);
  });

  it('quarantines fabricated or borrowed evidence in mixed-language text', async () => {
    const input = sample('🥛, Молоко. May contain soy. Құрамында жұмыртқа болуы мүмкін.', { ingredientsTextOriginalLanguage: 'mul' });
    const milk = suggest(input, 'Молоко', 'milk');
    const soy = suggest(input, 'soy', 'soy');
    const egg = suggest(input, 'жұмыртқа', 'egg');
    const result = await fusion(emit({ ...milk, anchor: { ...milk.anchor, start: 1 } }, { ...soy, scope: egg.scope })).analyze({ input });
    expect(result.attribution.map(a => a.decision.reason)).toEqual(['anchor_mismatch', 'scope_mismatch']);
    expect(result.projection).toEqual(result.historical.referenceOnly);
  });

  it('does not attach a link if the independently verified occurrence is missing', async () => {
    const input = sample('Potassium caseinate');
    const result = await fusion(emit(suggest(input, 'caseinate', 'milk'))).analyze({ input });
    const blocked = preserveReferenceProjection({ ...result.historical, referenceOnly: project([]) });
    expect(blocked.attribution).toMatchObject([{ kind: 'no_equivalent_reference_occurrence' }]);
    expect(projected(blocked.projection).cells).toEqual([]);
  });

  it('does not accept a matching reference ID borrowed from a different original occurrence', async () => {
    const input = sample('Milk, Milk');
    const first = suggest(input, 'Milk', 'milk');
    const second = suggest(input, 'Milk', 'milk', 1);
    const { historical } = await fusion(emit(first)).analyze({ input });
    const reference = projected(historical.referenceOnly);
    const damaged = project(reference.occurrences.map(occurrence => occurrence.mention.start !== first.anchor.start
      ? occurrence : { ...occurrence, evidence: occurrence.evidence.map(item =>
        item.method === 'reference' ? { ...item, anchor: second.anchor } : item) }));
    const result = preserveReferenceProjection({ ...historical, referenceOnly: damaged });
    expect(result).toMatchObject({ projectionUse: 'deterministic_only',
      attribution: [{ kind: 'no_equivalent_reference_occurrence' }] });
  });

  it('keeps native ambiguity when source representations conflict', async () => {
    const input = { ...whey, ingredientsTextRu: 'Сахар, соя' };
    const result = await fusion(emit(suggest(whey, 'whey', 'milk'))).analyze({ input });
    expect(result.attribution).toMatchObject([{ kind: 'rejected', decision: { reason: 'source_conflict' } }]);
    expect(projected(result.projection).cells).not.toContainEqual({ category: 'milk', statement: 'direct' });
  });

  it.each(['inference_timeout', 'worker_crash'] as const)('keeps deterministic evidence and marks %s as a semantic failure', async reason => {
    const result = await fusion(async ({ input }) => raw(input, { status: 'failed', reason, proposals: [] })).analyze({ input: whey });
    expect(result).toMatchObject({ semanticAvailability: 'failed', semanticOutcome: 'failed', projectionUse: 'deterministic_only' });
    expect(result.historical.foundation.semantic).toMatchObject({ reason });
    expect(projected(result.projection).cells).toContainEqual({ category: 'milk', statement: 'direct' });
  });

  it('keeps reference availability separate for semantic input rejection and identity mismatch', async () => {
    const semantic: SemanticDetector = async ({ input }) => raw(input, { status: 'unsupported_input', reason: 'unsupported_language', proposals: [] });
    expect(await fusion(semantic).analyze({ input: whey })).toMatchObject({ semanticAvailability: 'unsupported',
      projection: { status: 'projected' }, projectionUse: 'deterministic_only' });
    expect(await fusion(async ({ input }) => ({ ...raw(input, { status: 'empty', proposals: [] }), productId: 'different' }))
      .analyze({ input: whey })).toMatchObject({ semanticAvailability: 'invalid_identity', semanticOutcome: null,
      projection: { status: 'projected' }, projectionUse: 'deterministic_only' });
  });

  it('withholds the controlled projection on corrupt native evidence and preserves its payload', async () => {
    const input = sample('Milk');
    const corrupt: RuleDetector = value => {
      const native = analyzeAllergensWithRules(value);
      native.findings[0]!.evidence[0].start = 1;
      return native;
    };
    const result = await fusion(abstain, corrupt).analyze({ input });
    expect(result.historical.foundation.rules).toMatchObject({ output: corrupt(input) });
    expect(result.projection).toMatchObject({ status: 'not_evaluated', reason: 'native_evidence_invalid' });
  });

  it('cancels an active request without publishing a late response', async () => {
    const aborter = new AbortController();
    let finish!: (result: SemanticAnalysisResult) => void;
    const active = fusion(() => new Promise(resolve => { finish = resolve; }))
      .analyze({ input: whey, signal: aborter.signal });
    aborter.abort();
    const result = await active;
    finish(raw(whey, { status: 'empty', proposals: [] }));
    await Promise.resolve();
    expect(result).toMatchObject({ semanticAvailability: 'cancelled', semanticOutcome: null, attribution: [],
      projection: { status: 'not_evaluated', reason: 'cancelled' } });
  });
});
