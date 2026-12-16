import { afterEach, describe, expect, it, vi } from 'vitest';
import { enumerateCandidates } from '../candidates';
import type { CandidatePhrase } from '../candidates';
import { categories } from '../contracts';
import type { Candidate, Category } from '../contracts';
import type { IngredientAnalysisInput, SemanticRuntime } from '../engine/contracts';
import { createExperimentalNlpEngine } from '../engine/engine';
import { RuntimeFault } from '../engine/lifecycle';
import { createSemanticValidator } from './validator';

function input(text: string | null, extra: Partial<IngredientAnalysisInput> = {}): IngredientAnalysisInput {
  return { productId: 'synthetic', ingredients: [], ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
    ingredientsTextRu: null, ingredientsTextTranslatedRu: null, source: null, dataStatus: 'unverified', lastVerifiedAt: null, ...extra };
}

function prediction(candidates: readonly Candidate[], choose: (text: string) => Category | undefined) {
  return { status: 'ok', predictions: candidates.flatMap(candidate => categories.map(category => {
    const selected = choose(candidate.normalizedText) === category;
    return { candidateId: candidate.id, category, selected, score: selected ? .91 : .4 };
  })) };
}

const milkTerms = (text: string) => ['milk', 'whey', 'whey protein', 'whey protein isolate', 'almond milk'].includes(text) ? 'milk' : undefined;
function setup(choose: (text: string) => Category | undefined = milkTerms) {
  const runtime: SemanticRuntime = { initialize: async () => {}, predict: vi.fn(async c => prediction(c, choose)),
    failure: () => null, peakRssKiB: () => null, close: vi.fn() };
  const engine = createExperimentalNlpEngine(runtime, { requestTimeoutMs: 100 });
  return { runtime, engine, validator: createSemanticValidator(engine) };
}

afterEach(() => vi.useRealTimers());

describe('ingredient context reconstruction', () => {
  it('uses exact nested ingredient boundaries without incorporating neighboring ingredients', () => {
    const source = input('🥛, coating (coconut milk, whey protein), sugar.');
    const contexts = new Map<string, CandidatePhrase>();
    const collected = enumerateCandidates(source, undefined, contexts);
    expect(collected).toEqual(enumerateCandidates(source));
    const anchor = collected.candidates.find(c => c.span.quote === 'milk');
    expect(contexts.get(anchor!.id)?.span).toEqual({ field: 'ingredientsTextOriginal', quote: 'coconut milk', start: 13, end: 25 });
    const outer = collected.candidates.find(c => c.span.quote === 'coating');
    expect(contexts.has(outer!.id)).toBe(false);
  });

  it('preserves original decomposed graphemes and indexed array boundaries', () => {
    const data = input(null, { ingredients: ['nutmeg', '🥛, cre\u0300me milk'] });
    const contexts = new Map<string, CandidatePhrase>();
    const { candidates } = enumerateCandidates(data, undefined, contexts);
    const anchor = candidates.find(c => c.span.quote === 'milk')!;
    expect(contexts.get(anchor.id)).toEqual({
      span: { field: 'ingredients', index: 1, start: 4, end: 15, quote: 'cre\u0300me milk' }, normalizedText: 'crème milk',
    });
  });
});

describe('semantic validation', () => {
  it('supports phrase agreement without changing the original evidence or review marker', async () => {
    const { engine, validator } = setup();
    await engine.initialize();
    const result = await validator.analyzeWithValidation({ input: input('Whey protein isolate') });
    expect(result).toMatchObject({ status: 'validated', reviewRequired: true, diagnostics: { contextCandidates: 1 } });
    if (result.status !== 'validated') throw Error('Expected validated result');
    const short = result.assessments.find(a => a.proposal.anchor.quote === 'Whey');
    expect(short).toMatchObject({ reviewRequired: true, proposal: { scope: { kind: 'direct' }, reviewRequired: true },
      context: { quote: 'Whey protein isolate' }, arms: { combined: { disposition: 'supported', reason: 'phrase_agreement' } } });
    expect(result.raw.proposals).toContainEqual(short?.proposal);
    expect(result).not.toHaveProperty('findings');
    await engine.shutdown();
  });

  it.each(['Coconut milk', 'Almond milk', 'Соевое молоко'])('uses a plant constraint on %s independently of E5', async text => {
    const { engine, validator } = setup(candidate => candidate === 'milk' || candidate === 'молоко' ? 'milk' : undefined);
    await engine.initialize();
    const result = await validator.analyzeWithValidation({ input: input(text) });
    expect(result).toMatchObject({ status: 'validated', assessments: [{ arms: {
      phrase: { disposition: 'uncertain' }, constraints: { disposition: 'rejected', reason: 'plant_source_conflict' },
      combined: { disposition: 'rejected', reason: 'plant_source_conflict' },
    } }] });
    await engine.shutdown();
  });

  it('marks generic origins uncertain while permitting source-qualified additives', async () => {
    const { engine, validator } = setup(text => text.includes('lecithin') ? 'soy' : undefined);
    await engine.initialize();
    const result = await validator.analyzeWithValidation({ input: input('Lecithin, soy lecithin') });
    expect(result).toMatchObject({ status: 'validated', assessments: expect.arrayContaining([
      expect.objectContaining({ context: expect.objectContaining({ quote: 'Lecithin' }), arms: expect.objectContaining({
        combined: { disposition: 'uncertain', reason: 'unresolved_origin' },
      }) }),
      expect.objectContaining({ context: expect.objectContaining({ quote: 'soy lecithin' }), arms: expect.objectContaining({
        combined: { disposition: 'supported', reason: 'anchor_is_phrase' },
      }) }),
    ]) });
    await engine.shutdown();
  });

  it('routes a competing whole-phrase winner to uncertainty and leaves unrelated neighbors separate', async () => {
    const { engine, validator } = setup(text => {
      if (text === 'whey') return 'milk';
      if (text === 'whey blend') return 'soy';
      return text === 'egg' ? 'egg' : undefined;
    });
    await engine.initialize();
    const result = await validator.analyzeWithValidation({ input: input('Whey blend, egg') });
    if (result.status !== 'validated') throw Error('Expected validated proposals');
    expect(result.assessments.find(a => a.proposal.anchor.quote === 'Whey')).toMatchObject({
      context: { quote: 'Whey blend' }, contextRank: { category: 'soy' }, arms: { combined: { disposition: 'uncertain' } },
    });
    expect(result.assessments.find(a => a.proposal.category === 'egg')?.arms.combined.disposition).toBe('supported');
    await engine.shutdown();
  });

  it('keeps overlapping incompatible categories uncertain', async () => {
    const { engine, validator } = setup(text => text === 'whey blend' ? 'soy' : text === 'whey' ? 'milk' : undefined);
    await engine.initialize();
    const result = await validator.analyzeWithValidation({ input: input('Whey blend') });
    if (result.status !== 'validated') throw Error('Expected validated proposals');
    expect(result.assessments).toHaveLength(2);
    expect(result.assessments.every(a => a.arms.combined.reason === 'overlapping_assignments')).toBe(true);
    await engine.shutdown();
  });

  it('retains an exact warning qualifier while excluding it from the embedding input', async () => {
    const { engine, validator, runtime } = setup();
    await engine.initialize();
    const result = await validator.analyzeWithValidation({ input: input('May contain whey protein.') });
    if (result.status !== 'validated') throw Error('Expected validated proposals');
    expect(result.assessments[0]).toMatchObject({ context: { quote: 'whey protein' }, proposal: {
      scope: { kind: 'precautionary', qualifier: { quote: 'May contain', start: 0, end: 11 } },
    } });
    expect(vi.mocked(runtime.predict).mock.calls.at(-1)?.[0].map(c => c.normalizedText)).toEqual(['whey protein']);
    await engine.shutdown();
  });

  it('preserves ambiguity and abstention on negated declarations', async () => {
    const { engine, validator } = setup();
    await engine.initialize();
    const ambiguous = await validator.analyzeWithValidation({ input: input('Milk or soy') });
    expect(ambiguous).toMatchObject({ status: 'validated', assessments: [{ proposal: { scope: { kind: 'ambiguous' } },
      arms: { combined: { disposition: 'uncertain', reason: 'ambiguous_scope' } } }] });
    await expect(validator.analyzeWithValidation({ input: input('No milk') })).resolves.toMatchObject({ status: 'no_proposals', raw: { status: 'abstained' } });
    await engine.shutdown();
  });

  it('rejects stale revisions and incompatible source representations', async () => {
    const { engine, validator } = setup();
    await engine.initialize();
    const data = input('Milk');
    const raw = await engine.analyzeIngredients({ input: data });
    await expect(validator.validateProposals(input('Milk.'), raw)).resolves.toMatchObject({ status: 'invalid_evidence', reason: 'input_revision' });
    if (!raw.coverage.source) throw Error('Expected source');
    raw.coverage.source.field = 'ingredientsTextRu';
    await expect(validator.validateProposals(data, raw)).resolves.toMatchObject({ status: 'invalid_evidence', reason: 'source_mismatch' });
    await engine.shutdown();
  });

  it('separates malformed original evidence and scope from semantic rejection', async () => {
    const { engine, validator } = setup();
    await engine.initialize();
    const data = input('Milk. May contain whey');
    const raw = await engine.analyzeIngredients({ input: data });
    if (raw.status !== 'proposals') throw Error('Expected raw proposals');
    const direct = raw.proposals.find(p => p.anchor.quote === 'Milk')!;
    direct.anchor = { ...direct.anchor, start: 1 };
    const warning = raw.proposals.find(p => p.scope.kind === 'precautionary')!;
    if (warning?.scope.kind !== 'precautionary') throw Error('Expected a qualifier');
    warning.scope = { ...warning.scope, qualifier: { ...warning.scope.qualifier, quote: 'Fake warning' } };
    await expect(validator.validateProposals(data, raw)).resolves.toMatchObject({ status: 'validated', assessments: [],
      invalidEvidence: [{ reason: 'anchor_mismatch' }, { reason: 'scope_mismatch' }] });
    await engine.shutdown();
  });

  it('keeps validated evidence stable if a caller edits its raw result during inference', async () => {
    const { engine, validator } = setup();
    await engine.initialize();
    const data = input('Whey protein isolate');
    const raw = await engine.analyzeIngredients({ input: data });
    if (raw.status !== 'proposals') throw Error('Expected raw proposals');
    const pending = validator.validateProposals(data, raw);
    raw.proposals[0].anchor = { ...raw.proposals[0].anchor, quote: 'changed after validation began' };
    const result = await pending;
    if (result.status !== 'validated') throw Error('Expected validated proposals');
    expect(result.raw.proposals[0]?.anchor.quote).toBe('Whey protein isolate');
    expect(result.assessments[0]?.proposal.anchor.quote).toBe('Whey protein isolate');
    await engine.shutdown();
  });

  it.each(['cancelled', 'inference_timeout', 'worker_crash'] as const)(
    'keeps context failure %s separate from successful validation', async reason => {
      vi.useFakeTimers();
      const { engine, validator, runtime } = setup();
      await engine.initialize();
      const data = input('Whey protein isolate');
      const raw = await engine.analyzeIngredients({ input: data });
      vi.mocked(runtime.predict).mockImplementationOnce(() => reason === 'worker_crash'
        ? Promise.reject(new RuntimeFault(reason)) : new Promise(() => {}));
      const abort = new AbortController();
      const pending = validator.validateProposals(data, raw, abort.signal);
      if (reason === 'cancelled') abort.abort();
      if (reason === 'inference_timeout') await vi.advanceTimersByTimeAsync(100);
      await expect(pending).resolves.toMatchObject({ status: 'failed', phase: 'validation', reason });
      await expect(validator.validateProposals(data, raw)).resolves.toMatchObject({ status: 'failed', reason: 'model_unavailable' });
      await engine.shutdown();
    });
});
