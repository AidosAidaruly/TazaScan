import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { lexicalAdapter } from '../adapters';
import type { Fixture } from '../contracts';
import { createE5Adapter, e5Artifact, e5Descriptions, e5Policies } from '../e5';
import { modelIdentity } from '../engine/contracts';
import { createLocalE5Runtime } from '../engine/e5-runtime';
import { createExperimentalNlpEngine } from '../engine/engine';
import { fixtures } from '../fixtures';
import { arms, compareHybrid } from '../hybrid/comparative';
import { fusionPolicyVersion, projectionVersion, referenceVersion } from '../hybrid/fusion-contracts';
import { loadHistory } from '../model-selection-history';
import { describeFixture, newTrace, summarizeLanguage } from './attribution';
import type { FixtureTrace, PassTrace } from './attribution';
import { diagnoseWheyBatch } from './batch-sensitivity';
import { parseDevelopmentDataset } from './development-input';

const json = async (path: string): Promise<unknown> => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/u, ''));
const fixtureHash = (rows: readonly Fixture[]) => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
type Comparison = Awaited<ReturnType<typeof compareHybrid>>;

async function execute(rows: readonly Fixture[], paths: { artifactDir: string; runtimeDir: string }, observe: boolean,
  batchStudy = false) {
  const traces: FixtureTrace[] = [];
  let trace: FixtureTrace | undefined;
  let pass: PassTrace | null = null;
  const runtime = createLocalE5Runtime(paths, observe ? {
    ranking: value => pass?.ranks.push(value),
    batch: (texts, batch) => pass?.batches.push({ texts, batch }),
  } : undefined);
  const model = createExperimentalNlpEngine(observe ? { ...runtime, predict(candidates, signal) {
    if (pass) pass.submitted.push(...candidates.map(c => c.id));
    return runtime.predict(candidates, signal);
  } } : runtime, undefined, observe ? event => trace?.eligibility.push(event) : undefined);
  try {
    const initialization = await model.initialize();
    const comparison = await compareHybrid(rows, async request => {
      if (!observe) return model.analyzeIngredients(request);
      trace = newTrace();
      traces.push(trace);
      pass = trace.raw;
      try { return await model.analyzeIngredients(request); } finally { pass = null; }
    }, async (...args) => {
      pass = trace?.context ?? null;
      try { return await model.rankContexts(...args); } finally { pass = null; }
    });
    const primaryEmbeddingCalls = runtime.embeddingCalls();
    const readinessAfterPrimary = model.readiness();
    const sensitivity = batchStudy && readinessAfterPrimary.state === 'ready'
      ? await diagnoseWheyBatch(rows.find(f => f.id === 'en-02')!, runtime, value => { pass = value; }) : null;
    return { comparison, traces, initialization, readinessAfterPrimary, primaryEmbeddingCalls, sensitivity,
      batchStudyEmbeddingCalls: runtime.embeddingCalls() - primaryEmbeddingCalls };
  } finally {
    await model.shutdown();
  }
}

export function decisionsView(comparison: Comparison) {
  return comparison.results.map(row => ({
    id: row.id,
    raw: row.raw && { status: row.raw.status, reason: 'reason' in row.raw ? row.raw.reason : null, proposals: row.raw.proposals },
    decisions: row.decisions,
    arms: arms.map(arm => ({ findings: row.arms[arm].findings, outcome: row.arms[arm].outcome })),
  }));
}

async function main() {
  const { values } = parseArgs({ options: {
    'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' }, 'history-dir': { type: 'string' },
    'baseline-report': { type: 'string' }, 'development-input': { type: 'string' },
    'compare-uninstrumented': { type: 'boolean' },
  } });
  const { 'artifact-dir': artifactDir, 'runtime-dir': runtimeDir, 'history-dir': historyDir, 'baseline-report': baseline } = values;
  if (!artifactDir || !runtimeDir) throw Error('Supply existing --artifact-dir and --runtime-dir');
  const paths = { artifactDir, runtimeDir };
  const frozenHash = fixtureHash(fixtures);
  assert.equal(frozenHash, 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57');
  assert.equal(fixtures.length, 45);
  assert.equal(fixtures.reduce((sum, f) => sum + f.assessable.length, 0), 506);
  const history = historyDir ? await Promise.all([
    loadHistory(join(historyDir, 'lexical.json'), fixtures, lexicalAdapter),
    ...Object.keys(e5Policies).map(policy => loadHistory(join(historyDir, `e5-${policy}.json`), fixtures,
      createE5Adapter(async () => { throw Error('Unexpected replay inference'); }, policy as keyof typeof e5Policies))),
  ]) : [];
  const checkpoint = baseline ? await json(baseline) as Comparison : null;
  if (checkpoint && (checkpoint.format !== 'hybrid-comparative-v1' || checkpoint.fixtureHash !== frozenHash)) {
    throw Error('Comparative checkpoint must describe the frozen input');
  }
  const primary = await execute(fixtures, paths, true, true);
  const uninstrumented = values['compare-uninstrumented'] ? await execute(fixtures, paths, false) : null;
  const observed = decisionsView(primary.comparison);
  const difference = (comparison: Comparison) => {
    const before = decisionsView(comparison);
    return observed.filter((row, i) => !isDeepStrictEqual(row, before[i])).map(row => row.id);
  };
  const rows = fixtures.map((fixture, i) => describeFixture(fixture, primary.comparison.results[i]!, primary.traces[i]!));
  const languages = Object.fromEntries(['en', 'ru', 'kk', 'mixed'].map(language =>
    [language, summarizeLanguage(rows.filter(row => row.language === language))]));
  const developmentPath = values['development-input'];
  const development = developmentPath ? parseDevelopmentDataset(await json(developmentPath)) : null;
  const experiment = development ? await execute(development.fixtures, paths, true) : null;
  const artifactHashesMatch = primary.initialization.state === 'ready' ? (await Promise.all(
    Object.entries(e5Artifact.files).map(async ([name, expected]) =>
      createHash('sha256').update(await readFile(join(artifactDir, name))).digest('hex') === expected.sha256))).every(Boolean) : null;
  console.log(JSON.stringify({
    schemaVersion: 'multilingual-semantic-diagnostics-v1',
    codeRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    worktreeModified: !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(),
    identities: { e5Artifact, modelIdentity, confounders: e5Descriptions.confounders, fusionPolicyVersion, projectionVersion, referenceVersion },
    runtime: { node: process.version, platform: process.platform, cpu: cpus()[0]?.model, initialization: primary.initialization,
      readinessAfterPrimary: primary.readinessAfterPrimary, artifactHashesMatch, primaryEmbeddingCalls: primary.primaryEmbeddingCalls },
    dataset: { classification: 'frozen-synthetic-development', fixtureHash: frozenHash, fixtures: 45, assessableCells: 506 },
    historicalReplay: history.map(report => ({ rows: report.rows.length, ...report.provenance })),
    parity: { savedComparativeChangedFixtures: checkpoint ? difference(checkpoint) : null,
      instrumentationChangedFixtures: uninstrumented ? difference(uninstrumented.comparison) : null,
      uninstrumentedEmbeddingCalls: uninstrumented?.primaryEmbeddingCalls ?? null },
    baseline: { aggregate: primary.comparison.aggregate, byLanguage: primary.comparison.byLanguage },
    languages, rows, batchSensitivity: primary.sensitivity, batchStudyEmbeddingCalls: primary.batchStudyEmbeddingCalls,
    development: development && experiment ? {
      datasetId: development.data.datasetId, classification: development.data.classification,
      inputHash: createHash('sha256').update(JSON.stringify(development.data)).digest('hex'),
      metadata: development.data.records.map(({ id, provenance, reviewStatus, exposureStatus }) =>
        ({ id, provenance, reviewStatus, exposureStatus })),
      rows: development.fixtures.map((fixture, i) => describeFixture(fixture, experiment.comparison.results[i]!, experiment.traces[i]!)),
    } : null,
    limitations: [
      'Synthetic exposed benchmark. Overlap is diagnostic and does not prove correct evidence.',
      'No hidden activations, calibrated probabilities, or independent causal attribution of language gaps.',
      'Pinned tokenizer truncation is disabled. Failed batches may lack scores and token metadata.',
      'Batch sensitivity is a separately identified bounded diagnostic.',
    ],
  }, null, 2));
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
