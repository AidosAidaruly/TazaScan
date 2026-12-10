import { describe, expect, it, vi } from 'vitest';
import { lexicalAdapter, stubAdapter } from './adapters';
import { runBenchmark, verifySpan } from './benchmark';
import { candidateLimits, enumerateCandidates } from './candidates';
import type { Fixture, ModelAdapter } from './contracts';
import { fixtureProvenance, fixtures } from './fixtures';

function fixture(id: string): Fixture {
  const value = fixtures.find(item => item.id === id);
  if (!value) throw new Error('Unknown fixture: ' + id);
  return value;
}

function withText(text: string): Fixture['input'] {
  return { ...fixture('en-01').input, ingredientsTextOriginal: text };
}

function responseAdapter(value: unknown): ModelAdapter {
  // Simulate an untrusted runtime crossing the adapter's TypeScript boundary.
  return {
    metadata: stubAdapter.metadata,
    predict: vi.fn().mockResolvedValue(value),
  };
}

describe('synthetic challenge data', () => {
  it('is balanced across languages and marked as AI-assisted development only', () => {
    expect(fixtures.filter(item => item.language === 'en')).toHaveLength(14);
    expect(fixtures.filter(item => item.language === 'ru')).toHaveLength(14);
    expect(fixtures.filter(item => item.language === 'kk')).toHaveLength(14);
    expect(fixtures.filter(item => item.language === 'mixed')).toHaveLength(3);
    expect(fixtures.every(item => item.input.source === fixtureProvenance)).toBe(true);
    expect(fixtures.every(item => item.input.productId.startsWith('fictional-'))).toBe(true);
    expect(new Set(fixtures.map(item => item.id)).size).toBe(fixtures.length);
  });

  it('independently anchors every expected mention and qualifier to scorable original text', () => {
    for (const item of fixtures) {
      for (const finding of item.expected) {
        expect(item.assessable).toContainEqual({ category: finding.category, statement: finding.statement });
        expect(verifySpan(item.input, finding.mention)).toBe(true);
        if (finding.statement === 'precautionary') {
          expect(finding.qualifier && verifySpan(item.input, finding.qualifier)).toBe(true);
        }
      }
    }
  });
});

describe('bounded anchored candidates', () => {
  it('enumerates previously unseen whole phrases and nested ingredients independently of any dictionary', () => {
    const { candidates } = enumerateCandidates(withText('Filling (purple yam and rocoto powder), raw quince'));
    expect(candidates.map(x => x.span.quote)).toEqual(expect.arrayContaining([
      'Filling (purple yam and rocoto powder)', 'purple yam', 'rocoto powder', 'raw quince',
    ]));
    expect(candidates.find(x => x.span.quote === 'rocoto powder')?.context.quote)
      .toBe('Filling (purple yam and rocoto powder), raw quince');
  });

  it('keeps decimal amounts and marks malformed brackets as unclear', () => {
    const good = enumerateCandidates(withText('quinoa (1,5%), egg'));
    expect(good.candidates.map(x => x.span.quote)).toContain('quinoa (1,5%)');
    const bad = enumerateCandidates(withText('filling (egg, salt'));
    expect(bad.issues).toContain('unbalanced_brackets');
    expect(bad.candidates.length).toBeGreaterThan(0);
    expect(bad.candidates.every(x => x.scope.kind === 'unclear')).toBe(true);
  });

  it('preserves case, decomposed Unicode, UTF-16 locations, and original field references', () => {
    const input = withText('🙂 ＷＨＥＡＴ, Cafe\u0301');
    const { candidates } = enumerateCandidates(input);
    expect(candidates.find(x => x.normalizedText === 'wheat')?.span)
      .toEqual({ field: 'ingredientsTextOriginal', start: 3, end: 8, quote: 'ＷＨＥＡＴ' });
    expect(candidates.find(x => x.normalizedText === 'café')?.span.quote).toBe('Cafe\u0301');
    expect(candidates.every(x => verifySpan(input, x.span) && verifySpan(input, x.context))).toBe(true);
    expect(verifySpan(input, { field: 'ingredientsTextOriginal', start: 0, end: 1, quote: '\ud83d' })).toBe(false);
    expect(verifySpan(input, { field: 'ingredientsTextOriginal', start: 12, end: 15, quote: 'afe' })).toBe(false);
  });

  it('preserves missing array slots and source-provided Russian references', () => {
    const array = enumerateCandidates(fixture('kk-10').input);
    expect(array.candidates.find(x => x.span.quote === 'жұмыртқа ұнтағы')?.span).toMatchObject({ field: 'ingredients', index: 2 });
    expect(array.issues).toContain('partial_array');
    const russian = enumerateCandidates(fixture('ru-12').input);
    expect(russian.candidates.find(x => x.span.quote === 'яичный белок')?.span.field).toBe('ingredientsTextRu');
  });

  it('does not produce candidates from generated translations', () => {
    const result = enumerateCandidates(fixture('kk-13').input);
    expect(result).toMatchObject({ candidates: [], issues: ['generated_translation_only'], unavailable: true });
  });

  it('reports source, context and candidate caps rather than silently truncating', () => {
    expect(enumerateCandidates(withText('x'.repeat(candidateLimits.sourceLength + 1)))).toMatchObject({ candidates: [], issues: ['source_limit'] });
    expect(enumerateCandidates(withText('x'.repeat(candidateLimits.contextLength + 1))).issues).toContain('context_limit');
    const many = enumerateCandidates(withText(Array.from({ length: 260 }, (_, i) => 'grain ' + i + '.').join(' ')));
    expect(many.candidates).toHaveLength(candidateLimits.candidates);
    expect(many.issues).toContain('candidate_limit');
  });
});

describe('scope gates independent of model scores', () => {
  it('shares one qualifier within a warning list and closes scope at a sentence boundary', () => {
    const input = withText('May contain egg, soy. Ingredients: milk.');
    const candidates = enumerateCandidates(input).candidates;
    for (const label of ['egg', 'soy']) {
      expect(candidates.find(x => x.span.quote === label)?.scope)
        .toMatchObject({ kind: 'precautionary', qualifier: { start: 0, end: 11, quote: 'May contain' } });
    }
    expect(candidates.find(x => x.span.quote === 'milk')?.scope.kind).toBe('direct');
  });

  it('recognizes postfix precautionary wording and nested warnings', () => {
    const kk = enumerateCandidates(fixture('kk-05').input).candidates.find(x => x.span.quote === 'Сүт');
    expect(kk?.scope).toMatchObject({ kind: 'precautionary', qualifier: { quote: 'іздері болуы мүмкін' } });
    const nested = enumerateCandidates(withText('Snack (may contain egg), pear')).candidates;
    expect(nested.find(x => x.span.quote === 'egg')?.scope).toMatchObject({ kind: 'precautionary', qualifier: { quote: 'may contain' } });
    expect(nested.find(x => x.span.quote === 'Snack (may contain egg)')?.scope.kind).toBe('unclear');
    expect(nested.find(x => x.span.quote === 'pear')?.scope.kind).toBe('direct');
  });

  it('keeps negated lists and alternatives outside direct findings', async () => {
    const report = await runBenchmark([fixture('en-04'), fixture('ru-07'), fixture('kk-04')], lexicalAdapter);
    expect(report.results[0]?.findings).toEqual([]);
    expect(report.results[1]?.findings).toMatchObject([{ category: 'gluten_cereals', statement: 'ambiguous' }]);
    expect(report.results[2]?.findings).toEqual([]);
  });

  it('does not continue a warning across an array gap or allow ambiguous opposing clauses', () => {
    expect(enumerateCandidates(fixture('mix-02').input).candidates.find(x => x.span.quote === 'сүт')?.scope.kind)
      .toBe('unclear');
    expect(enumerateCandidates(withText('May contain egg but not soy')).candidates.find(x => x.span.quote === 'soy')?.scope.kind)
      .toBe('unclear');
  });

  it('preserves original evidence while declining to promote source-conflicted proposals', async () => {
    const report = await runBenchmark([fixture('en-11')], lexicalAdapter);
    const result = report.results[0];
    expect(result?.candidates.every(x => x.span.field === 'ingredientsTextOriginal')).toBe(true);
    expect(result).toMatchObject({ findings: [], rejectedPredictions: 1, outcome: { status: 'abstained' } });
  });
});

describe('model adapter boundary', () => {
  it('exercises deterministic stub predictions, abstention and visible scope rejection', async () => {
    const report = await runBenchmark([fixture('en-01'), fixture('en-12'), fixture('en-13'), fixture('kk-03')], stubAdapter);
    expect(report.results.map(x => x.outcome.status)).toEqual(['ok', 'abstained', 'no_input', 'abstained']);
    expect(report.results[0]?.proposals).toEqual([expect.objectContaining({ category: 'milk' })]);
    expect(report.results[1]?.rejectedPredictions).toBe(1);
    expect(report.metrics.abstentionRate).toBe(0.5);
  });

  it.each([
    ['unrecognized ID', { candidateId: 'fabricated', category: 'milk' }],
    ['out-of-scope category', { candidateId: 'ingredientsTextOriginal:-:28:32', category: 'fish' }],
    ['fabricated quote', { candidateId: 'ingredientsTextOriginal:-:28:32', category: 'milk', quote: 'fake' }],
    ['fabricated offsets', { candidateId: 'ingredientsTextOriginal:-:28:32', category: 'milk', start: 0, end: 1 }],
    ['unauthorized statement', { candidateId: 'ingredientsTextOriginal:-:28:32', category: 'milk', statement: 'direct' }],
    ['nonfinite score', { candidateId: 'ingredientsTextOriginal:-:28:32', category: 'milk', score: Number.NaN }],
  ])('fails a response with %s', async (_, proposal) => {
    const report = await runBenchmark([fixture('en-01')], responseAdapter({ status: 'ok', predictions: [proposal] }));
    expect(report.results[0]).toMatchObject({ findings: [], outcome: { status: 'failed', failure: 'invalid_response' } });
  });

  it('retains the declared score scale and rejects model statements that disagree with the source scope', async () => {
    const result = await runBenchmark([fixture('en-01')], {
      metadata: { ...stubAdapter.metadata, scoreKind: 'model-score', predictsStatement: true },
      async predict(candidates) {
        return { status: 'ok', predictions: [{ candidateId: candidates.find(x => x.span.quote === 'milk')!.id,
          category: 'milk', statement: 'precautionary', score: -9.25 }] };
      },
    });
    expect(result.adapter.scoreKind).toBe('model-score');
    expect(result.results[0]).toMatchObject({
      findings: [], proposals: [{ score: -9.25 }], rejectedPredictions: 1, outcome: { status: 'abstained' },
    });
  });

  it('protects trusted candidate text against mutation by an adapter', async () => {
    const report = await runBenchmark([fixture('en-01')], {
      ...stubAdapter,
      async predict(candidates) {
        const candidate = candidates.find(x => x.span.quote === 'milk')!;
        Object.assign(candidate.span, { quote: 'fabricated' });
        return { status: 'ok', predictions: [{ candidateId: candidate.id, category: 'milk' }] };
      },
    });
    expect(report.results[0]?.findings[0]?.mention.quote).toBe('milk');
  });

  it('keeps raw semantic rankings separate from selected classifications', async () => {
    const report = await runBenchmark([fixture('en-01')], {
      metadata: { ...stubAdapter.metadata, category: 'rank', scoreKind: 'cosine-similarity' },
      async predict(candidates) {
        const id = candidates.find(x => x.span.quote === 'milk')!.id;
        return { status: 'ok', predictions: [
          { candidateId: id, category: 'milk', score: 0.83, selected: true },
          { candidateId: id, category: 'soy', score: 0.82 },
        ] };
      },
    });
    expect(report.results[0]?.findings).toMatchObject([{ category: 'milk', statement: 'direct' }]);
    expect(report.results[0]?.proposals).toHaveLength(2);
  });

  it('keeps a clear unsupported language hint distinct from mixed-language input', async () => {
    const item = fixture('en-01');
    const report = await runBenchmark([{ ...item, input: { ...item.input, ingredientsTextOriginalLanguage: 'fr' } }, fixture('mix-01')], lexicalAdapter);
    expect(report.results[0]).toMatchObject({
      findings: [], diagnostics: ['unsupported_language_hint'], outcome: { status: 'abstained' },
    });
    expect(report.results[1]?.findings).toHaveLength(2);
  });

  it('distinguishes adapter-declared unavailability from thrown inference failure', async () => {
    const options = [fixture('en-01')];
    const unavailable = await runBenchmark(options, responseAdapter({ status: 'failed', reason: 'unavailable' }));
    const thrown = await runBenchmark(options, { ...stubAdapter, async predict() { throw new Error('failed'); } });
    expect(unavailable.results[0]?.outcome).toEqual({ status: 'failed', failure: 'unavailable' });
    expect(thrown.results[0]?.outcome).toEqual({ status: 'failed', failure: 'inference' });
  });

  it('aborts on deadline and stops scheduling work on that adapter for the run', async () => {
    vi.useFakeTimers();
    try {
      const predict = vi.fn<ModelAdapter['predict']>().mockImplementation((_candidates, signal) =>
        new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })));
      const pending = runBenchmark([fixture('en-01'), fixture('en-02')], { ...stubAdapter, predict }, { timeoutMs: 5 });
      await vi.advanceTimersByTimeAsync(5);
      const report = await pending;
      expect(predict).toHaveBeenCalledTimes(1);
      expect(predict.mock.calls[0]?.[1].aborted).toBe(true);
      expect(report.results.map(x => x.outcome)).toEqual([
        { status: 'failed', failure: 'timeout' }, { status: 'failed', failure: 'unavailable' },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('engineering metrics', () => {
  it('computes TP, FP, FN, ratios, exact spans and language summaries independently', async () => {
    const report = await runBenchmark([fixture('en-01'), fixture('en-02'), fixture('en-03')], lexicalAdapter);
    expect(report.metrics.typed).toEqual({ tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 });
    expect(report.metrics.spans).toMatchObject({ expectedMentions: 2, candidateMentions: 2, expectedExactMatches: 1, emittedValid: 2 });
    expect(report.byLanguage.en).toEqual(report.metrics);
  });

  it('does not treat missing warning cells as negatives and keeps undefined denominators null', async () => {
    const report = await runBenchmark([fixture('en-09')], lexicalAdapter);
    expect(report.metrics.assessableCells).toBe(4);
    expect(report.metrics.statements.precautionary).toEqual({ tp: 0, fp: 0, fn: 0, precision: null, recall: null, f1: null });
  });

  it('counts a missed positive on a failure or abstention', async () => {
    const abstained = await runBenchmark([fixture('en-01')], responseAdapter({ status: 'abstained' }));
    const failed = await runBenchmark([fixture('en-01')], responseAdapter({ status: 'failed', reason: 'inference' }));
    expect(abstained.metrics.typed).toMatchObject({ tp: 0, fn: 1, recall: 0, f1: 0 });
    expect(failed.metrics.typed).toEqual(abstained.metrics.typed);
  });

  it('has deterministic output without profiling and measures cold and warm inference separately', async () => {
    const samples = [fixture('en-13'), fixture('en-01'), fixture('en-02')];
    const first = await runBenchmark(samples, stubAdapter);
    expect(await runBenchmark(samples, stubAdapter)).toEqual(first);
    expect(first.performance).toBeNull();
    const times = [10, 15, 20, 28];
    const profiled = await runBenchmark(samples, stubAdapter, { profile: true, clock: () => times.shift()! });
    expect(profiled.performance).toMatchObject({ coldMs: 5, warmMs: { count: 1, p50: 8, p95: 8 } });
    expect(profiled.metrics).toEqual(first.metrics);
  });
});
