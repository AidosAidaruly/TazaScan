import { join, resolve } from 'node:path';
import { createE5Adapter, e5Artifact, e5Runtime } from '../e5';
import type { E5RankingObservation } from '../e5';
import { startE5Process } from '../e5-process';
import type { E5Batch } from '../e5-process';
import { verifyModelFile, verifyRuntimeVersions } from '../model-artifacts';
import type { OperationalFailure, SemanticRuntime } from './contracts';
import { RuntimeFault } from './lifecycle';

export function createLocalE5Runtime(paths: { artifactDir: string; runtimeDir: string }, observers?: {
  ranking?: (observation: E5RankingObservation) => void;
  batch?: (texts: readonly string[], batch: E5Batch) => void;
}): SemanticRuntime & {
  workerPid(): number | undefined;
  embeddingCalls(): number;
} {
  const artifactDir = resolve(paths.artifactDir);
  const runtimeDir = resolve(paths.runtimeDir);
  let worker: ReturnType<typeof startE5Process> | undefined;
  let closed = false;
  let badPayload = false;
  let embeddingCalls = 0;
  const adapter = createE5Adapter(async (texts, signal) => {
    if (!worker) throw new RuntimeFault('model_unavailable');
    embeddingCalls++;
    const vectors = await worker.embed(texts, signal);
    if (!Array.isArray(vectors) || vectors.length !== texts.length || vectors.some(vector => {
      if (vector?.length !== e5Artifact.dimensions) return true;
      const values = Array.from(vector);
      return values.some(value => !Number.isFinite(value)) || !values.some(value => value !== 0);
    })) {
      badPayload = true;
      throw new RuntimeFault('invalid_model_response');
    }
    return vectors;
  }, 'initial', observers?.ranking);

  function failure(): OperationalFailure | null {
    if (badPayload || worker?.failureKind === 'invalid_response') return 'invalid_model_response';
    if (worker?.failureKind === 'crash') return 'worker_crash';
    if (worker?.failureKind === 'worker_error') return 'inference_error';
    return null;
  }

  return {
    async initialize(signal) {
      if (!paths.artifactDir.trim()) throw new RuntimeFault('artifact_missing');
      if (!paths.runtimeDir.trim() || closed || worker) throw new RuntimeFault('model_unavailable');
      try {
        for (const [file, metadata] of Object.entries(e5Artifact.files)) {
          signal.throwIfAborted();
          await verifyModelFile(join(artifactDir, file), metadata, signal);
        }
      } catch (error) {
        if (signal.aborted) throw error;
        const missing = typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
        throw new RuntimeFault(missing ? 'artifact_missing' : 'artifact_invalid');
      }
      try {
        await verifyRuntimeVersions(runtimeDir, { '@huggingface/tokenizers': e5Runtime.tokenizer, 'onnxruntime-node': e5Runtime.onnxruntime });
      } catch {
        throw new RuntimeFault('runtime_incompatible');
      }
      signal.throwIfAborted();
      if (closed) throw new RuntimeFault('shutdown');
      worker = startE5Process(artifactDir, runtimeDir, { recordBatches: false, stderr: 'ignore',
        ...(observers?.batch ? { observeBatch: observers.batch } : {}) });
      await worker.initialize(signal);
      await adapter.prepare(signal);
    },
    predict: adapter.predict,
    failure,
    peakRssKiB: () => worker?.peakRssKiB ?? null,
    workerPid: () => worker?.workerPid,
    embeddingCalls: () => embeddingCalls,
    async close() {
      closed = true;
      worker?.close();
      await worker?.exited;
    },
  };
}
