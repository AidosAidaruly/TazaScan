import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { availableParallelism, cpus, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import type { CaseResult } from './benchmark';
import { runBenchmark } from './benchmark';
import { fixtures } from './fixtures';
import { diagnosticItems } from './nli-diagnostic-fixtures';
import { createMiniAdapter, encodeMiniBatch, miniArtifacts, miniLabels, miniPairs, scoreMiniPairs } from './minilm';
import type { MiniArtifact, MiniConfiguration } from './minilm';
import { startMiniProcess } from './minilm-process';
import { compareMiniParity, collectMiniParity, miniArms, miniPaddingPair, miniParityPairs, miniPolicyNames, nativeMiniControls,
  runMiniDiagnostics } from './minilm-diagnostics';
import { loadMiniTokenizer, verifyMiniTokenizer } from './minilm-tokenizer';
import { compareMiniBenchmark } from './minilm-compare';
import { nliScores } from './mdeberta';

const fixtureHash = 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57';
type Parity = Awaited<ReturnType<typeof collectMiniParity>>;
const print = (result: unknown) => console.log(JSON.stringify(result));
const readReport = async (file: string) => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) as unknown;

function nativeCorrect(parity: Parity) {
  return parity.controls.every(control => control.expected === control.predicted);
}

async function main() {
  const { values } = parseArgs({ options: {
    mode: { type: 'string' }, 'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' }, artifact: { type: 'string' },
    fp32: { type: 'string' }, int8: { type: 'string' }, selection: { type: 'string' },
    lexical: { type: 'string' }, e5: { type: 'string' },
  } });
  if (values.mode === 'choose-runtime') {
    if (!values.fp32 || !values.int8) throw new Error('Provide both parity report paths');
    const fp32 = await readReport(values.fp32) as Parity & { variant: string };
    const int8 = await readReport(values.int8) as Parity & { variant: string };
    if (fp32.variant !== 'fp32' || int8.variant !== 'int8') throw new Error('MiniLM parity export mismatch');
    const exportParity = compareMiniParity(fp32.single, int8.single);
    const int8Accepted = nativeCorrect(int8) && nativeCorrect(fp32) &&
      exportParity.maxAbsScore <= 0.05 && exportParity.labelAgreement === exportParity.pairs &&
      exportParity.topCategoryAgreement === diagnosticItems.length &&
      Object.values(exportParity.decisionAgreement).every(n => n === diagnosticItems.length);
    const variant = int8Accepted ? int8 : fp32;
    if (!nativeCorrect(variant)) throw new Error('MiniLM native sanity controls did not pass');
    const mixed = variant.summary.mixed;
    const identical = variant.summary.identical;
    const stable = [mixed, identical].every(group => group.maxAbsScore <= 0.001 &&
      group.labelAgreement === group.pairs && group.fullRankingAgreement === diagnosticItems.length &&
      Object.values(group.decisionAgreement).every(n => n === diagnosticItems.length));
    print({ selected: { artifact: int8Accepted ? 'int8' : 'fp32', batchSize: stable ? 8 : 1 }, exportParity });
    return;
  }
  const dir = values['artifact-dir'];
  const runtime = values['runtime-dir'];
  if (!dir || !runtime) throw new Error('Provide --artifact-dir and --runtime-dir');
  if (values.mode === 'tokenizer') {
    await verifyMiniTokenizer(dir, runtime);
    const tokenizer = await loadMiniTokenizer(dir, runtime);
    const contexts = diagnosticItems.filter(item => item.distractor).flatMap(item => miniPairs(item, 'context-control'));
    const pairs = [...diagnosticItems.flatMap(item => miniArms.flatMap(arm => miniPairs(item, arm))), ...contexts, ...nativeMiniControls, miniPaddingPair()];
    print(pairs.map(pair => {
      const encoded = encodeMiniBatch(tokenizer, [pair]);
      return { premise: pair.premise, hypothesis: pair.hypothesis, ids: Array.from(encoded.ids, Number), mask: Array.from(encoded.mask, Number) };
    }));
    return;
  }
  if (values.mode === 'parity') {
    if (!values.artifact || !Object.hasOwn(miniArtifacts, values.artifact)) throw new Error('Expected --artifact fp32 or int8');
    const variant = values.artifact as MiniArtifact;
    await verifyMiniTokenizer(dir, runtime);
    const tokenizer = await loadMiniTokenizer(dir, runtime);
    const lengths = [...miniParityPairs(), miniPaddingPair()].map(pair => encodeMiniBatch(tokenizer, [pair]).lengths[0]!);
    const worker = startMiniProcess(dir, runtime);
    try {
      const init = await worker.initialize(variant, AbortSignal.timeout(90_000));
      const result = await collectMiniParity(worker.classify, lengths);
      print({ variant, init, ...result, peakRssKiB: worker.peakRssKiB });
    } finally {
      worker.close();
    }
    return;
  }
  if (!values.selection || (values.mode !== 'diagnostics' && values.mode !== 'benchmark')) {
    throw new Error('Expected mode tokenizer, parity, choose-runtime, diagnostics, or benchmark');
  }
  const { selected } = await readReport(values.selection) as { selected: MiniConfiguration | null };
  if (!selected || !Object.hasOwn(miniArtifacts, selected.artifact) || ![1, 8].includes(selected.batchSize)) {
    throw new Error('No valid MiniLM runtime selection');
  }
  const worker = startMiniProcess(dir, runtime);
  try {
    const start = performance.now();
    const init = await worker.initialize(selected.artifact, AbortSignal.timeout(90_000));
    const ready = performance.now();
    if (values.mode === 'diagnostics') {
      const controlLogits = await scoreMiniPairs(nativeMiniControls, worker.classify, selected.batchSize, AbortSignal.timeout(30_000));
      const control = nativeMiniControls.map((pair, i) => ({
        ...pair, scores: nliScores(controlLogits[i]!),
        predicted: miniLabels[controlLogits[i]!.indexOf(Math.max(...controlLogits[i]!))],
      }));
      if (control.some(row => row.expected !== row.predicted)) throw new Error('Selected runtime failed batched native controls');
      print({ ...await runMiniDiagnostics(worker.classify, selected), control });
      return;
    }
    if (!miniArms.includes(selected.arm) || !miniPolicyNames.includes(selected.policy) || !values.lexical || !values.e5) {
      throw new Error('Provide eligible diagnostics selection and historical lexical and E5 reports');
    }
    async function baseline(file: string, id: string) {
      const previous = await readReport(file) as { fixtureHash: string; results: CaseResult[]; adapter: { id: string } };
      if (previous.fixtureHash !== fixtureHash || previous.adapter.id !== id ||
          previous.results.length !== fixtures.length || fixtures.some((fixture, i) => previous.results[i]!.id !== fixture.id)) {
        throw new Error('Historical comparison report differs from the frozen fixtures');
      }
      return previous.results;
    }
    const lexical = await baseline(values.lexical, 'lexical-control');
    const e5 = await baseline(values.e5, 'e5-small');
    if (createHash('sha256').update(JSON.stringify(fixtures)).digest('hex') !== fixtureHash || fixtures.length !== 45) {
      throw new Error('Frozen MiniLM fixtures differ');
    }
    const benchmarkStart = performance.now();
    const report = await runBenchmark(fixtures, createMiniAdapter(worker.classify, selected), { profile: true, timeoutMs: 30_000 });
    const stop = performance.now();
    print({ ...report, init, initWallMs: ready - start, benchmarkWallMs: stop - benchmarkStart,
      hardware: { cpu: cpus()[0]?.model, availableParallelism: availableParallelism(), memoryBytes: totalmem(), osRelease: release() },
      childPeakRssKiB: worker.peakRssKiB, processFailure: worker.failure, batches: worker.batches,
      lexicalComparison: compareMiniBenchmark(fixtures, report.results, lexical),
      e5Comparison: compareMiniBenchmark(fixtures, report.results, e5) });
    if (worker.failure) process.exitCode = 1;
  } finally {
    worker.close();
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'MiniLM run failed');
  process.exitCode = 1;
});
