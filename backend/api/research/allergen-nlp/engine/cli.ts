import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import type { IngredientAnalysisInput } from './contracts';
import { createLocalE5Runtime } from './e5-runtime';
import { createExperimentalNlpEngine } from './engine';

const example = (productId: string, text: string | null, extra: Partial<IngredientAnalysisInput> = {}): IngredientAnalysisInput => ({
  productId, ingredients: [], ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
  ingredientsTextRu: null, ingredientsTextTranslatedRu: null, source: null, dataStatus: 'unverified', lastVerifiedAt: null, ...extra,
});

const demo = [
  example('ordinary', 'Milk.'), example('derivative', 'Whey protein.'), example('unrelated', 'Water.'),
  example('precautionary', 'May contain egg.'), example('missing', null),
  example('mixed', 'Milk, соя.', { ingredientsTextOriginalLanguage: 'mul' }),
  example('source-conflict', 'Milk.', { ingredientsTextRu: 'Соя.' }), example('known-false-positive', 'Coconut milk.'),
];

async function readInput(path: string): Promise<IngredientAnalysisInput> {
  const maxBytes = 128 * 1024;
  const chunks: Buffer[] = [];
  for await (const chunk of createReadStream(path, { end: maxBytes })) chunks.push(chunk as Buffer);
  const bytes = Buffer.concat(chunks);
  if (bytes.length > maxBytes) throw new Error('Input exceeds 128 KiB');
  return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, '')) as IngredientAnalysisInput;
}

function isRunning(pid: number | undefined): boolean | null {
  if (!pid) return null;
  try { process.kill(pid, 0); return true; } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ESRCH') return false;
    throw error;
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    'artifact-dir': { type: 'string', default: '' }, 'runtime-dir': { type: 'string', default: '' },
    input: { type: 'string' }, demo: { type: 'boolean' }, smoke: { type: 'boolean' },
  } });
  if ([values.input, values.demo, values.smoke].filter(Boolean).length !== 1) throw new Error('Select one of --input FILE, --demo, or --smoke');
  const paths = { artifactDir: values['artifact-dir'], runtimeDir: values['runtime-dir'] };
  const runtime = createLocalE5Runtime(paths);
  const engine = createExperimentalNlpEngine(runtime, values.smoke ? { queueCapacity: 1 } : {});
  try {
    const initialization = await engine.initialize();
    const inputs = values.input ? [await readInput(values.input)] : demo;
    const results = [];
    for (const input of inputs) results.push(await engine.analyzeIngredients({ input }));
    if (!values.smoke || initialization.state !== 'ready') {
      console.log(JSON.stringify({ initialization, results }, null, 2));
      return;
    }

    const repeated = { input: demo[0]! };
    const queued = await Promise.all(Array.from({ length: 3 }, () => engine.analyzeIngredients(repeated)));
    const warmState = engine.readiness();
    const workerPid = runtime.workerPid();
    await engine.shutdown();
    const workerRunningAfterShutdown = isRunning(workerPid);

    const timeoutRuntime = createLocalE5Runtime(paths);
    const timeoutEngine = createExperimentalNlpEngine(timeoutRuntime, { requestTimeoutMs: 1 });
    let timeoutInitialization, timeout, afterTimeout;
    try {
      timeoutInitialization = await timeoutEngine.initialize();
      timeout = await timeoutEngine.analyzeIngredients(repeated);
      afterTimeout = await timeoutEngine.analyzeIngredients(repeated);
    } finally {
      await timeoutEngine.shutdown();
    }
    console.log(JSON.stringify({ initialization, results, queued, warmState, workerRunningAfterShutdown,
      timeoutInitialization, timeout, afterTimeout, workerRunningAfterTimeout: isRunning(timeoutRuntime.workerPid()) }, null, 2));
  } finally {
    await engine.shutdown();
  }
}

void main().catch(() => {
  console.error('Experimental NLP runner failed. Check the arguments, input JSON, and local runtime setup.');
  process.exitCode = 1;
});
