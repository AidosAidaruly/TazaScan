import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { categories } from './contracts';
import type { Candidate } from './contracts';
import { createNliAdapter, nliHypotheses, nliPremise, nliScores, selectNli, verifyNliLabels } from './mdeberta';
import type { NliInfer } from './mdeberta';
import { connectNliProcess } from './mdeberta-process';

const signal = () => new AbortController().signal;
const span = { field: 'ingredientsTextOriginal', start: 8, end: 12, quote: 'milk' } as const;
const candidate: Candidate = {
  id: 'anchor-1', span, context: { ...span, start: 0, end: 12, quote: 'coconut milk' },
  normalizedText: 'milk', languageHint: 'en', scope: { kind: 'direct' },
};
const neutral = [0, 9, 0];
const entails = [9, 0, 0];

describe('mDeBERTa adapter', () => {
  it('uses separate premise and hypothesis inputs with the original mention', async () => {
    const original = { ...candidate, span: { ...span, quote: 'ＭＩＬＫ' } };
    const infer = vi.fn<NliInfer>(async pairs => pairs.map(() => neutral));
    await createNliAdapter(infer, 'category-only').predict([original], signal());
    expect(infer.mock.calls[0]?.[0]).toEqual(categories.map(category => ({
      premise: 'Named ingredient: "ＭＩＬＫ".', hypothesis: nliHypotheses[category],
    })));
  });

  it('passes context separately from the named mention only in the context configuration', async () => {
    expect(nliPremise(candidate, 'category-only')).toBe('Named ingredient: "milk".');
    expect(nliPremise(candidate, 'context-conditioned')).toBe('Named ingredient: "milk". Surrounding label text, for context only: "coconut milk".');
    const infer: NliInfer = async pairs => pairs.map(({ premise, hypothesis }) =>
      premise.includes('coconut milk') || hypothesis !== nliHypotheses.milk ? neutral : entails);
    for (const configuration of ['category-only', 'context-conditioned'] as const) {
      const response = await createNliAdapter(infer, configuration).predict([candidate], signal());
      if (response.status !== 'ok') throw new Error('Expected rankings');
      expect(response.predictions.filter(entry => entry.selected).length).toBe(configuration === 'category-only' ? 1 : 0);
    }
  });

  it('checks both directions of the pinned NLI label mapping', () => {
    const config = {
      id2label: { 0: 'entailment', 1: 'neutral', 2: 'contradiction' },
      label2id: { entailment: 0, neutral: 1, contradiction: 2 },
    };
    expect(() => verifyNliLabels(config)).not.toThrow();
    expect(() => verifyNliLabels({ ...config, label2id: { entailment: 2, neutral: 1, contradiction: 0 } })).toThrow('mapping');
    expect(() => verifyNliLabels({ id2label: config.id2label })).toThrow('mapping');
  });

  it('maps stable softmax scores to entailment, neutral, and contradiction', () => {
    const scores = nliScores([10_000, 10_001, 9999]);
    expect(scores.entailment).toBeCloseTo(0.244728);
    expect(scores.neutral).toBeCloseTo(0.665241);
    expect(scores.contradiction).toBeCloseTo(0.090031);
    expect(nliScores([-1e308, 1e308, 0]).neutral).toBe(1);
  });

  it('requires both entailment and a lead over competing categories', () => {
    expect(selectNli([[0, 0, 0], entails].map(nliScores))).toBe(1);
    expect(selectNli([entails, entails].map(nliScores))).toBeUndefined();
    expect(selectNli([[0, 2, 1]].map(nliScores))).toBeUndefined();
    expect(selectNli([[0, 0, 5]].map(nliScores))).toBeUndefined();
    expect(selectNli([[1, 0, 0]].map(nliScores))).toBeUndefined();
  });

  it('batches bounded pairs, deduplicates identical premises, and preserves each anchored ID', async () => {
    const infer = vi.fn<NliInfer>(async pairs => pairs.map(pair => pair.hypothesis === nliHypotheses.milk ? entails : neutral));
    const rows = [candidate, ...['egg', 'soy', 'peanut'].map((quote, index) =>
      ({ ...candidate, id: 'other-' + index, span: { ...candidate.span, quote } })), { ...candidate, id: 'duplicate-text' }];
    const outcome = await createNliAdapter(infer, 'category-only').predict(rows, signal());
    expect(infer.mock.calls.map(([pairs]) => pairs.length)).toEqual([8, 8, 4]);
    if (outcome.status !== 'ok') throw new Error('Expected rankings');
    expect(outcome.predictions.filter(entry => entry.selected).map(entry => entry.candidateId)).toEqual(rows.map(row => row.id));
    expect(outcome.predictions.every(entry => !('statement' in entry) && !('mention' in entry))).toBe(true);
  });

  it('abstains without input and keeps neutral rankings unselected', async () => {
    const infer = vi.fn<NliInfer>(async pairs => pairs.map(() => neutral));
    const adapter = createNliAdapter(infer, 'category-only');
    expect(await adapter.predict([], signal())).toEqual({ status: 'abstained' });
    expect(infer).not.toHaveBeenCalled();
    const outcome = await adapter.predict([candidate], signal());
    if (outcome.status !== 'ok') throw new Error('Expected rankings');
    expect(outcome.predictions.every(entry => entry.selected === false)).toBe(true);
  });

  it.each([[[]], [[0, 0]], [[0, 0, Infinity]]])('rejects invalid logit rows %j', async (row) => {
    const infer: NliInfer = async pairs => pairs.map(() => row);
    expect(await createNliAdapter(infer, 'category-only').predict([candidate], signal())).toEqual({ status: 'failed', reason: 'inference' });
  });

  it('rejects incomplete batches and inference rejection', async () => {
    const infer = vi.fn<NliInfer>().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Native fault'));
    const adapter = createNliAdapter(infer, 'category-only');
    for (let i = 0; i < 2; i++) {
      expect(await adapter.predict([candidate], signal())).toEqual({ status: 'failed', reason: 'inference' });
    }
  });
});

describe('mDeBERTa process', () => {
  function mockChild() {
    return Object.assign(new EventEmitter(), { kill: vi.fn(), send: vi.fn() });
  }
  const pair = { premise: 'test', hypothesis: 'test' };

  it('kills a timed-out worker and discards late replies without reuse', async () => {
    const child = mockChild();
    const runtime = connectNliProcess(child);
    const controller = new AbortController();
    const pending = runtime.classify([pair], controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow('deadline');
    child.emit('message', { kind: 'classified', logits: [entails], peakRssKiB: 100 });
    await expect(runtime.classify([pair], signal())).rejects.toThrow('deadline');
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(child.send).toHaveBeenCalledTimes(1);
    expect(runtime.batches).toEqual([]);
  });

  it('rejects a malformed worker response and closes the process', async () => {
    const child = mockChild();
    const runtime = connectNliProcess(child);
    const pending = runtime.classify([pair], signal());
    child.emit('message', { kind: 'classified', logits: null, peakRssKiB: 100 });
    await expect(pending).rejects.toThrow('Unexpected mDeBERTa classification response');
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(runtime.peakRssKiB).toBe(100);
  });
});
