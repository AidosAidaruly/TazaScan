import { enumerateCandidates } from '../candidates';
import { adapterResponse } from '../adapters';
import type { Fixture, Candidate } from '../contracts';
import type { createLocalE5Runtime } from '../engine/e5-runtime';
import { newPass, rankingDetails } from './attribution';
import type { PassTrace } from './attribution';

// Fixed diagnostic from the documented development discrepancy. This never alters scored submissions.
export async function diagnoseWheyBatch(fixture: Fixture, runtime: ReturnType<typeof createLocalE5Runtime>,
  observe: (trace: PassTrace | null) => void) {
  const { candidates } = enumerateCandidates(fixture.input);
  const target = candidates.find(c => c.span.field === 'ingredientsTextOriginal' && c.span.start === 20 && c.span.end === 32);
  if (fixture.id !== 'en-02' || !target || target.span.quote !== 'whey protein') throw Error('Unexpected batch diagnostic input');
  const filtered = candidates.filter(c => c.scope.kind !== 'unclear' && c.scope.kind !== 'negated');
  const peers = filtered.filter(c => c.id !== target.id);
  const parent = candidates.find(c => c.scope.kind === 'unclear')!;
  const arms: readonly (readonly [string, readonly Candidate[]])[] = [
    ['full', candidates], ['filtered', filtered], ['full_repeat', candidates], ['filtered_repeat', filtered],
    ['full_reversed', [...candidates].reverse()], ['filtered_reversed', [...filtered].reverse()],
    ['singleton', [target]], ['singleton_repeat', [target]], ['pair_short', [target, peers[0]!]],
    ['pair_wide', [target, parent]], ['four', [target, ...peers.slice(0, 3)]], ['eight', [target, ...peers.slice(0, 7)]],
  ];
  const output = [];
  let reference: number | undefined;
  for (const [name, group] of arms) {
    const trace = newPass();
    observe(trace);
    try {
      const parsed = adapterResponse.safeParse(await runtime.predict(group, AbortSignal.timeout(15_000)));
      const reply = parsed.success ? parsed.data.status : 'invalid_response';
      const rank = trace.ranks.find(row => row.candidateId === target.id);
      const details = rank ? rankingDetails(rank) : null;
      const targetEncoding = trace.batches.flatMap(({ texts, batch }) => {
        const index = texts.indexOf(`query: ${target.normalizedText}`);
        return index < 0 ? [] : [{ paddedWidth: batch.paddedWidth, batchSize: batch.size, row: batch.rows?.[index] }];
      })[0] ?? null;
      const milk = details?.categoryScores.milk;
      if (name === 'full') reference = milk;
      output.push({ name, candidates: group.map(c => c.id), reply, targetEncoding, details,
        absoluteMilkDeltaFromFull: milk !== undefined && reference !== undefined ? Math.abs(milk - reference) : null });
      if (reply === 'failed' || reply === 'invalid_response') break;
    } finally { observe(null); }
  }
  return { fixtureId: fixture.id, target: target.span, outputs: output };
}
