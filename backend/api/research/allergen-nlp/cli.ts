import { availableParallelism, cpus, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { lexicalAdapter, stubAdapter } from './adapters';
import { runBenchmark } from './benchmark';
import { fixtures } from './fixtures';
import { createE5Adapter, e5Artifact, e5Policies } from './e5';
import type { E5Policy } from './e5';
import { startE5Process } from './e5-process';
import { createNliAdapter, nliArtifact, nliConfigurations } from './mdeberta';
import { startNliProcess } from './mdeberta-process';

const hardware = () => ({
  cpu: cpus()[0]?.model, logicalParallelism: availableParallelism(), memoryBytes: totalmem(), osRelease: release(),
});

async function main() {
  const { values } = parseArgs({
    options: {
      adapter: { type: 'string', default: 'lexical' },
      profile: { type: 'boolean' },
      summary: { type: 'boolean' },
      'timeout-ms': { type: 'string' },
      'e5-policy': { type: 'string' },
      'nli-configuration': { type: 'string' },
      'artifact-dir': { type: 'string' },
      'runtime-dir': { type: 'string' },
    },
  });
  const { adapter: id, profile = false, summary } = values;
  if (id !== 'lexical' && id !== 'stub' && id !== 'e5-small' && id !== 'mdeberta-nli') {
    throw new Error('Available adapters: lexical, stub, e5-small, mdeberta-nli.');
  }
  const DEFAULT_TIMEOUT = { lexical: 5_000, stub: 5_000, 'e5-small': 15_000, 'mdeberta-nli': 30_000 };
  const options = { profile, timeoutMs: Number(values['timeout-ms'] ?? DEFAULT_TIMEOUT[id]) };
  const print = ({ results, ...report }: Awaited<ReturnType<typeof runBenchmark>>, extra = {}) => {
    console.log(JSON.stringify({ ...report, ...extra, ...(summary ? {} : { results }) }, null, 2));
  };
  const artifactDir = values['artifact-dir'];
  const runtimeDir = values['runtime-dir'];
  if (id !== 'e5-small' && values['e5-policy'] !== undefined) throw new Error('--e5-policy requires --adapter e5-small');
  if (id !== 'mdeberta-nli' && values['nli-configuration'] !== undefined) throw new Error('--nli-configuration requires --adapter mdeberta-nli');
  if (id === 'lexical' || id === 'stub') {
    if (artifactDir || runtimeDir) throw new Error('Artifact and runtime directories are for local model adapters');
    const started = performance.now();
    const report = await runBenchmark(fixtures, id === 'lexical' ? lexicalAdapter : stubAdapter, options);
    print(report, profile ? { totalBenchmarkMs: performance.now() - started } : {});
    return;
  }
  if (!artifactDir || !runtimeDir) throw new Error('Model adapters require --artifact-dir and --runtime-dir');
  if (id === 'mdeberta-nli') {
    const selected = values['nli-configuration'] ?? 'category-only';
    const configuration = nliConfigurations.find(value => value === selected);
    if (!configuration) throw new Error('Unknown --nli-configuration');
    const started = performance.now();
    const runtime = startNliProcess(artifactDir, runtimeDir);
    try {
      const init = await runtime.initialize(AbortSignal.timeout(90_000));
      const benchmarkStarted = performance.now();
      const report = await runBenchmark(fixtures, createNliAdapter(runtime.classify, configuration), options);
      const elapsed = performance.now();
      print(report, {
        artifact: nliArtifact,
        processFailure: runtime.failure,
        ...(profile ? {
          totalBenchmarkMs: elapsed - benchmarkStarted,
          hardware: hardware(),
          modelProfile: {
            ...init, initWallMs: benchmarkStarted - started, totalWithInitializationMs: elapsed - started,
            childPeakRssKiB: runtime.peakRssKiB, candidateBatches: runtime.batches,
            enumeratedCandidates: report.results.reduce((sum, result) => sum + result.candidates.length, 0),
          },
        } : {}),
      });
      if (runtime.failure) process.exitCode = 1;
    } finally {
      runtime.close();
    }
    return;
  }
  const policy = values['e5-policy'] ?? 'initial';
  if (!Object.hasOwn(e5Policies, policy)) throw new Error('Unknown --e5-policy');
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
        hardware: hardware(),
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
