import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { nliArtifact, nliLabels, nliRuntime, verifyNliLabels } from './mdeberta';
import type { NliPair } from './mdeberta';
import type { NliReply } from './mdeberta-process';
import { readModelJson, verifyModelFile, verifyRuntimeVersions } from './model-artifacts';

type Tokenizer = {
  encode(premise: string, options: { text_pair: string; add_special_tokens: true }):
    { ids: number[]; attention_mask: number[] };
};
type Tensor = { readonly data: unknown; readonly dims: readonly number[] };
type Session = {
  readonly inputNames: readonly string[];
  readonly outputNames: readonly string[];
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
  for (const [name, metadata] of Object.entries(nliArtifact.files)) {
    await verifyModelFile(join(artifactDir, name), metadata);
  }
  verifyNliLabels(await readModelJson(join(artifactDir, 'config.json')) as Parameters<typeof verifyNliLabels>[0]);
  const verified = performance.now();
  await verifyRuntimeVersions(runtimeDir, { '@huggingface/tokenizers': nliRuntime.tokenizer, 'onnxruntime-node': nliRuntime.onnxruntime });
  const load = createRequire(resolve(runtimeDir, 'package.json'));
  const { Tokenizer: LocalTokenizer } = load('@huggingface/tokenizers') as {
    Tokenizer: new (config: unknown, settings: unknown) => Tokenizer;
  };
  const tokenizer = new LocalTokenizer(
    await readModelJson(join(artifactDir, 'tokenizer.json')), await readModelJson(join(artifactDir, 'tokenizer_config.json')),
  );
  const tokenizerLoaded = performance.now();
  const ort = load('onnxruntime-node') as Ort;
  const session = await ort.InferenceSession.create(join(artifactDir, 'model_quantized.onnx'), {
    executionProviders: [nliRuntime.provider], intraOpNumThreads: nliRuntime.intraOpThreads, interOpNumThreads: nliRuntime.interOpThreads,
  });
  if ([...session.inputNames].sort().join(',') !== 'attention_mask,input_ids' || session.outputNames.join(',') !== 'logits') {
    throw new Error('Unexpected mDeBERTa graph signature');
  }
  const ready = {
    kind: 'ready' as const, artifactVerificationMs: verified - started,
    tokenizerLoadMs: tokenizerLoaded - verified, sessionLoadMs: performance.now() - tokenizerLoaded,
  };
  return { tokenizer, ort, session, ready };
}

type Runtime = Awaited<ReturnType<typeof initialize>>;

async function classify(runtime: Runtime, pairs: readonly NliPair[]): Promise<NliReply> {
  if (!pairs.length || pairs.length > nliRuntime.batchSize) throw new Error('Invalid mDeBERTa batch size');
  const start = performance.now();
  const encodings = pairs.map(({ premise, hypothesis }) =>
    runtime.tokenizer.encode(premise, { text_pair: hypothesis, add_special_tokens: true }));
  const width = Math.max(...encodings.map(encoding => encoding.ids.length));
  if (width > nliRuntime.maxTokens) throw new Error('mDeBERTa pair exceeds the benchmark token limit');
  const ids = new BigInt64Array(pairs.length * width); // [PAD] = 0
  const mask = new BigInt64Array(ids.length);
  let tokens = 0;
  for (const [row, encoding] of encodings.entries()) {
    const { ids: rowIds, attention_mask: rowMask } = encoding;
    if (rowIds[0] !== 1 || rowIds.at(-1) !== 2 || rowIds.filter(id => id === 2).length !== 2 ||
        rowMask.length !== rowIds.length || rowMask.some(value => value !== 1)) {
      throw new Error('Unexpected mDeBERTa pair tokenization');
    }
    for (const [column, id] of rowIds.entries()) {
      const index = row * width + column;
      ids[index] = BigInt(id);
      mask[index] = 1n;
    }
    tokens += rowIds.length;
  }
  const shape = [pairs.length, width];
  const feeds = {
    input_ids: new runtime.ort.Tensor('int64', ids, shape),
    attention_mask: new runtime.ort.Tensor('int64', mask, shape),
  };
  const tokenized = performance.now();
  const { logits } = await runtime.session.run(feeds);
  const inferred = performance.now();
  const labels = nliLabels.length;
  if (!logits || !(logits.data instanceof Float32Array) || logits.dims.join(',') !== [pairs.length, labels].join(',')) {
    throw new Error('Unexpected mDeBERTa logits shape or tensor type');
  }
  const data = logits.data;
  if (data.some(value => !Number.isFinite(value))) throw new Error('Non-finite mDeBERTa logits');
  return {
    kind: 'classified',
    logits: pairs.map((_, index) => Array.from(data.subarray(index * labels, (index + 1) * labels))),
    batch: { size: pairs.length, width, tokens, tokenizeMs: tokenized - start, inferenceMs: inferred - tokenized },
  };
}

if (!process.send) throw new Error('mDeBERTa worker requires an IPC parent');
const [artifactDir, runtimeDir] = process.argv.slice(2);
if (!artifactDir || !runtimeDir) throw new Error('Missing local mDeBERTa directories');
let runtime: Runtime | undefined;
process.on('message', async ({ pairs }: { pairs: NliPair[] | null }) => {
  let reply: NliReply;
  try {
    if (pairs === null && !runtime) {
      runtime = await initialize(artifactDir, runtimeDir);
      reply = runtime.ready;
    } else if (runtime && pairs) {
      reply = await classify(runtime, pairs);
    } else throw new Error('Unexpected mDeBERTa worker request');
  } catch (error) {
    reply = { kind: 'error', message: error instanceof Error ? error.message : 'Native mDeBERTa call failed' };
  }
  process.send!({ ...reply, peakRssKiB: process.resourceUsage().maxRSS });
});
process.on('disconnect', () => process.exit());
