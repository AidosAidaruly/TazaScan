import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { lexicalAdapter } from '../adapters';
import { rankingDetails, histogram } from '../diagnostics/attribution';
import type { describeFixture } from '../diagnostics/attribution';
import { parseDevelopmentDataset } from '../diagnostics/development-input';
import { createE5Adapter, e5Artifact, e5Policies } from '../e5';
import { modelIdentity } from '../engine/contracts';
import { fixtures } from '../fixtures';
import { fusionPolicyVersion, projectionVersion, referenceVersion } from '../hybrid/fusion-contracts';
import { loadHistory } from '../model-selection-history';
import { hash, representation, provenance } from '../representations/config';
import { comparableDecisions, runRepresentations } from '../representations/experiment';
import { reportArm } from '../representations/report';
import { contextConfiguration, contextIds, prototypeIds } from './config';
import { geometryDiagnostic } from './geometry';
import { adversarial } from './smoke';

const fixtureHash = 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57';
const readJson = async (path: string): Promise<unknown> => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/u, ''));
type Comparison = Parameters<typeof comparableDecisions>[0];
type Run = Awaited<ReturnType<typeof runRepresentations>>;
type Diagnostic = { schemaVersion: string; dataset: { fixtureHash: string };
  baseline: { aggregate: Comparison['aggregate'] }; rows: readonly ReturnType<typeof describeFixture>[] };
type RepresentationCheckpoint = { schemaVersion: string; frozen: { fixtureHash: string;
  results: Record<typeof prototypeIds[number], { rows: Comparison['results'] }> } };
const rawSignature = (row: Comparison['results'][number]['raw']) => row && ({
  status: row.status, reason: 'reason' in row ? row.reason : null, proposals: row.proposals,
});

function byFixture(actual: Comparison, expected: Comparison) {
  const before = comparableDecisions(expected);
  assert.equal(before.length, actual.results.length);
  return comparableDecisions(actual).filter((row, i) => !isDeepStrictEqual(row, before[i])).map(row => row.id);
}

async function checkpoints(run: Run, comparativePath?: string, diagnosticPath?: string, representationPath?: string) {
  const baseline = run.results.A!.comparison;
  const comparative = comparativePath ? await readJson(comparativePath) as Comparison : null;
  assert.ok(!comparative || (comparative.format === 'hybrid-comparative-v1' && comparative.fixtureHash === fixtureHash));
  const diagnostic = diagnosticPath ? await readJson(diagnosticPath) as Diagnostic : null;
  assert.ok(!diagnostic || (diagnostic.schemaVersion === 'multilingual-semantic-diagnostics-v1' &&
    diagnostic.dataset.fixtureHash === fixtureHash && diagnostic.rows.length === fixtures.length));
  const representations = representationPath ? await readJson(representationPath) as RepresentationCheckpoint : null;
  assert.ok(!representations || (representations.schemaVersion === 'multilingual-representation-experiment-v1' &&
    representations.frozen.fixtureHash === fixtureHash));
  return {
    comparativeChanges: comparative ? byFixture(baseline, comparative) : null,
    diagnosticRawChanges: diagnostic ? baseline.results.filter((row, i) =>
      row.id !== diagnostic.rows[i]?.id || !isDeepStrictEqual(rawSignature(row.raw), rawSignature(diagnostic.rows[i]!.raw))).map(r => r.id) : null,
    diagnosticAggregateMatches: diagnostic ? isDeepStrictEqual(baseline.aggregate, diagnostic.baseline.aggregate) : null,
    diagnosticRankingChanges: diagnostic ? run.results.A!.traces.filter((trace, i) => {
      const ranks = new Map(diagnostic.rows[i]!.candidates.flatMap(c => c.rank ? [[c.id, c.rank] as const] : []));
      return trace.ranks.length !== ranks.size || trace.ranks.some(rank =>
        !isDeepStrictEqual(rankingDetails(rank), ranks.get(rank.candidateId)));
    }).map(row => row.id) : null,
    representationChanges: representations ? Object.fromEntries(prototypeIds.map(profile => {
      const sameProfile = run.results[profile]!.comparison;
      return [profile, byFixture(sameProfile, { ...sameProfile, results: representations.frozen.results[profile].rows })];
    })) : null,
  };
}

function pack(records: readonly typeof fixtures[number][], run: Run) {
  const { results, contextual, ...diagnostics } = run;
  return { ...diagnostics, arms: Object.fromEntries(contextIds.flatMap(input => prototypeIds.map(profile => {
    const baseline = results[profile];
    const current = input === 'A' ? baseline : contextual?.[input]?.[profile];
    if (!current || !baseline) return [input + profile, { status: 'not_run', reason: run.alternateFailure }] as const;
    const report = reportArm(records, current, baseline);
    const contexts = current.traces.flatMap(trace => trace.contexts ?? []);
    const outcomes = histogram(contexts.map(item => item.reason));
    let categoryChanges = 0;
    let confounderChanges = 0;
    const rows = report.rows.map((row, index) => {
      const prior = new Map(baseline.traces[index]!.ranks.map(rank => [rank.candidateId, rank]));
      const currentRanks = new Map(current.traces[index]!.ranks.map(rank => [rank.candidateId, rank]));
      const rankings = row.rankings.map(rank => {
        const original = prior.get(rank.candidateId);
        if (!original) return { ...rank, changedCategory: null, changedConfounder: null, confounderScoreDelta: null };
        const anchor = rankingDetails(original);
        const largestIndex = (scores: readonly number[]) => scores.indexOf(Math.max(...scores));
        const actual = currentRanks.get(rank.candidateId)!;
        const changedCategory = rank.winner.category !== anchor.winner.category;
        const changedConfounder = largestIndex(original.confounderScores) !== largestIndex(actual.confounderScores);
        if (changedCategory) categoryChanges++;
        if (changedConfounder) confounderChanges++;
        return { ...rank, changedCategory, changedConfounder,
          confounderScoreDelta: actual.confounderScores.map((score, slot) => score - original.confounderScores[slot]!) };
      });
      return { ...row, rankings };
    });
    const fallback = input === 'A' ? 0 : contexts.filter(item =>
      item.reason !== 'verified_leaf' || (input === 'C' && item.combinedFallback)).length;
    return [input + profile, { ...report, rows, input, profile,
      attribution: { contextCandidates: contexts.length, outcomes, fallback,
        fallbackRate: input === 'A' || !contexts.length ? null : fallback / contexts.length,
        categoryChanges, confounderChanges } }] as const;
  }))) };
}

async function main() {
  const { values } = parseArgs({ options: {
    'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' }, 'history-dir': { type: 'string' },
    'comparative-report': { type: 'string' }, 'diagnostic-report': { type: 'string' }, 'representation-report': { type: 'string' },
    'development-input': { type: 'string' }, 'output': { type: 'string' },
  } });
  const { 'artifact-dir': artifactDir, 'runtime-dir': runtimeDir, 'history-dir': historyDir } = values;
  if (!artifactDir || !runtimeDir) throw Error('Supply existing --artifact-dir and --runtime-dir');
  assert.equal(hash(fixtures), fixtureHash);
  assert.equal(fixtures.length, 45);
  assert.equal(fixtures.reduce((total, row) => total + row.assessable.length, 0), 506);
  assert.equal(fixtures.reduce((total, row) => total + new Set(row.expected.filter(finding =>
    finding.statement !== 'ambiguous' && row.assessable.some(cell =>
      cell.category === finding.category && cell.statement === finding.statement))
    .map(finding => finding.category + ':' + finding.statement)).size, 0), 34);
  const historical = historyDir ? await Promise.all([
    loadHistory(join(historyDir, 'lexical.json'), fixtures, lexicalAdapter),
    ...Object.keys(e5Policies).map(policy => loadHistory(join(historyDir, `e5-${policy}.json`), fixtures,
      createE5Adapter(async () => { throw Error('Unexpected inference in replay'); }, policy as keyof typeof e5Policies))),
  ]) : [];
  const development = values['development-input'] ? parseDevelopmentDataset(await readJson(values['development-input'])) : null;
  const run = await runRepresentations(fixtures, artifactDir, runtimeDir, { contextStudy: true });
  const parity = await checkpoints(run, values['comparative-report'], values['diagnostic-report'], values['representation-report']);
  const geometry = await geometryDiagnostic(artifactDir, runtimeDir, run);
  const smoke = await runRepresentations(adversarial.fixtures, artifactDir, runtimeDir, { contextStudy: true });
  const extra = development && await runRepresentations(development.fixtures, artifactDir, runtimeDir, { contextStudy: true });
  const artifactHashes = Object.fromEntries(await Promise.all(Object.keys(e5Artifact.files).map(async name => {
    const digest = createHash('sha256').update(await readFile(join(artifactDir, name))).digest('hex');
    return [name, digest];
  })));
  for (const [name, pinned] of Object.entries(e5Artifact.files)) assert.equal(artifactHashes[name], pinned.sha256);
  const report = {
    schemaVersion: 'controlled-context-representations-v1',
    codeRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    worktreeModified: !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(),
    runtime: { node: process.version, platform: process.platform, cpu: cpus()[0]?.model, modelIdentity, e5Artifact, artifactHashes },
    identities: { fusionPolicyVersion, projectionVersion, referenceVersion, provenance,
      contexts: contextIds.map(contextConfiguration),
      profiles: prototypeIds.flatMap(profile => (['en', 'ru', 'kk'] as const).map(lang => representation(profile, lang))) },
    historicalReplay: historical.map(item => ({ rows: item.rows.length, ...item.provenance })),
    parity, geometry,
    frozen: { fixtureHash, count: fixtures.length, assessableCells: 506, classification: 'exposed-synthetic-development',
      ...pack(fixtures, run) },
    adversarial: { datasetId: adversarial.data.datasetId, inputHash: hash(adversarial.data), classification: adversarial.data.classification,
      ...pack(adversarial.fixtures, smoke) },
    development: development && extra ? { datasetId: development.data.datasetId, inputHash: hash(development.data),
      classification: development.data.classification,
      provenance: development.data.records.map(({ id, provenance, reviewStatus, exposureStatus }) =>
        ({ id, provenance, reviewStatus, exposureStatus })),
      ...pack(development.fixtures, extra) } : null,
    limitations: ['Development-only data and unreviewed Russian and Kazakh descriptions.',
      'Cosine is a ranking score. Context changes text, deduplication and tensor geometry.',
      'Current fusion still requires independent whole-phrase source grounding.',
      'Only mapped ingredient leaves are eligible for contextual expansion. No broader parent or warning text is attached.'],
  };
  const content = JSON.stringify(report, null, 2) + '\n';
  if (values.output) await writeFile(values.output, content, { encoding: 'utf8', flag: 'wx' });
  else process.stdout.write(content);
  if (run.alternateFailure || run.requestMismatches.length || run.rawBatchParity.mismatches.length ||
      Object.values(run.contextRepeats ?? {}).some(rows => rows.length) ||
      parity.comparativeChanges?.length || parity.diagnosticRawChanges?.length ||
      parity.diagnosticRankingChanges?.length || parity.diagnosticAggregateMatches === false ||
      Object.values(parity.representationChanges ?? {}).some(rows => rows.length)) {
    throw Error('One or more controlled-run parity checks failed. Inspect the report.');
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
