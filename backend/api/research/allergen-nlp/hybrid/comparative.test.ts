import { describe, expect, it, vi } from 'vitest';
import type { CaseResult } from '../benchmark';
import type { Finding, Fixture } from '../contracts';
import { compareHybrid, comparePair } from './comparative';

const milk: Finding = {
  category: 'milk', statement: 'direct', mention: { field: 'ingredientsTextOriginal', start: 0, end: 4, quote: 'Milk' },
};
const soy: Finding = {
  category: 'soy', statement: 'direct', mention: { field: 'ingredientsTextOriginal', start: 0, end: 4, quote: 'Milk' },
};

function fixture(id: string, text = 'Milk', expected: Finding[] = [milk]): Fixture {
  return { id, language: 'en', scenarios: [], input: {
    productId: id, ingredients: [], ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
    ingredientsTextRu: null, ingredientsTextTranslatedRu: null, source: null, dataStatus: 'unverified', lastVerifiedAt: null,
  }, expected, assessable: [milk, soy].map(({ category, statement }) => ({ category, statement })) };
}

const row = (id: string, findings: Finding[], failed = false): CaseResult => ({
  id, findings, candidates: [], proposals: [], diagnostics: [], rejectedPredictions: 0, inference: null,
  outcome: failed ? { status: 'failed', failure: 'inference' } : { status: 'ok' },
});

describe('controlled comparison', () => {
  it('counts unique typed cells and excludes a failed case only from the paired view', () => {
    const fixtures = [fixture('one'), fixture('two')];
    const result = comparePair(fixtures, [row('one', [soy]), row('two', [milk])],
      [row('one', [milk, milk]), row('two', [], true)]);
    expect(result).toMatchObject({ pairedFixtures: 1, excludedFromPair: 1, assessableCells: 2,
      left: { tp: 0, fp: 1, fn: 1, f1: 0 }, right: { tp: 1, fp: 0, fn: 0, f1: 1 },
      totals: { recoveredTp: 1, removedFp: 1, addedFp: 0, lostTp: 0 } });
  });

  it('rejects out-of-order fixture rows', () => {
    expect(() => comparePair([fixture('one')], [row('two', [])], [row('one', [])])).toThrow('fixture order');
  });

  it('keeps semantic failure separate from reference coverage and charges missed positives', async () => {
    const semantic = vi.fn(async () => { throw new Error('offline'); });
    const report = await compareHybrid([fixture('one')], semantic);
    expect(semantic).toHaveBeenCalledTimes(1);
    expect(report.aggregate.arms).toMatchObject({
      A: { evaluated: 1, typed: { tp: 1 } }, B: { evaluated: 1, typed: { tp: 1 } },
      C: { unavailable: 1, failureRate: 1, typed: { fn: 1 } },
      D: { unavailable: 1, failureRate: 1, typed: { fn: 1 } },
      E: { unavailable: 1, failureRate: 1, typed: { fn: 1 } },
    });
  });
});
