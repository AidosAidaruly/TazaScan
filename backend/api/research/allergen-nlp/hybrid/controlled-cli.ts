import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { lexicalAdapter } from '../adapters';
import type { Fixture } from '../contracts';
import { contextConfiguration, contextIds, prototypeIds } from '../contexts/config';
import { adversarial } from '../contexts/smoke';
import { parseDevelopmentDataset } from '../diagnostics/development-input';
import { createE5Adapter, e5Artifact, e5Policies } from '../e5';
import { modelIdentity } from '../engine/contracts';
import { fixtures } from '../fixtures';
import { loadHistory } from '../model-selection-history';
import { hash, representation } from '../representations/config';
import { runRepresentations } from '../representations/experiment';
import { controlledPolicy, preserveReferenceProjection } from './controlled';
import type { ControlledFusionResult } from './controlled';
import { checkpointChanges, controlledMatrix } from './controlled-benchmark';
import { fusionPolicyVersion, projectionVersion, referenceVersion } from './fusion-contracts';

const fixtureHash = 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57';
const readJson = async (path: string): Promise<unknown> => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/u, ''));
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

// Authored cases are never scored. The previous smoke inputs retain their own dataset identity.
const moreSmoke: readonly Fixture[] = [
  ['repeat', 'en', 'Coating (soy lecithin), lecithin, soy lecithin. May contain soy lecithin.', null],
  ['negative-boundary', 'en', 'No milk. Sugar, oat drink. May contain milk.', null],
  ['conflicting-disclosures', 'en', 'Milk powder, sugar', 'Сахар, вода'],
].map(([id, language, text, russian]) => ({
  id: 'controlled-smoke-' + id, language: language as Fixture['language'], scenarios: [],
  input: { productId: 'controlled-smoke-' + id, ingredients: [], ingredientsTextOriginal: text!,
    ingredientsTextOriginalLanguage: language!, ingredientsTextRu: russian ?? null,
    ingredientsTextTranslatedRu: null, source: 'synthetic', dataStatus: 'unverified', lastVerifiedAt: null },
  expected: [], assessable: [],
}));

async function collect(records: readonly Fixture[], artifactDir: string, runtimeDir: string) {
  const projections = new Map<string, Map<string, ControlledFusionResult>>();
  const run = await runRepresentations(records, artifactDir, runtimeDir, {
    contextStudy: true,
    observeFusion(view, profile, fixture, historical) {
      const key = view + profile;
      const group = projections.get(key) ?? new Map();
      if (group.has(fixture.id)) throw Error('Duplicate captured semantic result');
      group.set(fixture.id, preserveReferenceProjection(historical));
      projections.set(key, group);
    },
  });
  const { initialization, readinessAfterRun, alternateFailure, manifests, prototypeHashes, repeatChangedFixtures,
    rawBatchParity, requestMismatches, rawRequests, contextRepeats, inputBatches } = run;
  return { diagnostics: { initialization, readinessAfterRun, alternateFailure, manifests, prototypeHashes, repeatChangedFixtures,
    rawBatchParity, requestMismatches, rawRequests, contextRepeats, inputBatches },
  arms: controlledMatrix(records, run, projections) };
}

async function main() {
  const { values } = parseArgs({ options: {
    'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' }, 'history-dir': { type: 'string' },
    'context-checkpoint': { type: 'string' }, 'reviewed-development': { type: 'string' }, output: { type: 'string' },
    'allow-assisted-development': { type: 'boolean' },
  } });
  const { 'artifact-dir': artifactDir, 'runtime-dir': runtimeDir, 'history-dir': historyDir,
    'context-checkpoint': checkpointPath, 'reviewed-development': reviewed, output } = values;
  if (!artifactDir || !runtimeDir || !historyDir || !checkpointPath || !output) {
    throw Error('Supply --artifact-dir, --runtime-dir, --history-dir, --context-checkpoint and --output');
  }
  const checkpoint = await readJson(checkpointPath) as { schemaVersion: string; runtime: { artifactHashes: unknown };
    frozen: Parameters<typeof checkpointChanges>[1] & { fixtureHash: string; inputBatches: unknown; prototypeHashes: unknown } };
  assert.equal(checkpoint.schemaVersion, 'controlled-context-representations-v1');
  assert.equal(checkpoint.frozen.fixtureHash, fixtureHash);
  assert.equal(hash(fixtures), fixtureHash);
  assert.equal(fixtures.length, 45);
  assert.equal(fixtures.reduce((sum, fixture) => sum + fixture.assessable.length, 0), 506);
  const history = await Promise.all([
    loadHistory(join(historyDir, 'lexical.json'), fixtures, lexicalAdapter),
    ...Object.keys(e5Policies).map(policy => loadHistory(join(historyDir, `e5-${policy}.json`), fixtures,
      createE5Adapter(async () => { throw Error('Unexpected inference in historical replay'); }, policy as keyof typeof e5Policies))),
  ]);
  const development = reviewed ? parseDevelopmentDataset(await readJson(reviewed)) : null;
  if (development) {
    assert.ok(development.data.classification === 'human_reviewed_development' ||
      (values['allow-assisted-development'] && development.data.classification === 'assistance_exposed_reviewed_development'),
    'Use a reviewed development shard. Assisted shards require --allow-assisted-development');
    const families = new Set(development.data.records.map(record => record.provenance.familyId));
    assert.equal(families.size, development.data.records.length, 'Use one example per declared development family');
  }
  const frozen = await collect(fixtures, artifactDir, runtimeDir);
  const parity = checkpointChanges(frozen.arms, checkpoint.frozen);
  const smokeFixtures = [...adversarial.fixtures, ...moreSmoke];
  const smoke = await collect(smokeFixtures, artifactDir, runtimeDir);
  const extra = development && await collect(development.fixtures, artifactDir, runtimeDir);
  const artifactHashes = Object.fromEntries(await Promise.all(Object.entries(e5Artifact.files).map(async ([name, pin]) => {
    const digest = sha256(await readFile(join(artifactDir, name)));
    assert.equal(digest, pin.sha256);
    return [name, digest];
  })));
  assert.deepEqual(artifactHashes, checkpoint.runtime.artifactHashes);
  const report = {
    schemaVersion: 'controlled-evidence-fusion-v2-comparison-v1',
    revision: git('rev-parse', 'HEAD'), modified: !!git('status', '--porcelain'),
    identities: {
      policy: controlledPolicy, policyHash: hash(controlledPolicy), historical: fusionPolicyVersion, projectionVersion, referenceVersion,
      modelIdentity, artifactHashes, node: process.version, platform: process.platform,
      contexts: contextIds.map(contextConfiguration),
      profiles: prototypeIds.flatMap(profile => (['en', 'ru', 'kk'] as const).map(language => representation(profile, language))),
    },
    history: history.map(report => ({ rows: report.rows.length, ...report.provenance })),
    checkpoint: { sha256: sha256(await readFile(checkpointPath)), parity,
      batchParity: hash(frozen.diagnostics.inputBatches) === hash(checkpoint.frozen.inputBatches),
      prototypeParity: hash(frozen.diagnostics.prototypeHashes) === hash(checkpoint.frozen.prototypeHashes) },
    frozen: { fixtureHash, classification: 'exposed-synthetic-development', ...frozen },
    smoke: { count: smokeFixtures.length, fixtureHash: hash(smokeFixtures), classification: 'authored-synthetic-unassessed', ...smoke },
    reviewedDevelopment: development && extra ? { datasetId: development.data.datasetId, inputHash: hash(development.data),
      classification: development.data.classification,
      provenance: development.data.records.map(({ id, provenance, reviewStatus, exposureStatus }) =>
        ({ id, provenance, reviewStatus, exposureStatus })), ...extra } : null,
  };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  assert.ok(Object.values(parity).every(changed => !changed.length), 'Historical context decisions changed');
  assert.ok(report.checkpoint.batchParity && report.checkpoint.prototypeParity, 'Historical embedding identities changed');
  assert.ok(!frozen.diagnostics.alternateFailure && !frozen.diagnostics.rawBatchParity.mismatches.length &&
    !frozen.diagnostics.requestMismatches.length);
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
