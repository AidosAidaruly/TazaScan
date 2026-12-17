import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { e5Artifact, e5Runtime, meanPool } from './e5';
import type { E5Reply } from './e5-process';
import { readModelJson, verifyModelFile, verifyRuntimeVersions } from './model-artifacts';

type Tokenizer = {
  encode(text: string): { ids: number[]; attention_mask: number[] };
};
type Tensor = { readonly data: unknown; readonly dims: readonly number[] };
type Session = {
  readonly inputNames: readonly string[];
  run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>>;
};
type Ort = {
  Tensor: new (type: 'int64', data: BigInt64Array, shape: number[]) => Tensor;
  InferenceSession: { create(path: string, options: {
    executionProviders: string[]; intraOpNumThreads: number; interOpNumThreads: number;
  }): Promise<Session> };
};

async function initialize(artifactDir: string, runtimeDir: string) {
  const started = performance.now();
  for (const [name, metadata] of Object.entries(e5Artifact.files)) {
    await verifyModelFile(join(artifactDir, name), metadata);
  }
  const verified = performance.now();
  const load = createRequire(resolve(runtimeDir, 'package.json'));
  await verifyRuntimeVersions(runtimeDir, { '@huggingface/tokenizers': e5Runtime.tokenizer, 'onnxruntime-node': e5Runtime.onnxruntime });
  const { Tokenizer: LocalTokenizer } = load('@huggingface/tokenizers') as {
    Tokenizer: new (config: unknown, settings: unknown) => Tokenizer;
  };
  const tokenizer = new LocalTokenizer(
    await readModelJson(join(artifactDir, 'tokenizer.json')), await readModelJson(join(artifactDir, 'tokenizer_config.json')),
  );
  const tokenizerLoaded = performance.now();
  const ort = load('onnxruntime-node') as Ort;
  const session = await ort.InferenceSession.create(join(artifactDir, 'model_quantized.onnx'), {
    executionProviders: [e5Runtime.provider], intraOpNumThreads: e5Runtime.threads, interOpNumThreads: 1,
  });
  const expectedInputs = ['input_ids', 'attention_mask', 'token_type_ids'];
  if (session.inputNames.length !== expectedInputs.length || expectedInputs.some(name => !session.inputNames.includes(name))) {
    throw new Error('Unexpected E5 ONNX input signature');
  }
  const ready = {
    kind: 'ready' as const, artifactVerificationMs: verified - started,
    tokenizerLoadMs: tokenizerLoaded - verified, sessionLoadMs: performance.now() - tokenizerLoaded,
  };
  return { tokenizer, ort, session, ready };
}

type Runtime = Awaited<ReturnType<typeof initialize>>;

async function embed(runtime: Runtime, texts: readonly string[], observeTokens?: boolean, diagnosticWidth?: number): Promise<E5Reply> {
  if (!texts.length || texts.length > e5Runtime.batchSize) throw new Error('Invalid E5 batch size');
  const started = performance.now();
  const encodings = texts.map(text => runtime.tokenizer.encode(text));
  const naturalWidth = Math.max(...encodings.map(encoding => encoding.ids.length));
  const width = diagnosticWidth ?? naturalWidth;
  // Reject unexpected overlength rather than classifying a silently truncated original span.
  if (!Number.isSafeInteger(width) || width < naturalWidth || width > e5Runtime.maxTokens) {
    throw new Error('E5 input exceeds the tokenizer limit or requested diagnostic width');
  }
  const ids = new BigInt64Array(texts.length * width).fill(1n); // XLM-R <pad>
  const mask = Array<number>(ids.length).fill(0);
  for (const [row, encoding] of encodings.entries()) {
    for (const [column, id] of encoding.ids.entries()) {
      const index = row * width + column;
      ids[index] = BigInt(id);
      mask[index] = encoding.attention_mask[column]!;
    }
  }
  const shape = [texts.length, width];
  const feed = {
    input_ids: new runtime.ort.Tensor('int64', ids, shape),
    attention_mask: new runtime.ort.Tensor('int64', BigInt64Array.from(mask, BigInt), shape),
    // The pinned export expects segment IDs. Each sample is a single sequence.
    token_type_ids: new runtime.ort.Tensor('int64', new BigInt64Array(ids.length), shape),
  };
  const tokenized = performance.now();
  const { last_hidden_state: hidden } = await runtime.session.run(feed);
  const inferred = performance.now();
  const { dimensions } = e5Artifact;
  if (!hidden || !(hidden.data instanceof Float32Array) ||
      hidden.dims.join(',') !== [texts.length, width, dimensions].join(',')) {
    throw new Error('Unexpected E5 ONNX output signature');
  }
  const data = hidden.data;
  const vectors = encodings.map((_, row) => meanPool(
    data.subarray(row * width * dimensions, (row + 1) * width * dimensions),
    mask.slice(row * width, (row + 1) * width), dimensions,
  ));
  return {
    kind: 'embedded', vectors,
    batch: { size: texts.length, tokens: mask.reduce((sum, value) => sum + value, 0),
      ...(observeTokens ? { paddedWidth: width,
        activeEncodingHash: createHash('sha256').update(JSON.stringify(encodings.map(encoding =>
          [encoding.ids, encoding.attention_mask]))).digest('hex'),
        rows: encodings.map((encoding, row) => ({
        tokenCount: encoding.ids.length,
        activeTokens: encoding.attention_mask.reduce((total, active) => total + active, 0),
        attentionMask: mask.slice(row * width, (row + 1) * width),
        pooledNorm: Math.hypot(...Array.from(vectors[row]!)),
      })) } : {}),
      tokenizeMs: tokenized - started, inferenceMs: inferred - tokenized, poolMs: performance.now() - inferred },
  };
}

if (!process.send) throw new Error('E5 worker requires an IPC parent');
const [artifactDir, runtimeDir] = process.argv.slice(2);
if (!artifactDir || !runtimeDir) throw new Error('Missing local E5 directories');
let runtime: Runtime | undefined;
process.on('message', async ({ texts, observeTokens, diagnosticWidth }: {
  texts: string[] | null; observeTokens?: boolean; diagnosticWidth?: number;
}) => {
  let reply: E5Reply;
  try {
    if (texts === null && !runtime) {
      runtime = await initialize(artifactDir, runtimeDir);
      reply = runtime.ready;
    } else if (runtime && texts) {
      reply = await embed(runtime, texts, observeTokens, diagnosticWidth);
    } else throw new Error('Unexpected E5 worker request');
  } catch (error) {
    reply = { kind: 'error', message: error instanceof Error ? error.message : 'Native E5 call failed' };
  }
  process.send!({ ...reply, peakRssKiB: process.resourceUsage().maxRSS });
});
process.on('disconnect', () => process.exit());
