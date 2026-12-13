import { nliScores } from './mdeberta';
import type { NliInfer } from './mdeberta';
import { diagnosticItems, nliControls } from './nli-diagnostic-fixtures';
import type { DiagnosticItem } from './nli-diagnostic-fixtures';
import { rankDiagnosticPairs } from './nli-diagnostic-design';
import { miniDecision, miniLabels, miniPairs, miniPolicies, scoreMiniPairs } from './minilm';
import type { MiniArm, MiniConfiguration, MiniPolicy } from './minilm';

export const nativeMiniControls = [
  ...nliControls,
  { premise: 'The parcel is on the table.', hypothesis: 'The parcel is on the table.', expected: 'entailment' },
  { premise: 'The ingredient was made entirely from soybeans.', hypothesis: 'The ingredient comes from soybeans.', expected: 'entailment' },
  { premise: 'The ingredient is made only from rice and contains no milk.', hypothesis: 'The ingredient comes from dairy milk.', expected: 'contradiction' },
] as const;

export const miniArms = ['concise', 'atomic', 'matched'] as const;
export const miniPolicyNames = ['conservative', 'balanced'] as const;
const languages = ['en', 'ru', 'kk'] as const;
const longPair = {
  premise: 'On a long afternoon at the edge of the village, a group of traveling musicians sat under a wooden shelter and waited for the rain to stop. They talked about the distant hills, the muddy paths, the clouds, and an old stone bridge.',
  hypothesis: 'A group of people waited for rain to stop while sitting together under a shelter near the edge of a village.',
};
const deadline = () => AbortSignal.timeout(30_000);
const topLabel = (logits: readonly number[]) => miniLabels[logits.indexOf(Math.max(...logits))];
const mean = (values: readonly number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

export function miniParityPairs() {
  return [...diagnosticItems.flatMap(item => miniPairs(item, 'concise')), ...nativeMiniControls];
}

function analyzeRow(item: DiagnosticItem, pairs: ReturnType<typeof miniPairs>, logits: readonly (readonly number[])[]) {
  const ranking = rankDiagnosticPairs(pairs, logits);
  return {
    item, pairs: pairs.map((pair, i) => ({ ...pair, logits: logits[i], scores: nliScores(logits[i]!) })), ranking,
    decisions: { conservative: miniDecision(ranking, 'conservative'), balanced: miniDecision(ranking, 'balanced') },
  };
}
type MiniRow = ReturnType<typeof analyzeRow>;

function partitionRows(items: readonly DiagnosticItem[], arm: MiniArm | 'context-control', logits: readonly (readonly number[])[]) {
  let offset = 0;
  return items.map(item => {
    const group = miniPairs(item, arm);
    const row = analyzeRow(item, group, logits.slice(offset, offset + group.length));
    offset += group.length;
    return row;
  });
}

export async function collectMiniParity(infer: NliInfer, lengths: readonly number[]) {
  const pairs = miniParityPairs();
  const width = lengths.at(-1)!;
  if (lengths.length !== pairs.length + 1 || lengths.slice(0, -1).some(length => length >= width)) {
    throw new Error('Mixed parity inputs would fail to pad at least one target pair');
  }
  const single: (readonly number[])[] = [], identical: (readonly number[])[] = [], mixed: (readonly number[])[] = [];
  const latency: Record<'single' | 'identical' | 'mixed', number[]> = { single: [], identical: [], mixed: [] };
  for (const pair of pairs) {
    let started = performance.now();
    single.push((await infer([pair], deadline()))[0]!);
    latency.single.push(performance.now() - started);
    started = performance.now();
    identical.push((await infer([pair, pair, pair, pair], deadline()))[0]!);
    latency.identical.push(performance.now() - started);
  }
  for (let i = 0; i < pairs.length; i += 7) {
    const rows = pairs.slice(i, i + 7);
    const started = performance.now();
    mixed.push(...(await infer([...rows, longPair], deadline())).slice(0, rows.length));
    latency.mixed.push(performance.now() - started);
  }
  const controls = nativeMiniControls.map((pair, i) => {
    const logits = single[pairs.length - nativeMiniControls.length + i]!;
    return { ...pair, logits, predicted: topLabel(logits), scores: nliScores(logits) };
  });
  return { pairs, lengths, single, identical, mixed, controls, latency, summary: {
    identical: compareMiniParity(single, identical), mixed: compareMiniParity(single, mixed),
  } };
}

export function miniPaddingPair() { return longPair; }

export function compareMiniParity(base: readonly (readonly number[])[], trial: readonly (readonly number[])[]) {
  if (base.length !== miniParityPairs().length || base.length !== trial.length) throw new Error('MiniLM parity result count mismatch');
  const logitDiff = base.flatMap((row, i) => row.map((v, j) => Math.abs(v - trial[i]![j]!)));
  const scoreDiff = base.flatMap((row, i) => {
    const values = Object.values(nliScores(trial[i]!));
    return Object.values(nliScores(row)).map((v, j) => Math.abs(v - values[j]!));
  });
  const a = partitionRows(diagnosticItems, 'concise', base);
  const b = partitionRows(diagnosticItems, 'concise', trial);
  const nearThreshold = Object.fromEntries(miniPolicyNames.map(policy => {
    const { floor, margin } = miniPolicies[policy];
    const nearest = a.map((row, index) => {
      const [best, second] = row.ranking;
      const score = best!.scores.entailment;
      const lead = score - second!.scores.entailment;
      return { index, id: row.item.id, distance: Math.min(Math.abs(score - floor), Math.abs(lead - margin)) };
    }).sort((x, y) => x.distance - y.distance).slice(0, 6);
    return [policy, nearest.map(({ index, id, distance }) => ({ id, distance, before: a[index]!.decisions[policy], after: b[index]!.decisions[policy] }))];
  }));
  return {
    pairs: base.length, meanAbsLogit: mean(logitDiff), maxAbsLogit: Math.max(...logitDiff),
    meanAbsScore: mean(scoreDiff), maxAbsScore: Math.max(...scoreDiff),
    labelAgreement: base.filter((row, i) => topLabel(row) === topLabel(trial[i]!)).length,
    topCategoryAgreement: a.filter((row, i) => row.ranking[0]?.category === b[i]?.ranking[0]?.category).length,
    fullRankingAgreement: a.filter((row, i) => row.ranking.every((v, j) => v.category === b[i]?.ranking[j]?.category)).length,
    decisionAgreement: Object.fromEntries(miniPolicyNames.map(name => [name,
      a.filter((row, i) => row.decisions[name] === b[i]!.decisions[name]).length])),
    nearThreshold,
  };
}

function summarize(rows: readonly MiniRow[], policy: MiniPolicy) {
  const positive = rows.filter(row => row.item.expected);
  const negative = rows.filter(row => !row.item.expected);
  const selected = rows.filter(row => row.decisions[policy]);
  const correct = selected.filter(row => row.decisions[policy] === row.item.expected).length;
  const wrong = selected.length - correct;
  const separation = mean(positive.map(row =>
    row.ranking.find(v => v.category === row.item.expected)!.scores.entailment -
    row.ranking.find(v => v.category !== row.item.expected)!.scores.entailment));
  return {
    cases: rows.length, positives: positive.length, correct, wrong, abstained: rows.length - selected.length,
    precision: selected.length ? correct / selected.length : null,
    correctTop: positive.filter(row => row.ranking[0]?.category === row.item.expected).length,
    separation, maxNegativeMean: mean(negative.map(row => row.ranking[0]!.scores.entailment)),
    ambiguousSelected: selected.filter(row => row.item.kind === 'ambiguous').length,
    wrongAnchor: selected.filter(row => row.item.distractor === row.decisions[policy]).length,
  };
}

export async function runMiniDiagnostics(infer: NliInfer, runtime: Pick<MiniConfiguration, 'artifact' | 'batchSize'>) {
  const arms = [];
  // Each case is batched on its own, matching the benchmark's fixture-local policy.
  for (const arm of miniArms) {
    const rows: MiniRow[] = [];
    for (const item of diagnosticItems) {
      const pairs = miniPairs(item, arm);
      rows.push(analyzeRow(item, pairs, await scoreMiniPairs(pairs, infer, runtime.batchSize, deadline())));
    }
    const outcomes = miniPolicyNames.map(policy => {
      const summary = summarize(rows, policy);
      const byLanguage = Object.fromEntries(languages.map(language => [language,
        summarize(rows.filter(row => row.item.language === language), policy)]));
      const eligible = summary.correct >= 4 && summary.wrong <= 1 && (summary.precision ?? 0) >= 0.80 &&
        (summary.separation ?? 0) >= 0.10 && summary.ambiguousSelected === 0 && summary.wrongAnchor === 0 &&
        Object.values(byLanguage).filter(stats => stats.correct > 0).length >= 2;
      return { policy, summary, byLanguage, eligible };
    });
    arms.push({ arm, rows, outcomes });
  }
  const contexts = [];
  for (const item of diagnosticItems.filter(row => row.kind === 'distractor')) {
    const pairs = miniPairs(item, 'context-control');
    contexts.push(analyzeRow(item, pairs, await scoreMiniPairs(pairs, infer, runtime.batchSize, deadline())));
  }
  const selection = arms.flatMap(({ arm, outcomes }) => outcomes.filter(outcome => outcome.eligible).map(outcome => ({ arm, ...outcome })))
    .sort((a, b) => (b.summary.precision ?? 0) - (a.summary.precision ?? 0) || b.summary.correct - a.summary.correct ||
      miniArms.indexOf(a.arm) - miniArms.indexOf(b.arm) || miniPolicyNames.indexOf(a.policy) - miniPolicyNames.indexOf(b.policy))[0];
  return { arms, contexts, selected: selection ? { ...runtime, arm: selection.arm, policy: selection.policy } : null };
}
