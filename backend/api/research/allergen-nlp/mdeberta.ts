import { categories } from './contracts';
import type { Candidate, ModelAdapter, Prediction } from './contracts';

export const nliArtifact = {
  repository: 'MoritzLaurer/mDeBERTa-v3-base-mnli-xnli',
  revision: '8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c',
  files: {
    'model_quantized.onnx': { bytes: 338679133, sha256: '27c39e884c14b03cf46cfc5485971b6db70ff330220d93dfe729c63fde43af0e' },
    'tokenizer.json': { bytes: 16331396, sha256: '3aca3ce69a0a35aeb144a52c4f1d41c4246b8785f8f398315cc8fb6b24057810' },
    'tokenizer_config.json': { bytes: 1256, sha256: 'df9fd3a4482cc4a866788244824573fab8e74dadd1609d4f0e5997f9e96921dc' },
    'config.json': { bytes: 1066, sha256: '4e4430c95100d613df80fa01276f231931e1b535557cf62fbb3cc50323e50cca' },
  },
} as const;

export const nliLabels = ['entailment', 'neutral', 'contradiction'] as const;
export const nliRuntime = {
  tokenizer: '0.1.3', onnxruntime: '1.24.3', provider: 'cpu', intraOpThreads: 4, interOpThreads: 1,
  maxTokens: 128, batchSize: 8,
} as const;

// Source categories from TR CU 022/2011 §4.4. Hypotheses use food sources rather
// than ingredient examples or the production dictionary.
export const nliHypotheses = {
  milk: 'The named ingredient is dairy milk or is derived from dairy milk.',
  soy: 'The named ingredient is soybean or is derived from soybeans.',
  egg: 'The named ingredient is egg or is derived from eggs.',
  gluten_cereals: 'The named ingredient is wheat, rye, barley, oats, a hybrid of these cereals, or is derived from one of them.',
  peanut: 'The named ingredient is peanut or is derived from peanuts.',
} as const;
export const nliConfigurations = ['category-only', 'context-conditioned'] as const;
export type NliConfiguration = typeof nliConfigurations[number];
// Predeclared for both configurations before inference, with no threshold tuning.
export const nliPolicy = { entailmentFloor: 0.7, categoryMargin: 0.15 } as const;

export type NliPair = { premise: string; hypothesis: string };
export type NliInfer = (pairs: readonly NliPair[], signal: AbortSignal) => Promise<readonly (readonly number[])[]>;

export function nliPremise(candidate: Candidate, configuration: NliConfiguration): string {
  const named = `Named ingredient: ${JSON.stringify(candidate.span.quote)}.`;
  return configuration === 'category-only' ? named :
    `${named} Surrounding label text, for context only: ${JSON.stringify(candidate.context.quote)}.`;
}

export function verifyNliLabels(config: { id2label?: unknown; label2id?: unknown }): void {
  const forward = config.id2label as Record<string, unknown> | undefined;
  const reverse = config.label2id as Record<string, unknown> | undefined;
  if (!forward || !reverse || Object.keys(forward).length !== nliLabels.length ||
      Object.keys(reverse).length !== nliLabels.length ||
      nliLabels.some((label, i) => forward[i] !== label || reverse[label] !== i)) {
    throw new Error('Unexpected mDeBERTa NLI label mapping');
  }
}

export function nliScores(logits: readonly number[]) {
  if (logits.length !== nliLabels.length || !Array.from(logits).every(Number.isFinite)) {
    throw new Error('Invalid mDeBERTa logits');
  }
  const max = Math.max(...logits);
  const weights = logits.map(value => Math.exp(value - max));
  const sum = weights.reduce((total, value) => total + value, 0);
  const [entailment, neutral, contradiction] = weights.map(weight => weight / sum);
  return { entailment: entailment!, neutral: neutral!, contradiction: contradiction! };
}

export function selectNli(scores: readonly ReturnType<typeof nliScores>[]): number | undefined {
  const ranked = scores.map((score, index) => ({ ...score, index })).sort((a, b) => b.entailment - a.entailment);
  const [winner, runnerUp] = ranked;
  if (!winner || winner.entailment < nliPolicy.entailmentFloor ||
      winner.entailment <= Math.max(winner.neutral, winner.contradiction) ||
      winner.entailment - (runnerUp?.entailment ?? 0) < nliPolicy.categoryMargin) return undefined;
  return winner.index;
}

export function createNliAdapter(infer: NliInfer, configuration: NliConfiguration): ModelAdapter {
  return {
    metadata: {
      id: 'mdeberta-nli', revision: nliArtifact.revision, category: 'rank', predictsStatement: false,
      scoreKind: 'nli-score',
      artifactBytes: Object.values(nliArtifact.files).reduce((total, file) => total + file.bytes, 0),
      configuration: JSON.stringify({
        configuration, hypotheses: 'eaeu-food-source-nli-v1', labels: nliLabels, ...nliPolicy, ...nliRuntime,
      }),
    },
    async predict(candidates, signal) {
      if (!candidates.length) return { status: 'abstained' };
      try {
        const premises = candidates.map(candidate => nliPremise(candidate, configuration));
        const pairs = [...new Set(premises)].flatMap(premise =>
          categories.map(category => ({ premise, hypothesis: nliHypotheses[category] })));
        const vectors: ReturnType<typeof nliScores>[] = [];
        for (let i = 0; i < pairs.length; i += nliRuntime.batchSize) {
          signal.throwIfAborted();
          const batch = pairs.slice(i, i + nliRuntime.batchSize);
          const logits = await infer(batch, signal);
          signal.throwIfAborted();
          if (logits.length !== batch.length) throw new Error('Unexpected mDeBERTa batch result length');
          vectors.push(...logits.map(nliScores));
        }
        const ranked = new Map<string, ReturnType<typeof nliScores>[]>();
        for (let i = 0; i < pairs.length; i += categories.length) {
          ranked.set(pairs[i]!.premise, vectors.slice(i, i + categories.length));
        }
        const predictions: Prediction[] = candidates.flatMap((candidate, index) => {
          const scores = ranked.get(premises[index]!)!;
          const selected = selectNli(scores);
          return categories.map((category, position) => ({
            candidateId: candidate.id, category, score: scores[position]!.entailment, selected: position === selected,
          }));
        });
        return { status: 'ok', predictions };
      } catch {
        return { status: 'failed', reason: 'inference' };
      }
    },
  };
}
