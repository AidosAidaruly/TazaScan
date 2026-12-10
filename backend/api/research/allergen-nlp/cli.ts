import { availableParallelism, cpus, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { lexicalAdapter, stubAdapter } from './adapters';
import { runBenchmark } from './benchmark';
import { fixtures } from './fixtures';
import { createE5Adapter, e5Artifact, e5Policies } from './e5';
import type { E5Policy } from './e5';
import { startE5Process } from './e5-process';

async function main() {
  const { values } = parseArgs({
    options: {
      adapter: { type: 'string', default: 'lexical' },
      profile: { type: 'boolean' },
      summary: { type: 'boolean' },
      'timeout-ms': { type: 'string' },
      'e5-policy': { type: 'string' },
      'artifact-dir': { type: 'string' },
      'runtime-dir': { type: 'string' },
    },
  });
  const { adapter: id, profile = false, summary } = values;
  if (id !== 'lexical' && id !== 'stub' && id !== 'e5-small') throw new Error('Available adapters: lexical, stub, e5-small.');
  const options = { profile, timeoutMs: Number(values['timeout-ms'] ?? (id === 'e5-small' ? '15000' : '5000')) };
  const print = ({ results, ...report }: Awaited<ReturnType<typeof runBenchmark>>, extra = {}) => {
    console.log(JSON.stringify({ ...report, ...extra, ...(summary ? {} : { results }) }, null, 2));
  };
  if (id !== 'e5-small') {
    if (values['artifact-dir'] || values['runtime-dir'] || values['e5-policy']) throw new Error('E5 options require --adapter e5-small');
    const started = performance.now();
    const report = await runBenchmark(fixtures, id === 'lexical' ? lexicalAdapter : stubAdapter, options);
    print(report, profile ? { totalBenchmarkMs: performance.now() - started } : {});
    return;
  }
  const artifactDir = values['artifact-dir'];
  const runtimeDir = values['runtime-dir'];
  const policy = values['e5-policy'] ?? 'initial';
  if (!artifactDir || !runtimeDir || !Object.hasOwn(e5Policies, policy)) {
    throw new Error('E5 requires --artifact-dir, --runtime-dir and a known --e5-policy');
  }
  const started = performance.now();
  const runtime = startE5Process(artifactDir, runtimeDir);
  try {
    const init = await runtime.initialize(AbortSignal.timeout(60_000));
    const initialized = performance.now();
    const adapter = createE5Adapter(runtime.embed, policy as E5Policy);
    await adapter.prepare(AbortSignal.timeout(15_000));
    const benchmarkStarted = performance.now();
    const report = await runBenchmark(fixtures, adapter, options);
    const elapsed = performance.now();
    print(report, {
      artifact: e5Artifact,
      processFailure: runtime.failure,
      ...(profile ? {
        totalBenchmarkMs: elapsed - benchmarkStarted,
        hardware: { cpu: cpus()[0]?.model, logicalParallelism: availableParallelism(), memoryBytes: totalmem(), osRelease: release() },
        modelProfile: {
          ...init, initWallMs: initialized - started, categoryEmbeddingWallMs: benchmarkStarted - initialized,
          totalWithInitializationMs: elapsed - started, childPeakRssKiB: runtime.peakRssKiB,
          categoryBatch: runtime.batches[0], candidateBatches: runtime.batches.slice(1),
          enumeratedCandidates: report.results.reduce((sum, result) => sum + result.candidates.length, 0),
        },
      } : {}),
    });
    if (runtime.failure) process.exitCode = 1;
  } finally {
    runtime.close();
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Benchmark failed');
  process.exitCode = 1;
});
