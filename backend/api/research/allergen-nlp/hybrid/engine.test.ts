import { describe, expect, it, vi } from 'vitest';
import { fingerprintIngredientInput } from '../../../src/allergens/ingredient-source';
import { analyzeAllergensWithRules } from '../../../src/allergens/rule-based-detector';
import type { AllergenAnalysisInput } from '../../../src/allergens/types';
import { categories } from '../contracts';
import { engineVersion, modelIdentity } from '../engine/contracts';
import type { OperationalFailure, SemanticAnalysisResult, SemanticCandidate, SemanticRuntime } from '../engine/contracts';
import { createExperimentalNlpEngine } from '../engine/engine';
import { createHybridFoundation } from './engine';
import { createHybridSnapshot } from './snapshot';

function ingredient(text: string | null, extra: Partial<AllergenAnalysisInput> = {}): AllergenAnalysisInput {
  return {
    productId: 'synthetic-1', ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
    ingredients: [], ingredientsTextRu: null, ingredientsTextTranslatedRu: null, source: 'synthetic',
    dataStatus: 'unverified', lastVerifiedAt: null, ...extra,
  };
}

function empty(input: AllergenAnalysisInput): Extract<SemanticAnalysisResult, { status: 'empty' }> {
  return {
    status: 'empty', proposals: [], productId: input.productId, inputRevision: fingerprintIngredientInput(input),
    engineVersion, model: structuredClone(modelIdentity), availability: { state: 'ready', initializationMs: 0, childPeakRssKiB: null },
    coverage: { source: null, categories, limitations: ['review_only'] },
    diagnostics: {
      enumeratedCandidates: 0, eligibleCandidates: 0, acceptedProposals: 0, abstainedCandidates: 0,
      rejected: { negated_scope: 0, unclear_scope: 0, invalid_evidence: 0, invalid_model_response: 0 },
      queueWaitMs: 0, inferenceMs: 0, totalMs: 0,
    },
  };
}

function runtime(predict: SemanticRuntime['predict'] = async (candidates: readonly SemanticCandidate[]) => ({
  status: 'ok', predictions: candidates.flatMap(candidate => categories.map(category => ({
    candidateId: candidate.id, category, selected: category === 'milk', score: category === 'milk' ? 0.91 : 0.4,
  }))),
})): SemanticRuntime {
  return { initialize: async () => {}, predict, failure: () => null, peakRssKiB: () => null, close: () => {} };
}

describe('immutable hybrid snapshot', () => {
  it('preserves exact stored values, source indexes, language and provenance', () => {
    const input = ingredient('  Milk\r\n, 🥛 ', {
      productId: ' Product 1 ', ingredients: [' Sugar ', '', 'egg'], ingredientsTextRu: 'Молоко',
      ingredientsTextTranslatedRu: ' Молоко ', ingredientsTextOriginalLanguage: ' EN ', dataStatus: 'verified',
      lastVerifiedAt: '2026-12-17T15:00:00+05:00',
    });
    const result = createHybridSnapshot(input);
    expect(result).toMatchObject({
      status: 'valid', snapshot: {
        input, productId: ' Product 1 ', inputRevision: fingerprintIngredientInput(input),
        quality: { ingredients: 'unknown', warnings: 'unknown', sourceConflict: 'unknown' },
        selection: { primary: { field: 'ingredientsTextOriginal' }, alternatives: [
          { comparison: 'unverified_equivalence' },
          { representation: { incomplete: true, sources: [{ reference: { index: 0 } }, { reference: { index: 2 } }] } },
        ] },
      },
    });
  });

  it('has stable serialization and distinguishes product, native revision, and quality changes', () => {
    const input = ingredient(null, { ingredients: ['Sugar', '', 'milk'] });
    const snapshot = (candidate: AllergenAnalysisInput, quality?: unknown) => {
      const result = createHybridSnapshot(candidate, quality);
      if (result.status !== 'valid') throw new Error('Expected a snapshot');
      return result.snapshot;
    };
    const first = snapshot(input);
    expect(snapshot({ ...input, ingredients: [...input.ingredients] }, { warnings: 'unknown' })).toEqual(first);
    for (const changed of [
      snapshot({ ...input, productId: 'synthetic-2' }),
      snapshot(input, { warnings: 'complete' }),
      snapshot(input, { sourceConflict: 'unverified' }),
    ]) {
      expect(changed.inputRevision).toBe(first.inputRevision);
      expect(changed.snapshotId).not.toBe(first.snapshotId);
    }
    for (const ingredients of [['Sugar', '', 'egg'], ['milk', '', 'Sugar'], ['Sugar', 'milk']]) {
      const changed = snapshot({ ...input, ingredients });
      expect(changed.inputRevision).not.toBe(first.inputRevision);
      expect(changed.snapshotId).not.toBe(first.snapshotId);
    }
  });

  it('freezes only owned copies, including source metadata and references', () => {
    const ingredients = ['sugar', '', 'egg'];
    const quality = { ingredients: 'partial' } as const;
    const result = createHybridSnapshot(ingredient(null, { ingredients }), quality);
    if (result.status !== 'valid' || result.snapshot.selection.status !== 'selected') throw new Error('Expected a selection');
    ingredients[2] = 'milk';
    expect(Object.isFrozen(quality)).toBe(false);
    expect(result.snapshot.input.ingredients).toEqual(['sugar', '', 'egg']);
    expect(() => Object.assign(result.snapshot.input.ingredients, { 2: 'milk' })).toThrow(TypeError);
    expect(() => Object.assign(result.snapshot.quality, { warnings: 'complete' })).toThrow(TypeError);
    expect(() => Object.assign(result.snapshot.selection.status === 'selected' &&
      result.snapshot.selection.primary.sources[0]!.reference, { index: 100 })).toThrow(TypeError);
  });

  it('rejects malformed input and quality, and enforces each source budget', async () => {
    const detect = { rules: vi.fn(analyzeAllergensWithRules), semantic: vi.fn(async ({ input }) => empty(input)) };
    const engine = createHybridFoundation(detect);
    const invalid = { ...ingredient(null), ingredients: [3] } as unknown as AllergenAnalysisInput;
    await expect(engine.analyze({ input: invalid })).resolves.toMatchObject({ input: { reason: 'invalid_input' } });
    expect(createHybridSnapshot(ingredient('Milk'), { warnings: 'invalid' })).toMatchObject({ reason: 'invalid_quality' });
    for (const input of [
      ingredient('x'.repeat(10_001)),
      ingredient(null, { ingredients: Array<string>(301).fill('') }),
      ingredient(null, { ingredients: Array<string>(4).fill('x'.repeat(9_000)) }),
    ]) {
      await expect(engine.analyze({ input })).resolves.toMatchObject({
        status: 'invalid_input', input: { reason: 'source_limit' },
        rules: { state: 'skipped' }, semantic: { state: 'skipped' },
      });
    }
    expect(detect.rules).not.toHaveBeenCalled();
    expect(detect.semantic).not.toHaveBeenCalled();
  });
});

describe('hybrid foundation orchestration', () => {
  it('runs native rules and the Stage 9.5 engine on the same frozen input, preserving both results', async () => {
    const model = createExperimentalNlpEngine(runtime());
    await model.initialize();
    try {
      const rules = vi.fn(analyzeAllergensWithRules);
      const semantic = vi.fn(model.analyzeIngredients);
      const input = ingredient('Milk. May contain egg.');
      const result = await createHybridFoundation({ rules, semantic }).analyze({ input });
      expect(rules.mock.calls[0]![0]).toBe(semantic.mock.calls[0]![0].input);
      expect(Object.isFrozen(semantic.mock.calls[0]![0].input)).toBe(true);
      expect(result).toMatchObject({
        status: 'phases_returned', fusion: 'not_implemented', semanticUse: 'review_only',
        rules: { state: 'returned', output: analyzeAllergensWithRules(input) },
        semantic: { state: 'returned', output: { status: 'proposals', proposals: expect.arrayContaining([
          expect.objectContaining({ reviewRequired: true, anchor: expect.objectContaining({ quote: 'Milk' }) }),
        ]) } },
        coverage: { semanticEligibility: 'eligible', sourceComparison: 'same_field' },
      });
      expect(result).not.toHaveProperty('findings');
      expect(result).not.toHaveProperty('projection');
    } finally { await model.shutdown(); }
  });

  it('invokes semantic analysis even with a completed empty native result', async () => {
    const semantic = vi.fn(async ({ input }) => empty(input));
    const result = await createHybridFoundation({ rules: analyzeAllergensWithRules, semantic }).analyze({ input: ingredient('Sugar') });
    expect(semantic).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      status: 'phases_returned', rules: { output: { status: 'completed', findings: [] } },
      semantic: { output: { status: 'empty' } }, diagnostics: { semanticInvoked: true },
    });
  });

  it('keeps an NLP-only proposal review-only when rules report no findings', async () => {
    const model = createExperimentalNlpEngine(runtime());
    await model.initialize();
    try {
      const result = await createHybridFoundation({ rules: analyzeAllergensWithRules, semantic: model.analyzeIngredients })
        .analyze({ input: ingredient('Sugar') });
      expect(result).toMatchObject({
        rules: { output: { status: 'completed', findings: [] } },
        semantic: { output: { status: 'proposals', proposals: [expect.objectContaining({
          category: 'milk', reviewRequired: true, anchor: expect.objectContaining({ quote: 'Sugar' }),
        })] } },
        semanticUse: 'review_only', fusion: 'not_implemented',
      });
      expect(result).not.toHaveProperty('findings');
    } finally { await model.shutdown(); }
  });

  it('preserves abstention, insufficient data, mixed-language limits, and competing-source decisions', async () => {
    const model = createExperimentalNlpEngine(runtime(async () => ({ status: 'abstained' })));
    await model.initialize();
    try {
      const engine = createHybridFoundation({ rules: analyzeAllergensWithRules, semantic: model.analyzeIngredients });
      await expect(engine.analyze({ input: ingredient('Milk') })).resolves.toMatchObject({
        semantic: { output: { status: 'abstained', reason: 'model_abstained' } },
      });
      await expect(engine.analyze({ input: ingredient(null, { ingredientsTextTranslatedRu: 'Молоко' }) })).resolves.toMatchObject({
        rules: { output: { status: 'insufficient_data' } }, semantic: { output: { status: 'insufficient_data' } },
        coverage: { semanticEligibility: 'ineligible' },
      });
      await expect(engine.analyze({ input: ingredient('Milk, тұз', { ingredientsTextOriginalLanguage: 'mul' }) })).resolves.toMatchObject({
        rules: { output: { status: 'needs_review' } },
        semantic: { output: { coverage: { limitations: expect.arrayContaining(['mixed_language_research_scope']) } } },
      });
      await expect(engine.analyze({ input: ingredient('Lait', { ingredientsTextOriginalLanguage: 'fr', ingredientsTextRu: 'Молоко' }) }))
        .resolves.toMatchObject({
          rules: { output: { status: 'needs_review', coverage: { sourceField: 'ingredientsTextRu' },
            findings: [expect.objectContaining({ categoryId: 'milk' })] } },
          semantic: { state: 'unsupported', output: { status: 'unsupported_input', reason: 'source_conflict' } },
          coverage: { semanticEligibility: 'ineligible', sourceComparison: 'different_fields' },
        });
    } finally { await model.shutdown(); }
  });

  it('isolates caller mutations after invocation and adapter mutations after results are returned', async () => {
    const ingredients = ['milk', '', 'egg'];
    const input = ingredient(null, { ingredients });
    const quality: { warnings: 'unknown' | 'complete' } = { warnings: 'unknown' };
    const original = createHybridSnapshot(input, quality);
    const native = analyzeAllergensWithRules(input);
    const raw = empty(input);
    const request = createHybridFoundation({
      rules: () => native,
      async semantic({ input: snapshotInput }) {
        await Promise.resolve();
        expect(snapshotInput.ingredients).toEqual(['milk', '', 'egg']);
        return raw;
      },
    }).analyze({ input, quality });
    ingredients[0] = 'soy';
    quality.warnings = 'complete';
    Reflect.set(input, 'ingredientsTextOriginal', 'peanut');
    const result = await request;
    native.findings[0]!.evidence[0].quote = 'changed native evidence';
    const changed = raw.coverage.limitations as string[];
    changed.push('changed after return');
    expect(result.input).toEqual(original);
    expect(result).toMatchObject({
      rules: { output: { findings: [expect.objectContaining({ evidence: [expect.objectContaining({ quote: 'milk' })] }), expect.anything()] } },
      semantic: { output: { coverage: { limitations: ['review_only'] } } },
    });
  });
});

describe('detector integrity and operational outcomes', () => {
  it.each(['productId', 'inputRevision'] as const)('quarantines mismatched %s from either or both detectors', async field => {
    const input = ingredient('Milk');
    const fault = field === 'productId' ? 'product_id_mismatch' : 'input_revision_mismatch';
    for (const [badRules, badSemantic] of [[false, true], [true, false], [true, true]]) {
      const engine = createHybridFoundation({
        rules: value => ({ ...analyzeAllergensWithRules(value), ...(badRules ? { [field]: 'wrong' } : {}) }),
        semantic: async ({ input: value }) => ({ ...empty(value), ...(badSemantic ? { [field]: 'wrong' } : {}) }),
      });
      const result = await engine.analyze({ input });
      expect(result).toMatchObject({ status: 'integrity_fault', fusion: 'not_implemented' });
      const invalid = { state: 'invalid_identity', faults: [fault] };
      expect(result.rules).toMatchObject(badRules ? invalid : { state: 'returned' });
      expect(result.semantic).toMatchObject(badSemantic ? invalid : { state: 'returned' });
      if (badRules) expect(result.rules).not.toHaveProperty('output');
      if (badSemantic) expect(result.semantic).not.toHaveProperty('output');
    }
  });

  it('quarantines unexpected method and model configuration identities', async () => {
    const result = await createHybridFoundation({
      rules: input => ({ ...analyzeAllergensWithRules(input), methodologyVersion: 'wrong' }),
      semantic: async ({ input }) => {
        const output = empty(input);
        // Simulate a version mismatch across the typed port boundary.
        Reflect.set(output.model.runtime, 'threads', 8);
        return output;
      },
    }).analyze({ input: ingredient('Milk') });
    expect(result).toMatchObject({
      status: 'integrity_fault', rules: { faults: ['method_identity_mismatch'] }, semantic: { faults: ['method_identity_mismatch'] },
    });
  });

  it.each(['model_unavailable', 'queue_saturated', 'queue_timeout', 'inference_timeout', 'worker_crash',
    'invalid_model_response'] satisfies OperationalFailure[])('retains the native result on semantic %s', async reason => {
    const input = ingredient('Milk');
    const result = await createHybridFoundation({
      rules: analyzeAllergensWithRules,
      semantic: async ({ input }) => ({ ...empty(input), status: 'failed', reason }),
    }).analyze({ input });
    expect(result).toMatchObject({
      status: 'native_fallback', rules: { output: analyzeAllergensWithRules(input) },
      semantic: { state: 'failed', reason, identity: 'matched', output: { status: 'failed' } },
      diagnostics: { nativeFallback: true }, fusion: 'not_implemented',
    });
  });

  it('preserves the actual Stage 9.5 uninitialized runtime response', async () => {
    const model = createExperimentalNlpEngine(runtime());
    await expect(createHybridFoundation({ rules: analyzeAllergensWithRules, semantic: model.analyzeIngredients })
      .analyze({ input: ingredient('Milk') })).resolves.toMatchObject({
      status: 'native_fallback', semantic: { state: 'failed', reason: 'model_unavailable', output: { availability: { state: 'uninitialized' } } },
    });
  });

  it.each(['rules', 'semantic'] as const)('isolates an unexpected %s exception from the other detector', async layer => {
    const fail = () => { throw new Error('sensitive failure details'); };
    const result = await createHybridFoundation({
      rules: layer === 'rules' ? fail : analyzeAllergensWithRules,
      semantic: layer === 'semantic' ? fail : async ({ input }) => empty(input),
    }).analyze({ input: ingredient('Milk') });
    expect(result.status).toBe(layer === 'rules' ? 'failed' : 'native_fallback');
    expect(result[layer]).toEqual({ state: 'failed', reason: 'detector_exception' });
    expect(result[layer === 'rules' ? 'semantic' : 'rules'].state).toBe('returned');
  });

  it('skips both detectors when the caller has already cancelled', async () => {
    const rules = vi.fn(analyzeAllergensWithRules);
    const semantic = vi.fn(async ({ input }) => empty(input));
    const signal = AbortSignal.abort();
    await expect(createHybridFoundation({ rules, semantic }).analyze({ input: ingredient('Milk'), signal }))
      .resolves.toMatchObject({ status: 'cancelled', rules: { state: 'skipped' }, semantic: { state: 'skipped' } });
    expect(rules).not.toHaveBeenCalled();
    expect(semantic).not.toHaveBeenCalled();
  });

  it('propagates active cancellation and isolates a late response from a concurrent request', async () => {
    const controller = new AbortController();
    const first = ingredient('Milk');
    const second = ingredient('Soy', { productId: 'synthetic-2' });
    let release!: (result: SemanticAnalysisResult) => void;
    const delayed = new Promise<SemanticAnalysisResult>(resolve => { release = resolve; });
    const observedAbort = vi.fn();
    const engine = createHybridFoundation({
      rules: analyzeAllergensWithRules,
      async semantic({ input, signal }) {
        if (input.productId === first.productId) {
          expect(signal).toBe(controller.signal);
          signal?.addEventListener('abort', observedAbort, { once: true });
          return delayed;
        }
        return empty(input);
      },
    });
    const pending = engine.analyze({ input: first, signal: controller.signal });
    const concurrent = engine.analyze({ input: second });
    controller.abort();
    const cancelled = await pending;
    expect(observedAbort).toHaveBeenCalledOnce();
    expect(cancelled).toMatchObject({
      status: 'cancelled', rules: { output: { productId: first.productId } }, semantic: { state: 'cancelled' },
    });
    release(empty(first));
    const result = await concurrent;
    expect(result).toMatchObject({
      status: 'phases_returned', rules: { output: { productId: second.productId } }, semantic: { output: { productId: second.productId } },
    });
    expect(cancelled.semantic).toEqual({ state: 'cancelled', reason: 'caller_cancelled' });
    const repeat = await engine.analyze({ input: second });
    expect(repeat.input).toEqual(result.input);
  });
});
