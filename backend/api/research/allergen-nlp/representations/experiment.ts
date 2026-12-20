import { isDeepStrictEqual } from 'node:util';
import type { Fixture, Candidate } from '../contracts';
import { createE5Adapter, formatE5Text } from '../e5';
import type { E5RankingObservation, Embedding, Embed } from '../e5';
import { startE5Process } from '../e5-process';
import type { E5Batch } from '../e5-process';
import { createExperimentalNlpEngine } from '../engine/engine';
import type { SemanticRuntime } from '../engine/contracts';
import { compareHybrid } from '../hybrid/comparative';
import type { FusionObserver } from '../hybrid/comparative';
import { constructPrototypes, descriptionBatch, hash, representation, selectLanguage } from './config';
import type { Arm } from './config';
import { collectContexts, combineScores, contextIds, prototypeIds } from '../contexts/config';
import type { ContextId, ContextTrace } from '../contexts/config';
import { createHybridSnapshot } from '../hybrid/snapshot';

type Phase = 'prototype' | 'raw' | 'context';
type Mode = 'record' | 'reuse' | 'repeat';
type Vectors = readonly Embedding[];
export const embeddingHash = (vectors: Vectors) => hash(vectors.map(vector => Array.from(vector)));
type Comparison = Awaited<ReturnType<typeof compareHybrid>>;

export function comparableDecisions(comparison: Comparison) {
  return comparison.results.map(row => ({ id: row.id, raw: row.raw && {
    status: row.raw.status, reason: 'reason' in row.raw ? row.raw.reason : null, proposals: row.raw.proposals,
  }, arms: Object.values(row.arms).map(value => ({ outcome: value.outcome, findings: value.findings })), decisions: row.decisions }));
}

export function createRawBatchBank(shareIdenticalViews = false) {
  const batches = new Map<string, { orderedTextHash: string; vectors: Vectors; vectorsHash: string; sharedFrom: string | null }>();
  const byFixtureAndText = new Map<string, string>();
  let repeats = 0;
  let reused = 0;
  const mismatches = new Set<string>();
  return {
    async resolve(key: string, mode: Mode, texts: readonly string[], run: () => Promise<Vectors>) {
      const orderedTextHash = hash(texts);
      const previous = batches.get(key);
      if (mode === 'record' ? !!previous : previous?.orderedTextHash !== orderedTextHash) {
        mismatches.add(key);
        throw new Error('Raw embedding manifest differs from Arm A');
      }
      if (mode === 'reuse') {
        reused++;
        return previous!.vectors;
      }
      const signature = JSON.stringify([key.replace(/:(?:[ABC]:)?\d+$/u, ''), orderedTextHash]);
      const sharedFrom = mode === 'record' && shareIdenticalViews ? byFixtureAndText.get(signature) : undefined;
      const vectors = sharedFrom === undefined ? await run() : batches.get(sharedFrom)!.vectors;
      const vectorsHash = embeddingHash(vectors);
      if (mode === 'record') {
        batches.set(key, { orderedTextHash, vectors, vectorsHash, sharedFrom: sharedFrom ?? null });
        if (shareIdenticalViews && sharedFrom === undefined) byFixtureAndText.set(signature, key);
      }
      else {
        repeats++;
        if (previous!.vectorsHash !== vectorsHash) mismatches.add(key);
      }
      return vectors;
    },
    summary: () => ({ recorded: batches.size, reused, repeats, mismatches: [...mismatches] }),
    identities: () => Object.fromEntries([...batches].map(([key, { orderedTextHash, vectorsHash, sharedFrom }]) =>
      [key, { orderedTextHash, vectorsHash, sharedFrom }])),
  };
}

export async function runRepresentations(fixtures: readonly Fixture[], artifactDir: string, runtimeDir: string,
  { contextStudy = false, observeFusion }: { contextStudy?: boolean;
    observeFusion?: (context: ContextId, profile: Arm, fixture: Parameters<FusionObserver>[0],
      result: Parameters<FusionObserver>[1]) => void } = {}) {
  const bank = createRawBatchBank(contextStudy);
  const manifests: { arm: Arm; mode: Mode; phase: Phase; key: string; texts: readonly string[]; batch: E5Batch; vectorHash?: string }[] = [];
  const englishTexts = descriptionBatch('en').map(formatE5Text);
  let embeddingKey = 'en-original';
  let phase: Phase = 'prototype';
  let mode: Mode = 'record';
  let arm: Arm = 'A';
  let view: ContextId = 'A';
  let embeddingView: Exclude<ContextId, 'D'> = 'A';
  let observedRanks: E5RankingObservation[] | undefined;
  let describeContext: ReturnType<typeof collectContexts> | undefined;
  let record: { id: string; language: ReturnType<typeof selectLanguage>; config: ReturnType<typeof representation>;
    submitted: readonly Candidate[]; ranks: E5RankingObservation[]; rawBatchCount: number;
    contexts?: ContextTrace[]; componentRanks?: { anchor: E5RankingObservation[]; leaf: E5RankingObservation[] } } | undefined;
  type Trace = NonNullable<typeof record>;
  let traces: Trace[] = [];
  const rawRequests = new Map<string, { hash: string; batches: number }>();
  const requestMismatches = new Set<string>();
  let worker: ReturnType<typeof startE5Process> | undefined;
  let englishVectors: Vectors | undefined;
  let encoding = 0;
  const adapters = new Map<string, ReturnType<typeof createE5Adapter>>();
  const observe = (rank: E5RankingObservation) => {
    if (phase === 'raw' && record) (observedRanks ?? record.ranks).push(rank);
  };

  async function embed(texts: readonly string[], signal: AbortSignal) {
    if (!worker) throw new Error('Missing initialized E5 worker');
    const vectors = await worker.embed(texts, signal);
    if (contextStudy) manifests.at(-1)!.vectorHash = embeddingHash(vectors);
    return vectors;
  }
  const embedByPhase: Embed = async (texts, signal) => {
    if (phase === 'raw' && record) {
      embeddingKey = contextStudy ? `${record.id}:${embeddingView}:${encoding++}` : `${record.id}:${encoding++}`;
      return bank.resolve(embeddingKey, mode, texts, () => embed(texts, signal));
    }
    if (phase === 'context') embeddingKey = record?.id ?? 'unassigned';
    const vectors = await embed(texts, signal);
    if (phase === 'prototype' && embeddingKey === 'en-original') {
      if (!isDeepStrictEqual(texts, englishTexts)) throw Error('Baseline prototype initialization differs');
      englishVectors = vectors;
    }
    return vectors;
  };
  const baseline = createE5Adapter(embedByPhase, 'initial', observe);
  const runtime: SemanticRuntime = {
    async initialize(signal) {
      worker = startE5Process(artifactDir, runtimeDir, { recordBatches: false, stderr: 'ignore',
        observeBatch: (texts, batch) => manifests.push({ arm, mode, phase, key: embeddingKey, texts: [...texts], batch }) });
      await worker.initialize(signal);
      await baseline.prepare(signal);
    },
    async predict(candidates, signal) {
      if (phase !== 'raw') return baseline.predict(candidates, signal);
      if (!record) return { status: 'failed', reason: 'invalid_response' };
      record.submitted = candidates;
      const requestHash = hash(candidates);
      const anchorRequest = rawRequests.get(contextStudy ? `${record.id}:A` : record.id);
      if (!(view === 'A' && mode === 'record') && anchorRequest?.hash !== requestHash) {
        requestMismatches.add(record.id);
        return { status: 'failed', reason: 'invalid_response' };
      }
      const adapter = adapters.get(record.config.id) ?? baseline;
      if (contextStudy && describeContext) record.contexts = candidates.map(describeContext);
      const active = record;
      async function predict(inputView: typeof embeddingView) {
        embeddingView = inputView;
        encoding = 0;
        const key = contextStudy ? `${active.id}:${inputView}` : active.id;
        const original = rawRequests.get(key);
        const inferenceCandidates = inputView === 'A' ? candidates : candidates.map((candidate, index) => ({
          ...candidate, normalizedText: active.contexts?.[index]?.[inputView === 'B' ? 'leaf' : 'combined'] ?? candidate.normalizedText,
        }));
        const response = await adapter.predict(inferenceCandidates, signal);
        active.rawBatchCount += encoding;
        if (response.status === 'failed') return response;
        if (mode === 'record' && !original) rawRequests.set(key, { hash: requestHash, batches: encoding });
        else if (!original || encoding !== original.batches) {
          requestMismatches.add(key);
          return { status: 'failed', reason: 'invalid_response' } as const;
        }
        return response;
      }
      if (view !== 'D') return predict(view);
      const anchor: E5RankingObservation[] = [];
      const leaf: E5RankingObservation[] = [];
      try {
        observedRanks = anchor;
        const a = await predict('A');
        if (a.status !== 'ok') return a;
        observedRanks = leaf;
        const b = await predict('B');
        if (b.status !== 'ok') return b;
        active.componentRanks = { anchor, leaf };
        const merged = combineScores(candidates, anchor, leaf);
        active.ranks = merged.ranks;
        return merged.response;
      } finally {
        observedRanks = undefined;
      }
    },
    failure: () => worker?.failureKind === 'crash' ? 'worker_crash' :
      worker?.failureKind === 'invalid_response' ? 'invalid_model_response' :
        worker?.failureKind === 'worker_error' ? 'inference_error' : null,
    peakRssKiB: () => worker?.peakRssKiB ?? null,
    async close() { worker?.close(); await worker?.exited; },
  };
  const engine = createExperimentalNlpEngine(runtime);
  async function compare(selected: Arm, runMode: Mode, inputView: ContextId = 'A') {
    arm = selected;
    mode = runMode;
    view = inputView;
    traces = [];
    let index = 0;
    const comparison = await compareHybrid(fixtures, async request => {
      const fixture = fixtures[index++]!;
      const language = selectLanguage(request.input);
      if (contextStudy) {
        const result = createHybridSnapshot(request.input, fixture.quality);
        describeContext = result.status === 'valid' ? collectContexts(result.snapshot) : undefined;
      }
      record = { id: fixture.id, language, config: representation(arm, language), submitted: [], ranks: [], rawBatchCount: 0 };
      traces.push(record);
      phase = 'raw';
      return engine.analyzeIngredients(request);
    }, async (...args) => {
      // Context scoring is an optional, frozen English diagnostic. It does not decide fusion eligibility.
      phase = 'context';
      return engine.rankContexts(...args);
    }, observeFusion && runMode !== 'repeat' ? (fixture, result) => observeFusion(inputView, selected, fixture, result) : undefined);
    return { comparison, traces };
  }

  const results: Partial<Record<Arm, Awaited<ReturnType<typeof compare>>>> = {};
  const contextual: Partial<Record<Exclude<ContextId, 'A'>, typeof results>> = {};
  const contextRepeats: Partial<Record<ContextId, string[]>> = {};
  const prototypeHashes: Record<string, string> = {};
  let repeatChangedFixtures: string[] | null = null;
  let alternateFailure: string | null = null;
  try {
    const initialization = await engine.initialize();
    const original = await compare('A', 'record');
    results.A = original;
    if (englishVectors && engine.readiness().state === 'ready') {
      phase = 'prototype';
      const originalEn = englishVectors;
      const embedLanguage = (language: 'en' | 'ru' | 'kk', key: string) => {
        embeddingKey = key;
        return embed(descriptionBatch(language).map(formatE5Text), AbortSignal.timeout(15_000));
      };
      try {
        const vectors = { en: originalEn, ru: await embedLanguage('ru', 'ru'), kk: await embedLanguage('kk', 'kk') };
        for (const [language, group] of Object.entries(vectors)) prototypeHashes[language] = embeddingHash(group);
        for (const id of contextStudy ? ['B', 'C', 'D'] as const : ['B', 'C', 'D', 'E'] as const) {
          for (const language of ['en', 'ru', 'kk'] as const) {
            const config = representation(id, language);
            if (adapters.has(config.id) || (id !== 'E' && language === 'en')) continue;
            adapters.set(config.id, createE5Adapter(embedByPhase, 'initial', observe, constructPrototypes(config, vectors)));
          }
          results[id] = await compare(id, 'reuse');
        }
        const repeated = await compare('A', 'repeat');
        const expected = comparableDecisions(original.comparison);
        repeatChangedFixtures = comparableDecisions(repeated.comparison).filter((row, i) => !isDeepStrictEqual(row, expected[i])).map(row => row.id);
        if (contextStudy) {
          contextRepeats.A = repeatChangedFixtures;
          for (const inputView of contextIds) {
            if (inputView === 'A') continue;
            const arms: typeof results = {};
            for (const id of prototypeIds) {
              arms[id] = await compare(id, id === 'A' && inputView !== 'D' ? 'record' : 'reuse', inputView);
            }
            contextual[inputView] = arms;
            if (inputView === 'D') continue; // D uses the already repeated A and B batches.
            const control = comparableDecisions(arms.A!.comparison);
            const repetition = await compare('A', 'repeat', inputView);
            contextRepeats[inputView] = comparableDecisions(repetition.comparison)
              .filter((row, index) => !isDeepStrictEqual(row, control[index])).map(row => row.id);
          }
        }
        phase = 'prototype';
        for (const language of ['en', 'ru', 'kk'] as const) {
          prototypeHashes[`${language}-repeat`] = embeddingHash(await embedLanguage(language, `${language}-repeat`));
        }
      } catch {
        alternateFailure = 'alternate_or_repeated_inference_failed';
      }
    } else {
      alternateFailure = 'baseline_inference_unavailable';
    }
    return {
      results, initialization, readinessAfterRun: engine.readiness(), alternateFailure,
      manifests, prototypeHashes, repeatChangedFixtures,
      rawBatchParity: bank.summary(), requestMismatches: [...requestMismatches],
      rawRequests: Object.fromEntries(rawRequests),
      ...(contextStudy ? { contextual, contextRepeats, inputBatches: bank.identities() } : {}),
    };
  } finally {
    await engine.shutdown();
  }
}
