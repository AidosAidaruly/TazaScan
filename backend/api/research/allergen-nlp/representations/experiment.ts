import { isDeepStrictEqual } from 'node:util';
import type { Fixture, Candidate } from '../contracts';
import { createE5Adapter, formatE5Text } from '../e5';
import type { E5RankingObservation, Embedding, Embed } from '../e5';
import { startE5Process } from '../e5-process';
import type { E5Batch } from '../e5-process';
import { createExperimentalNlpEngine } from '../engine/engine';
import type { SemanticRuntime } from '../engine/contracts';
import { compareHybrid } from '../hybrid/comparative';
import { constructPrototypes, descriptionBatch, hash, representation, selectLanguage } from './config';
import type { Arm } from './config';

type Phase = 'prototype' | 'raw' | 'context';
type Mode = 'record' | 'reuse' | 'repeat';
type Vectors = readonly Embedding[];
const embeddingHash = (vectors: Vectors) => hash(vectors.map(vector => Array.from(vector)));
type Comparison = Awaited<ReturnType<typeof compareHybrid>>;

export function comparableDecisions(comparison: Comparison) {
  return comparison.results.map(row => ({ id: row.id, raw: row.raw && {
    status: row.raw.status, reason: 'reason' in row.raw ? row.raw.reason : null, proposals: row.raw.proposals,
  }, arms: Object.values(row.arms).map(value => ({ outcome: value.outcome, findings: value.findings })), decisions: row.decisions }));
}

export function createRawBatchBank() {
  const batches = new Map<string, { orderedTextHash: string; vectors: Vectors; vectorsHash: string }>();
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
      const vectors = await run();
      const vectorsHash = embeddingHash(vectors);
      if (mode === 'record') batches.set(key, { orderedTextHash, vectors, vectorsHash });
      else {
        repeats++;
        if (previous!.vectorsHash !== vectorsHash) mismatches.add(key);
      }
      return vectors;
    },
    summary: () => ({ recorded: batches.size, reused, repeats, mismatches: [...mismatches] }),
  };
}

export async function runRepresentations(fixtures: readonly Fixture[], artifactDir: string, runtimeDir: string) {
  const bank = createRawBatchBank();
  const manifests: { arm: Arm; mode: Mode; phase: Phase; key: string; texts: readonly string[]; batch: E5Batch }[] = [];
  const englishTexts = descriptionBatch('en').map(formatE5Text);
  let embeddingKey = 'en-original';
  let phase: Phase = 'prototype';
  let mode: Mode = 'record';
  let arm: Arm = 'A';
  let record: { id: string; language: ReturnType<typeof selectLanguage>; config: ReturnType<typeof representation>;
    submitted: readonly Candidate[]; ranks: E5RankingObservation[]; rawBatchCount: number } | undefined;
  type Trace = NonNullable<typeof record>;
  let traces: Trace[] = [];
  const rawRequests = new Map<string, { hash: string; batches: number }>();
  const requestMismatches = new Set<string>();
  let worker: ReturnType<typeof startE5Process> | undefined;
  let englishVectors: Vectors | undefined;
  let encoding = 0;
  const adapters = new Map<string, ReturnType<typeof createE5Adapter>>();
  const observe = (rank: E5RankingObservation) => { if (phase === 'raw' && record) record.ranks.push(rank); };

  async function embed(texts: readonly string[], signal: AbortSignal) {
    if (!worker) throw new Error('Missing initialized E5 worker');
    return worker.embed(texts, signal);
  }
  const embedByPhase: Embed = async (texts, signal) => {
    if (phase === 'raw' && record) {
      embeddingKey = `${record.id}:${encoding++}`;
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
      const original = rawRequests.get(record.id);
      if (mode === 'record' ? !!original : original?.hash !== requestHash) {
        requestMismatches.add(record.id);
        return { status: 'failed', reason: 'invalid_response' };
      }
      encoding = 0;
      const adapter = adapters.get(record.config.id) ?? baseline;
      const response = await adapter.predict(candidates, signal);
      record.rawBatchCount = encoding;
      if (mode === 'record') rawRequests.set(record.id, { hash: requestHash, batches: encoding });
      else if (encoding !== original!.batches) {
        requestMismatches.add(record.id);
        return { status: 'failed', reason: 'invalid_response' };
      }
      return response;
    },
    failure: () => worker?.failureKind === 'crash' ? 'worker_crash' :
      worker?.failureKind === 'invalid_response' ? 'invalid_model_response' :
        worker?.failureKind === 'worker_error' ? 'inference_error' : null,
    peakRssKiB: () => worker?.peakRssKiB ?? null,
    async close() { worker?.close(); await worker?.exited; },
  };
  const engine = createExperimentalNlpEngine(runtime);
  async function compare(selected: Arm, runMode: Mode) {
    arm = selected;
    mode = runMode;
    traces = [];
    let index = 0;
    const comparison = await compareHybrid(fixtures, async request => {
      const fixture = fixtures[index++]!;
      const language = selectLanguage(request.input);
      record = { id: fixture.id, language, config: representation(arm, language), submitted: [], ranks: [], rawBatchCount: 0 };
      traces.push(record);
      phase = 'raw';
      return engine.analyzeIngredients(request);
    }, async (...args) => {
      // Context scoring is an optional, frozen English diagnostic. It does not decide fusion eligibility.
      phase = 'context';
      return engine.rankContexts(...args);
    });
    return { comparison, traces };
  }

  const results: Partial<Record<Arm, Awaited<ReturnType<typeof compare>>>> = {};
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
        for (const id of ['B', 'C', 'D', 'E'] as const) {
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
    };
  } finally {
    await engine.shutdown();
  }
}
