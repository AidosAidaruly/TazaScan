import { categories } from './contracts';
import type { Candidate, Category, ModelAdapter, Prediction } from './contracts';
import { nliScores } from './mdeberta';
import type { NliInfer, NliPair } from './mdeberta';
import { configurations, diagnosticPairs, rankDiagnosticPairs } from './nli-diagnostic-design';
import type { RankedCategory } from './nli-diagnostic-design';
import type { DiagnosticItem } from './nli-diagnostic-fixtures';

export const miniArtifacts = {
  fp32: {
    repository: 'MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli',
    revision: '0a71e92a985b6e1ad1828cf67ce9c459639c1dca',
    model: { name: 'model.onnx', bytes: 428127016, sha256: '79f8cda2b1230585a95ea0514a6f1bd21c5c986ba0529bb3261213a3e195fa6e' },
    config: { name: 'config.json', bytes: 921, sha256: 'e08b628c4d46c8601dda34ddb40a7857e5961870b80482382d420db6dfb6e00e' },
  },
  int8: {
    repository: 'onnx-community/multilingual-MiniLMv2-L6-mnli-xnli-ONNX',
    revision: 'ca5daf3d11b6c4b3143b1f4602a2edfb64c3ad7e',
    model: { name: 'model_int8.onnx', bytes: 107415176, sha256: '55614f3c7da74184742eaa0006b978744437aa91de9ba4913db42f94d7844a8f' },
    config: { name: 'community_config.json', bytes: 989, sha256: '3ebbbdf3c3803649b49715fd169207c0f42c4250dfea5dd304b1d8b8f745852a' },
  },
} as const;
export const miniTokenizer = {
  'tokenizer.json': { bytes: 17082854, sha256: 'b2116c05e7305eea30394284760789681c5b3440dd4cd9a8c77539da68f9e8a6' },
  'tokenizer_config.json': { bytes: 1255, sha256: '10dd51e1952b6725b3c65edd16411a4ffe97a6f61636f11a7505bcb0bdb6b360' },
} as const;
export const miniRuntime = {
  tokenizer: '0.1.3', onnxruntime: '1.24.3', provider: 'cpu', threads: 4, maxTokens: 128, maxBatch: 8,
} as const;
export const miniLabels = ['entailment', 'neutral', 'contradiction'] as const;
export type MiniArtifact = keyof typeof miniArtifacts;
export type MiniArm = 'concise' | 'atomic' | 'matched';
export const miniPolicies = {
  conservative: { floor: 0.82, margin: 0.20 },
  balanced: { floor: 0.64, margin: 0.14 },
} as const;
export type MiniPolicy = keyof typeof miniPolicies;
export type MiniConfiguration = { artifact: MiniArtifact; batchSize: 1 | 8; arm: MiniArm; policy: MiniPolicy };

export function verifyMiniLabels(config: { id2label?: unknown; label2id?: unknown }) {
  const forward = config.id2label as Record<number, unknown> | undefined;
  const reverse = config.label2id as Record<string, unknown> | undefined;
  if (!forward || !reverse || Object.keys(forward).length !== 3 || Object.keys(reverse).length !== 3 ||
      miniLabels.some((label, i) => forward[i] !== label || reverse[label] !== i)) {
    throw new Error('Unexpected MiniLM class mapping');
  }
}

export type MiniTokenizer = {
  encode(premise: string, options: { text_pair: string; add_special_tokens: true }):
    { ids: number[]; attention_mask: number[] };
};

export function encodeMiniBatch(tokenizer: MiniTokenizer, pairs: readonly NliPair[]) {
  if (!pairs.length || pairs.length > miniRuntime.maxBatch) throw new Error('Invalid MiniLM batch size');
  const encodings = pairs.map(({ premise, hypothesis }) =>
    tokenizer.encode(premise, { text_pair: hypothesis, add_special_tokens: true }));
  const lengths = encodings.map(row => row.ids.length);
  const width = Math.max(...lengths);
  if (width > miniRuntime.maxTokens) throw new Error('MiniLM pair exceeds benchmark token limit');
  const ids = new BigInt64Array(pairs.length * width).fill(1n); // XLM-R <pad>
  const mask = new BigInt64Array(ids.length);
  for (const [row, { ids: tokens, attention_mask: attention }] of encodings.entries()) {
    const separators = tokens.flatMap((token, index) => token === 2 ? [index] : []);
    if (tokens[0] !== 0 || tokens.at(-1) !== 2 || tokens.includes(1) ||
        separators.length !== 3 || separators[1] !== separators[0]! + 1 ||
        separators[1]! >= tokens.length - 2 || attention.length !== tokens.length || attention.some(value => value !== 1)) {
      throw new Error('Unexpected MiniLM pair special tokens or attention mask');
    }
    for (const [column, token] of tokens.entries()) {
      const index = row * width + column;
      ids[index] = BigInt(token);
      mask[index] = 1n;
    }
  }
  return { ids, mask, shape: [pairs.length, width], lengths };
}

export function miniPairs(item: Pick<DiagnosticItem, 'term' | 'context' | 'language'>, arm: MiniArm | 'context-control') {
  const config = arm === 'atomic' ? configurations[5] : arm === 'matched' ? configurations[6] : configurations[3];
  const pairs = diagnosticPairs(item, config);
  return arm === 'context-control' ? pairs.map(pair => ({
    ...pair, premise: `${pair.premise} Surrounding label text, for context only: ${JSON.stringify(item.context ?? item.term)}.`,
  })) : pairs;
}

export function miniDecision(ranking: readonly RankedCategory[], policy: MiniPolicy): Category | null {
  const [winner, second] = ranking;
  if (!winner) return null;
  const { floor, margin } = miniPolicies[policy];
  const { entailment, neutral, contradiction } = winner.scores;
  return entailment >= floor && entailment > Math.max(neutral, contradiction) &&
    entailment - (second?.scores.entailment ?? 0) >= margin ? winner.category : null;
}

export async function scoreMiniPairs(pairs: readonly NliPair[], infer: NliInfer, batchSize: number, signal: AbortSignal) {
  const logits: (readonly number[])[] = [];
  for (let start = 0; start < pairs.length; start += batchSize) {
    signal.throwIfAborted();
    const batch = pairs.slice(start, start + batchSize);
    const result = await infer(batch, signal);
    if (result.length !== batch.length) throw new Error('Unexpected MiniLM output row count');
    for (const row of result) nliScores(row);
    logits.push(...result);
  }
  signal.throwIfAborted();
  return logits;
}

function candidateLanguage(candidate: Candidate): DiagnosticItem['language'] {
  return candidate.languageHint === 'ru' || candidate.languageHint === 'kk' ? candidate.languageHint : 'en';
}

export function createMiniAdapter(infer: NliInfer, config: MiniConfiguration): ModelAdapter {
  const artifact = miniArtifacts[config.artifact];
  return {
    metadata: {
      id: 'multilingual-minilm-nli', revision: artifact.revision, category: 'rank', predictsStatement: false,
      scoreKind: 'nli-score', artifactBytes: artifact.model.bytes + artifact.config.bytes +
        Object.values(miniTokenizer).reduce((sum, file) => sum + file.bytes, 0),
      configuration: JSON.stringify({
        version: 'minilm-source-v1', ...config, graph: artifact.model.sha256, tokenizerFiles: miniTokenizer,
        ...miniPolicies[config.policy], ...miniRuntime, language: 'ru/kk hints, English fallback',
      }),
    },
    async predict(candidates, signal) {
      if (!candidates.length) return { status: 'abstained' };
      try {
        const groups = candidates.map(candidate => miniPairs({
          term: candidate.span.quote, language: candidateLanguage(candidate),
        }, config.arm));
        const logits = await scoreMiniPairs(groups.flat(), infer, config.batchSize, signal);
        let at = 0;
        const predictions: Prediction[] = groups.flatMap((group, index) => {
          const ranking = rankDiagnosticPairs(group, logits.slice(at, at + group.length));
          at += group.length;
          if (ranking.length !== categories.length) throw new Error('MiniLM category ranking is incomplete');
          const selected = miniDecision(ranking, config.policy);
          return ranking.map(row => ({
            candidateId: candidates[index]!.id, category: row.category, score: row.scores.entailment, selected: row.category === selected,
          }));
        });
        return { status: 'ok', predictions };
      } catch {
        return { status: 'failed', reason: 'inference' };
      }
    },
  };
}
