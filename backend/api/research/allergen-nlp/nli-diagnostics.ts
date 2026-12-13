import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { runBenchmark } from './benchmark';
import { fixtures } from './fixtures';
import { diagnosticItems, nliControls, parityItemIds } from './nli-diagnostic-fixtures';
import type { DiagnosticItem } from './nli-diagnostic-fixtures';
import { configurations, diagnosticDecision, diagnosticPairs, diagnosticPolicies, rankDiagnosticPairs } from './nli-diagnostic-design';
import type { PolicyName } from './nli-diagnostic-design';
import { nliArtifact, nliLabels, nliRuntime, nliScores } from './mdeberta';
import type { NliInfer, NliPair } from './mdeberta';
import { startNliProcess } from './mdeberta-process';
import { connectModelProcess, forkModelWorker } from './model-process';
import { diagnosticTokenizer, encodeDiagnosticPair } from './nli-diagnostic-encoding';
import type { ReferenceReply } from './nli-reference-worker';
import { createDiagnosticBenchmarkAdapter, exploratoryBenchmark } from './nli-diagnostic-adapter';

const policyNames = ['original', 'exploratory'] as const;
const languages = ['en', 'ru', 'kk'] as const;
const deadline = () => AbortSignal.timeout(30_000);
const scoreVector = (logits: readonly number[]) => Object.values(nliScores(logits));
const label = (logits: readonly number[]) => nliLabels[logits.indexOf(Math.max(...logits))];
const mean = (values: readonly number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

async function batches(pairs: readonly NliPair[], infer: NliInfer, size: number) {
  const raw: (readonly number[])[] = [];
  for (let offset = 0; offset < pairs.length; offset += size) {
    const batch = pairs.slice(offset, offset + size);
    const logits = await infer(batch, deadline());
    if (logits.length !== batch.length) throw new Error('Diagnostic output count differs from input count');
    raw.push(...logits);
  }
  return raw;
}

function evaluate(item: DiagnosticItem, pairs: ReturnType<typeof diagnosticPairs>, logits: readonly (readonly number[])[]) {
  const ranking = rankDiagnosticPairs(pairs, logits);
  return {
    item,
    pairResults: pairs.map((pair, i) => ({ ...pair, logits: logits[i], ...nliScores(logits[i]!) })),
    ranking,
    expectedScore: ranking.find(entry => entry.category === item.expected)?.scores.entailment ?? null,
    bestOtherScore: ranking.find(entry => entry.category !== item.expected)!.scores.entailment,
    decisions: {
      original: diagnosticDecision(ranking, 'original'),
      exploratory: diagnosticDecision(ranking, 'exploratory'),
    },
  };
}
type Row = ReturnType<typeof evaluate>;

function summarize(rows: readonly Row[]) {
  const positive = rows.filter(row => row.item.expected !== null);
  const negative = rows.filter(row => row.item.expected === null);
  const negativeType = (kind: DiagnosticItem['kind']) => negative.filter(row => row.item.kind === kind);
  function policy(name: PolicyName) {
    const selected = rows.filter(row => row.decisions[name] !== null);
    return {
      correct: selected.filter(row => row.decisions[name] === row.item.expected).length,
      wrong: selected.filter(row => row.decisions[name] !== row.item.expected).length,
      wrongAnchor: selected.filter(row => row.decisions[name] === row.item.distractor).length,
      ambiguousSelected: selected.filter(row => row.item.kind === 'ambiguous').length,
      abstained: rows.length - selected.length,
    };
  }
  return {
    cases: rows.length, positives: positive.length, unresolvedOrNegative: negative.length,
    correctTop: positive.filter(row => row.ranking[0]?.category === row.item.expected).length,
    distractorTop: negativeType('distractor').filter(row => row.ranking[0]?.category === row.item.distractor).length,
    meanExpected: mean(positive.map(row => row.expectedScore!)),
    meanPositiveSeparation: mean(positive.map(row => row.expectedScore! - row.bestOtherScore)),
    meanNegativeTop: mean(negative.map(row => row.bestOtherScore)),
    meanPlantTop: mean(negativeType('plant-alternative').map(row => row.bestOtherScore)),
    meanAmbiguousTop: mean(negativeType('ambiguous').map(row => row.bestOtherScore)),
    original: policy('original'), exploratory: policy('exploratory'),
  };
}

async function matrix(infer: NliInfer) {
  const controlLogits = await batches(nliControls, infer, 1);
  const controls = nliControls.map((pair, i) => ({
    ...pair, logits: controlLogits[i], scores: nliScores(controlLogits[i]!), predicted: label(controlLogits[i]!),
  }));
  const arms = [];
  for (const config of configurations) {
    const groups = diagnosticItems.map(item => diagnosticPairs(item, config));
    const raw = await batches(groups.flat(), infer, nliRuntime.batchSize);
    let offset = 0;
    const rows = groups.map((pairs, i) => {
      const row = evaluate(diagnosticItems[i]!, pairs, raw.slice(offset, offset + pairs.length));
      offset += pairs.length;
      return row;
    });
    arms.push({
      config, pairCount: raw.length, summary: summarize(rows),
      byLanguage: Object.fromEntries(languages.map(language => [language, summarize(rows.filter(row => row.item.language === language))])),
      rows,
    });
  }
  return { controls, arms };
}

function compare(reference: readonly (readonly number[])[], trial: readonly (readonly number[])[]) {
  if (reference.length !== trial.length) throw new Error('Parity result count mismatch');
  const logitDiff = reference.flatMap((row, i) => row.map((value, j) => Math.abs(value - trial[i]![j]!)));
  const scoreDiff = reference.flatMap((row, i) => {
    const scores = scoreVector(trial[i]!);
    return scoreVector(row).map((value, j) => Math.abs(value - scores[j]!));
  });
  return {
    pairs: reference.length,
    meanAbsLogit: mean(logitDiff), maxAbsLogit: Math.max(...logitDiff),
    meanAbsScore: mean(scoreDiff), maxAbsScore: Math.max(...scoreDiff),
    topLabelsAgree: reference.filter((row, i) => label(row) === label(trial[i]!)).length,
  };
}

async function parity(infer: NliInfer, artifactDir: string, runtimeDir: string) {
  const tokenizer = await diagnosticTokenizer(artifactDir, runtimeDir);
  const config = configurations[3]; // B-declarative
  const items = diagnosticItems.filter(item => parityItemIds.some(id => item.id === id));
  const groups = items.map(item => diagnosticPairs(item, config));
  const pairs = [...groups.flat(), ...nliControls];
  const paddingPair = {
    premise: 'On a long afternoon at the edge of the village, a group of traveling musicians sat under a wooden shelter and waited for the rain to stop. They talked about the distant hills, the muddy paths, the clouds, and an old stone bridge.',
    hypothesis: 'A group of people waited for the rain to stop while sitting together under a shelter near the edge of a village.',
  };
  const paddingWidth = encodeDiagnosticPair(tokenizer, paddingPair).length;
  const widths = pairs.map(pair => encodeDiagnosticPair(tokenizer, pair).length);
  if (widths.some(width => width >= paddingWidth)) throw new Error('Mixed batches would fail to pad a target pair');
  const single = await batches(pairs, infer, 1);
  const homogeneous = [];
  const mixed = [];
  for (const pair of pairs) {
    homogeneous.push((await infer([pair, pair, pair, pair], deadline()))[0]!);
    mixed.push((await infer([pair, paddingPair, paddingPair, paddingPair], deadline()))[0]!);
  }
  function rankings(raw: readonly (readonly number[])[]) {
    let offset = 0;
    return groups.map(group => {
      const ranking = rankDiagnosticPairs(group, raw.slice(offset, offset + group.length));
      offset += group.length;
      return ranking;
    });
  }
  const singlesRank = rankings(single);
  function agreement(raw: readonly (readonly number[])[]) {
    const ranked = rankings(raw);
    return {
      ...compare(single, raw),
      categories: ranked.length,
      topCategoriesAgree: ranked.filter((row, i) => row[0]?.category === singlesRank[i]?.[0]?.category).length,
      fullRankingsAgree: ranked.filter((row, i) => row.every((entry, j) => entry.category === singlesRank[i]?.[j]?.category)).length,
      decisionsAgree: Object.fromEntries(policyNames.map(name => [
        name, ranked.filter((row, i) => diagnosticDecision(row, name) === diagnosticDecision(singlesRank[i]!, name)).length,
      ])),
      selected: Object.fromEntries(policyNames.map(name => [
        name, ranked.filter(row => diagnosticDecision(row, name) !== null).length,
      ])),
    };
  }
  return {
    pairs, widths, paddingPair, paddingWidth, single, homogeneous, mixed,
    summary: { homogeneous: agreement(homogeneous), mixed: agreement(mixed) },
    referenceComparison: agreement,
  };
}

async function main() {
  const { values } = parseArgs({ options: {
    'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' },
    mode: { type: 'string', default: 'matrix' },
  } });
  const artifactDir = values['artifact-dir'];
  const runtimeDir = values['runtime-dir'];
  if (!artifactDir || !runtimeDir || !['matrix', 'parity', 'reference', 'frozen-benchmark'].includes(values.mode!)) {
    throw new Error('Provide --artifact-dir, --runtime-dir and a mode of matrix, parity, reference, or frozen-benchmark');
  }
  const cpu = startNliProcess(artifactDir, runtimeDir);
  let result: Awaited<ReturnType<typeof parity>>;
  let peakRssKiB: number;
  try {
    await cpu.initialize(AbortSignal.timeout(90_000));
    if (values.mode === 'matrix') {
      const report = await matrix(cpu.classify);
      console.log(JSON.stringify({ artifact: nliArtifact, policies: diagnosticPolicies, ...report, peakRssKiB: cpu.peakRssKiB }));
      return;
    }
    if (values.mode === 'frozen-benchmark') {
      const hash = createHash('sha256').update(JSON.stringify(fixtures)).digest('hex');
      if (hash !== exploratoryBenchmark.fixtureHash || fixtures.length !== 45) throw new Error('Frozen benchmark fixture mismatch');
      const started = performance.now();
      const report = await runBenchmark(fixtures, createDiagnosticBenchmarkAdapter(cpu.classify), { timeoutMs: 30_000, profile: true });
      console.log(JSON.stringify({ ...report, inferenceChildPeakRssKiB: cpu.peakRssKiB, totalBenchmarkMs: performance.now() - started,
        processFailure: cpu.failure }));
      if (cpu.failure) process.exitCode = 1;
      return;
    }
    result = await parity(cpu.classify, artifactDir, runtimeDir);
    peakRssKiB = cpu.peakRssKiB;
  } finally {
    cpu.close();
  }
  if (values.mode === 'parity') {
    console.log(JSON.stringify({ ...result, peakRssKiB }));
    return;
  }
  const reference = connectModelProcess<ReferenceReply>(forkModelWorker('nli-reference-worker.ts', artifactDir, runtimeDir), 'mDeBERTa reference');
  try {
    const ready = await reference.request({ pair: null }, AbortSignal.timeout(90_000));
    if (ready.kind !== 'ready') throw new Error('Reference worker did not initialize');
    const unquantized = [];
    for (const pair of result.pairs) {
      const reply = await reference.request({ pair }, deadline());
      if (reply.kind !== 'classified') throw new Error('Missing reference classification');
      unquantized.push(reply.logits);
    }
    console.log(JSON.stringify({
      ...result, unquantized, quantizedPeakRssKiB: peakRssKiB, referencePeakRssKiB: reference.peakRssKiB,
      referenceSummary: result.referenceComparison(unquantized),
    }));
  } finally {
    reference.close();
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'NLI diagnostics failed');
  process.exitCode = 1;
});
