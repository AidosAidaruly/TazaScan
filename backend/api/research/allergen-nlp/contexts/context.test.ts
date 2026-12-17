import { describe, expect, it, vi } from 'vitest';
import { enumerateCandidates } from '../candidates';
import type { Candidate, Finding, Fixture } from '../contracts';
import { parseDevelopmentDataset } from '../diagnostics/development-input';
import { createHybridSnapshot } from '../hybrid/snapshot';
import { comparePair } from '../hybrid/comparative';
import type { CaseResult } from '../benchmark';
import { createRawBatchBank } from '../representations/experiment';
import { scoreAvailable } from '../representations/report';
import { collectContexts, combineScores, contextConfiguration, contextIds, prototypeIds } from './config';
import { adversarial } from './smoke';

function example(text: string | null, ingredients: string[] = []) {
  const input = { productId: 'mock', ingredients, ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
    ingredientsTextRu: null, ingredientsTextTranslatedRu: null, source: 'synthetic', dataStatus: 'unverified' as const, lastVerifiedAt: null };
  const result = createHybridSnapshot(input);
  if (result.status !== 'valid') throw Error('Invalid test snapshot');
  const candidates = enumerateCandidates(result.snapshot.input, result.snapshot.selection).candidates;
  const describeContext = collectContexts(result.snapshot);
  return { input, candidates, describeContext, get(text: string) {
    const match = candidates.find(candidate => candidate.normalizedText === text);
    if (!match) throw Error('Missing test candidate ' + text);
    return match;
  } };
}

describe('bounded representations', () => {
  it('defines sixteen combinations with stable distinct context identities', () => {
    expect(contextIds.flatMap(input => prototypeIds.map(profile => input + profile))).toHaveLength(16);
    const identities = contextIds.map(id => contextConfiguration(id).sha256);
    expect(new Set(identities).size).toBe(4);
    expect(contextIds.map(id => contextConfiguration(id).sha256)).toEqual(identities);
  });

  it('uses exact UTF-16 slices across surrogate pairs and decomposed characters', () => {
    const text = '🍏,  Se\u0301same flour, water';
    const { get, describeContext } = example(text);
    const anchor = get('flour');
    const context = describeContext(anchor);
    expect(context).toMatchObject({ anchor: { span: anchor.span, id: anchor.id }, leaf: 'sésame flour',
      combined: 'flour. sésame flour', reason: 'verified_leaf' });
    for (const s of [anchor.span, context.source!]) expect(text.slice(s.start, s.end)).toBe(s.quote);
    expect(context.source!.quote).toBe('Se\u0301same flour');
  });

  it('keeps a nested leaf separate from its parent and sibling ingredients', () => {
    const { get, describeContext } = example('Glaze (orange zest, whey protein isolate), milk powder');
    expect(describeContext(get('whey')).leaf).toBe('whey protein isolate');
    expect(describeContext(get('orange')).leaf).toBe('orange zest');
    expect(describeContext(get('glaze')).reason).toBe('missing_leaf');
  });

  it('does not mix array entries or propagate a separate warning', () => {
    const { get, describeContext } = example(null, ['whey isolate', 'May contain soy powder.']);
    expect(describeContext(get('isolate')).source).toMatchObject({ field: 'ingredients', index: 0, quote: 'whey isolate' });
    const soy = get('soy');
    expect(describeContext(soy)).toMatchObject({ source: { index: 1, quote: 'soy powder' },
      anchor: { scope: { kind: 'precautionary', qualifier: { index: 1, quote: 'May contain' } } } });
    expect(describeContext(soy).leaf).toBe('soy powder');
  });

  it('does not use a negated candidate or broaden an ambiguous candidate', () => {
    const { get, describeContext } = example('No milk powder. Egg or substitute.');
    expect(describeContext(get('milk'))).toMatchObject({ reason: 'ineligible_scope', source: null });
    expect(describeContext(get('egg'))).toMatchObject({ anchor: { scope: { kind: 'ambiguous' } }, reason: 'unsafe_boundary', leaf: 'egg' });
  });

  it('keeps separate neighbors connected by conjunction or an embedded warning out of a widened window', () => {
    for (const text of ['oats and milk powder', 'oats may contain milk powder']) {
      const { get, describeContext } = example(text);
      expect(describeContext(get('oats'))).toMatchObject({ source: null, reason: 'unsafe_boundary', leaf: 'oats' });
    }
  });

  it('keeps nested sentence boundaries out of context and preserves decimal punctuation', () => {
    const nested = example('Coating (oats. Milk powder), sugar');
    expect(nested.describeContext(nested.get('oats'))).toMatchObject({
      source: null, reason: 'unsafe_boundary', leaf: 'oats',
    });
    const decimal = example('milk powder 1.5%');
    expect(decimal.describeContext(decimal.get('milk'))).toMatchObject({
      leaf: 'milk powder 1.5%', reason: 'verified_leaf',
    });
  });

  it('falls back on an identity leaf and rejects fabricated anchor evidence', () => {
    const { get, describeContext } = example('egg, powdered milk');
    expect(describeContext(get('egg'))).toMatchObject({ reason: 'identical_leaf', combined: 'egg' });
    const milk = get('milk');
    expect(describeContext({ ...milk, span: { ...milk.span, quote: 'fake' } })).toMatchObject({
      source: null, leaf: 'milk', reason: 'invalid_boundary',
    });
  });

  it('keeps the anchor for an overlong leaf or overlong combined view', () => {
    const overlong = example('milk ' + 'x'.repeat(180));
    expect(overlong.describeContext(overlong.get('milk')).reason).toBe('missing_leaf');
    const fits = example('milk ' + 'x'.repeat(173));
    const anchor = fits.get('milk');
    expect(fits.describeContext(anchor)).toMatchObject({ reason: 'verified_leaf', combined: 'milk', combinedFallback: 'length_limit' });
    expect(fits.describeContext(anchor)).toEqual(fits.describeContext(anchor));
  });

  it('aggregates category and confounder scores without inflating either component', () => {
    const candidate = example('milk').get('milk');
    const rank = (winner: number, confounder: number) => ({ candidateId: candidate.id,
      categoryScores: [winner, 0.5, 0.5, 0.5, 0.5], confounderScores: [confounder, 0.5, 0.5, 0.5], selectedIndex: 0 });
    const result = combineScores([candidate], [rank(0.92, 0.82)], [rank(0.84, 0.87)]);
    expect(result.ranks[0]?.categoryScores[0]).toBeCloseTo(0.88);
    expect(result.ranks[0]?.confounderScores[0]).toBeCloseTo(0.845);
    expect(result.ranks[0]?.selectedIndex).toBe(0);
    expect(combineScores([candidate], [rank(0.92, 0.82)], [rank(0.84, 0.91)]).ranks[0]?.selectedIndex).toBeUndefined();
  });

  it('refuses missing, reordered or malformed component ranks as failures', () => {
    const first = example('milk').get('milk');
    const rank = { candidateId: first.id, categoryScores: [0.9, 0, 0, 0, 0], confounderScores: [0, 0, 0, 0], selectedIndex: 0 };
    for (const leaf of [[], [{ ...rank, candidateId: 'different' }], [{ ...rank, categoryScores: [NaN] }]]) {
      expect(combineScores([first], [rank], leaf)).toEqual({ response: { status: 'failed', reason: 'invalid_response' }, ranks: [] });
    }
  });
});

describe('controlled comparisons', () => {
  it('shares an identical ordered batch between input views and independently repeats it', async () => {
    const bank = createRawBatchBank(true);
    const inference = vi.fn(async () => [[0, 1], [1, 0]]);
    await bank.resolve('fixture:A:0', 'record', ['x', 'y'], inference);
    await bank.resolve('fixture:B:0', 'record', ['x', 'y'], inference);
    expect(inference).toHaveBeenCalledTimes(1);
    expect(bank.identities()['fixture:B:0']?.sharedFrom).toBe('fixture:A:0');
    await bank.resolve('fixture:B:0', 'repeat', ['x', 'y'], inference);
    expect(inference).toHaveBeenCalledTimes(2);
    await expect(bank.resolve('fixture:B:0', 'reuse', ['y', 'x'], inference)).rejects.toThrow('manifest differs');
    expect(bank.summary()).toMatchObject({ repeats: 1, mismatches: ['fixture:B:0'] });
  });

  it('keeps failure separate from a valid empty candidate batch and retries only on explicit record', async () => {
    const bank = createRawBatchBank(true);
    await expect(bank.resolve('case:B:0', 'record', ['x'], async () => { throw Error('worker failure'); })).rejects.toThrow('worker failure');
    expect(bank.identities()).toEqual({});
    await expect(bank.resolve('case:B:0', 'reuse', ['x'], async () => [[1]])).rejects.toThrow('manifest differs');
  });

  it('does not count repeated candidate proposals as extra paired recoveries or treat unavailable as negatives', () => {
    const { get, input, candidates } = example('milk');
    const mention: Candidate['span'] = get('milk').span;
    const finding: Finding = { category: 'milk', statement: 'direct', mention };
    const fixtures: Fixture[] = ['available', 'unavailable'].map(id => ({ id, input, language: 'en', scenarios: [],
      expected: [finding], assessable: [{ category: 'milk', statement: 'direct' }] }));
    const row = (id: string, findings: readonly Finding[], outcome: CaseResult['outcome']): CaseResult =>
      ({ id, candidates, findings, proposals: [], diagnostics: [], rejectedPredictions: 0, inference: null, outcome });
    const a = fixtures.map(f => row(f.id, [], { status: 'abstained' }));
    const b = [row('available', [finding, finding], { status: 'ok' }), row('unavailable', [], { status: 'failed', failure: 'timeout' })];
    expect(comparePair(fixtures, a, b)).toMatchObject({ pairedFixtures: 1, assessableCells: 1, totals: { recoveredTp: 1 } });
    expect(scoreAvailable(fixtures, b)).toMatchObject({ unavailableCells: 1, typed: { tp: 1, fp: 0, fn: 0 } });
  });

  it('keeps the predeclared smoke inputs outside scores and rejects holdout exposure markers', () => {
    expect(adversarial.fixtures.every(fixture => !fixture.assessable.length && !fixture.expected.length)).toBe(true);
    const [first] = adversarial.data.records;
    expect(() => parseDevelopmentDataset({ ...adversarial.data, records: [{ ...first, exposureStatus: 'independent' }] })).toThrow();
  });
});
