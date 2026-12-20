import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { analyzeAllergensWithRules } from '../../../src/allergens/rule-based-detector';
import { summarize } from '../benchmark';
import type { CaseResult } from '../benchmark';
import { enumerateCandidates } from '../candidates';
import { categories, sameSpan } from '../contracts';
import type { Finding, Fixture, Span } from '../contracts';
import { fuse } from '../model-selection';
import { evaluateProduction } from '../production-bridge';
import type { SemanticDetector } from './contracts';
import { createHybridFusion } from './fusion';
import type { ContextRanker, HybridFusionResult, Projection } from './fusion-contracts';
import { prepareGrounding, referenceOccurrences } from './grounding';
import { collectNativeOccurrences, mergeOccurrences, overlaps, project, spanKey } from './occurrences';
import { decideReferences } from './policy';
import { createHybridSnapshot } from './snapshot';

export const arms = ['A', 'B', 'C', 'D', 'E'] as const;
type Arm = typeof arms[number];
const cell = ({ category, statement }: Pick<Finding, 'category' | 'statement'>) => `${category}:${statement}`;
const difference = (a: Set<string>, b: Set<string>) => [...a].filter(x => !b.has(x)).sort();
const typed = (findings: readonly Finding[], mask: Set<string>) =>
  new Set(findings.filter(f => f.statement !== 'ambiguous' && mask.has(cell(f))).map(cell));
const usable = (row: CaseResult) => row.outcome.status === 'ok' || row.outcome.status === 'abstained';
const sameQualifier = (a?: Span, b?: Span) => a && b ? sameSpan(a, b) : a === b;
const sameFinding = (a: Finding, b: Finding) => cell(a) === cell(b) &&
  sameSpan(a.mention, b.mention) && sameQualifier(a.qualifier, b.qualifier);
type AttributedFinding = Finding & { evidence: readonly { method: string }[] };
const attribute = (finding: Finding, method: 'rule' | 'nlp'): AttributedFinding => ({ ...finding, evidence: [{ method }] });
const methods = (finding: Finding) => 'evidence' in finding
  ? [...new Set((finding as AttributedFinding).evidence.map(part => part.method))].sort() : [];

export function comparePair(fixtures: readonly Fixture[], left: readonly CaseResult[], right: readonly CaseResult[]) {
  if (left.length !== fixtures.length || right.length !== fixtures.length) throw new Error('Mismatched comparison lengths');
  const shared = fixtures.map((f, i) => ({ f, a: left[i]!, b: right[i]! })).filter(({ f, a, b }) => {
    if (a.id !== f.id || b.id !== f.id) throw new Error('Mismatched comparison fixture order');
    return usable(a) && usable(b);
  });
  const changes = shared.map(({ f, a, b }) => {
    const mask = new Set(f.assessable.map(cell));
    const gold = typed(f.expected, mask);
    const aCells = typed(a.findings, mask);
    const bCells = typed(b.findings, mask);
    const added = difference(bCells, aCells);
    const removed = difference(aCells, bCells);
    const addedEvidence = b.findings.filter(y => !a.findings.some(x => sameFinding(x, y)));
    const removedEvidence = a.findings.filter(x => !b.findings.some(y => sameFinding(x, y)));
    return {
      id: f.id, recoveredTp: added.filter(key => gold.has(key)), addedFp: added.filter(key => !gold.has(key)),
      removedFp: removed.filter(key => !gold.has(key)), lostTp: removed.filter(key => gold.has(key)),
      missedByBoth: difference(new Set(difference(gold, aCells)), bCells), addedEvidence, removedEvidence,
      changedAttribution: b.findings.filter(y => a.findings.some(x =>
        sameFinding(x, y) && !isDeepStrictEqual(methods(x), methods(y)))),
      scopeDisagreements: addedEvidence.flatMap(y => a.findings.filter(x =>
        x.category === y.category && x.statement !== y.statement && overlaps(x.mention, y.mention)).map(x => ({ from: x, to: y }))),
      categoryDisagreements: addedEvidence.flatMap(y => a.findings.filter(x =>
        x.category !== y.category && overlaps(x.mention, y.mention)).map(x => ({ from: x, to: y }))),
    };
  });
  const included = shared.map(({ f }) => f);
  const leftScore = summarize(included, shared.map(({ a }) => a));
  const rightScore = summarize(included, shared.map(({ b }) => b));
  const totals = { recoveredTp: 0, addedFp: 0, removedFp: 0, lostTp: 0, missedByBoth: 0,
    addedEvidence: 0, removedEvidence: 0, changedAttribution: 0, scopeDisagreements: 0, categoryDisagreements: 0 };
  for (const row of changes) for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += row[key].length;
  return { pairedFixtures: shared.length, excludedFromPair: fixtures.length - shared.length,
    assessableCells: leftScore.assessableCells, left: leftScore.typed, right: rightScore.typed, totals, changes };
}

function projectionRow(base: CaseResult, projection: Projection): CaseResult {
  if (projection.status === 'projected') return { ...base, findings: projection.occurrences };
  return { ...base, diagnostics: [projection.reason], outcome: projection.reason === 'insufficient_data' ||
    projection.reason === 'semantic_unsupported' ? { status: 'no_input' } : { status: 'failed', failure: 'unavailable' } };
}

export type FusionObserver = (fixture: Fixture, result: HybridFusionResult) => void;

async function evaluateFixture(fixture: Fixture, semantic: SemanticDetector, rankContexts?: ContextRanker, observe?: FusionObserver) {
    const { id, input } = fixture;
    const started = performance.now();
    const production = evaluateProduction(id, input);
    const blank: CaseResult = { id, candidates: [], proposals: [], findings: [], diagnostics: [], rejectedPredictions: 0,
      inference: null, outcome: { status: 'ok' } };
    const bStart = performance.now();
    const snapshot = createHybridSnapshot(input, fixture.quality);
    let B: CaseResult = { ...blank, outcome: { status: 'failed', failure: 'unavailable' } };
    if (production.native?.status === 'insufficient_data') B = { ...blank, outcome: { status: 'no_input' } };
    else if (snapshot.status === 'valid' && production.native) {
      const native = collectNativeOccurrences(snapshot.snapshot, production.native);
      const grounding = prepareGrounding(snapshot.snapshot);
      if (!native.issues.length) {
        const occurrences = mergeOccurrences(native.occurrences);
        B = projectionRow(blank, project([...occurrences,
          ...decideReferences(referenceOccurrences(snapshot.snapshot, grounding), occurrences, production.native)]));
      }
    }
    const referenceMs = performance.now() - bStart;
    let contextMs: number | null = null;
    const fusion = createHybridFusion({
      rules: production.native ? () => production.native! : analyzeAllergensWithRules,
      semantic,
      ...(rankContexts ? { async rankContexts(...args: Parameters<ContextRanker>) {
        const start = performance.now();
        try { return await rankContexts(...args); } finally { contextMs = performance.now() - start; }
      } } : {}),
    });
    const fusionStart = performance.now();
    const integrated = await fusion.analyze({ input, ...(fixture.quality ? { quality: fixture.quality } : {}),
      signal: AbortSignal.timeout(30_000) });
    const hybridMs = performance.now() - fusionStart;
    observe?.(fixture, integrated);
    if (!isDeepStrictEqual(B, projectionRow(blank, integrated.referenceOnly)) &&
        B.outcome.status !== 'failed' && integrated.referenceOnly.status === 'projected') {
      throw new Error(`Reference-only outputs diverged on ${id}`);
    }
    const phase = integrated.foundation.semantic;
    const raw = 'output' in phase ? phase.output : null;
    const candidateStart = performance.now();
    const candidates = enumerateCandidates(input).candidates;
    const candidateMs = performance.now() - candidateStart;
    const rawBase = { ...blank, candidates, diagnostics: raw ? [...raw.coverage.limitations, ...('reason' in raw ? [raw.reason] : [])] : [] };
    const C: CaseResult = raw?.status === 'proposals' && phase.state === 'returned'
      ? { ...rawBase, findings: raw.proposals.map(p => attribute({ category: p.category, statement: p.scope.kind, mention: p.anchor,
        ...(p.scope.kind === 'precautionary' ? { qualifier: p.scope.qualifier } : {}) }, 'nlp')) }
      : { ...rawBase, outcome: raw?.status === 'abstained' ? { status: 'abstained' } :
        raw?.status === 'empty' ? { status: 'ok' } : raw?.status === 'insufficient_data' || raw?.status === 'unsupported_input'
          ? { status: 'no_input' } : { status: 'failed', failure: raw?.status === 'failed' && raw.reason.includes('timeout')
            ? 'timeout' : 'unavailable' } };
    const union = usable(production) && usable(C) ? fuse(input, production, C, 'union') : null;
    const A = { ...production, findings: production.findings.map(f => attribute(f, 'rule')) };
    const D = union ? { ...union.result, outcome: C.outcome, candidates, findings: [...A.findings, ...union.additions] } :
      { ...blank, outcome: usable(production) ? C.outcome : production.outcome, diagnostics: [...production.diagnostics, ...C.diagnostics] };
    const E = projectionRow({ ...blank, candidates }, integrated.hybrid);
    const row = E.outcome.status === 'ok' && C.outcome.status === 'abstained' ? { ...E, outcome: C.outcome } : E;
    return {
      id, language: fixture.language, arms: { A, B, C, D, E: row } satisfies Record<Arm, CaseResult>,
      raw, unionAdditions: union?.additions ?? [], unionRejections: union?.rejected ?? [],
      decisions: integrated.decisions, context: integrated.contextValidation, nativeIssues: integrated.nativeEvidenceIssues,
      timings: { ruleMs: production.detectorMs, referenceMs, candidateMs, contextMs, hybridMs,
        fusionOverheadMs: Math.max(0, hybridMs - (integrated.foundation.diagnostics.semanticMs ?? 0) - (contextMs ?? 0)),
        rawInferenceMs: raw?.diagnostics.inferenceMs || null, totalMs: performance.now() - started },
    };
}

export async function compareHybrid(fixtures: readonly Fixture[], semantic: SemanticDetector, rankContexts?: ContextRanker,
  observe?: FusionObserver) {
  const results: Awaited<ReturnType<typeof evaluateFixture>>[] = [];
  for (const fixture of fixtures) results.push(await evaluateFixture(fixture, semantic, rankContexts, observe));
  const group = (selected: readonly Fixture[]) => {
    const ids = new Set(selected.map(f => f.id));
    const rows = results.filter(row => ids.has(row.id));
    return {
      typedPositiveTargets: selected.reduce((n, f) => n + typed(f.expected, new Set(f.assessable.map(cell))).size, 0),
      arms: Object.fromEntries(arms.map(arm => {
        const cases = rows.map(row => row.arms[arm]);
        const score = summarize(selected, cases);
        const evaluated = cases.filter(usable).length;
        const evidence = selected.flatMap((f, i) => f.expected.filter(x => f.assessable.some(m => cell(m) === cell(x)))
          .map(x => ({ x, findings: cases[i]!.findings })));
        return [arm, { ...score, evaluated, unavailable: cases.length - evaluated, coverage: cases.length ? evaluated / cases.length : null,
          overlappingOnly: evidence.filter(({ x, findings }) => !findings.some(y => sameFinding(x, y)) &&
            findings.some(y => cell(x) === cell(y) && overlaps(x.mention, y.mention))).length,
          duplicateOccurrences: cases.reduce((n, c) => n + c.findings.length - new Set(c.findings.map(f =>
            [cell(f), spanKey(f.mention), f.qualifier ? spanKey(f.qualifier) : '-'].join('/'))).size, 0) }];
      })),
      proposals: rows.reduce((n, r) => n + (r.raw?.proposals.length ?? 0), 0),
      dispositions: Object.fromEntries(['supported', 'uncertain', 'rejected'].map(status =>
        [status, rows.flatMap(row => row.decisions).filter(d => d.disposition === status).length])),
      positivelyGrounded: rows.flatMap(row => row.decisions).filter(d => d.referenceId).length,
      semanticStatuses: rows.map(row => row.raw?.status ?? 'unavailable').reduce<Record<string, number>>((counts, status) =>
        ({ ...counts, [status]: (counts[status] ?? 0) + 1 }), {}),
    };
  };
  const paired = Object.fromEntries((['AB', 'AC', 'AD', 'DE', 'BE'] as const).map(pair => {
    const [a, b] = pair.split('') as [Arm, Arm];
    return [pair, comparePair(fixtures, results.map(r => r.arms[a]), results.map(r => r.arms[b]))];
  }));
  return {
    format: 'hybrid-comparative-v1', classification: 'synthetic-development-only',
    fixtureHash: createHash('sha256').update(JSON.stringify(fixtures)).digest('hex'),
    aggregate: group(fixtures), byLanguage: Object.fromEntries([...new Set(fixtures.map(f => f.language))].map(language =>
      [language, group(fixtures.filter(f => f.language === language))])),
    byCategory: Object.fromEntries(categories.map(category => [category, group(fixtures.map(f =>
      ({ ...f, assessable: f.assessable.filter(mask => mask.category === category) }))).arms])),
    paired, results,
  };
}
