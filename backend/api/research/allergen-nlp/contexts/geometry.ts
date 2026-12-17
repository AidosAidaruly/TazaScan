import { e5Runtime, formatE5Text } from '../e5';
import { startE5Process } from '../e5-process';
import type { E5Batch } from '../e5-process';
import { descriptionBatch } from '../representations/config';
import { embeddingHash } from '../representations/experiment';
import type { runRepresentations } from '../representations/experiment';

type Run = Awaited<ReturnType<typeof runRepresentations>>;

export async function geometryDiagnostic(artifactDir: string, runtimeDir: string, run: Run) {
  let lastBatch: E5Batch | undefined;
  const worker = startE5Process(artifactDir, runtimeDir, { recordBatches: false,
    observeBatch: (_, batch) => { lastBatch = batch; } });
  const signal = () => AbortSignal.timeout(15_000);
  async function encode(texts: readonly string[], width?: number) {
    lastBatch = undefined;
    const vectors = await worker.embed(texts, signal(), width);
    if (!lastBatch) throw Error('Missing diagnostic batch observations');
    const batch = lastBatch as E5Batch;
    return { vectors, manifest: { ...batch, vectorHash: embeddingHash(vectors) } };
  }
  async function widths(texts: readonly string[], forced: readonly number[]) {
    const natural = await encode(texts);
    const runs = [];
    for (const width of [undefined, ...forced]) {
      const original = width === undefined ? natural : await encode(texts, width);
      const repeated = await encode(texts, width);
      let maxAbsDeltaFromNatural = 0;
      for (const [i, vector] of original.vectors.entries()) {
        for (let j = 0; j < vector.length; j++) {
          maxAbsDeltaFromNatural = Math.max(maxAbsDeltaFromNatural, Math.abs(vector[j]! - natural.vectors[i]![j]!));
        }
      }
      runs.push({ first: original.manifest, repeat: repeated.manifest, maxAbsDeltaFromNatural,
        sameActiveEncodingAsNatural: natural.manifest.activeEncodingHash === original.manifest.activeEncodingHash,
        repeatMatches: original.manifest.vectorHash === repeated.manifest.vectorHash &&
          original.manifest.activeEncodingHash === repeated.manifest.activeEncodingHash });
    }
    return { texts, runs };
  }
  try {
    await worker.initialize(signal());
    const prototype = await widths(descriptionBatch('en').map(formatE5Text), [55, 59]);
    const native = run.manifests.find(m => m.phase === 'prototype' && m.key === 'en-original');
    const anchors = new Map(run.manifests.filter(m => m.phase === 'raw' && m.arm === 'A' && m.mode === 'record' &&
      /:A:\d+$/u.test(m.key)).map(m => [m.key, m]));
    const leaf = run.manifests.find(m => {
      if (m.phase !== 'raw' || m.arm !== 'A' || m.mode !== 'record' || !/:B:\d+$/u.test(m.key)) return false;
      const anchor = anchors.get(m.key.replace(/:B:(\d+)$/u, ':A:$1'));
      return anchor && m.batch.size === anchor.batch.size && JSON.stringify(m.texts) !== JSON.stringify(anchor.texts);
    });
    const anchor = leaf && anchors.get(leaf.key.replace(/:B:(\d+)$/u, ':A:$1'));
    const common = anchor && leaf && Math.max(anchor.batch.paddedWidth ?? 0, leaf.batch.paddedWidth ?? 0);
    const candidate = leaf && anchor && common ? { anchorKey: anchor.key, leafKey: leaf.key, commonWidth: common,
      anchor: await widths(anchor.texts, [common]), leaf: await widths(leaf.texts, [common]) } : null;
    // Native text deduplication can make the row count differ in every possible pair.
    // In that case use candidate-aligned rows as a separate diagnostic, never for scoring.
    const selected = candidate ? undefined : run.results.A?.traces.find(row =>
      row.contexts?.slice(0, e5Runtime.batchSize).some(item => item.leaf !== item.anchor.normalizedText));
    const aligned = selected?.contexts?.slice(0, e5Runtime.batchSize);
    let alignedCandidate = null;
    if (aligned?.length) {
      const anchorTexts = aligned.map(item => formatE5Text(item.anchor.normalizedText));
      const leafTexts = aligned.map(item => formatE5Text(item.leaf));
      const a = await encode(anchorTexts);
      const b = await encode(leafTexts);
      const commonWidth = Math.max(a.manifest.paddedWidth!, b.manifest.paddedWidth!);
      alignedCandidate = { fixtureId: selected!.id, candidateIds: aligned.map(item => item.anchor.id), commonWidth,
        anchor: await widths(anchorTexts, [commonWidth]), leaf: await widths(leafTexts, [commonWidth]) };
    }
    return { status: 'completed', nativePaddedWidth: native?.batch.paddedWidth ?? null, prototype, candidate, alignedCandidate } as const;
  } catch (error) {
    return { status: 'failed', reason: worker.failureKind ?? 'diagnostic_error',
      detail: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : null } as const;
  } finally {
    worker.close();
    await worker.exited;
  }
}
