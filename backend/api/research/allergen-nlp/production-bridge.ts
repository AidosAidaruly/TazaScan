import { performance } from 'node:perf_hooks';
import { analyzeAllergensWithRules, ruleBasedMethodologyVersion } from '../../src/allergens/rule-based-detector';
import type { AllergenAnalysisInput, AllergenAnalysisResult, AllergenEvidence } from '../../src/allergens/types';
import { verifySpan } from './benchmark';
import type { CaseResult } from './benchmark';
import { categories } from './contracts';
import type { Finding, Span } from './contracts';

export type ProductionCase = CaseResult & {
  native: AllergenAnalysisResult | null;
  nativeEvidence: { valid: number; total: number };
  unmappedQualifierCount: number;
  detectorMs: number;
};

function location({ field, index, start, end, quote }: AllergenEvidence): Span {
  return field === 'ingredients' ? { field, index, start, end, quote } : { field, start, end, quote };
}

export function evaluateProduction(
  id: string, input: AllergenAnalysisInput, detect = analyzeAllergensWithRules,
): ProductionCase {
  const start = performance.now();
  const base = { id, candidates: [], proposals: [], rejectedPredictions: 0, inference: null };
  let native: AllergenAnalysisResult;
  try {
    native = detect(input);
  } catch {
    return {
      ...base, native: null, nativeEvidence: { valid: 0, total: 0 }, unmappedQualifierCount: 0,
      diagnostics: [], findings: [], outcome: { status: 'failed', failure: 'inference' },
      detectorMs: performance.now() - start,
    };
  }
  const detectorMs = performance.now() - start;
  if (native.mode !== 'rules' || native.methodologyVersion !== ruleBasedMethodologyVersion) {
    throw new Error(`Unexpected production methodology for ${id}`);
  }

  const findings: Finding[] = [];
  const nativeEvidence = { valid: 0, total: 0 };
  let unmappedQualifierCount = 0;
  for (const group of native.findings) {
    const category = categories.find(value => value === group.categoryId);
    if (!category) throw new Error(`Unmapped production category for ${id}: ${group.categoryId}`);
    const qualifiers = group.evidence.filter(evidence => evidence.role === 'qualifier');
    let current: { mention: Span; qualifier?: Span } | undefined;
    const mentions: NonNullable<typeof current>[] = [];
    for (const evidence of group.evidence) {
      nativeEvidence.total++;
      if (verifySpan(input, evidence)) nativeEvidence.valid++;
      if (evidence.role === 'mention') {
        current = { mention: location(evidence) };
        mentions.push(current);
      } else if (evidence.role === 'qualifier' && current && !current.qualifier) {
        current.qualifier = location(evidence);
      }
    }
    for (const { mention, qualifier: ordered } of mentions) {
      const qualifier = group.statement === 'precautionary' && qualifiers.length === 1 ? location(qualifiers[0]!) : ordered;
      if (group.statement === 'precautionary' && !qualifier) unmappedQualifierCount++;
      findings.push({ category, statement: group.statement, mention, ...(qualifier ? { qualifier } : {}) });
    }
  }
  return {
    ...base, detectorMs, native, nativeEvidence, unmappedQualifierCount, diagnostics: native.reasons, findings,
    outcome: { status: native.status === 'insufficient_data' ? 'no_input' : 'ok' },
  };
}
