import { describe, expect, it, vi } from 'vitest';
import { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import { analyzeAllergensWithRules } from '../../../src/allergens/rule-based-detector';
import type { AllergenAnalysisInput } from '../../../src/allergens/types';
import { enumerateCandidates } from '../candidates';
import { categories } from '../contracts';
import { engineVersion, modelIdentity } from '../engine/contracts';
import type { SemanticAnalysisResult, SemanticOutcome, SemanticProposal } from '../engine/contracts';
import { createHybridFusion } from './fusion';
import type { RuleDetector, SemanticDetector } from './contracts';
import type { ContextRanker, Projection } from './fusion-contracts';

const input = (text: string | null, extra: Partial<AllergenAnalysisInput> = {}): AllergenAnalysisInput => ({
  productId: 'synthetic-fusion', ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
  ingredientsTextRu: null, ingredientsTextTranslatedRu: null, ingredients: [],
  source: 'synthetic', dataStatus: 'unverified', lastVerifiedAt: null, ...extra,
});

function raw(data: AllergenAnalysisInput, outcome: SemanticOutcome): SemanticAnalysisResult {
  const selected = selectIngredientSources(data);
  const source = selected.status === 'selected' ? {
    field: selected.primary.field, incomplete: selected.primary.incomplete, provenance: selected.provenance,
    entries: selected.primary.sources.map(({ reference, languageHint }) => ({ reference, languageHint })),
  } : null;
  return {
    ...outcome, productId: data.productId, inputRevision: selected.inputRevision,
    model: structuredClone(modelIdentity), engineVersion, availability: { state: 'ready', initializationMs: 0, childPeakRssKiB: null },
    coverage: { source, categories, limitations: ['review_only'] },
    diagnostics: { enumeratedCandidates: 0, eligibleCandidates: 0, acceptedProposals: 0, abstainedCandidates: 0,
      queueWaitMs: 0, inferenceMs: 0, totalMs: 0,
      rejected: { negated_scope: 0, unclear_scope: 0, invalid_evidence: 0, invalid_model_response: 0 } },
  };
}

function proposal(data: AllergenAnalysisInput, quote: string, category: SemanticProposal['category'], at = 0): SemanticProposal {
  const candidate = enumerateCandidates(data).candidates.filter(item => item.span.quote === quote)[at];
  if (!candidate) throw new Error(`Missing synthetic candidate ${quote}`);
  const scope = candidate.scope.kind === 'precautionary' ? candidate.scope :
    { kind: candidate.scope.kind === 'ambiguous' ? 'ambiguous' as const : 'direct' as const };
  return { kind: 'semantic_proposal', reviewRequired: true, candidateId: candidate.id, anchor: candidate.span, category, scope,
    score: { kind: 'cosine-similarity', native: 0.91, categoryRank: 1 },
    modelRevision: modelIdentity.revision, configurationVersion: modelIdentity.configurationVersion };
}

function fusion(semantic: SemanticDetector, rankContexts?: ContextRanker, rules: RuleDetector = analyzeAllergensWithRules) {
  return createHybridFusion({ rules, semantic, ...(rankContexts ? { rankContexts } : {}) });
}

const proposals = (...values: SemanticProposal[]): SemanticDetector => async ({ input }) => {
  const [first, ...rest] = values;
  if (!first) throw new Error('Expected a synthetic proposal');
  return raw(input, { status: 'proposals', proposals: [first, ...rest] });
};
const abstain: SemanticDetector = async ({ input }) => raw(input, { status: 'abstained', reason: 'model_abstained', proposals: [] });
function projected(output: Projection) {
  if (output.status !== 'projected') throw new Error(`Projection unavailable: ${output.reason}`);
  return output;
}

describe('experimental evidence fusion', () => {
  it('retains native rule-only findings and preserves a single typed cell with both methods on exact agreement', async () => {
    const data = input('Milk, egg');
    const result = await fusion(proposals(proposal(data, 'Milk', 'milk'))).analyze({ input: data });
    expect(result.foundation.rules).toMatchObject({ output: analyzeAllergensWithRules(data) });
    expect(result.decisions).toMatchObject([{ disposition: 'supported', reason: 'same_occurrence', phraseAssessment: 'anchor_is_phrase' }]);
    expect(projected(result.hybrid).occurrences).toMatchObject([
      { category: 'milk', evidence: [{ method: 'rule' }, { method: 'nlp' }] },
      { category: 'egg', evidence: [{ method: 'rule' }] },
    ]);
    expect(projected(result.hybrid).cells).toHaveLength(2);
  });

  it('links nested windows and soybean lecithin to one native occurrence with intact anchors', async () => {
    const data = input('Soybean lecithin');
    const result = await fusion(proposals(proposal(data, 'Soybean lecithin', 'soy'), proposal(data, 'lecithin', 'soy')))
      .analyze({ input: data });
    expect(projected(result.hybrid).occurrences).toMatchObject([{ mention: { quote: 'Soybean' }, phrase: { quote: 'Soybean lecithin' },
      evidence: [{ method: 'rule' }, { method: 'nlp', anchor: { quote: 'Soybean lecithin' } }, { method: 'nlp', anchor: { quote: 'lecithin' } }] }]);
    expect(result.decisions.every(item => item.disposition === 'supported')).toBe(true);
  });

  it('preserves repeated occurrences, separate scopes, and exact qualifier linkage', async () => {
    const data = input('Milk, milk. May contain milk. May contain milk.');
    const values = [proposal(data, 'Milk', 'milk'), ...[0, 1, 2].map(at => proposal(data, 'milk', 'milk', at))];
    const result = await fusion(proposals(...values)).analyze({ input: data });
    const occurrences = projected(result.hybrid).occurrences;
    expect(occurrences.map(item => [item.mention.start, item.qualifier?.start])).toEqual([[0, undefined], [6, undefined], [24, 12], [42, 30]]);
    expect(projected(result.hybrid).cells).toEqual([{ category: 'milk', statement: 'direct' }, { category: 'milk', statement: 'precautionary' }]);
    const permuted = await fusion(proposals(...values.reverse())).analyze({ input: data });
    expect(permuted.hybrid).toEqual(result.hybrid);
    expect(permuted.decisions).toEqual(result.decisions);
  });

  it('recovers frozen native cross-entry qualifier links without extending them to semantic evidence', async () => {
    const data = input(null, { ingredients: ['May contain:', 'milk', 'soy'] });
    const result = await fusion(abstain).analyze({ input: data });
    expect(result.foundation.rules).toMatchObject({ output: analyzeAllergensWithRules(data) });
    expect(projected(result.hybrid).occurrences.some(item =>
      item.statement === 'precautionary' && item.mention.index === 1 && item.qualifier?.index === 0)).toBe(true);
  });

  it('accepts a positively grounded NLP-only typed addition and exposes the same deterministic reference-only contribution', async () => {
    const data = input('Whey protein isolate');
    const result = await fusion(proposals(proposal(data, 'Whey protein', 'milk')),
      async () => ({ value: { status: 'abstained' }, queueWaitMs: 0, inferenceMs: 0 })).analyze({ input: data });
    expect(result.decisions).toMatchObject([{ disposition: 'supported', reason: 'resolved_lexical_ambiguity',
      phraseAssessment: 'abstained', referenceId: 'whey-protein-isolate', phrase: { quote: 'Whey protein isolate' } }]);
    expect(result.ruleOccurrences).toMatchObject([{ category: 'milk', statement: 'ambiguous' }]);
    expect(projected(result.hybrid).cells).toEqual([{ category: 'milk', statement: 'ambiguous' }, { category: 'milk', statement: 'direct' }]);
    expect(projected(result.referenceOnly).cells).toEqual(projected(result.hybrid).cells);
    expect(projected(result.referenceOnly).occurrences.at(-1)?.evidence).toMatchObject([{ method: 'reference' }]);
  });

  it('recovers a label relationship missed entirely by native rules and exposes the same reference-only recovery', async () => {
    const data = input('Potassium caseinate');
    const result = await fusion(proposals(proposal(data, 'caseinate', 'milk'))).analyze({ input: data });
    expect(result.ruleOccurrences).toEqual([]);
    expect(result.decisions).toMatchObject([{ reason: 'positive_relationship', referenceId: 'caseinate-salts' }]);
    expect(projected(result.hybrid).cells).toEqual([{ category: 'milk', statement: 'direct' }]);
    expect(projected(result.referenceOnly).cells).toEqual(projected(result.hybrid).cells);
  });

  it.each([
    ['Coconut milk', 'milk', 'rejected', 'plant_source_conflict'],
    ['Lecithin', 'Lecithin', 'uncertain', 'unresolved_origin'],
    ['Sugar', 'Sugar', 'uncertain', 'positive_support_missing'],
    ['Milk or rice drink', 'Milk', 'uncertain', 'ambiguous_scope'],
    ['No milk', 'milk', 'rejected', 'negated_scope'],
  ] as const)('handles %s without projecting unsupported milk', async (text, anchor, disposition, reason) => {
    const data = input(text);
    const result = await fusion(proposals(proposal(data, anchor, 'milk'))).analyze({ input: data });
    expect(result.decisions).toMatchObject([{ disposition, reason }]);
    expect(projected(result.hybrid).cells).not.toContainEqual({ category: 'milk', statement: 'direct' });
  });

  it('quarantines overlapping incompatible semantic categories and keeps native evidence', async () => {
    const data = input('Soybean lecithin');
    const result = await fusion(proposals(proposal(data, 'Soybean lecithin', 'soy'), proposal(data, 'lecithin', 'milk'))).analyze({ input: data });
    expect(result.decisions).toMatchObject([{ reason: 'overlapping_assignments' }, { reason: 'overlapping_assignments' }]);
    expect(projected(result.hybrid).occurrences).toMatchObject([{ category: 'soy', evidence: [{ method: 'rule' }] }]);
    const disagreement = await fusion(proposals(proposal(data, 'lecithin', 'milk'))).analyze({ input: data });
    expect(disagreement.decisions).toMatchObject([{ disposition: 'uncertain', reason: 'category_conflict' }]);
  });

  it('blocks a nested explicit absence claim in both projections while preserving an independent warning', async () => {
    const data = input('Free of (milk). May contain milk.');
    const result = await fusion(proposals(proposal(data, 'milk', 'milk'), proposal(data, 'milk', 'milk', 1)))
      .analyze({ input: data });
    expect(result.decisions).toMatchObject([
      { disposition: 'rejected', reason: 'negated_scope' }, { disposition: 'supported' },
    ]);
    for (const output of [result.hybrid, result.referenceOnly]) {
      expect(projected(output).cells).toEqual([{ category: 'milk', statement: 'precautionary' }]);
    }
  });

  it('preserves a native warning when the semantic parser reads the same occurrence as direct', async () => {
    const data = input('Traces of milk');
    const result = await fusion(proposals(proposal(data, 'milk', 'milk'))).analyze({ input: data });
    expect(result.decisions).toMatchObject([{ disposition: 'uncertain', reason: 'scope_disagreement' }]);
    expect(projected(result.hybrid).cells).toEqual([{ category: 'milk', statement: 'precautionary' }]);
  });

  it('keeps deterministic source checks effective when optional phrase inference fails', async () => {
    const data = input('Coconut milk, whey protein isolate');
    const rank = vi.fn<ContextRanker>(async () => ({ failure: 'worker_crash', queueWaitMs: 0, inferenceMs: 1 }));
    const result = await fusion(proposals(proposal(data, 'milk', 'milk'), proposal(data, 'whey protein', 'milk')), rank)
      .analyze({ input: data });
    expect(rank).toHaveBeenCalledOnce();
    expect(result.contextValidation).toMatchObject({ status: 'unavailable', reason: 'worker_crash' });
    expect(result.decisions).toMatchObject([
      { phraseAssessment: 'unavailable', disposition: 'rejected', reason: 'plant_source_conflict' },
      { phraseAssessment: 'unavailable', disposition: 'supported', referenceId: 'whey-protein-isolate' },
    ]);
  });
});

describe('evidence integrity and operational boundaries', () => {
  it('keeps Cyrillic and Kazakh evidence exact after supplementary Unicode, and rejects a broken offset', async () => {
    const data = input('🥛, Молоко, жұмыртқа', { ingredientsTextOriginalLanguage: 'mul' });
    const milk = proposal(data, 'Молоко', 'milk');
    const egg = proposal(data, 'жұмыртқа', 'egg');
    const result = await fusion(proposals(milk, { ...egg, anchor: { ...egg.anchor, start: 1 } })).analyze({ input: data });
    expect(result.decisions).toMatchObject([
      { reason: 'anchor_mismatch' },
      { phrase: { quote: 'Молоко', start: 4, end: 10 } },
    ]);
    expect(result.ruleOccurrences.map(item => item.mention.quote)).toEqual(['Молоко', 'жұмыртқа']);
    expect(result.nativeEvidenceIssues).toEqual([]);
  });

  it('rejects wrong array indexes, nonoriginal fields, duplicate IDs, and borrowed warning qualifiers', async () => {
    const array = input(null, { ingredients: ['', 'milk'] });
    const fromArray = proposal(array, 'milk', 'milk');
    const wrongIndex = { ...fromArray, anchor: { ...fromArray.anchor, field: 'ingredients' as const, index: 0 } };
    const wrongField = { ...fromArray, anchor: { ...fromArray.anchor, field: 'ingredientsTextTranslatedRu' } } as unknown as SemanticProposal;
    for (const value of [wrongIndex, wrongField]) {
      expect((await fusion(proposals(value)).analyze({ input: array })).decisions).toMatchObject([{ reason: 'anchor_mismatch' }]);
    }
    expect((await fusion(proposals(fromArray, fromArray)).analyze({ input: array })).decisions)
      .toMatchObject([{ reason: 'duplicate_proposal' }, { reason: 'duplicate_proposal' }]);
    const data = input('May contain milk. May contain soy.');
    const milk = proposal(data, 'milk', 'milk');
    const soy = proposal(data, 'soy', 'soy');
    const result = await fusion(proposals({ ...milk, scope: soy.scope })).analyze({ input: data });
    expect(result.decisions).toMatchObject([{ reason: 'scope_mismatch' }]);
    expect(projected(result.hybrid).occurrences).toHaveLength(2);
  });

  it('keeps the complete native payload when evidence is quarantined from the projection', async () => {
    const data = input('Milk');
    const damageOffsets: RuleDetector = value => {
      const rules = analyzeAllergensWithRules(value);
      rules.findings[0]!.evidence[0].start = 1;
      return rules;
    };
    const result = await fusion(proposals(proposal(data, 'Milk', 'milk')), undefined, damageOffsets).analyze({ input: data });
    expect(result.foundation.rules).toMatchObject({ output: damageOffsets(data) });
    expect(result.nativeEvidenceIssues).toMatchObject([{ reason: 'invalid_source_slice', nativeGroup: 0, evidenceIndex: 0 }]);
    expect(result.hybrid).toMatchObject({ status: 'not_evaluated', reason: 'native_evidence_invalid' });
    expect(result.referenceOnly).toEqual(result.hybrid);
  });

  it('withholds semantic and reference additions when representations or supplied applicability conflict', async () => {
    const data = input('Whey protein isolate');
    for (const request of [
      { input: { ...data, ingredientsTextRu: 'Соевые бобы' } },
      { input: data, quality: { sourceConflict: 'confirmed' as const } },
    ]) {
      const result = await fusion(proposals(proposal(data, 'Whey protein', 'milk'))).analyze(request);
      expect(result.decisions).toMatchObject([{ reason: 'source_conflict', disposition: 'rejected' }]);
      expect(projected(result.hybrid).cells).not.toContainEqual({ category: 'milk', statement: 'direct' });
      expect(result.referenceOnly).toEqual(result.hybrid);
    }
  });

  it.each(['productId', 'inputRevision', 'engineVersion'] as const)('does not project hybrid output from a mismatched semantic %s', async key => {
    const data = input('Milk');
    const result = await fusion(async ({ input }) => ({ ...raw(input, { status: 'empty', proposals: [] }), [key]: 'wrong' }))
      .analyze({ input: data });
    expect(result.foundation.semantic.state).toBe('invalid_identity');
    expect(result.hybrid).toMatchObject({ status: 'not_evaluated', reason: 'semantic_invalid' });
    expect(result.ruleOccurrences).toMatchObject([{ category: 'milk' }]);
  });

  it('blocks both projections on invalid native identity and never substitutes semantics', async () => {
    const data = input('Milk');
    const result = await fusion(proposals(proposal(data, 'Milk', 'milk')), undefined,
      value => ({ ...analyzeAllergensWithRules(value), productId: 'wrong' })).analyze({ input: data });
    expect(result.foundation.semantic.state).toBe('returned');
    expect(result.hybrid).toMatchObject({ status: 'not_evaluated', reason: 'native_invalid' });
    expect(result.referenceOnly).toEqual(result.hybrid);
  });

  it.each(['inference_timeout', 'worker_crash'] as const)('separates raw %s from successful fusion', async reason => {
    const data = input('Milk');
    const result = await fusion(async ({ input }) => raw(input, { status: 'failed', reason, proposals: [] })).analyze({ input: data });
    expect(result.foundation.rules).toMatchObject({ output: analyzeAllergensWithRules(data) });
    expect(result.hybrid).toMatchObject({ status: 'not_evaluated', reason: 'semantic_failed' });
    expect(result.foundation.semantic).toMatchObject({ reason });
  });

  it('distinguishes abstention, unsupported input and insufficient data', async () => {
    const abstained = await fusion(abstain).analyze({ input: input('Milk') });
    expect(projected(abstained.hybrid).cells).toEqual([{ category: 'milk', statement: 'direct' }]);
    const unsupported = await fusion(async ({ input }) => raw(input, {
      status: 'unsupported_input', reason: 'unsupported_language', proposals: [],
    })).analyze({ input: input('Milk', { ingredientsTextOriginalLanguage: 'fr' }) });
    expect(unsupported.hybrid).toMatchObject({ status: 'not_evaluated', reason: 'semantic_unsupported' });
    const missing = await fusion(abstain).analyze({ input: input(null) });
    expect(missing.hybrid).toMatchObject({ status: 'not_evaluated', reason: 'insufficient_data' });
  });

  it('suppresses both projections on cancellation even when optional rank returns late', async () => {
    const data = input('Whey protein isolate');
    const controller = new AbortController();
    let started!: () => void;
    const waiting = new Promise<void>(resolve => { started = resolve; });
    let complete!: (value: Awaited<ReturnType<ContextRanker>>) => void;
    const late = new Promise<Awaited<ReturnType<ContextRanker>>>(resolve => { complete = resolve; });
    const pending = fusion(proposals(proposal(data, 'Whey protein', 'milk')), async (_candidates, signal) => {
      expect(signal).toBe(controller.signal);
      started();
      return late;
    }).analyze({ input: data, signal: controller.signal });
    await waiting;
    controller.abort();
    const cancelled = await pending;
    complete({ value: { status: 'abstained' }, queueWaitMs: 0, inferenceMs: 0 });
    expect(cancelled.hybrid).toMatchObject({ status: 'not_evaluated', reason: 'cancelled' });
    expect(cancelled.referenceOnly).toEqual(cancelled.hybrid);
    expect(cancelled.decisions).toEqual([]);
    expect(cancelled.contextValidation).toMatchObject({ status: 'unavailable', reason: 'cancelled' });
  });
});
