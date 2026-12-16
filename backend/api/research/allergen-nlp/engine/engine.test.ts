import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { categories } from '../contracts';
import type { IngredientAnalysisInput, SemanticCandidate, SemanticRuntime } from './contracts';
import { createExperimentalNlpEngine } from './engine';
import { createLocalE5Runtime } from './e5-runtime';
import { RuntimeFault } from './lifecycle';

const original = (text: string | null, extra: Partial<IngredientAnalysisInput> = {}): IngredientAnalysisInput => ({
  productId: 'synthetic-product', ingredients: [], ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
  ingredientsTextRu: null, ingredientsTextTranslatedRu: null, source: 'synthetic', dataStatus: 'unverified', lastVerifiedAt: null, ...extra,
});
const rankings = (candidates: readonly SemanticCandidate[], select = true) => ({
  status: 'ok', predictions: candidates.flatMap(candidate => categories.map(category => ({
    candidateId: candidate.id, category, score: category === 'milk' ? .91 : .4, selected: select && category === 'milk',
  }))),
});
const fake = (overrides: Partial<SemanticRuntime> = {}) => ({
  initialize: vi.fn(overrides.initialize ?? (async () => {})),
  predict: vi.fn(overrides.predict ?? (async (candidates: readonly SemanticCandidate[]) => rankings(candidates))),
  close: vi.fn(overrides.close ?? (() => {})),
  peakRssKiB: () => null,
  failure: overrides.failure ?? (() => null),
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((accept, decline) => { resolve = accept; reject = decline; });
  return { promise, resolve, reject };
}

afterEach(() => vi.useRealTimers());

describe('experimental ingredient analysis', () => {
  it('rejects malformed requests and oversized sources before model invocation', async () => {
    const runtime = fake();
    const engine = createExperimentalNlpEngine(runtime);
    const invalid: unknown = { ...original('Milk'), ingredients: [42] };
    await expect(engine.analyzeIngredients({ input: invalid as IngredientAnalysisInput })).resolves.toMatchObject({ reason: 'invalid_input' });
    for (const input of [original('x'.repeat(10_001)), original(null, { ingredients: Array<string>(301).fill('x') }),
      original(null, { ingredients: Array<string>(4).fill('x'.repeat(9_000)) })]) {
      await expect(engine.analyzeIngredients({ input })).resolves.toMatchObject({ reason: 'source_limit' });
    }
    expect(runtime.predict).not.toHaveBeenCalled();
  });

  it.each([[null, null, 'missing_ingredients'], ['see packaging', null, 'placeholder_only'],
    [null, 'молоко', 'generated_translation_only']])('distinguishes missing and ineligible ingredient inputs (%s, %s)', async (text, translated, reason) => {
    const runtime = fake();
    const engine = createExperimentalNlpEngine(runtime);
    await expect(engine.analyzeIngredients({ input: original(text, { ingredientsTextTranslatedRu: translated }) }))
      .resolves.toMatchObject({ status: 'insufficient_data', reason, proposals: [] });
    expect(runtime.predict).not.toHaveBeenCalled();
  });

  it('blocks competing representations and unsupported hints while reporting coverage', async () => {
    const runtime = fake();
    const engine = createExperimentalNlpEngine(runtime);
    await expect(engine.analyzeIngredients({ input: original('Milk', { ingredientsTextRu: 'соя' }) }))
      .resolves.toMatchObject({ reason: 'source_conflict', coverage: { source: { field: 'ingredientsTextOriginal' } } });
    await expect(engine.analyzeIngredients({ input: original('Milk', { ingredientsTextOriginalLanguage: 'de' }) }))
      .resolves.toMatchObject({ reason: 'unsupported_language' });
    expect(runtime.predict).not.toHaveBeenCalled();
  });

  it('uses source-provided Russian independently of generated translations', async () => {
    const engine = createExperimentalNlpEngine(fake());
    await engine.initialize();
    const result = await engine.analyzeIngredients({ input: original(null, { ingredientsTextRu: 'Молоко', ingredientsTextTranslatedRu: 'Egg' }) });
    expect(result).toMatchObject({ status: 'proposals', proposals: [{ anchor: { field: 'ingredientsTextRu', quote: 'Молоко' } }] });
    await engine.shutdown();
  });

  it('gives stable candidate IDs and exact UTF-16 evidence without returning production findings', async () => {
    const engine = createExperimentalNlpEngine(fake());
    await engine.initialize();
    const input = original('🥛, ＭＩＬＫ.');
    const first = await engine.analyzeIngredients({ input });
    const second = await engine.analyzeIngredients({ input });
    expect(first.inputRevision).toEqual(second.inputRevision);
    expect(first.proposals).toEqual(second.proposals);
    expect(first.proposals).toContainEqual(expect.objectContaining({
      candidateId: 'ingredientsTextOriginal:-:4:8', kind: 'semantic_proposal', reviewRequired: true,
      anchor: { field: 'ingredientsTextOriginal', quote: 'ＭＩＬＫ', start: 4, end: 8 }, scope: { kind: 'direct' },
      score: { kind: 'cosine-similarity', native: .91, categoryRank: 1 },
    }));
    expect(first).not.toHaveProperty('findings');
    expect(first.proposals[0]).not.toHaveProperty('method');
    await engine.shutdown();
  });

  it('preserves array indexes and warning qualifier pairs', async () => {
    const engine = createExperimentalNlpEngine(fake());
    await engine.initialize();
    const result = await engine.analyzeIngredients({ input: original(null, { ingredients: ['', 'May contain milk'] }) });
    expect(result.proposals).toEqual([expect.objectContaining({
      candidateId: 'ingredients:1:12:16', anchor: { field: 'ingredients', index: 1, start: 12, end: 16, quote: 'milk' },
      scope: { kind: 'precautionary', qualifier: { field: 'ingredients', index: 1, start: 0, end: 11, quote: 'May contain' } },
    })]);
    expect(result.coverage.source?.incomplete).toBe(true);
    await engine.shutdown();
  });

  it('keeps ambiguous proposals review-only and flags mixed-language scope', async () => {
    const engine = createExperimentalNlpEngine(fake());
    await engine.initialize();
    const result = await engine.analyzeIngredients({ input: original('Milk or соя', { ingredientsTextOriginalLanguage: 'mul' }) });
    expect(result.proposals.every(p => p.scope.kind === 'ambiguous' && p.reviewRequired)).toBe(true);
    expect(result.proposals.length).toBeGreaterThan(0);
    expect(result.coverage.limitations).toContain('mixed_language_research_scope');
    await engine.shutdown();
  });

  it('rejects negated or unclear candidates before inference', async () => {
    const runtime = fake();
    const engine = createExperimentalNlpEngine(runtime);
    for (const [text, rejection] of [['No milk', 'negated_scope'], ['Warning: milk', 'unclear_scope']] as const) {
      const result = await engine.analyzeIngredients({ input: original(text) });
      expect(result).toMatchObject({ status: 'abstained', reason: 'no_eligible_candidates' });
      expect(result.diagnostics.rejected[rejection]).toBeGreaterThan(0);
    }
    expect(runtime.predict).not.toHaveBeenCalled();
  });

  it.each([
    [() => ({ status: 'ok', predictions: [] }), 'empty', undefined],
    [() => ({ status: 'abstained' }), 'abstained', 'model_abstained'],
    [(c: readonly SemanticCandidate[]) => rankings(c, false), 'abstained', 'below_selection_policy'],
  ] as const)('separates empty completion from abstention (case %#)', async (predict, status, reason) => {
    const engine = createExperimentalNlpEngine(fake({ predict: async candidates => predict(candidates) }));
    await engine.initialize();
    const result = await engine.analyzeIngredients({ input: original('Milk') });
    expect(result.status).toBe(status);
    expect(result.proposals).toEqual([]);
    expect('reason' in result ? result.reason : undefined).toBe(reason);
    await engine.shutdown();
  });

  it.each([['category', 'invalid'], ['candidateId', 'unknown'], ['statement', 'direct'], ['score', 1.01], ['evidence', {}]])(
    'rejects malformed model predictions via %s and prevents worker reuse', async (key, value) => {
      const runtime = fake({ predict: async candidates => {
        const { status, predictions } = rankings(candidates);
        return { status, predictions: [{ ...predictions[0], [key]: value }, ...predictions.slice(1)] };
      } });
      const engine = createExperimentalNlpEngine(runtime);
      await engine.initialize();
      await expect(engine.analyzeIngredients({ input: original('Milk') })).resolves.toMatchObject({
        status: 'failed', reason: 'invalid_model_response', proposals: [], diagnostics: { rejected: { invalid_model_response: 1 } },
      });
      await expect(engine.analyzeIngredients({ input: original('Milk') })).resolves.toMatchObject({ reason: 'model_unavailable' });
      expect(runtime.predict).toHaveBeenCalledTimes(1);
      await engine.shutdown();
      expect(runtime.close).toHaveBeenCalledTimes(1);
    });

  it('does not implicitly initialize and reports absent local artifacts', async () => {
    const runtime = createLocalE5Runtime({ artifactDir: '', runtimeDir: '' });
    const engine = createExperimentalNlpEngine(runtime);
    await expect(engine.analyzeIngredients({ input: original('Milk') })).resolves.toMatchObject({
      reason: 'model_unavailable', availability: { state: 'uninitialized' },
    });
    await expect(engine.initialize()).resolves.toEqual({ state: 'unavailable', reason: 'artifact_missing' });
    expect(runtime.workerPid()).toBeUndefined();
    await engine.shutdown();
  });

  it('rejects a mismatched artifact before a worker can start', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'taza-e5-malformed-'));
    const artifact = join(directory, 'model_quantized.onnx');
    const runtime = createLocalE5Runtime({ artifactDir: directory, runtimeDir: directory });
    const engine = createExperimentalNlpEngine(runtime);
    try {
      await writeFile(artifact, 'synthetic invalid artifact');
      await expect(engine.initialize()).resolves.toEqual({ state: 'unavailable', reason: 'artifact_invalid' });
      expect(runtime.workerPid()).toBeUndefined();
    } finally {
      await engine.shutdown();
      await rm(artifact, { force: true });
      await rmdir(directory);
    }
  });
});

describe('native session lifecycle and scheduling', () => {
  it('initializes once for concurrent callers and awaits idempotent close', async () => {
    const gate = deferred<void>();
    const close = deferred<void>();
    const runtime = fake({ initialize: () => gate.promise, close: () => close.promise });
    const engine = createExperimentalNlpEngine(runtime);
    const first = engine.initialize();
    expect(engine.initialize()).toBe(first);
    expect(engine.readiness()).toEqual({ state: 'initializing' });
    gate.resolve();
    await expect(first).resolves.toMatchObject({ state: 'ready' });
    expect(runtime.initialize).toHaveBeenCalledTimes(1);
    const shutdown = engine.shutdown();
    expect(engine.shutdown()).toBe(shutdown);
    close.resolve();
    await shutdown;
    expect(runtime.close).toHaveBeenCalledTimes(1);
    expect(engine.readiness()).toEqual({ state: 'closed' });
  });

  it('serializes inference and bounds the FIFO queue', async () => {
    const firstReply = deferred<unknown>();
    const runtime = fake();
    runtime.predict.mockImplementationOnce(() => firstReply.promise);
    const engine = createExperimentalNlpEngine(runtime, { queueCapacity: 2 });
    await engine.initialize();
    const jobs = ['Milk', 'Egg', 'Soy', 'Water'].map(input => engine.analyzeIngredients({ input: original(input) }));
    await expect(jobs[3]).resolves.toMatchObject({ reason: 'queue_saturated' });
    expect(runtime.predict).toHaveBeenCalledTimes(1);
    firstReply.resolve({ status: 'ok', predictions: [] });
    await Promise.all(jobs);
    expect(runtime.predict.mock.calls.map(([candidates]) => candidates[0]?.span.quote)).toEqual(['Milk', 'Egg', 'Soy']);
    await engine.shutdown();
  });

  it('handles queued cancellation and queue timeout without closing the worker', async () => {
    vi.useFakeTimers();
    const reply = deferred<unknown>();
    const runtime = fake({ predict: () => reply.promise });
    const engine = createExperimentalNlpEngine(runtime, { queueTimeoutMs: 10, requestTimeoutMs: 100 });
    await engine.initialize();
    const input = original('Milk');
    const active = engine.analyzeIngredients({ input });
    const cancel = new AbortController();
    const cancelled = engine.analyzeIngredients({ input, signal: cancel.signal });
    const expired = engine.analyzeIngredients({ input });
    cancel.abort();
    await expect(cancelled).resolves.toMatchObject({ reason: 'cancelled' });
    await vi.advanceTimersByTimeAsync(10);
    await expect(expired).resolves.toMatchObject({ reason: 'queue_timeout' });
    reply.resolve({ status: 'abstained' });
    await expect(active).resolves.toMatchObject({ reason: 'model_abstained' });
    expect(runtime.predict).toHaveBeenCalledTimes(1);
    expect(engine.readiness().state).toBe('ready');
    await engine.shutdown();
  });

  it.each(['inference_timeout', 'cancelled', 'worker_crash', 'shutdown'] as const)(
    'settles active and queued requests on %s without reusing the session', async reason => {
      vi.useFakeTimers();
      const reply = deferred<unknown>();
      const runtime = fake({ predict: () => reply.promise });
      const engine = createExperimentalNlpEngine(runtime, { requestTimeoutMs: 20 });
      await engine.initialize();
      const input = original('Milk');
      const cancel = new AbortController();
      const active = engine.analyzeIngredients({ input, signal: cancel.signal });
      const queued = engine.analyzeIngredients({ input });
      await vi.advanceTimersByTimeAsync(0);
      if (reason === 'inference_timeout') await vi.advanceTimersByTimeAsync(20);
      if (reason === 'cancelled') cancel.abort();
      if (reason === 'worker_crash') reply.reject(new RuntimeFault('worker_crash'));
      if (reason === 'shutdown') await engine.shutdown();
      await expect(active).resolves.toMatchObject({ reason });
      await expect(queued).resolves.toMatchObject({ reason: reason === 'shutdown' ? 'shutdown' : 'model_unavailable' });
      reply.resolve({ status: 'ok', predictions: [] });
      expect(runtime.predict).toHaveBeenCalledTimes(1);
      await engine.shutdown();
      expect(runtime.close).toHaveBeenCalledTimes(1);
    });

  it.each(['initialization_timeout', 'shutdown'] as const)('settles initialization on %s even when the runtime never replies', async reason => {
    vi.useFakeTimers();
    const runtime = fake({ initialize: () => deferred<void>().promise });
    const engine = createExperimentalNlpEngine(runtime, { initializationTimeoutMs: 10 });
    const pending = engine.initialize();
    if (reason === 'shutdown') await engine.shutdown();
    else await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toEqual(reason === 'shutdown' ? { state: 'closed' } : { state: 'unavailable', reason });
    await engine.shutdown();
    expect(runtime.close).toHaveBeenCalledTimes(1);
  });

  it('reports an idle worker crash at the next readiness check', async () => {
    const runtimeFailure = vi.fn<SemanticRuntime['failure']>(() => null);
    const runtime = fake({ failure: runtimeFailure });
    const engine = createExperimentalNlpEngine(runtime);
    await engine.initialize();
    runtimeFailure.mockReturnValue('worker_crash');
    expect(engine.readiness()).toEqual({ state: 'unavailable', reason: 'worker_crash' });
    await expect(engine.analyzeIngredients({ input: original('Milk') })).resolves.toMatchObject({ reason: 'model_unavailable' });
    expect(runtime.predict).not.toHaveBeenCalled();
    await engine.shutdown();
  });
});
