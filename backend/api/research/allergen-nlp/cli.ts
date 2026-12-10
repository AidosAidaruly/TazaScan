import { parseArgs } from 'node:util';
import { lexicalAdapter, stubAdapter } from './adapters';
import { runBenchmark } from './benchmark';
import { fixtures } from './fixtures';

async function main() {
  const { values } = parseArgs({
    options: {
      adapter: { type: 'string', default: 'lexical' },
      profile: { type: 'boolean' },
      summary: { type: 'boolean' },
      'timeout-ms': { type: 'string', default: '5000' },
    },
  });
  const { adapter: id, profile = false, summary } = values;
  if (id !== 'lexical' && id !== 'stub') throw new Error('Available offline adapters: lexical, stub.');
  const { results, ...report } = await runBenchmark(fixtures, id === 'lexical' ? lexicalAdapter : stubAdapter, {
    profile, timeoutMs: Number(values['timeout-ms']),
  });
  console.log(JSON.stringify(summary ? report : { ...report, results }, null, 2));
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Benchmark failed');
  process.exitCode = 1;
});
