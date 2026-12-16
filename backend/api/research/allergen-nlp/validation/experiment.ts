import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { createLocalE5Runtime } from '../engine/e5-runtime';
import { createExperimentalNlpEngine } from '../engine/engine';
import { diagnostics } from './diagnostics';
import { createSemanticValidator, validationArms, validatorVersion } from './validator';
import type { ValidationResult } from './validator';

type Row = { diagnostic: typeof diagnostics[number]; result: ValidationResult; rawCalls: number; contextCalls: number };
type Arm = 'raw' | typeof validationArms[number];

function summarize(rows: readonly Row[], arm: Arm, scope?: string) {
  const counts = { correctSupported: 0, incorrectSupported: 0, rejectedUnsupported: 0, rejectedUseful: 0,
    uncertainUseful: 0, uncertainUnsupported: 0, uncertainUnresolved: 0, supportedUnresolved: 0, rejectedUnresolved: 0,
    unsupportedAssessment: 0, acceptedUnassessable: 0, total: 0 };
  const targets = new Set<string>();
  let expected = 0;
  for (const { diagnostic, result } of rows) {
    expected += diagnostic.supported.filter(item => !scope || (item[2] ?? 'direct') === scope).length;
    if (result.status !== 'validated') continue;
    for (const item of result.assessments) {
      if (scope && item.proposal.scope.kind !== scope) continue;
      counts.total++;
      const phrase = item.context?.quote;
      const matching = diagnostic.supported.findIndex(([text, category, statement = 'direct']) =>
        (text === phrase || (!phrase && text === item.proposal.anchor.quote)) && category === item.proposal.category && statement === item.proposal.scope.kind);
      const disposition = arm === 'raw' ? 'supported' : item.arms[arm].disposition;
      if (matching >= 0) {
        if (disposition === 'supported') { counts.correctSupported++; targets.add(`${diagnostic.id}:${matching}`); }
        else if (disposition === 'rejected') counts.rejectedUseful++;
        else counts.uncertainUseful++;
      } else if (phrase && diagnostic.unresolved.includes(phrase)) {
        if (disposition === 'supported') counts.supportedUnresolved++;
        else if (disposition === 'rejected') counts.rejectedUnresolved++;
        else counts.uncertainUnresolved++;
      } else if (!diagnostic.assessable || !phrase) {
        counts.unsupportedAssessment++;
        if (disposition === 'supported') counts.acceptedUnassessable++;
      } else if (disposition === 'supported') counts.incorrectSupported++;
      else if (disposition === 'rejected') counts.rejectedUnsupported++;
      else counts.uncertainUnsupported++;
    }
  }
  return { ...counts, targetsRecovered: targets.size, expectedTargets: expected };
}

function pidAlive(pid?: number): boolean | null {
  if (!pid) return null;
  try { process.kill(pid, 0); return true; } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ESRCH') return false;
    throw error;
  }
}

async function main() {
  const { values } = parseArgs({ options: { 'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' } } });
  if (!values['artifact-dir'] || !values['runtime-dir']) throw new Error('Supply existing local artifact and runtime directories');
  const paths = { artifactDir: values['artifact-dir'], runtimeDir: values['runtime-dir'] };
  const runtime = createLocalE5Runtime(paths);
  const engine = createExperimentalNlpEngine(runtime, { queueCapacity: 1 });
  const validator = createSemanticValidator(engine);
  const rows: Row[] = [];
  let initialization, warm, queue, cancellation;
  try {
    initialization = await engine.initialize();
    if (initialization.state !== 'ready') {
      console.log(JSON.stringify({ initialization }));
      process.exitCode = 1;
      return;
    }
    for (const diagnostic of diagnostics) {
      const started = runtime.embeddingCalls();
      const raw = await engine.analyzeIngredients({ input: diagnostic.input });
      const afterRaw = runtime.embeddingCalls();
      const result = await validator.validateProposals(diagnostic.input, raw);
      rows.push({ diagnostic, result, rawCalls: afterRaw - started, contextCalls: runtime.embeddingCalls() - afterRaw });
    }
    warm = engine.readiness();
    const condition = rows.find(row => row.result.diagnostics.contextCandidates > 0 && row.result.status === 'validated');
    if (condition) {
      const { diagnostic: { input }, result: { raw } } = condition;
      queue = await Promise.all(Array.from({ length: 3 }, () => validator.validateProposals(input, raw)));
      const cancel = new AbortController();
      const pending = validator.validateProposals(input, raw, cancel.signal);
      cancel.abort();
      cancellation = [await pending, await validator.validateProposals(input, raw)];
    }
  } finally {
    await engine.shutdown();
  }

  const condition = rows.find(row => row.result.diagnostics.contextCandidates > 0 && row.result.status === 'validated');
  let timeout, timeoutWorkerAlive;
  if (condition) {
    const shortRuntime = createLocalE5Runtime(paths);
    const shortEngine = createExperimentalNlpEngine(shortRuntime, { requestTimeoutMs: 1 });
    const shortValidator = createSemanticValidator(shortEngine);
    try {
      const ready = await shortEngine.initialize();
      const { diagnostic: { input }, result: { raw } } = condition;
      timeout = { ready, analysis: await shortValidator.validateProposals(input, raw), followUp: await shortValidator.validateProposals(input, raw) };
    } finally {
      await shortEngine.shutdown();
      timeoutWorkerAlive = pidAlive(shortRuntime.workerPid());
    }
  }

  const arms = ['raw', ...validationArms] as const;
  const results = Object.fromEntries(arms.map(arm => [arm, {
    overall: summarize(rows, arm),
    byLanguage: Object.fromEntries(['en', 'ru', 'kk', 'mixed'].map(language => [language, summarize(rows.filter(row => row.diagnostic.language === language), arm)])),
    byScope: Object.fromEntries(['direct', 'precautionary', 'ambiguous'].map(scope => [scope, summarize(rows, arm, scope)])),
  }]));
  console.log(JSON.stringify({ validatorVersion, classification: 'synthetic-ai-assisted-development-only',
    diagnosticHash: createHash('sha256').update(JSON.stringify(diagnostics)).digest('hex'), initialization, warm,
    workerAliveAfterShutdown: pidAlive(runtime.workerPid()), timeoutWorkerAlive, queue, cancellation, timeout, results, rows }, null, 2));
}

void main().catch(() => {
  console.error('Stage 9.6 runner failed. Check the diagnostics and pinned local runtime.');
  process.exitCode = 1;
});
