import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { lexicalAdapter } from '../adapters';
import { parseDevelopmentDataset } from '../diagnostics/development-input';
import { rankingDetails } from '../diagnostics/attribution';
import type { describeFixture } from '../diagnostics/attribution';
import { createE5Adapter, e5Artifact, e5Policies } from '../e5';
import { modelIdentity } from '../engine/contracts';
import { fixtures } from '../fixtures';
import { loadHistory } from '../model-selection-history';
import { fusionPolicyVersion, projectionVersion, referenceVersion } from '../hybrid/fusion-contracts';
import { armIds, descriptions, hash, provenance, representation } from './config';
import { comparableDecisions, runRepresentations } from './experiment';
import { reportArm } from './report';

const readJson = async (path: string): Promise<unknown> => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/u, ''));
type Comparison = Parameters<typeof comparableDecisions>[0];
type DiagnosticCheckpoint = {
  schemaVersion: string;
  dataset: { fixtureHash: string };
  baseline: { aggregate: Comparison['aggregate'] };
  rows: readonly ReturnType<typeof describeFixture>[];
};
const rawSignature = (row: Comparison['results'][number]['raw']) => row && {
  status: row.status, reason: 'reason' in row ? row.reason : null, proposals: row.proposals,
};

async function main() {
  const { values } = parseArgs({ options: {
    'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' }, 'history-dir': { type: 'string' },
    'comparative-report': { type: 'string' }, 'diagnostic-report': { type: 'string' }, 'development-input': { type: 'string' },
  } });
  const { 'artifact-dir': artifactDir, 'runtime-dir': runtimeDir, 'history-dir': historyDir } = values;
  if (!artifactDir || !runtimeDir) throw Error('Supply existing --artifact-dir and --runtime-dir');
  const fixtureHash = hash(fixtures);
  assert.equal(fixtureHash, 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57');
  assert.equal(fixtures.length, 45);
  assert.equal(fixtures.reduce((count, f) => count + f.assessable.length, 0), 506);
  const historical = historyDir ? await Promise.all([
    loadHistory(join(historyDir, 'lexical.json'), fixtures, lexicalAdapter),
    ...Object.keys(e5Policies).map(policy => loadHistory(join(historyDir, `e5-${policy}.json`), fixtures,
      createE5Adapter(async () => { throw Error('Unexpected inference in replay'); }, policy as keyof typeof e5Policies))),
  ]) : [];
  const development = values['development-input'] ? parseDevelopmentDataset(await readJson(values['development-input'])) : null;
  const frozen = await runRepresentations(fixtures, artifactDir, runtimeDir);
  const baseline = frozen.results.A!.comparison;
  const checkpoint = values['comparative-report'] ? await readJson(values['comparative-report']) as Comparison : null;
  const diagnostic = values['diagnostic-report'] ? await readJson(values['diagnostic-report']) as DiagnosticCheckpoint : null;
  if (checkpoint && (checkpoint.format !== 'hybrid-comparative-v1' || checkpoint.fixtureHash !== fixtureHash)) {
    throw Error('Invalid comparative checkpoint');
  }
  if (diagnostic && (diagnostic.schemaVersion !== 'multilingual-semantic-diagnostics-v1' ||
    diagnostic.dataset.fixtureHash !== fixtureHash || diagnostic.rows.length !== fixtures.length)) throw Error('Invalid diagnostic checkpoint');
  const changes = (before: Comparison) => {
    const previous = comparableDecisions(before);
    return comparableDecisions(baseline).filter((row, i) => !isDeepStrictEqual(row, previous[i])).map(row => row.id);
  };
  const parity = {
    comparativeChangedFixtures: checkpoint ? changes(checkpoint) : null,
    diagnosticRawChangedFixtures: diagnostic ? baseline.results.filter((row, i) =>
      row.id !== diagnostic.rows[i]?.id || !isDeepStrictEqual(rawSignature(row.raw), rawSignature(diagnostic.rows[i]!.raw))).map(row => row.id) : null,
    diagnosticRankingChangedFixtures: diagnostic ? frozen.results.A!.traces.filter((trace, i) => {
      const expected = new Map(diagnostic.rows[i]!.candidates.flatMap(candidate => candidate.rank ? [[candidate.id, candidate.rank] as const] : []));
      return trace.ranks.length !== expected.size || trace.ranks.some(rank =>
        !isDeepStrictEqual(rankingDetails(rank), expected.get(rank.candidateId)));
    }).map(trace => trace.id) : null,
    diagnosticAggregateMatches: diagnostic ? isDeepStrictEqual(baseline.aggregate, diagnostic.baseline.aggregate) : null,
  };
  const pack = (rows: typeof fixtures | NonNullable<typeof development>['fixtures'], run: typeof frozen) => ({
    ...run, results: Object.fromEntries(armIds.map(arm => [arm,
      run.results[arm] ? reportArm(rows, run.results[arm], run.results.A!) : { status: 'not_run', reason: run.alternateFailure },
    ])),
  });
  const separate = development ? await runRepresentations(development.fixtures, artifactDir, runtimeDir) : null;
  const artifactHashesMatch = frozen.initialization.state === 'ready' ? (await Promise.all(
    Object.entries(e5Artifact.files).map(async ([name, expected]) =>
      createHash('sha256').update(await readFile(join(artifactDir, name))).digest('hex') === expected.sha256))).every(Boolean) : null;
  console.log(JSON.stringify({
    schemaVersion: 'multilingual-representation-experiment-v1',
    codeRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    worktreeModified: !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(),
    runtime: { node: process.version, platform: process.platform, cpu: cpus()[0]?.model, modelIdentity, e5Artifact, artifactHashesMatch },
    identities: { fusionPolicyVersion, projectionVersion, referenceVersion, descriptions, provenance,
      representations: armIds.flatMap(arm => (['en', 'ru', 'kk'] as const).map(language => representation(arm, language))) },
    historicalReplay: historical.map(report => ({ rows: report.rows.length, ...report.provenance })),
    parity,
    frozen: { fixtureHash, count: fixtures.length, assessableCells: 506, classification: 'exposed-synthetic-development', ...pack(fixtures, frozen) },
    development: development && separate ? { datasetId: development.data.datasetId, classification: development.data.classification,
      inputHash: hash(development.data),
      provenance: development.data.records.map(({ id, provenance: source, reviewStatus, exposureStatus }) =>
        ({ id, source, reviewStatus, exposureStatus })),
      ...pack(development.fixtures, separate) } : null,
    limitations: [
      'Exposed development data. Final representation selection remains pending human-reviewed development and independent evaluation.',
      'Candidate batches are reused for raw ranking. Context diagnostic requests are proposal-dependent and fixed to the original English representation.',
      'Language prototype batches have fixed slot order but different token widths. Translation and prototype tensor effects are not independently identified.',
    ],
  }, null, 2));
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
