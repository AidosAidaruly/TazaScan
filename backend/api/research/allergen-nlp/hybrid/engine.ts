import { performance } from 'node:perf_hooks';
import { isDeepStrictEqual } from 'node:util';
import { ruleBasedMethodologyVersion } from '../../../src/allergens/rule-based-detector';
import { engineVersion, modelIdentity } from '../engine/contracts';
import type { SemanticAnalysisResult } from '../engine/contracts';
import { hybridFoundationVersion } from './contracts';
import type {
  HybridAnalysisRequest, HybridFoundationResult, HybridSnapshot, IntegrityFault, RuleDetector, RulePhase,
  SemanticDetector, SemanticPhase,
} from './contracts';
import { createHybridSnapshot } from './snapshot';

function identityFaults(
  snapshot: HybridSnapshot,
  result: { productId: string | null; inputRevision: string | null },
  allowMissing = false,
): IntegrityFault[] {
  const faults: IntegrityFault[] = [];
  if (result.productId !== snapshot.productId && !(allowMissing && result.productId === null)) {
    faults.push('product_id_mismatch');
  }
  if (result.inputRevision !== snapshot.inputRevision && !(allowMissing && result.inputRevision === null)) {
    faults.push('input_revision_mismatch');
  }
  return faults;
}

function runRules(detect: RuleDetector, snapshot: HybridSnapshot): RulePhase {
  try {
    const output = structuredClone(detect(snapshot.input));
    if (!output || !Array.isArray(output.findings) || !output.coverage ||
        !['completed', 'needs_review', 'insufficient_data'].includes(output.status)) {
      return { state: 'failed', reason: 'invalid_detector_response' };
    }
    const faults = identityFaults(snapshot, output);
    if (output.mode !== 'rules' || output.methodologyVersion !== ruleBasedMethodologyVersion ||
        output.findings.some(finding => finding.method !== 'rule' || finding.methodologyVersion !== ruleBasedMethodologyVersion)) {
      faults.push('method_identity_mismatch');
    }
    return faults.length ? { state: 'invalid_identity', faults } : { state: 'returned', snapshotId: snapshot.snapshotId, output };
  } catch {
    return { state: 'failed', reason: 'detector_exception' };
  }
}

function inspectSemantic(snapshot: HybridSnapshot, result: SemanticAnalysisResult): SemanticPhase {
  const output = structuredClone(result);
  if (!output || !Array.isArray(output.proposals) || !output.coverage ||
      !['proposals', 'empty', 'abstained', 'insufficient_data', 'unsupported_input', 'failed'].includes(output.status) ||
      (output.status === 'proposals') !== (output.proposals.length > 0) ||
      output.proposals.some(proposal => proposal?.kind !== 'semantic_proposal' || proposal.reviewRequired !== true)) {
    return { state: 'failed', reason: 'invalid_detector_response' };
  }
  // A native semantic failure or early input rejection can precede fingerprinting.
  // Such a result is diagnostic only when its identity is unavailable.
  const faults = identityFaults(snapshot, output, output.status === 'failed' || output.status === 'unsupported_input');
  if (output.engineVersion !== engineVersion || !isDeepStrictEqual(output.model, modelIdentity) ||
      output.proposals.some(proposal => proposal.modelRevision !== modelIdentity.revision ||
        proposal.configurationVersion !== modelIdentity.configurationVersion)) {
    faults.push('method_identity_mismatch');
  }
  if (faults.length) return { state: 'invalid_identity', faults };
  if (output.status === 'failed') {
    return { state: 'failed', reason: output.reason, output,
      identity: output.productId === null || output.inputRevision === null ? 'unavailable' : 'matched' };
  }
  if (output.status === 'unsupported_input') {
    return { state: 'unsupported', output,
      identity: output.productId === null || output.inputRevision === null ? 'unavailable' : 'matched' };
  }
  return { state: 'returned', snapshotId: snapshot.snapshotId, output };
}

function runSemantic(detect: SemanticDetector, snapshot: HybridSnapshot, signal?: AbortSignal): Promise<SemanticPhase> {
  return new Promise(resolve => {
    let settled = false;
    function finish(phase: SemanticPhase) {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', cancel);
      resolve(phase);
    }
    function cancel() { finish({ state: 'cancelled', reason: 'caller_cancelled' }); }
    if (signal?.aborted) { cancel(); return; }
    signal?.addEventListener('abort', cancel, { once: true });
    // Consume late rejections too. A completed or cancelled request cannot publish again.
    void (async () => {
      try {
        const output = await detect({ input: snapshot.input, ...(signal ? { signal } : {}) });
        if (!settled) finish(inspectSemantic(snapshot, output));
      } catch {
        finish({ state: 'failed', reason: 'detector_exception' });
      }
    })();
  });
}

export function createHybridFoundation(detectors: Readonly<{ rules: RuleDetector; semantic: SemanticDetector }>) {
  const { rules: detectRules, semantic: detectSemantic } = detectors;
  return {
    async analyze({ input, quality, signal }: HybridAnalysisRequest): Promise<HybridFoundationResult> {
      const start = performance.now();
      const snapshot = createHybridSnapshot(input, quality);
      let rules: RulePhase = { state: 'skipped', reason: 'invalid_snapshot' };
      let semantic: SemanticPhase = { state: 'skipped', reason: 'invalid_snapshot' };
      let rulesMs: number | null = null;
      let semanticMs: number | null = null;
      if (snapshot.status === 'valid') {
        rules = semantic = { state: 'skipped', reason: 'caller_cancelled' };
        if (!signal?.aborted) {
          const rulesStart = performance.now();
          rules = runRules(detectRules, snapshot.snapshot);
          rulesMs = performance.now() - rulesStart;
        }
        if (!signal?.aborted) {
          const semanticStart = performance.now();
          semantic = await runSemantic(detectSemantic, snapshot.snapshot, signal);
          if (signal?.aborted) semantic = { state: 'cancelled', reason: 'caller_cancelled' };
          semanticMs = performance.now() - semanticStart;
        }
      }

      const ruleCoverage = rules.state === 'returned' ? rules.output.coverage : null;
      const semanticOutput = 'output' in semantic ? semantic.output : null;
      const semanticCoverage = semanticOutput?.coverage ?? null;
      const ruleField = ruleCoverage?.sourceField;
      const semanticField = semanticCoverage?.source?.field;
      const invalidIdentity = rules.state === 'invalid_identity' || semantic.state === 'invalid_identity';
      const cancelled = signal?.aborted || semantic.state === 'cancelled';
      const nativeFallback = !cancelled && rules.state === 'returned' &&
        (semantic.state === 'failed' || semantic.state === 'invalid_identity');
      const status = snapshot.status === 'invalid' ? 'invalid_input' : cancelled ? 'cancelled' :
        invalidIdentity ? 'integrity_fault' : nativeFallback ? 'native_fallback' :
        rules.state === 'returned' ? 'phases_returned' : 'failed';
      const semanticEligibility = semanticOutput?.status === 'unsupported_input' || semanticOutput?.status === 'insufficient_data'
        ? 'ineligible' : semanticField && (semantic.state === 'returned' ||
          (semantic.state === 'failed' && 'identity' in semantic && semantic.identity === 'matched')) ? 'eligible' : 'unknown';
      return {
        version: hybridFoundationVersion, status, input: snapshot, rules, semantic,
        semanticUse: 'review_only', fusion: 'not_implemented',
        coverage: {
          rules: ruleCoverage, semantic: semanticCoverage, semanticEligibility,
          sourceComparison: ruleField && semanticField ? ruleField === semanticField ? 'same_field' : 'different_fields' : 'not_comparable',
        },
        diagnostics: { semanticInvoked: semanticMs !== null, nativeFallback, rulesMs, semanticMs, totalMs: performance.now() - start },
      };
    },
  };
}
