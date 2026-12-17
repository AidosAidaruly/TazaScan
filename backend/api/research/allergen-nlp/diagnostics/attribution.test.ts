import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enumerateCandidates } from '../candidates';
import { categories } from '../contracts';
import type { Fixture } from '../contracts';
import { createE5Adapter, e5Artifact, e5Descriptions } from '../e5';
import type { E5RankingObservation } from '../e5';
import { createExperimentalNlpEngine } from '../engine/engine';
import type { SemanticRuntime } from '../engine/contracts';
import { compareHybrid } from '../hybrid/comparative';
import { describeFixture, newTrace, rankingDetails, summarizeLanguage } from './attribution';
import { parseDevelopmentDataset } from './development-input';

const smoke = () => JSON.parse(readFileSync('research/allergen-nlp/diagnostics/development-smoke.json', 'utf8')) as unknown;

describe('ranking trace', () => {
  it('reports an independent floor, category margin, and confounder rejection', () => {
    const base = { candidateId: 'sample', confounderScores: [0.75], selectedIndex: undefined };
    const details = rankingDetails({ ...base, categoryScores: [0.819, 0.80, 0.7, 0.6, 0.5] });
    expect(details).toMatchObject({ winner: { category: 'milk', score: 0.819 }, runnerUp: { category: 'soy', score: 0.80 },
      rejectionReasons: ['below_threshold', 'category_margin'], confounderPassed: true, selectedCategory: null });
    expect(rankingDetails({ ...base, categoryScores: [0.85, 0.78, 0.7, 0.6, 0.5], confounderScores: [0.83] }))
      .toMatchObject({ thresholdPassed: true, categoryMarginPassed: true, rejectionReasons: ['confounder_rejection'] });
  });

  it('preserves a real adapter selection with diagnostics enabled, disabled, and throwing', async () => {
    const input = parseDevelopmentDataset(smoke()).fixtures[3]!.input;
    const candidates = enumerateCandidates(input).candidates;
    const prototypes: readonly string[] = [...categories.map(c => e5Descriptions.categories[c]), ...e5Descriptions.confounders];
    let count = 0;
    const embed = async (texts: readonly string[]) => {
      count++;
      return texts.map(text => {
        const vector = new Float64Array(e5Artifact.dimensions);
        const prototype = prototypes.indexOf(text.slice(7));
        vector[text === 'query: milk' ? 0 : prototype < 0 ? 32 : prototype] = 1;
        return vector;
      });
    };
    const events: E5RankingObservation[] = [];
    const signal = new AbortController().signal;
    const plain = await createE5Adapter(embed).predict(candidates, signal);
    expect(plain).toMatchObject({ status: 'ok', predictions: expect.arrayContaining([expect.objectContaining({ category: 'milk', selected: true })]) });
    const observed = await createE5Adapter(embed, 'initial', event => { events.push(event); throw Error('observer failure'); })
      .predict(candidates, signal);
    expect(observed).toEqual(plain);
    expect(count).toBe(4);
    expect(events).toHaveLength(candidates.length);
  });
});

async function observedRow(fixture: Fixture, fail = false) {
  const trace = newTrace();
  const runtime: SemanticRuntime = {
    initialize: async () => {}, failure: () => null, peakRssKiB: () => null, close: () => {},
    async predict(candidates) {
      trace.raw.submitted.push(...candidates.map(candidate => candidate.id));
      if (fail) return { status: 'failed', reason: 'inference' };
      return { status: 'abstained' };
    },
  };
  const model = createExperimentalNlpEngine(runtime, undefined, event => trace.eligibility.push(event));
  await model.initialize();
  try {
    const result = await compareHybrid([fixture], model.analyzeIngredients);
    return describeFixture(fixture, result.results[0]!, trace);
  } finally {
    await model.shutdown();
  }
}

describe('candidate and cell observations', () => {
  it('records exact UTF-16 evidence and represents missing rank and token information as null', async () => {
    const fixture = parseDevelopmentDataset(smoke()).fixtures[2]!;
    const result = await observedRow(fixture);
    expect(result.candidates).toContainEqual(expect.objectContaining({
      span: { field: 'ingredientsTextOriginal', start: 4, end: 7, quote: 'сүт' }, validEvidence: true,
      submitted: true, rank: null, tokenization: null, inferred: false,
    }));
    expect(result.cells[0]).toMatchObject({ first: 'diagnostic_unavailable', exactAnchors: 1 });
    expect(summarizeLanguage([result])).toEqual(summarizeLanguage(structuredClone([result])));
    expect(summarizeLanguage([result]).winnerScore).toEqual({ n: 0, min: null, median: null, max: null });
  });

  it('tracks negated exclusions, retains warning evidence, and keeps failure distinct from abstention', async () => {
    const fixture = parseDevelopmentDataset(smoke()).fixtures[0]!;
    const result = await observedRow(fixture, true);
    expect(result.candidates).toContainEqual(expect.objectContaining({
      span: expect.objectContaining({ quote: 'milk' }), exclusion: 'negated_scope', submitted: false,
    }));
    expect(result.candidates).toContainEqual(expect.objectContaining({
      span: expect.objectContaining({ quote: 'egg' }), scope: expect.objectContaining({
        kind: 'precautionary', qualifier: expect.objectContaining({ quote: 'May contain' }),
      }), submitted: true, inferred: false,
    }));
    expect(result.sourceStatus).toBe('failed');
    expect(result.cells[0]).toMatchObject({ first: 'operational_failure' });
  });
});

describe('development intake', () => {
  it('keeps review status, source identity, and exposure separate from frozen fixture inputs', () => {
    const parsed = parseDevelopmentDataset(smoke());
    expect(parsed.data.classification).toBe('synthetic_smoke');
    expect(parsed.fixtures.map(f => f.language)).toEqual(['en', 'ru', 'kk', 'mixed']);
    expect(parsed.data.records.every(row => row.exposureStatus === 'development_exposed' &&
      row.reviewStatus === 'synthetic_unreviewed')).toBe(true);
    expect(() => parseDevelopmentDataset({ ...parsed.data, classification: 'holdout' })).toThrow();
    expect(() => parseDevelopmentDataset({ ...parsed.data, classification: 'human_reviewed_development' })).toThrow('classification');
  });

  it('rejects a damaged original offset', () => {
    const parsed = parseDevelopmentDataset(smoke());
    const mention = parsed.data.records[2]!.expected[0]!.mention;
    mention.start = 1;
    expect(() => parseDevelopmentDataset(parsed.data)).toThrow('invalid evidence');
  });
});
