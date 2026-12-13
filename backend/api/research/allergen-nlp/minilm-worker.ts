import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { encodeMiniBatch, miniArtifacts, miniLabels, miniRuntime, verifyMiniLabels } from './minilm';
import type { MiniArtifact } from './minilm';
import { loadMiniTokenizer, verifyMiniTokenizer } from './minilm-tokenizer';
import type { NliPair } from './mdeberta';
import type { MiniReply } from './minilm-process';
import { readModelJson, verifyModelFile } from './model-artifacts';

type Tensor = { readonly data: unknown; readonly dims: readonly number[] };
type TensorMetadata = { readonly name: string; readonly isTensor: boolean; readonly type: string; readonly shape: readonly (string | number)[] };
interface Session {
  readonly inputMetadata: readonly TensorMetadata[];
  readonly outputMetadata: readonly TensorMetadata[];
  run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>>;
}
interface Ort {
  Tensor: new (type: 'int64', data: BigInt64Array, shape: number[]) => Tensor;
  InferenceSession: { create(path: string, options: {
    executionProviders: string[]; intraOpNumThreads: number; interOpNumThreads: number;
  }): Promise<Session> };
}

async function initialize(artifactDir: string, runtimeDir: string, variant: MiniArtifact) {
  const started = performance.now();
  const artifact = miniArtifacts[variant];
  for (const file of [artifact.model, artifact.config]) await verifyModelFile(join(artifactDir, file.name), file);
  verifyMiniLabels(await readModelJson(join(artifactDir, artifact.config.name)) as Parameters<typeof verifyMiniLabels>[0]);
  await verifyMiniTokenizer(artifactDir, runtimeDir);
  const verified = performance.now();
  const tokenizer = await loadMiniTokenizer(artifactDir, runtimeDir);
  const tokenizerReady = performance.now();
  const ort = createRequire(resolve(runtimeDir, 'package.json'))('onnxruntime-node') as Ort;
  const session = await ort.InferenceSession.create(join(artifactDir, artifact.model.name), {
    executionProviders: [miniRuntime.provider], intraOpNumThreads: miniRuntime.threads, interOpNumThreads: 1,
  });
  const inputs = session.inputMetadata.map(input => input.name).sort();
  const [out] = session.outputMetadata;
  if (inputs.join(',') !== 'attention_mask,input_ids' || session.inputMetadata.some(input =>
    !input.isTensor || input.type !== 'int64' || input.shape.length !== 2) ||
    session.outputMetadata.length !== 1 || out?.name !== 'logits' || !out.isTensor ||
    out.type !== 'float32' || out.shape.length !== 2 || out.shape[1] !== miniLabels.length) {
    throw new Error('Unexpected MiniLM ONNX input/output signature');
  }
  const ready = {
    kind: 'ready' as const, verifyMs: verified - started, tokenizerMs: tokenizerReady - verified,
    sessionMs: performance.now() - tokenizerReady, inputs,
  };
  return { ort, session, tokenizer, ready };
}

type Runtime = Awaited<ReturnType<typeof initialize>>;

async function classify(runtime: Runtime, pairs: readonly NliPair[]): Promise<MiniReply> {
  const started = performance.now();
  const { ids, mask, shape, lengths } = encodeMiniBatch(runtime.tokenizer, pairs);
  const feeds = {
    input_ids: new runtime.ort.Tensor('int64', ids, shape),
    attention_mask: new runtime.ort.Tensor('int64', mask, shape),
  };
  const tokenized = performance.now();
  const { logits } = await runtime.session.run(feeds);
  const inferred = performance.now();
  const labels = miniLabels.length;
  if (!logits || !(logits.data instanceof Float32Array) || logits.dims.join(',') !== [pairs.length, labels].join(',') ||
      logits.data.length !== pairs.length * labels || logits.data.some(value => !Number.isFinite(value))) {
    throw new Error('Unexpected MiniLM logits');
  }
  const values = logits.data;
  return {
    kind: 'classified',
    logits: pairs.map((_, i) => Array.from(values.subarray(i * labels, (i + 1) * labels))),
    batch: { size: pairs.length, width: shape[1]!, lengths, tokenizeMs: tokenized - started, inferenceMs: inferred - tokenized },
  };
}

if (!process.send) throw new Error('MiniLM worker requires an IPC parent');
const [artifactDir, runtimeDir] = process.argv.slice(2);
if (!artifactDir || !runtimeDir) throw new Error('Missing MiniLM local directories');
let runtime: Runtime | undefined;
process.on('message', async ({ artifact, pairs }: { artifact?: MiniArtifact; pairs?: NliPair[] }) => {
  let reply: MiniReply | { kind: 'error'; message: string };
  try {
    if (!runtime && artifact && Object.hasOwn(miniArtifacts, artifact)) {
      runtime = await initialize(artifactDir, runtimeDir, artifact);
      reply = runtime.ready;
    } else if (runtime && pairs) {
      reply = await classify(runtime, pairs);
    } else throw new Error('Unexpected MiniLM worker request');
  } catch (error) {
    reply = { kind: 'error', message: error instanceof Error ? error.message : 'MiniLM native inference failed' };
  }
  process.send!({ ...reply, peakRssKiB: process.resourceUsage().maxRSS });
});
process.on('disconnect', () => process.exit());
