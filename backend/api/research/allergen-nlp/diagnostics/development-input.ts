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
const completeness = z.enum(['complete', 'partial', 'missing', 'unknown']);
const sourceQuality = z.strictObject({
  ingredients: completeness, warnings: completeness, sourceConflict: z.enum(['none', 'unverified', 'confirmed']),
});
export const developmentShardLimit = 80;
const record = z.strictObject({
  id: label, language: z.enum(['en', 'ru', 'kk', 'mixed']),
  scenarios: z.array(z.enum(['identity', 'derivative', 'precautionary', 'negation', 'ambiguous_origin', 'confounder', 'mixed'])).max(7),
  input: ingredientAnalysisInputShape,
  provenance: z.strictObject({ sourceId: label, familyId: label,
    sourceType: z.enum(['package', 'manufacturer', 'synthetic', 'open_food_facts', 'tazascan', 'other_approved']) }),
  reviewStatus: z.enum(['human_reviewed_development', 'assistance_exposed_reviewed_development', 'synthetic_unreviewed']),
  sourceQuality: sourceQuality.optional(),
  exposureStatus: z.literal('development_exposed'),
  expected: z.array(z.strictObject({ ...cell, mention: span, qualifier: span.optional() })).max(100),
  assessable: z.array(z.strictObject(cell)).max(15),
});

const schema = z.strictObject({
  schemaVersion: z.literal('multilingual-development-input-v1'),
  classification: z.enum(['human_reviewed_development', 'assistance_exposed_reviewed_development', 'synthetic_smoke']),
  datasetId: label,
  records: z.array(record).min(1).max(developmentShardLimit),
});

function supportsNegative(quality: z.infer<typeof sourceQuality>, statement: typeof statements[number]) {
  return quality.sourceConflict === 'none' &&
    (statement === 'precautionary' || quality.ingredients === 'complete') &&
    (statement === 'direct' || quality.warnings === 'complete');
}

export function parseDevelopmentDataset(raw: unknown) {
  const data = schema.parse(raw);
  if (new Set(data.records.map(row => row.id)).size !== data.records.length) throw Error('Duplicate development record ID');
  const synthetic = data.classification === 'synthetic_smoke';
  const completenessForSnapshot = (value: z.infer<typeof completeness>) => value === 'missing' ? 'unknown' : value;
  const fixtures: Fixture[] = data.records.map(row => {
    if (row.reviewStatus !== (synthetic ? 'synthetic_unreviewed' : data.classification) ||
        synthetic !== (row.provenance.sourceType === 'synthetic')) {
      throw Error('Development classification, provenance, and review status must agree');
    }
    const quality = row.sourceQuality && {
      ingredients: completenessForSnapshot(row.sourceQuality.ingredients), warnings: completenessForSnapshot(row.sourceQuality.warnings),
      sourceConflict: row.sourceQuality.sourceConflict,
    };
    const snapshot = createHybridSnapshot(row.input, quality);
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
    if (row.sourceQuality) {
      const quality = row.sourceQuality;
      const positives = new Set(expected.map(({ category, statement }) => `${category}:${statement}`));
      if (row.assessable.some(({ category, statement }) =>
        !positives.has(`${category}:${statement}`) && !supportsNegative(quality, statement))) {
        throw Error('Development assessment mask contains a negative unsupported by source quality');
      }
    }
    return { id: row.id, input: row.input, language: row.language, scenarios: row.scenarios, expected, assessable: row.assessable,
      ...(quality ? { quality } : {}) };
  });
  return { data, fixtures };
}
