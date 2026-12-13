import type { ModelAdapter } from './contracts';
import { configurations, diagnosticDecision, diagnosticPairs, diagnosticPolicies, rankDiagnosticPairs } from './nli-diagnostic-design';
import { nliArtifact, nliRuntime } from './mdeberta';
import type { NliInfer } from './mdeberta';

export const exploratoryBenchmark = {
  id: 'nli-atomic-diagnostics-transfer-v1',
  configuration: configurations[5], // C-atomic: declarative, separate identity and derivative heads
  policy: 'exploratory',
  batchSize: nliRuntime.batchSize,
  fixtureHash: 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57',
} as const;

export function createDiagnosticBenchmarkAdapter(infer: NliInfer): ModelAdapter {
  return {
    metadata: {
      id: exploratoryBenchmark.id, revision: nliArtifact.revision, category: 'rank', predictsStatement: false,
      scoreKind: 'nli-score',
      artifactBytes: Object.values(nliArtifact.files).reduce((sum, file) => sum + file.bytes, 0),
      configuration: JSON.stringify({ version: exploratoryBenchmark.id, ...exploratoryBenchmark.configuration,
        ...diagnosticPolicies[exploratoryBenchmark.policy], ...nliRuntime, batching: 'fixture-local-candidate-head-order' }),
    },
    async predict(candidates, signal) {
      if (!candidates.length) return { status: 'abstained' };
      try {
        const groups = candidates.map(candidate => diagnosticPairs({ term: candidate.span.quote, language: 'en' },
          exploratoryBenchmark.configuration));
        const flat = groups.flat();
        const logits: (readonly number[])[] = [];
        for (let i = 0; i < flat.length; i += exploratoryBenchmark.batchSize) {
          signal.throwIfAborted();
          const batch = flat.slice(i, i + exploratoryBenchmark.batchSize);
          const raw = await infer(batch, signal);
          if (raw.length !== batch.length) throw new Error('Exploratory benchmark batch length mismatch');
          logits.push(...raw);
        }
        signal.throwIfAborted();
        let offset = 0;
        const predictions = groups.flatMap((pairs, i) => {
          const ranking = rankDiagnosticPairs(pairs, logits.slice(offset, offset + pairs.length));
          offset += pairs.length;
          const selected = diagnosticDecision(ranking, exploratoryBenchmark.policy);
          return ranking.map(entry => ({
            candidateId: candidates[i]!.id, category: entry.category, score: entry.scores.entailment,
            selected: entry.category === selected,
          }));
        });
        return { status: 'ok', predictions };
      } catch {
        return { status: 'failed', reason: 'inference' };
      }
    },
  };
}
