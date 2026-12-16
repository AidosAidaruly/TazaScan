import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { Candidate } from './contracts';
import { fixtures } from './fixtures';
import { nliScores } from './mdeberta';
import type { NliInfer } from './mdeberta';
import { createMiniAdapter, encodeMiniBatch, miniDecision, miniPairs, verifyMiniLabels } from './minilm';
import type { MiniConfiguration } from './minilm';
import { compareMiniBenchmark } from './minilm-compare';
import { connectMiniProcess } from './minilm-process';

const settings: MiniConfiguration = { artifact: 'fp32', batchSize: 8, arm: 'atomic', policy: 'balanced' };
const span = { field: 'ingredientsTextOriginal', quote: 'whey', start: 0, end: 4 } as const;
const candidate: Candidate = { id: 'anchor', span, context: { ...span, quote: 'whey, soy' },
  normalizedText: 'whey', languageHint: 'en', scope: { kind: 'direct' } };
const indexPair = { premise: 'a', hypothesis: 'b' };

describe('MiniLM model-free verification', () => {
  it('encodes XLM-R pairs with a double separator and zero-attention padding', () => {
    const encode = vi.fn().mockReturnValueOnce({ ids: [0, 31, 2, 2, 32, 2], attention_mask: [1, 1, 1, 1, 1, 1] })
      .mockReturnValueOnce({ ids: [0, 31, 2, 2, 32, 33, 2], attention_mask: [1, 1, 1, 1, 1, 1, 1] });
    const batch = encodeMiniBatch({ encode }, [indexPair, indexPair]);
    expect(encode).toHaveBeenCalledWith('a', { text_pair: 'b', add_special_tokens: true });
    expect(batch.shape).toEqual([2, 7]);
    expect(batch.lengths).toEqual([6, 7]);
    expect(Array.from(batch.ids)).toEqual([0n, 31n, 2n, 2n, 32n, 2n, 1n, 0n, 31n, 2n, 2n, 32n, 33n, 2n]);
    expect(Array.from(batch.mask)).toEqual([1n, 1n, 1n, 1n, 1n, 1n, 0n, 1n, 1n, 1n, 1n, 1n, 1n, 1n]);
  });

  it('rejects malformed pairs and bounds batch size and token length', () => {
    const encode = vi.fn().mockReturnValue({ ids: [0, 3, 2, 4, 2], attention_mask: [1, 1, 1, 1, 1] });
    expect(() => encodeMiniBatch({ encode }, [indexPair])).toThrow('special tokens');
    expect(() => encodeMiniBatch({ encode }, Array(9).fill(indexPair))).toThrow('batch size');
    encode.mockReturnValue({ ids: Array(129).fill(4), attention_mask: Array(129).fill(1) });
    expect(() => encodeMiniBatch({ encode }, [indexPair])).toThrow('token limit');
  });

  it('checks both label maps and keeps a stable entailment/neutral/contradiction order', () => {
    const id2label = { 0: 'entailment', 1: 'neutral', 2: 'contradiction' };
    expect(() => verifyMiniLabels({ id2label, label2id: { entailment: 0, neutral: 1, contradiction: 2 } })).not.toThrow();
    expect(() => verifyMiniLabels({ id2label, label2id: { entailment: 2, neutral: 1, contradiction: 0 } })).toThrow('mapping');
    expect(nliScores([5000, 5001, 5002])).toEqual({ entailment: expect.closeTo(0.09003, 4),
      neutral: expect.closeTo(0.24473, 4), contradiction: expect.closeTo(0.66524, 4) });
  });

  it('keeps exact source phrases and isolates context from category-only hypotheses', () => {
    const item = { term: 'сүт', context: 'сүт, соя', language: 'kk' } as const;
    expect(miniPairs(item, 'concise')[0]).toMatchObject({
      premise: 'The named ingredient is сүт.', hypothesis: 'The named ingredient comes from dairy milk.',
    });
    expect(miniPairs(item, 'atomic').slice(0, 2).map(pair => pair.hypothesis)).toEqual([
      'The named ingredient is dairy milk.', 'The named ingredient is derived from dairy milk.',
    ]);
    expect(miniPairs(item, 'matched')[0]?.hypothesis).toBe('Аталған ингредиент мал сүтінен алынған.');
    expect(miniPairs(item, 'context-control')[0]?.premise).toContain('context only: "сүт, соя"');
  });

  it('abstains when the policy floor, class dominance, or category gap fails', () => {
    const first = { category: 'milk', head: 'combined', scores: { entailment: 0.7, neutral: 0.2, contradiction: 0.1 } } as const;
    const second = { category: 'soy', head: 'combined', scores: { entailment: 0.6, neutral: 0.3, contradiction: 0.1 } } as const;
    expect(miniDecision([first], 'balanced')).toBe('milk');
    expect(miniDecision([first], 'conservative')).toBeNull();
    expect(miniDecision([first, second], 'balanced')).toBeNull();
    expect(miniDecision([{ ...first, scores: { entailment: 0.42, neutral: 0.53, contradiction: 0.05 } }], 'balanced')).toBeNull();
  });

  it('keeps candidate IDs and batches separate atomic hypotheses without inventing evidence', async () => {
    const infer = vi.fn<NliInfer>(async pairs => pairs.map(pair =>
      pair.hypothesis === 'The named ingredient is derived from dairy milk.' ? [7, 0, 0] : [0, 7, 0]));
    const adapter = createMiniAdapter(infer, settings);
    const output = await adapter.predict([candidate], new AbortController().signal);
    expect(infer.mock.calls.map(([pairs]) => pairs.length)).toEqual([8, 2]);
    expect(infer.mock.calls.flatMap(([pairs]) => pairs).every(pair => !pair.premise.includes('soy'))).toBe(true);
    if (output.status !== 'ok') throw new Error('Expected MiniLM rankings');
    expect(output.predictions.filter(p => p.selected)).toEqual([expect.objectContaining({ candidateId: 'anchor', category: 'milk' })]);
    expect(output.predictions.every(p => !('mention' in p) && !('statement' in p))).toBe(true);
  });

  it('returns explicit empty abstention and fails incomplete, non-finite or aborted responses', async () => {
    const infer = vi.fn<NliInfer>().mockResolvedValueOnce([]).mockImplementation(async pairs => pairs.map(() => [0, 0, NaN]));
    const adapter = createMiniAdapter(infer, settings);
    const signal = new AbortController().signal;
    expect(await adapter.predict([], signal)).toEqual({ status: 'abstained' });
    expect(await adapter.predict([candidate], signal)).toEqual({ status: 'failed', reason: 'inference' });
    expect(await adapter.predict([candidate], signal)).toEqual({ status: 'failed', reason: 'inference' });
    expect(await adapter.predict([candidate], AbortSignal.abort())).toEqual({ status: 'failed', reason: 'inference' });
    expect(infer).toHaveBeenCalledTimes(2);
  });

  it('kills a timed-out process and prevents reuse or late replies', async () => {
    const child = Object.assign(new EventEmitter(), { kill: vi.fn(), send: vi.fn() });
    const runtime = connectMiniProcess(child);
    const abort = new AbortController();
    const pending = runtime.classify([indexPair], abort.signal);
    abort.abort();
    await expect(pending).rejects.toThrow('deadline');
    child.emit('message', { kind: 'classified', logits: [[8, 0, 0]], peakRssKiB: 100 });
    await expect(runtime.classify([indexPair], new AbortController().signal)).rejects.toThrow('deadline');
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(child.send).toHaveBeenCalledTimes(1);
    expect(runtime.batches).toEqual([]);
  });

  it('folds only deduplicated, assessable typed cells into the exploratory union', () => {
    const fixture = fixtures.find(v => v.expected.some(f => f.statement === 'direct'))!;
    const direct = fixture.expected.find(v => v.statement === 'direct')!;
    const scoped = { ...fixture, assessable: [{ category: direct.category, statement: 'direct' as const }] };
    const proposal = [{ id: fixture.id, findings: [direct, direct, { ...direct, statement: 'ambiguous' as const }] }];
    const result = compareMiniBenchmark([scoped], proposal, [{ id: fixture.id, findings: [] }]);
    expect(result.novelTrue).toHaveLength(1);
    expect(result.novelFalse).toEqual([]);
    expect(result.union).toEqual({ tp: 1, fp: 0, fn: 0, precision: 1, recall: 1, f1: 1 });
  });
});
