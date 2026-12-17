import { categories } from './contracts';
import type { AdapterResponse, Candidate, ModelAdapter, Prediction } from './contracts';

export const e5Artifact = {
  repository: 'Xenova/multilingual-e5-small',
  revision: '761b726dd34fb83930e26aab4e9ac3899aa1fa78',
  upstreamRevision: '614241f622f53c4eeff9890bdc4f31cfecc418b3',
  dimensions: 384,
  files: {
    'model_quantized.onnx': { bytes: 118308185, sha256: 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193' },
    'tokenizer.json': { bytes: 17082730, sha256: '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39' },
    'tokenizer_config.json': { bytes: 443, sha256: 'a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b' },
  },
} as const;

// Concepts drawn from TR CU 022/2011 §4.4 and CFIA's ingredient examples.
// These are prototype inputs, not exact-match vocabulary or fixture labels.
export const e5Descriptions = {
  version: 'eaeu-cfia-food-sources-v1',
  categories: {
    milk: 'Dairy milk from mammals and dairy ingredients such as cream, butter, cheese, whey, casein and milk protein.',
    soy: 'Soybean and ingredients made from soybeans, including tofu, soy protein, soy flour and soy lecithin.',
    egg: 'Bird eggs and egg ingredients such as egg white, egg yolk, dried egg and egg albumin.',
    gluten_cereals: 'Wheat, rye, barley, oats and their hybrids, and cereal ingredients such as wheat flour, semolina and barley malt.',
    peanut: 'Peanut or groundnut, including peanut flour, peanut butter and other ingredients made from peanuts.',
  },
  confounders: [
    'A plant-based substitute for milk or egg, including drinks and creams made from coconut, rice or almonds.',
    'An emulsifier, vegetable oil, starch or protein with no named botanical source.',
    'Other nuts or seeds such as almond, hazelnut, walnut, cashew and sesame.',
    'Fruit, vegetables, herbs, salt, sugar or water used as ordinary food ingredients.',
  ],
} as const;

// Frozen before inference. The ablations remove one gate at a time.
export const e5Policies = {
  initial: { minimum: 0.82, margin: 0.025 },
  'no-margin': { minimum: 0.82, margin: 0 },
  'no-threshold': { minimum: -1, margin: 0.025 },
} as const;
export type E5Policy = keyof typeof e5Policies;
export type Embedding = ArrayLike<number>;
export type Embed = (texts: readonly string[], signal: AbortSignal) => Promise<readonly Embedding[]>;
export type E5RankingObservation = Readonly<{
  candidateId: string;
  categoryScores: readonly number[];
  confounderScores: readonly number[];
  selectedIndex: number | undefined;
}>;

export const e5Runtime = {
  tokenizer: '0.1.3', onnxruntime: '1.24.3', provider: 'cpu', threads: 4, maxTokens: 512, batchSize: 16,
} as const;

export const formatE5Text = (text: string) => 'query: ' + text;

export function normalize(vector: Embedding): Embedding {
  let squares = 0;
  for (let i = 0; i < vector.length; i++) squares += vector[i]! ** 2;
  const norm = Math.sqrt(squares);
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Invalid E5 embedding norm');
  return Float64Array.from(vector, value => value / norm);
}

export function meanPool(hidden: Float32Array, mask: readonly number[], dimensions: number): Embedding {
  if (!Number.isSafeInteger(dimensions) || dimensions < 1 || hidden.length !== mask.length * dimensions) {
    throw new Error('Invalid E5 tensor dimensions');
  }
  const pooled = new Float64Array(dimensions);
  let count = 0;
  for (const [token, active] of mask.entries()) {
    if (active !== 0 && active !== 1) throw new Error('Invalid E5 attention mask');
    if (!active) continue;
    for (let dim = 0; dim < dimensions; dim++) pooled[dim] = pooled[dim]! + hidden[token * dimensions + dim]!;
    count++;
  }
  if (!count) throw new Error('Empty E5 attention mask');
  return normalize(pooled.map(value => value / count));
}

export function cosine(left: Embedding, right: Embedding): number {
  if (left.length !== right.length) throw new Error('Mismatched E5 vector dimensions');
  let score = 0;
  for (let i = 0; i < left.length; i++) score += left[i]! * right[i]!;
  return Math.max(-1, Math.min(1, score));
}

export function selectE5(scores: readonly number[], confounders: readonly number[], policy: E5Policy): number | undefined {
  const { minimum, margin } = e5Policies[policy];
  const best = Math.max(...scores);
  const index = scores.indexOf(best);
  const rival = Math.max(...scores.filter((_, i) => i !== index), ...confounders);
  return best >= minimum && best > rival && best - rival >= margin ? index : undefined;
}

export function createE5Adapter(embed: Embed, policy: E5Policy = 'initial',
  observeRanking?: (observation: E5RankingObservation) => void,
  experimentalPrototypes?: readonly Embedding[]): ModelAdapter & {
  prepare(signal: AbortSignal): Promise<void>;
} {
  let prototypes: readonly Embedding[] | undefined;
  let pending: Promise<readonly Embedding[]> | undefined;
  const descriptions = [...categories.map(id => e5Descriptions.categories[id]), ...e5Descriptions.confounders];

  async function vectors(texts: readonly string[], signal: AbortSignal): Promise<readonly Embedding[]> {
    signal.throwIfAborted();
    const embeddings = await embed(texts.map(formatE5Text), signal);
    signal.throwIfAborted();
    if (embeddings.length !== texts.length || embeddings.some(vector => vector.length !== e5Artifact.dimensions)) {
      throw new Error('Invalid E5 embedding shape');
    }
    return embeddings.map(normalize);
  }

  async function prepare(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    if (prototypes) return;
    if (experimentalPrototypes) {
      if (experimentalPrototypes.length !== descriptions.length ||
          experimentalPrototypes.some(vector => vector.length !== e5Artifact.dimensions)) {
        throw new Error('Invalid experimental E5 prototype shape');
      }
      prototypes = experimentalPrototypes.map(normalize);
      return;
    }
    pending ??= vectors(descriptions, signal).finally(() => { pending = undefined; });
    prototypes = await pending;
    signal.throwIfAborted();
  }

  return {
    metadata: {
      id: 'e5-small', revision: e5Artifact.revision, category: 'rank', predictsStatement: false,
      scoreKind: 'cosine-similarity',
      artifactBytes: Object.values(e5Artifact.files).reduce((bytes, item) => bytes + item.bytes, 0),
      configuration: JSON.stringify({ descriptions: e5Descriptions.version, policy, ...e5Policies[policy], ...e5Runtime }),
    },
    prepare,
    async predict(candidates: readonly Candidate[], signal: AbortSignal): Promise<AdapterResponse> {
      if (!candidates.length) return { status: 'abstained' };
      try {
        await prepare(signal);
        const texts = [...new Set(candidates.map(candidate => candidate.normalizedText))];
        const byText = new Map<string, Embedding>();
        for (let i = 0; i < texts.length; i += e5Runtime.batchSize) {
          const batch = texts.slice(i, i + e5Runtime.batchSize);
          const values = await vectors(batch, signal);
          batch.forEach((text, index) => byText.set(text, values[index]!));
        }
        const predictions: Prediction[] = [];
        for (const candidate of candidates) {
          const scores = prototypes!.map(vector => cosine(byText.get(candidate.normalizedText)!, vector));
          const positive = scores.slice(0, categories.length);
          const confounders = scores.slice(categories.length);
          const selected = selectE5(positive, confounders, policy);
          categories.forEach((category, index) => {
            predictions.push({ candidateId: candidate.id, category, score: positive[index]!, selected: index === selected });
          });
          if (observeRanking) {
            try {
              observeRanking({ candidateId: candidate.id, categoryScores: positive, confounderScores: confounders, selectedIndex: selected });
            } catch { /* Diagnostic observers cannot change the adapter outcome. */ }
          }
        }
        // Unselected rankings let the shared runner report case-level abstention
        // and retain diagnostics without dropping classified candidates' IDs.
        return { status: 'ok', predictions };
      } catch {
        return { status: 'failed', reason: 'inference' };
      }
    },
  };
}
