import { createHash } from 'node:crypto';
import { z } from 'zod';
import { selectIngredientSources } from '../../../src/allergens/ingredient-source';
import { candidateLimits, withinSourceLimits } from '../candidates';
import { ingredientAnalysisInputShape } from '../engine/engine';
import { hybridSnapshotVersion } from './contracts';
import type { HybridSnapshot, SnapshotError } from './contracts';

const completeness = z.enum(['complete', 'partial', 'unknown']).default('unknown');
const qualityShape = z.strictObject({
  ingredients: completeness,
  warnings: completeness,
  sourceConflict: z.enum(['none', 'unverified', 'confirmed', 'unknown']).default('unknown'),
});

function freezeTree<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

export function createHybridSnapshot(input: unknown, quality: unknown = {}):
  { status: 'valid'; snapshot: HybridSnapshot } | { status: 'invalid'; reason: SnapshotError } {
  if (input && typeof input === 'object' && 'ingredients' in input &&
      Array.isArray(input.ingredients) && input.ingredients.length > candidateLimits.sourceCount) {
    return { status: 'invalid', reason: 'source_limit' };
  }
  // The shared parser copies only bounded array slots and retains immutable string values.
  const parsed = ingredientAnalysisInputShape.safeParse(input);
  if (!parsed.success) return { status: 'invalid', reason: 'invalid_input' };
  if (!withinSourceLimits(parsed.data)) return { status: 'invalid', reason: 'source_limit' };
  const metadata = qualityShape.safeParse(quality);
  if (!metadata.success) return { status: 'invalid', reason: 'invalid_quality' };

  const selection = selectIngredientSources(parsed.data);
  const { productId, inputRevision } = selection;
  const { ingredients, warnings, sourceConflict } = metadata.data;
  const snapshotId = createHash('sha256').update(JSON.stringify([
    hybridSnapshotVersion, productId, inputRevision, ingredients, warnings, sourceConflict,
  ])).digest('hex');
  return { status: 'valid', snapshot: freezeTree({
    version: hybridSnapshotVersion, productId, inputRevision, snapshotId,
    input: parsed.data, selection, quality: metadata.data,
  }) };
}
