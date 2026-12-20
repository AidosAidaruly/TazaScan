import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ruleBasedMethodologyVersion } from '../../../src/allergens/rule-based-detector';
import { lexicalAdapter } from '../adapters';
import { createE5Adapter, e5Artifact, e5Policies } from '../e5';
import { modelIdentity } from '../engine/contracts';
import { createLocalE5Runtime } from '../engine/e5-runtime';
import { createExperimentalNlpEngine } from '../engine/engine';
import { parseDevelopmentDataset } from '../diagnostics/development-input';
import { fixtures } from '../fixtures';
import { loadHistory } from '../model-selection-history';
import { compareHybrid } from './comparative';
import { fusionPolicyVersion, projectionVersion, referenceVersion } from './fusion-contracts';

async function readDevelopmentShard(path: string) {
  try { return parseDevelopmentDataset(JSON.parse(await readFile(path, 'utf8'))); }
  catch { throw new Error('The supplied development shard could not be read or failed parser validation.'); }
}

async function main() {
  const { values } = parseArgs({ options: {
    'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' }, 'history-dir': { type: 'string' },
    'development-input': { type: 'string' },
  } });
  const fixtureHash = createHash('sha256').update(JSON.stringify(fixtures)).digest('hex');
  assert.equal(fixtures.length, 45);
  assert.equal(fixtures.reduce((n, f) => n + f.assessable.length, 0), 506);
  assert.equal(fixtureHash, 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57');
  const path = values['development-input'];
  const development = path ? await readDevelopmentShard(path) : null;
  const historyDir = values['history-dir'];
  const historical = historyDir ? await Promise.all([
    loadHistory(join(historyDir, 'lexical.json'), fixtures, lexicalAdapter),
    ...Object.keys(e5Policies).map(policy => loadHistory(join(historyDir, `e5-${policy}.json`), fixtures,
      createE5Adapter(async () => { throw new Error('Replay must not invoke the model'); }, policy as keyof typeof e5Policies))),
  ]) : [];
  const artifactDir = values['artifact-dir'];
  const runtimeDir = values['runtime-dir'];
  if (!!artifactDir !== !!runtimeDir) throw new Error('Supply both existing runtime and artifact paths, or omit both');
  const runtime = artifactDir && runtimeDir ? createLocalE5Runtime({ artifactDir, runtimeDir }) : null;
  const model = runtime ? createExperimentalNlpEngine(runtime) : null;
  try {
    const initialization = await model?.initialize() ?? null;
    const started = performance.now();
    const report = await compareHybrid(development?.fixtures ?? fixtures, model?.analyzeIngredients ?? (async () => {
      throw new Error('No native runtime configured');
    }), model?.rankContexts);
    const elapsedMs = performance.now() - started;
    const profile = model?.readiness() ?? null;
    const phases = ['ruleMs', 'referenceMs', 'candidateMs', 'rawInferenceMs', 'contextMs', 'hybridMs', 'fusionOverheadMs', 'totalMs'] as const;
    const warm = report.results.slice(1);
    const nativeArtifactsUnchanged = initialization?.state === 'ready' && artifactDir ? (await Promise.all(
      Object.entries(e5Artifact.files).map(async ([file, expected]) =>
        createHash('sha256').update(await readFile(join(artifactDir, file))).digest('hex') === expected.sha256))).every(Boolean) : null;
    console.log(JSON.stringify({ ...report,
      ...(development ? { classification: development.data.classification, datasetId: development.data.datasetId,
        inputHash: createHash('sha256').update(JSON.stringify(development.data)).digest('hex') } : {}),
      runMode: initialization?.state === 'ready' ? 'fresh-pinned-native' : 'native-unavailable',
      identities: { ruleBasedMethodologyVersion, fusionPolicyVersion, projectionVersion, referenceVersion, modelIdentity, e5Artifact },
      historicalReplay: historical.map(row => ({ rows: row.rows.length, ...row.provenance })),
      runtime: { initialization, readinessAfterRun: profile, nativeArtifactsUnchanged, elapsedMs,
        serialFixturesPerSecond: report.results.length * 1000 / elapsedMs, node: process.version,
        platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model, logicalCpus: cpus().length,
        parentPeakRssKiB: process.resourceUsage().maxRSS, embeddings: runtime?.embeddingCalls(),
        warmMs: Object.fromEntries(phases.map(phase => {
          const samples = warm.flatMap(row => row.timings[phase] === null ? [] : [row.timings[phase]]).sort((a, b) => a - b);
          return [phase, { count: samples.length, p50: samples[Math.ceil(samples.length * 0.50) - 1] ?? null,
            p95: samples[Math.ceil(samples.length * 0.95) - 1] ?? null }];
        })),
      },
    }, null, 2));
  } finally {
    await model?.shutdown();
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
