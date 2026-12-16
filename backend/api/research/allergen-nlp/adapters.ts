import { z } from 'zod';
import { categories, statements } from './contracts';
import type { AdapterMetadata, Category, ModelAdapter } from './contracts';

const prediction = z.strictObject({
  candidateId: z.string().min(1),
  category: z.enum(categories),
  statement: z.enum(statements).optional(),
  score: z.number().optional(),
  selected: z.boolean().optional(),
});

export const adapterMetadata = z.strictObject({
  id: z.string().min(1),
  revision: z.string().min(1),
  configuration: z.string().min(1),
  category: z.enum(['match', 'rank', 'classify']),
  predictsStatement: z.boolean(),
  scoreKind: z.enum(['lexical-match', 'cosine-similarity', 'nli-score', 'model-score', 'none']),
  artifactBytes: z.int().nonnegative().nullable(),
});

export const adapterResponse = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('ok'), predictions: z.array(prediction).max(2_560) }),
  z.strictObject({ status: z.literal('abstained') }),
  z.strictObject({ status: z.literal('failed'), reason: z.enum(['unavailable', 'inference', 'invalid_response', 'timeout']) }),
]);

// Small, independent exact-match control. The production vocabulary is intentionally outside this experiment.
const terms = new Map<string, Category>([
  ['milk', 'milk'], ['молоко', 'milk'], ['сүт', 'milk'],
  ['soy', 'soy'], ['соя', 'soy'], ['соя бұршақтары', 'soy'],
  ['egg', 'egg'], ['яйцо', 'egg'], ['жұмыртқа', 'egg'],
  ['wheat', 'gluten_cereals'], ['пшеница', 'gluten_cereals'], ['бидай', 'gluten_cereals'],
  ['peanut', 'peanut'], ['арахис', 'peanut'], ['жержаңғақ', 'peanut'],
]);
const lexicalMetadata: AdapterMetadata = {
  id: 'lexical-control', revision: '1', configuration: 'exact-normalized-span-v1',
  category: 'match', predictsStatement: false, scoreKind: 'lexical-match', artifactBytes: null,
};

export const lexicalAdapter: ModelAdapter = {
  metadata: lexicalMetadata,
  async predict(candidates) {
    return {
      status: 'ok',
      predictions: candidates.flatMap(candidate => {
        const category = terms.get(candidate.normalizedText);
        return category ? [{ candidateId: candidate.id, category, score: 1 }] : [];
      }),
    };
  },
};

// Exercises the adapter pipeline with independent fixed responses. It receives no expected labels.
export const stubAdapter: ModelAdapter = {
  metadata: {
    id: 'deterministic-stub', revision: '1', configuration: 'fixed-engineering-responses-v1',
    category: 'classify', predictsStatement: false, scoreKind: 'none', artifactBytes: null,
  },
  async predict(candidates) {
    const predictions = candidates.flatMap(candidate => {
      const category = terms.get(candidate.normalizedText);
      if (category) return [{ candidateId: candidate.id, category }];
      // Deliberately invalid claims on real spans to check model-independent scope gates in tests.
      if (candidate.normalizedText === 'generic emulsifier') {
        return [{ candidateId: candidate.id, category: 'soy' as const }];
      }
      return [];
    });
    return predictions.length ? { status: 'ok', predictions } : { status: 'abstained' };
  },
};
