import { createHybridFoundation } from './engine';
import type { HybridAnalysisRequest, RuleDetector, SemanticDetector } from './contracts';
import { fusionPolicyVersion, projectionVersion, referenceVersion } from './fusion-contracts';
import type { ContextRanker, ContextValidation, HybridFusionResult, Projection } from './fusion-contracts';
import { checkSemantic, prepareGrounding, rankPhrases, referenceOccurrences } from './grounding';
import { collectNativeOccurrences, mergeOccurrences, project } from './occurrences';
import { decideReferences, decideSemantic } from './policy';

type Unavailable = Extract<Projection, { status: 'not_evaluated' }>['reason'];
const unavailable = (reason: Unavailable): Projection => ({
  status: 'not_evaluated', version: projectionVersion, reviewRequired: true, reason,
});

export function createHybridFusion(detectors: Readonly<{ rules: RuleDetector; semantic: SemanticDetector; rankContexts?: ContextRanker }>) {
  const foundationEngine = createHybridFoundation(detectors);
  const { rankContexts } = detectors;
  return {
    async analyze(request: HybridAnalysisRequest): Promise<HybridFusionResult> {
      const { signal } = request;
      const foundation = await foundationEngine.analyze(request);
      const base = { policyVersion: fusionPolicyVersion, referenceVersion, foundation } as const;
      const blocked = (reason: Unavailable, contextValidation: ContextValidation = { status: 'not_needed' }): HybridFusionResult => ({
        ...base, ruleOccurrences: [], nativeEvidenceIssues: [], decisions: [], contextValidation,
        hybrid: unavailable(reason), referenceOnly: unavailable(reason),
      });
      if (signal?.aborted || foundation.status === 'cancelled') return blocked('cancelled');
      if (foundation.input.status !== 'valid') return blocked('invalid_input');
      const { snapshot } = foundation.input;
      const { rules, semantic } = foundation;
      if (rules.state === 'invalid_identity') return blocked('native_invalid');
      if (rules.state !== 'returned') return blocked('native_unavailable');
      if (rules.snapshotId !== snapshot.snapshotId) return blocked('native_invalid');
      if (rules.output.status === 'insufficient_data') return blocked('insufficient_data');

      const native = collectNativeOccurrences(snapshot, rules.output);
      const ruleOccurrences = mergeOccurrences(native.occurrences);
      if (native.issues.length) return {
        ...blocked('native_evidence_invalid'), ruleOccurrences, nativeEvidenceIssues: native.issues,
      };
      const grounding = prepareGrounding(snapshot);
      const references = decideReferences(referenceOccurrences(snapshot, grounding), ruleOccurrences, rules.output);
      const referenceOnly = project([...ruleOccurrences, ...references]);
      const ready = { ...base, ruleOccurrences, nativeEvidenceIssues: [], referenceOnly };
      const inactive = (hybrid: Projection): HybridFusionResult => ({
        ...ready, hybrid, contextValidation: { status: 'not_needed' }, decisions: [],
      });
      if (semantic.state === 'invalid_identity') return inactive(unavailable('semantic_invalid'));
      if (semantic.state === 'unsupported') return inactive(unavailable('semantic_unsupported'));
      if (semantic.state !== 'returned') return inactive(unavailable('semantic_failed'));
      if (semantic.snapshotId !== snapshot.snapshotId) return inactive(unavailable('semantic_invalid'));
      if (semantic.output.status === 'insufficient_data') return inactive(unavailable('insufficient_data'));
      if (semantic.output.status !== 'proposals') return inactive(project(ruleOccurrences));

      const checked = checkSemantic(snapshot, semantic.output, grounding);
      const context = await rankPhrases(checked, rankContexts, signal);
      if (signal?.aborted) return blocked('cancelled', context.status);
      const { decisions, additions } = decideSemantic(checked, ruleOccurrences, rules.output, context.assessment);
      return { ...ready, hybrid: project([...ruleOccurrences, ...additions]), contextValidation: context.status, decisions };
    },
  };
}
