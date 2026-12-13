import type { Embedding } from './e5';
import { connectModelProcess, forkModelWorker } from './model-process';
import type { ModelChild } from './model-process';

export type E5Batch = {
  size: number;
  tokens: number;
  tokenizeMs: number;
  inferenceMs: number;
  poolMs: number;
};
export type E5Reply =
  | { kind: 'ready'; artifactVerificationMs: number; tokenizerLoadMs: number; sessionLoadMs: number }
  | { kind: 'embedded'; vectors: Embedding[]; batch: E5Batch }
  | { kind: 'error'; message: string };
type Ready = Extract<E5Reply, { kind: 'ready' }>;

export function startE5Process(artifactDir: string, runtimeDir: string) {
  return connectE5Process(forkModelWorker('e5-worker.ts', artifactDir, runtimeDir));
}

export function connectE5Process(child: ModelChild) {
  const process = connectModelProcess<E5Reply>(child, 'E5');
  const batches: E5Batch[] = [];
  return {
    batches,
    get peakRssKiB() { return process.peakRssKiB; },
    get failure() { return process.failure; },
    async initialize(signal: AbortSignal): Promise<Ready> {
      const reply = await process.request({ texts: null }, signal);
      if (reply.kind !== 'ready') throw new Error('Unexpected E5 initialization response');
      return reply;
    },
    async embed(texts: readonly string[], signal: AbortSignal): Promise<readonly Embedding[]> {
      const reply = await process.request({ texts }, signal);
      if (reply.kind !== 'embedded') throw new Error('Unexpected E5 embedding response');
      batches.push(reply.batch);
      return reply.vectors;
    },
    close: process.close,
  };
}
