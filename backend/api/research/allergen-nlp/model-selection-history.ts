import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { runBenchmark } from './benchmark';
import type { CaseResult } from './benchmark';
import type { Fixture, ModelAdapter } from './contracts';
import { e5Artifact } from './e5';

export async function loadHistory(path: string, fixtures: readonly Fixture[], adapter: ModelAdapter) {
  const bytes = await readFile(path);
  const saved = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, '')) as Awaited<ReturnType<typeof runBenchmark>> & {
    artifact?: typeof e5Artifact;
    processFailure?: unknown;
    totalBenchmarkMs?: number;
    modelProfile?: { childPeakRssKiB: number; totalWithInitializationMs: number };
  };
  const fixtureHash = createHash('sha256').update(JSON.stringify(fixtures)).digest('hex');
  if (saved.format !== 'allergen-nlp-benchmark-v1' || saved.classification !== 'synthetic-ai-assisted-engineering-only' ||
      saved.fixtureHash !== fixtureHash || !isDeepStrictEqual(saved.adapter, adapter.metadata) ||
      (adapter.metadata.id === 'e5-small' && (!isDeepStrictEqual(saved.artifact, e5Artifact) || saved.processFailure !== null))) {
    throw new Error(`Historical identity differs: ${path}`);
  }
  if (!Array.isArray(saved.results) || saved.results.length !== fixtures.length ||
      fixtures.some((fixture, index) => fixture.id !== saved.results[index]?.id)) {
    throw new Error(`Historical rows are missing or out of order: ${path}`);
  }
  const rows: CaseResult[] = saved.results.filter(row => row.outcome.status !== 'no_input' && row.candidates.length);
  let cursor = 0;
  const replay = await runBenchmark(fixtures, {
    metadata: adapter.metadata,
    predict(candidates) {
      const row = rows[cursor++];
      if (!row || !isDeepStrictEqual(candidates, row.candidates) || row.outcome.status === 'failed') {
        throw new Error('Historical candidates or outcome differ');
      }
      return Promise.resolve(row.outcome.status === 'abstained' && !row.proposals.length
        ? { status: 'abstained' } : { status: 'ok', predictions: row.proposals });
    },
  });
  const deterministic = (row: CaseResult) => ({ ...row, inference: null });
  if (cursor !== rows.length || replay.metrics.outcomes.failed ||
      !isDeepStrictEqual(replay.results.map(deterministic), saved.results.map(deterministic)) ||
      !isDeepStrictEqual(replay.metrics, saved.metrics) || !isDeepStrictEqual(replay.byLanguage, saved.byLanguage)) {
    throw new Error(`Historical replay differs: ${path}`);
  }
  return {
    rows: saved.results,
    provenance: {
      sha256: createHash('sha256').update(bytes).digest('hex'), adapter: saved.adapter, runtime: saved.runtime,
      configuration: saved.configuration, performance: saved.performance, artifact: saved.artifact,
      totalBenchmarkMs: saved.totalBenchmarkMs, modelProfile: saved.modelProfile,
    },
  };
}
