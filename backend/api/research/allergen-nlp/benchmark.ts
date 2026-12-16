import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { adapterMetadata, adapterResponse } from './adapters';
import { enumerateCandidates } from './candidates';
import { categories, sameSpan, statements } from './contracts';
import type { Candidate, Finding, Fixture, ModelAdapter, Prediction, Span } from './contracts';

type Failure = 'timeout' | 'invalid_response' | 'unavailable' | 'inference';

type Outcome =
  | { status: 'ok' | 'abstained' | 'no_input' }
  | { status: 'failed'; failure: Failure };

export type CaseResult = {
  id: string;
  outcome: Outcome;
  candidates: readonly Candidate[];
  findings: readonly Finding[];
  proposals: readonly Prediction[];
  diagnostics: readonly string[];
  rejectedPredictions: number;
  inference: { phase: 'cold' | 'warm'; milliseconds: number } | null;
};

export function verifySpan(input: Fixture['input'], span: Span): boolean {
  const raw = span.field === 'ingredients' ? input.ingredients[span.index] : input[span.field];
  if (typeof raw !== 'string' || !Number.isSafeInteger(span.start) || !Number.isSafeInteger(span.end) ||
      span.start < 0 || span.end <= span.start || span.end > raw.length ||
      raw.slice(span.start, span.end) !== span.quote || !span.quote.isWellFormed()) return false;
  const boundaries = graphemes.segment(raw);
  return boundaries.containing(span.start)?.index === span.start &&
    (span.end === raw.length || boundaries.containing(span.end)?.index === span.end);
}

const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' });

async function invoke(adapter: ModelAdapter, candidates: readonly Candidate[], timeoutMs: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<AdapterResponseOrTimeout>(resolve => {
      timer = setTimeout(() => {
        // Classify the deadline before a cooperative abort can reject the adapter promise.
        resolve({ status: 'timeout' });
        controller.abort();
      }, timeoutMs);
    });
    const pending = Promise.resolve()
      // Keep the adapter from modifying the trusted candidate index used for evidence.
      .then(() => adapter.predict(structuredClone(candidates), controller.signal))
      .then((value): AdapterResponseOrTimeout => ({ status: 'returned', value }))
      .catch((): AdapterResponseOrTimeout => ({ status: 'exception' }));
    return await Promise.race([timeout, pending]);
  } finally {
    clearTimeout(timer);
  }
}

type AdapterResponseOrTimeout =
  | { status: 'returned'; value: unknown }
  | { status: 'timeout' | 'exception' };

export async function runBenchmark(fixtures: readonly Fixture[], adapter: ModelAdapter, options: {
  timeoutMs?: number;
  profile?: boolean;
  clock?: () => number;
} = {}) {
  const { timeoutMs = 5_000, profile = false, clock = () => performance.now() } = options;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) throw new RangeError('Invalid deadline');
  if (new Set(fixtures.map(fixture => fixture.id)).size !== fixtures.length) throw new Error('Duplicate fixture IDs');
  const metadata = adapterMetadata.parse(adapter.metadata);
  const results: CaseResult[] = [];
  let cold = true;
  let timedOut = false;
  let candidateEnumerationMs = 0;
  for (const fixture of fixtures) {
    const enumerationStart = profile ? performance.now() : 0;
    const enumeration = enumerateCandidates(fixture.input);
    if (profile) candidateEnumerationMs += performance.now() - enumerationStart;
    const { candidates, issues: diagnostics } = enumeration;
    const base = { id: fixture.id, candidates, findings: [], proposals: [], diagnostics, rejectedPredictions: 0, inference: null };
    if (!candidates.length) {
      const outcome = enumeration.unavailable ? { status: 'no_input' } as const :
        diagnostics.includes('source_limit') ? { status: 'failed', failure: 'unavailable' } as const : { status: 'abstained' } as const;
      results.push({ ...base, outcome });
      continue;
    }
    if (timedOut) {
      results.push({ ...base, outcome: { status: 'failed', failure: 'unavailable' }, diagnostics: [...diagnostics, 'adapter_stopped_after_timeout'] });
      continue;
    }
    const start = profile ? clock() : 0;
    const response = await invoke(adapter, candidates, timeoutMs);
    const inference = profile ? { phase: cold ? 'cold' as const : 'warm' as const, milliseconds: clock() - start } : null;
    cold = false;
    if (response.status !== 'returned') {
      timedOut = response.status === 'timeout';
      results.push({ ...base, inference, outcome: { status: 'failed', failure: timedOut ? 'timeout' : 'inference' } });
      continue;
    }
    const parsed = adapterResponse.safeParse(response.value);
    if (!parsed.success) {
      results.push({ ...base, inference, outcome: { status: 'failed', failure: 'invalid_response' } });
      continue;
    }
    if (parsed.data.status === 'failed') {
      timedOut = parsed.data.reason === 'timeout';
      results.push({ ...base, inference, outcome: { status: 'failed', failure: parsed.data.reason } });
      continue;
    }
    if (parsed.data.status === 'abstained') {
      results.push({ ...base, inference, outcome: { status: 'abstained' } });
      continue;
    }
    const indexed = new Map(candidates.map(candidate => [candidate.id, candidate]));
    const { predictions } = parsed.data;
    const keys = new Set(predictions.map(item => JSON.stringify([item.candidateId, item.category])));
    if (keys.size !== predictions.length || predictions.some(item =>
      !indexed.has(item.candidateId) || (!metadata.predictsStatement && item.statement !== undefined) ||
      (metadata.scoreKind === 'none' && item.score !== undefined))) {
      results.push({ ...base, inference, outcome: { status: 'failed', failure: 'invalid_response' } });
      continue;
    }
    const findings: Finding[] = [];
    let rejectedPredictions = 0;
    for (const item of predictions) {
      if (item.selected === false || (metadata.category === 'rank' && item.selected !== true)) continue;
      const candidate = indexed.get(item.candidateId)!;
      const { span, scope } = candidate;
      if (enumeration.sourceConflict || scope.kind === 'negated' || scope.kind === 'unclear' ||
          !verifySpan(fixture.input, span) || (item.statement !== undefined && item.statement !== scope.kind)) {
        rejectedPredictions++;
        continue;
      }
      if (scope.kind === 'precautionary') {
        if (!verifySpan(fixture.input, scope.qualifier)) {
          rejectedPredictions++;
          continue;
        }
        findings.push({ category: item.category, statement: scope.kind, mention: span, qualifier: scope.qualifier });
      } else {
        findings.push({ category: item.category, statement: scope.kind, mention: span });
      }
    }
    results.push({
      ...base, findings, proposals: predictions, rejectedPredictions, inference,
      outcome: { status: predictions.length > 0 && !findings.length ? 'abstained' : 'ok' },
    });
  }
  const languages = [...new Set(fixtures.map(fixture => fixture.language))];
  return {
    format: 'allergen-nlp-benchmark-v1',
    classification: 'synthetic-ai-assisted-engineering-only',
    fixtureHash: createHash('sha256').update(JSON.stringify(fixtures)).digest('hex'),
    adapter: metadata,
    runtime: { node: process.version, platform: process.platform, architecture: process.arch },
    configuration: { timeoutMs, profile },
    metrics: summarize(fixtures, results),
    byLanguage: Object.fromEntries(languages.map(language => {
      const selected = fixtures.filter(fixture => fixture.language === language);
      const ids = new Set(selected.map(fixture => fixture.id));
      return [language, summarize(selected, results.filter(result => ids.has(result.id)))];
    })),
    performance: profile ? {
      coldMs: results.find(result => result.inference?.phase === 'cold')?.inference?.milliseconds ?? null,
      warmMs: distribution(results.flatMap(result => result.inference?.phase === 'warm' ? [result.inference.milliseconds] : [])),
      candidateEnumerationMs,
      processPeakRssKiB: process.resourceUsage().maxRSS,
    } : null,
    results,
  };
}

function distribution(values: number[]) {
  values.sort((a, b) => a - b);
  return {
    count: values.length,
    p50: values[Math.ceil(values.length * 0.5) - 1] ?? null,
    p95: values[Math.ceil(values.length * 0.95) - 1] ?? null,
  };
}

const cellKey = (finding: Pick<Finding, 'category' | 'statement'>) => finding.category + ':' + finding.statement;
type Counts = { tp: number; fp: number; fn: number };
const zero = (): Counts => ({ tp: 0, fp: 0, fn: 0 });

function accumulate(count: Counts, expected: Set<string>, actual: Set<string>) {
  for (const value of expected) if (actual.has(value)) count.tp++; else count.fn++;
  for (const value of actual) if (!expected.has(value)) count.fp++;
}

function metrics({ tp, fp, fn }: Counts) {
  const fraction = (n: number, d: number) => d ? n / d : null;
  return { tp, fp, fn, precision: fraction(tp, tp + fp), recall: fraction(tp, tp + fn), f1: fraction(2 * tp, 2 * tp + fp + fn) };
}

export function summarize(fixtures: readonly Fixture[], results: readonly CaseResult[]) {
  const typed = zero();
  const category = zero();
  const perStatement = { direct: zero(), precautionary: zero(), ambiguous: zero() };
  const outcomes = { ok: 0, abstained: 0, no_input: 0, failed: 0 };
  const failures = { timeout: 0, invalid_response: 0, unavailable: 0, inference: 0 };
  const spans = { expectedMentions: 0, candidateMentions: 0, expectedQualifiers: 0, candidateQualifiers: 0, expectedExactMatches: 0, emittedValid: 0, emitted: 0 };
  let assessableCells = 0;
  let rejectedPredictions = 0;
  for (const [index, fixture] of fixtures.entries()) {
    const result = results[index]!;
    outcomes[result.outcome.status]++;
    if (result.outcome.status === 'failed') failures[result.outcome.failure]++;
    rejectedPredictions += result.rejectedPredictions;
    const mask = new Set(fixture.assessable.map(cellKey));
    assessableCells += mask.size;
    const expected = fixture.expected.filter(finding => mask.has(cellKey(finding)));
    const actual = result.findings.filter(finding => mask.has(cellKey(finding)));
    const typedKeys = (findings: readonly Finding[]) => new Set(findings.filter(x => x.statement !== 'ambiguous').map(cellKey));
    accumulate(typed, typedKeys(expected), typedKeys(actual));
    for (const statement of statements) {
      const matches = (findings: readonly Finding[]) => new Set(findings.filter(finding => finding.statement === statement).map(cellKey));
      accumulate(perStatement[statement], matches(expected), matches(actual));
    }
    const expectedCategories: Set<string> = new Set(expected.map(finding => finding.category));
    const knownCategories = new Set(categories.filter(id =>
      expectedCategories.has(id) || statements.every(statement => mask.has(cellKey({ category: id, statement })))));
    accumulate(category, expectedCategories, new Set(actual.filter(finding => knownCategories.has(finding.category)).map(finding => finding.category)));
    for (const finding of expected) {
      spans.expectedMentions++;
      const candidates = result.candidates.filter(candidate => sameSpan(candidate.span, finding.mention));
      if (candidates.length) spans.candidateMentions++;
      if (finding.qualifier) {
        spans.expectedQualifiers++;
        const qualifier = finding.qualifier;
        if (candidates.some(candidate => candidate.scope.kind === 'precautionary' && sameSpan(candidate.scope.qualifier, qualifier))) spans.candidateQualifiers++;
      }
      if (actual.some(other => cellKey(other) === cellKey(finding) && sameSpan(other.mention, finding.mention) &&
        (finding.qualifier ? other.qualifier && sameSpan(other.qualifier, finding.qualifier) : !other.qualifier))) spans.expectedExactMatches++;
    }
    for (const finding of result.findings) {
      const evidence = finding.qualifier ? [finding.mention, finding.qualifier] : [finding.mention];
      spans.emitted += evidence.length;
      spans.emittedValid += evidence.filter(span => verifySpan(fixture.input, span)).length;
    }
  }
  return {
    cases: fixtures.length, assessableCells, typed: metrics(typed), category: metrics(category),
    statements: Object.fromEntries(statements.map(statement => [statement, metrics(perStatement[statement])])),
    spans: {
      ...spans,
      mentionCoverage: spans.expectedMentions ? spans.candidateMentions / spans.expectedMentions : null,
      qualifierCoverage: spans.expectedQualifiers ? spans.candidateQualifiers / spans.expectedQualifiers : null,
      exactFindingRecall: spans.expectedMentions ? spans.expectedExactMatches / spans.expectedMentions : null,
      evidenceValidity: spans.emitted ? spans.emittedValid / spans.emitted : null,
    },
    outcomes, failures, rejectedPredictions,
    abstentionRate: fixtures.length ? outcomes.abstained / fixtures.length : null,
    failureRate: fixtures.length ? outcomes.failed / fixtures.length : null,
  };
}
