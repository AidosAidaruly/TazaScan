import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { lexicalAdapter } from './adapters';
import { createE5Adapter } from './e5';
import { startE5Process } from './e5-process';
import { fixtures } from './fixtures';
import { compare, fuse, score } from './model-selection';
import { loadHistory } from './model-selection-history';
import { evaluateProduction } from './production-bridge';
import { ruleBasedMethodologyVersion } from '../../src/allergens/rule-based-detector';

async function main() {
  const { values } = parseArgs({ options: {
    'history-dir': { type: 'string' }, 'artifact-dir': { type: 'string' }, 'runtime-dir': { type: 'string' },
  } });
  const { 'history-dir': historyDir, 'artifact-dir': artifactDir, 'runtime-dir': runtimeDir } = values;
  if (!historyDir || !artifactDir || !runtimeDir) throw new Error('Supply --history-dir, --artifact-dir and --runtime-dir');
  const fixtureHash = createHash('sha256').update(JSON.stringify(fixtures)).digest('hex');
  if (fixtures.length !== 45 || fixtures.reduce((n, item) => n + item.assessable.length, 0) !== 506 ||
      fixtureHash !== 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57') {
    throw new Error('Frozen fixture identity differs');
  }

  // Profile only the production detector and bridge, before any historical replay or native startup.
  const start = performance.now();
  const rows = fixtures.map(({ id, input }) => evaluateProduction(id, input));
  const elapsed = performance.now() - start;
  const warm = rows.slice(1).map(row => row.detectorMs).sort((left, right) => left - right);
  const outcomes = { completed: 0, needs_review: 0, insufficient_data: 0, failed: 0 };
  for (const row of rows) outcomes[row.native?.status ?? 'failed']++;
  const production = {
    methodologyVersion: ruleBasedMethodologyVersion, scored: score(fixtures, rows), outcomes, rows,
    nativeEvidence: rows.reduce((counts, row) => ({ valid: counts.valid + row.nativeEvidence.valid,
      total: counts.total + row.nativeEvidence.total }), { valid: 0, total: 0 }),
    unmappedQualifierCount: rows.reduce((count, row) => count + row.unmappedQualifierCount, 0),
    performance: {
      totalMs: elapsed, coldDetectorMs: rows[0]?.detectorMs, warmCalls: warm.length,
      warmP50: warm[Math.ceil(warm.length * 0.5) - 1], warmP95: warm[Math.ceil(warm.length * 0.95) - 1],
      processPeakRssKiB: process.resourceUsage().maxRSS,
    },
  };

  const worker = startE5Process(artifactDir, runtimeDir);
  let runtimeProbe;
  try {
    const startup = await worker.initialize(AbortSignal.timeout(60_000));
    await createE5Adapter(worker.embed).prepare(AbortSignal.timeout(15_000));
    runtimeProbe = { startup, batches: worker.batches, peakRssKiB: worker.peakRssKiB };
  } finally {
    worker.close();
  }
  const lexical = await loadHistory(join(historyDir, 'lexical.json'), fixtures, lexicalAdapter);
  const e5: Record<string, unknown> = {};
  for (const policy of ['initial', 'no-margin', 'no-threshold'] as const) {
    const adapter = createE5Adapter(() => { throw new Error('Historical evaluation must not call inference'); }, policy);
    const saved = await loadHistory(join(historyDir, `e5-${policy}.json`), fixtures, adapter);
    const evaluateFusion = (strategy: 'union' | 'grounded') => {
      const cases = fixtures.map(({ input }, index) => fuse(input, rows[index]!, saved.rows[index]!, strategy));
      const fused = cases.map(item => item.result);
      const rejectionCounts: Record<string, number> = {};
      for (const item of cases.flatMap(result => result.rejected)) {
        rejectionCounts[item.reason] = (rejectionCounts[item.reason] ?? 0) + 1;
      }
      return { scored: score(fixtures, fused), comparison: compare(fixtures, fused, rows), rejectionCounts, cases };
    };
    e5[policy] = {
      provenance: saved.provenance, scored: score(fixtures, saved.rows), comparison: compare(fixtures, saved.rows, rows),
      union: evaluateFusion('union'), grounded: evaluateFusion('grounded'),
    };
  }
  console.log(JSON.stringify({
    experiment: 'stage-9.4-synthetic-development-only', fixtureHash, runtime: { node: process.version, platform: process.platform, arch: process.arch },
    production, runtimeProbe, lexical: { provenance: lexical.provenance, scored: score(fixtures, lexical.rows),
      comparison: compare(fixtures, lexical.rows, rows), rows: lexical.rows }, e5,
  }, null, 2));
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Model selection failed');
  process.exitCode = 1;
});
