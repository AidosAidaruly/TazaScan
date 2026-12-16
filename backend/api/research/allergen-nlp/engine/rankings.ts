import { adapterResponse } from '../adapters';
import { categories } from '../contracts';
import type { Category } from '../contracts';
import { modelIdentity } from './contracts';
import type { SemanticCandidate, SemanticRuntime } from './contracts';
import { RuntimeFault } from './lifecycle';

export type SelectedRank = { category: Category; score: number };
export type RankingResult = { status: 'empty' | 'abstained' } | { status: 'ranked'; selected: Map<string, SelectedRank> };

export async function rankE5Candidates(runtime: SemanticRuntime, candidates: readonly SemanticCandidate[], signal: AbortSignal): Promise<RankingResult> {
  const payload = await runtime.predict(structuredClone(candidates), signal);
  signal.throwIfAborted();
  const response = adapterResponse.safeParse(payload);
  const invalid = () => { throw new RuntimeFault('invalid_model_response'); };
  if (!response.success) return invalid();
  if (response.data.status === 'failed') {
    if (response.data.reason === 'invalid_response') return invalid();
    const fault = { inference: 'inference_error', timeout: 'inference_timeout', unavailable: 'model_unavailable' } as const;
    throw new RuntimeFault(runtime.failure() ?? fault[response.data.reason]);
  }
  if (response.data.status === 'abstained') return { status: 'abstained' };
  if (!response.data.predictions.length) return { status: 'empty' };

  const ids = new Set(candidates.map(candidate => candidate.id));
  const ranked = new Map<string, Map<Category, { score: number; selected: boolean }>>();
  for (const prediction of response.data.predictions) {
    const { candidateId, category, score, selected, statement } = prediction;
    if (!ids.has(candidateId) || statement !== undefined || score === undefined || Math.abs(score) > 1 || selected === undefined) return invalid();
    const scores = ranked.get(candidateId) ?? new Map();
    if (scores.has(category)) return invalid();
    scores.set(category, { score, selected });
    ranked.set(candidateId, scores);
  }
  const selected = new Map<string, SelectedRank>();
  for (const candidate of candidates) {
    const scores = ranked.get(candidate.id);
    if (!scores || scores.size !== categories.length) return invalid();
    const winners = categories.filter(category => scores.get(category)?.selected);
    if (winners.length > 1) return invalid();
    const [category] = winners;
    if (!category) continue;
    const { score } = scores.get(category)!;
    if (score < modelIdentity.decision.minimum || categories.some(rival => rival !== category &&
      score - scores.get(rival)!.score < modelIdentity.decision.margin)) return invalid();
    selected.set(candidate.id, { category, score });
  }
  return { status: 'ranked', selected };
}
