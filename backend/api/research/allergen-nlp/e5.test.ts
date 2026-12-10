import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { Candidate } from './contracts';
import { cosine, createE5Adapter, e5Artifact, e5Descriptions, e5Runtime, meanPool, selectE5 } from './e5';
import type { Embed } from './e5';
import { connectE5Process } from './e5-process';

const signal = () => new AbortController().signal;
function unit(index: number) {
  const value = new Float32Array(e5Artifact.dimensions);
  value[index] = 1;
  return value;
}

const span = { field: 'ingredientsTextOriginal', start: 0, end: 13, quote: 'author sample' } as const;
const candidate: Candidate = {
  id: 'candidate-1', span, context: span, normalizedText: span.quote, languageHint: 'en', scope: { kind: 'direct' },
};

describe('offline E5 adapter', () => {
  it('uses query prefixes for both sides, batches text, and caches the static descriptions', async () => {
    const infer = vi.fn<Embed>(async texts => texts.map((_, index) => unit(index)));
    const adapter = createE5Adapter(infer);
    const rows = Array.from({ length: 18 }, (_, index) => ({
      ...candidate, id: 'row-' + index, normalizedText: 'sample ' + index,
    }));
    const duplicate = { ...rows[0]!, id: 'independent-id' };
    const actual = await adapter.predict([...rows, duplicate], signal());
    expect(actual.status).toBe('ok');
    expect(infer.mock.calls.map(([texts]) => texts.length)).toEqual([9, 16, 2]);
    expect(infer.mock.calls[0]![0][0]).toBe('query: ' + e5Descriptions.categories.milk);
    expect(infer.mock.calls[0]![0][8]).toBe('query: ' + e5Descriptions.confounders[3]);
    expect(infer.mock.calls[1]![0][0]).toBe('query: sample 0');
    if (actual.status !== 'ok') throw new Error('Expected rankings');
    expect(actual.predictions).toContainEqual({ candidateId: duplicate.id, category: 'milk', score: 1, selected: true });
    expect(actual.predictions).toHaveLength(19 * 5);
    await adapter.predict([duplicate], signal());
    expect(infer.mock.calls.map(([texts]) => texts.length)).toEqual([9, 16, 2, 1]);
  });

  it('pools only unmasked rows then L2-normalizes before cosine scoring', () => {
    const pooled = meanPool(Float32Array.of(3, 0, 100, 100, 0, 4), [1, 0, 1], 2);
    expect(Array.from(pooled)).toEqual([0.6, 0.8]);
    expect(cosine(pooled, [1, 0])).toBe(0.6);
    expect(cosine(pooled, [-0.6, -0.8])).toBe(-1);
    expect(() => cosine(pooled, [1])).toThrow('dimensions');
    expect(() => meanPool(Float32Array.of(1, 2), [0], 2)).toThrow('Empty');
    expect(() => meanPool(Float32Array.of(1, 2), [1], 3)).toThrow('dimensions');
    expect(() => meanPool(Float32Array.of(1, 2), [2], 2)).toThrow('mask');
  });

  it('applies independent thresholds, runner-up margins and confounder margins', () => {
    expect(selectE5([0.9, 0.8], [0.8], 'initial')).toBe(0);
    expect(selectE5([0.81, 0.7], [0.65], 'initial')).toBeUndefined();
    expect(selectE5([0.81, 0.7], [0.65], 'no-threshold')).toBe(0);
    expect(selectE5([0.9, 0.89], [], 'initial')).toBeUndefined();
    expect(selectE5([0.9, 0.89], [], 'no-margin')).toBe(0);
    expect(selectE5([0.9, 0.8], [0.89], 'initial')).toBeUndefined();
    expect(selectE5([0.9, 0.9], [], 'no-margin')).toBeUndefined();
    expect(selectE5([0.9, 0.8], [0.95], 'no-margin')).toBeUndefined();
  });

  it('leaves all rankings unselected on a confounder and abstains on empty input', async () => {
    const adapter = createE5Adapter(async texts => texts.length === 9 ?
      texts.map((_, index) => unit(index)) : [unit(5)]);
    expect(await adapter.predict([], signal())).toEqual({ status: 'abstained' });
    const outcome = await adapter.predict([candidate], signal());
    expect(outcome).toMatchObject({
      status: 'ok',
      predictions: expect.arrayContaining([{ candidateId: candidate.id, category: 'milk', selected: false, score: 0 }]),
    });
    if (outcome.status !== 'ok') throw new Error('Expected rankings');
    expect(outcome.predictions.every(item => item.selected === false && !('statement' in item))).toBe(true);
  });

  it.each([
    ['wrong count', () => []],
    ['wrong dimension', () => [[1]]],
    ['zero norm', () => [new Float32Array(e5Artifact.dimensions)]],
    ['NaN', () => [unit(0).fill(NaN)]],
  ] as const)('rejects malformed candidate vectors with %s', async (_, invalid) => {
    const adapter = createE5Adapter(async texts => texts.length === 9 ? texts.map((_, index) => unit(index)) : invalid());
    expect(await adapter.predict([candidate], signal())).toEqual({ status: 'failed', reason: 'inference' });
  });

  it('fails closed on inference rejection and an already aborted request', async () => {
    const infer = vi.fn<Embed>().mockRejectedValue(new Error('Native runtime failed'));
    const adapter = createE5Adapter(infer);
    expect(await adapter.predict([candidate], signal())).toEqual({ status: 'failed', reason: 'inference' });
    expect(await adapter.predict([candidate], AbortSignal.abort())).toEqual({ status: 'failed', reason: 'inference' });
    expect(infer).toHaveBeenCalledTimes(1);
  });

  it('records pinned policy, artifact, and runtime metadata reproducibly', () => {
    const adapter = createE5Adapter(async () => []);
    expect(adapter.metadata).toMatchObject({
      id: 'e5-small', revision: e5Artifact.revision, artifactBytes: 135391358,
      category: 'rank', scoreKind: 'cosine-similarity', predictsStatement: false,
    });
    expect(JSON.parse(adapter.metadata.configuration)).toEqual({
      descriptions: e5Descriptions.version, policy: 'initial', minimum: 0.82, margin: 0.025, ...e5Runtime,
    });
    expect(createE5Adapter(async () => []).metadata).toEqual(adapter.metadata);
  });
});

function mockProcess() {
  return Object.assign(new EventEmitter(), { kill: vi.fn(), send: vi.fn() });
}

describe('E5 process isolation', () => {
  it('kills the child on a deadline, discards late responses and rejects further batches', async () => {
    const child = mockProcess();
    const runtime = connectE5Process(child);
    const abort = new AbortController();
    const pending = runtime.embed(['query: sample'], abort.signal);
    abort.abort();
    await expect(pending).rejects.toThrow('deadline');
    child.emit('message', { kind: 'embedded', vectors: [], peakRssKiB: 42 });
    await expect(runtime.embed(['query: next'], signal())).rejects.toThrow('deadline');
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(child.send).toHaveBeenCalledTimes(1);
    expect(runtime.batches).toHaveLength(0);
  });

  it('prevents overlapping calls and treats a worker error as terminal', async () => {
    const child = mockProcess();
    const runtime = connectE5Process(child);
    const pending = runtime.initialize(signal());
    await expect(runtime.embed(['query: overlap'], signal())).rejects.toThrow('active request');
    child.emit('message', { kind: 'error', message: 'Native fault', peakRssKiB: 123 });
    await expect(pending).rejects.toThrow('Native fault');
    await expect(runtime.embed(['query: next'], signal())).rejects.toThrow('Native fault');
    expect(runtime.peakRssKiB).toBe(123);
    expect(child.kill).toHaveBeenCalledTimes(1);
  });
});
