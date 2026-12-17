import { z } from 'zod';
import { categories, statements } from '../contracts';
import type { Fixture } from '../contracts';
import { ingredientAnalysisInputShape } from '../engine/engine';
import { createHybridSnapshot } from '../hybrid/snapshot';
import { isOriginalSpan } from '../hybrid/occurrences';

const label = z.string().trim().min(1).max(160);
const offsets = { start: z.int().nonnegative(), end: z.int().positive(), quote: z.string().min(1).max(10_000) };
const span = z.discriminatedUnion('field', [
  z.strictObject({ field: z.literal('ingredientsTextOriginal'), ...offsets }),
  z.strictObject({ field: z.literal('ingredientsTextRu'), ...offsets }),
  z.strictObject({ field: z.literal('ingredients'), index: z.int().nonnegative(), ...offsets }),
]);
const cell = { category: z.enum(categories), statement: z.enum(statements) };
const record = z.strictObject({
  id: label, language: z.enum(['en', 'ru', 'kk', 'mixed']),
  scenarios: z.array(z.enum(['identity', 'derivative', 'precautionary', 'negation', 'ambiguous_origin', 'confounder', 'mixed'])).max(7),
  input: ingredientAnalysisInputShape,
  provenance: z.strictObject({ sourceId: label, familyId: label, sourceType: z.enum(['package', 'manufacturer', 'synthetic']) }),
  reviewStatus: z.enum(['human_reviewed_development', 'synthetic_unreviewed']),
  exposureStatus: z.literal('development_exposed'),
  expected: z.array(z.strictObject({ ...cell, mention: span, qualifier: span.optional() })).max(100),
  assessable: z.array(z.strictObject(cell)).max(15),
});

const schema = z.strictObject({
  schemaVersion: z.literal('multilingual-development-input-v1'),
  classification: z.enum(['human_reviewed_development', 'synthetic_smoke']),
  datasetId: label,
  records: z.array(record).min(1).max(80),
});

export function parseDevelopmentDataset(raw: unknown) {
  const data = schema.parse(raw);
  if (new Set(data.records.map(row => row.id)).size !== data.records.length) throw Error('Duplicate development record ID');
  const synthetic = data.classification === 'synthetic_smoke';
  const fixtures: Fixture[] = data.records.map(row => {
    if (synthetic !== (row.reviewStatus === 'synthetic_unreviewed') || synthetic !== (row.provenance.sourceType === 'synthetic')) {
      throw Error('Development classification, provenance, and review status must agree');
    }
    const snapshot = createHybridSnapshot(row.input);
    if (snapshot.status !== 'valid') throw Error('Invalid development ingredient snapshot');
    const mask = new Set(row.assessable.map(({ category, statement }) => `${category}:${statement}`));
    if (mask.size !== row.assessable.length) throw Error('Duplicate development assessment cell');
    const expected = row.expected.map(({ qualifier, ...finding }) => {
      const { statement, category, mention } = finding;
      if (!mask.has(`${category}:${statement}`) || !isOriginalSpan(snapshot.snapshot, mention) ||
          (statement === 'precautionary' && !qualifier) || (qualifier && !isOriginalSpan(snapshot.snapshot, qualifier))) {
        throw Error('Development finding has invalid evidence, qualifier, or assessment mask');
      }
      return { ...finding, ...(qualifier ? { qualifier } : {}) };
    });
    return { id: row.id, input: row.input, language: row.language, scenarios: row.scenarios, expected, assessable: row.assessable };
  });
  return { data, fixtures };
}
