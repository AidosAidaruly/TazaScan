import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { nliArtifact, nliRuntime, nliScores, verifyNliLabels } from './mdeberta';
import type { NliPair } from './mdeberta';
import { readModelJson, verifyModelFile, verifyRuntimeVersions } from './model-artifacts';
import { diagnosticTokenizer, encodeDiagnosticPair } from './nli-diagnostic-encoding';

type Tensor = { data: unknown; dims: readonly number[] };
type Session = {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>>;
};
type Ort = {
  Tensor: new (type: 'int64', data: BigInt64Array, dims: number[]) => Tensor;
  InferenceSession: { create(path: string, options: {
    executionProviders: string[]; intraOpNumThreads: number; interOpNumThreads: number;
  }): Promise<Session> };
};
export type ReferenceReply = { kind: 'ready' } | { kind: 'classified'; logits: number[] };

async function initialize(artifactDir: string, runtimeDir: string) {
  const model = join(artifactDir, 'model.onnx');
  await verifyModelFile(model, {
    bytes: 1116115065, sha256: '7d39629484bdad052176a0cff26ffe408d8c2b69c7abd242716fee320badd661',
  });
  const { 'model_quantized.onnx': _quantized, ...configuration } = nliArtifact.files;
  void _quantized;
  for (const [name, file] of Object.entries(configuration)) await verifyModelFile(join(artifactDir, name), file);
  verifyNliLabels(await readModelJson(join(artifactDir, 'config.json')) as Parameters<typeof verifyNliLabels>[0]);
  await verifyRuntimeVersions(runtimeDir, { '@huggingface/tokenizers': nliRuntime.tokenizer, 'onnxruntime-node': nliRuntime.onnxruntime });
  const tokenizer = await diagnosticTokenizer(artifactDir, runtimeDir);
  const load = createRequire(resolve(runtimeDir, 'package.json'));
  const ort = load('onnxruntime-node') as Ort;
  const session = await ort.InferenceSession.create(model, {
    executionProviders: [nliRuntime.provider], intraOpNumThreads: nliRuntime.intraOpThreads, interOpNumThreads: nliRuntime.interOpThreads,
  });
  if ([...session.inputNames].sort().join(',') !== 'attention_mask,input_ids' || session.outputNames.join(',') !== 'logits') {
    throw new Error('Unexpected reference graph signature');
  }
  return { ort, session, tokenizer };
}

type Runtime = Awaited<ReturnType<typeof initialize>>;
async function classify(runtime: Runtime, pair: NliPair) {
  const ids = encodeDiagnosticPair(runtime.tokenizer, pair);
  const shape = [1, ids.length];
  const feeds = {
    input_ids: new runtime.ort.Tensor('int64', BigInt64Array.from(ids, BigInt), shape),
    attention_mask: new runtime.ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
  };
  const { logits } = await runtime.session.run(feeds);
  if (!logits || !(logits.data instanceof Float32Array) || logits.dims.join(',') !== '1,3') {
    throw new Error('Unexpected reference output');
  }
  const output = Array.from(logits.data);
  nliScores(output); // Validate shape and finite values before returning raw logits.
  return output;
}

if (!process.send) throw new Error('Reference worker requires IPC');
const [artifactDir, runtimeDir] = process.argv.slice(2);
if (!artifactDir || !runtimeDir) throw new Error('Missing diagnostic directories');
let runtime: Runtime | undefined;
process.on('message', async ({ pair }: { pair: NliPair | null }) => {
  const send = (reply: ReferenceReply | { kind: 'error'; message: string }) =>
    process.send!({ ...reply, peakRssKiB: process.resourceUsage().maxRSS });
  try {
    if (pair === null && !runtime) {
      runtime = await initialize(artifactDir, runtimeDir);
      send({ kind: 'ready' });
    } else if (runtime && pair) {
      send({ kind: 'classified', logits: await classify(runtime, pair) });
    } else throw new Error('Unexpected reference request');
  } catch (error) {
    send({ kind: 'error', message: error instanceof Error ? error.message : 'Reference inference failed' });
  }
});
process.on('disconnect', () => process.exit());
