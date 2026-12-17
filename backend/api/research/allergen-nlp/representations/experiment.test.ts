import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { enumerateCandidates } from '../candidates';
import type { Finding, Fixture } from '../contracts';
import type { CaseResult } from '../benchmark';
import { parseDevelopmentDataset } from '../diagnostics/development-input';
import { createE5Adapter, e5Artifact, e5Descriptions, e5Policies, formatE5Text, selectE5 } from '../e5';
import { compareHybrid, comparePair } from '../hybrid/comparative';
import { constructPrototypes, descriptionBatch, descriptions, representation, selectLanguage } from './config';
import { createRawBatchBank } from './experiment';
import { scoreAvailable } from './report';

const development = () => parseDevelopmentDataset(JSON.parse(
  readFileSync('research/allergen-nlp/diagnostics/development-smoke.json', 'utf8')));
const unit = (axis: number, scale = 1) => {
  const vector = new Float64Array(e5Artifact.dimensions);
  vector[axis] = scale;
  return vector;
};
const basis = () => ({
  en: descriptionBatch('en').map((_, i) => unit(i, 2)),
  ru: descriptionBatch('ru').map((_, i) => unit(i + 9, 3)),
  kk: descriptionBatch('kk').map((_, i) => unit(i + 18, 4)),
});

describe('representation identities', () => {
  it('freezes the five categories and four confounder slots and keeps English identical', () => {
    expect(descriptions.en.categories).toBe(e5Descriptions.categories);
    expect(descriptions.en.confounders).toBe(e5Descriptions.confounders);
    const bank = basis();
    const baseline = constructPrototypes(representation('A', 'en'), bank);
    for (const arm of ['B', 'C', 'D'] as const) expect(constructPrototypes(representation(arm, 'en'), bank)).toEqual(baseline);
    expect(constructPrototypes(representation('B', 'ru'), bank)).toEqual([...bank.ru.slice(0, 5), ...bank.en.slice(5)]);
    expect(constructPrototypes(representation('C', 'kk'), bank)).toEqual([...bank.en.slice(0, 5), ...bank.kk.slice(5)]);
    expect(constructPrototypes(representation('D', 'ru'), bank)).toEqual(bank.ru);
    expect(representation('E', 'en')).toEqual(representation('E', 'kk'));
    expect(representation('B', 'ru').sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(() => representation('B', 'ra' as 'ru')).toThrow('Unknown representation');
  });

  it('uses only the selected stored source hint, with English fallback for mixed and unknown', () => {
    const data = development().fixtures[2]!.input;
    expect(selectLanguage(data)).toBe('kk');
    expect(selectLanguage({ ...data, ingredientsTextOriginalLanguage: ' ru-KZ ' })).toBe('ru');
    expect(selectLanguage({ ...data, ingredientsTextOriginalLanguage: 'mul' })).toBe('en');
    expect(selectLanguage({ ...data, ingredientsTextOriginalLanguage: null })).toBe('en');
    expect(selectLanguage({ ...data, ingredientsTextOriginal: null, ingredientsTextRu: 'Молоко' })).toBe('ru');
  });

  it('constructs one unit centroid per slot with equal language weights', () => {
    const bank = basis();
    const [milk] = constructPrototypes(representation('E', 'en'), bank);
    const value = 1 / Math.sqrt(3);
    for (const axis of [0, 9, 18]) expect(milk![axis]).toBeCloseTo(value);
    expect(milk![1]).toBe(0);
    expect(Math.hypot(...Array.from(milk!))).toBeCloseTo(1);
    expect(() => constructPrototypes(representation('D', 'kk'), { ...bank, kk: [] })).toThrow('Invalid language');
  });
});

describe('fixed execution', () => {
  it('matches original E5 predictions and thresholds with the exact English vectors supplied explicitly', async () => {
    const candidates = enumerateCandidates(development().fixtures[3]!.input).candidates;
    const prototypes = descriptionBatch('en').map((_, i) => unit(i));
    const texts = descriptionBatch('en').map(formatE5Text);
    const embed = vi.fn(async (batch: readonly string[]) => batch.map(text => {
      const slot = texts.indexOf(text);
      return slot >= 0 ? prototypes[slot]! : unit(text === formatE5Text('milk') ? 0 : 40);
    }));
    const signal = new AbortController().signal;
    const baseline = await createE5Adapter(embed).predict(candidates, signal);
    const experimental = await createE5Adapter(embed, 'initial', undefined, prototypes).predict(candidates, signal);
    expect(experimental).toEqual(baseline);
    expect(embed.mock.calls.filter(([batch]) => batch.length === 9)).toHaveLength(1);
    expect(e5Policies.initial).toEqual({ minimum: 0.82, margin: 0.025 });
    expect(selectE5([0.819, 0.70], [0.70], 'initial')).toBeUndefined();
    expect(selectE5([0.85, 0.78], [0.83], 'initial')).toBeUndefined();
    expect(selectE5([0.85, 0.78], [0.80], 'initial')).toBe(0);
    expect(await createE5Adapter(embed, 'initial', undefined, []).predict(candidates, signal)).toMatchObject({ status: 'failed' });
  });

  it('never re-embeds an alternative raw batch and rejects changed order or missing batches', async () => {
    const bank = createRawBatchBank();
    const compute = vi.fn(async () => [unit(0), unit(1)]);
    await bank.resolve('record:0', 'record', ['milk', 'soy'], compute);
    expect(await bank.resolve('record:0', 'reuse', ['milk', 'soy'], compute)).toEqual([unit(0), unit(1)]);
    expect(compute).toHaveBeenCalledTimes(1);
    await expect(bank.resolve('record:0', 'reuse', ['soy', 'milk'], compute)).rejects.toThrow('manifest differs');
    await expect(bank.resolve('record:1', 'reuse', ['milk', 'soy'], compute)).rejects.toThrow('manifest differs');
    await bank.resolve('record:0', 'repeat', ['milk', 'soy'], compute);
    expect(bank.summary()).toEqual({ recorded: 1, reused: 1, repeats: 1, mismatches: ['record:0', 'record:1'] });
  });

  it('does not count failed inputs as negative semantic predictions or block reference controls', async () => {
    const fixture = development().fixtures[3]!;
    const r = await compareHybrid([fixture], async () => { throw Error('synthetic outage'); });
    const raw = scoreAvailable([fixture], [r.results[0]!.arms.C]);
    const ref = scoreAvailable([fixture], [r.results[0]!.arms.B]);
    expect(raw).toMatchObject({ assessedFixtures: 0, unavailableFixtures: 1, unavailableCells: 1,
      typed: { tp: 0, fp: 0, fn: 0, f1: null }, outcomesAll: { failed: 1 } });
    expect(ref).toMatchObject({ assessedFixtures: 1, typed: { tp: 1 } });
  });

  it('counts one recovered cell for duplicate valid anchors and keeps development exposure explicit', () => {
    const data = development();
    const fixture: Fixture = data.fixtures[2]!;
    const finding = fixture.expected[0]!;
    const row = (findings: Finding[]): CaseResult => ({ id: fixture.id, findings, candidates: [], inference: null,
      diagnostics: [], proposals: [], rejectedPredictions: 0, outcome: { status: 'ok' } });
    expect(scoreAvailable([fixture], [row([finding, finding])])).toMatchObject({
      typed: { tp: 1, fn: 0, fp: 0 }, spans: { emitted: 2, emittedValid: 2, expectedExactMatches: 1 },
    });
    expect(comparePair([fixture], [row([])], [row([finding, finding])]).totals.recoveredTp).toBe(1);
    expect(finding.mention).toEqual({ field: 'ingredientsTextOriginal', start: 4, end: 7, quote: 'сүт' });
    expect(data.data.records.every(r => r.exposureStatus === 'development_exposed')).toBe(true);
    expect(() => parseDevelopmentDataset({ ...data.data, classification: 'independent_holdout' })).toThrow();
  });
});
