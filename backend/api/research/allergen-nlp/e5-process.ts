import type { Embedding } from './e5';
import { connectModelProcess, forkModelWorker } from './model-process';
import type { ModelChild } from './model-process';

export type E5Batch = {
  size: number;
  tokens: number;
  tokenizeMs: number;
  inferenceMs: number;
  poolMs: number;
  rows?: readonly { tokenCount: number; activeTokens: number; attentionMask: readonly number[]; pooledNorm: number }[];
  paddedWidth?: number;
  activeEncodingHash?: string;
};
export type E5Reply =
  | { kind: 'ready'; artifactVerificationMs: number; tokenizerLoadMs: number; sessionLoadMs: number }
  | { kind: 'embedded'; vectors: Embedding[]; batch: E5Batch }
  | { kind: 'error'; message: string };
type Ready = Extract<E5Reply, { kind: 'ready' }>;

export function startE5Process(artifactDir: string, runtimeDir: string,
  { recordBatches = true, stderr = 'inherit', observeBatch }: {
    recordBatches?: boolean; stderr?: 'ignore' | 'inherit'; observeBatch?: (texts: readonly string[], batch: E5Batch) => void;
  } = {}) {
  const child = forkModelWorker('e5-worker.ts', artifactDir, runtimeDir, stderr);
  const exited = new Promise<void>(done => child.once('close', () => done()));
  return Object.assign(connectE5Process(child, recordBatches, observeBatch), { workerPid: child.pid, exited });
}

export function connectE5Process(child: ModelChild, recordBatches = true,
  observeBatch?: (texts: readonly string[], batch: E5Batch) => void) {
  const process = connectModelProcess<E5Reply>(child, 'E5');
  const batches: E5Batch[] = [];
  return {
    batches,
    get peakRssKiB() { return process.peakRssKiB; },
    get failure() { return process.failure; },
    get failureKind() { return process.failureKind; },
    async initialize(signal: AbortSignal): Promise<Ready> {
      const reply = await process.request({ texts: null }, signal);
      if (reply.kind !== 'ready') {
        const error = new Error('Unexpected E5 initialization response');
        process.stop(error, 'invalid_response');
        throw error;
      }
      return reply;
    },
    async embed(texts: readonly string[], signal: AbortSignal, diagnosticWidth?: number): Promise<readonly Embedding[]> {
      const reply = await process.request({ texts, ...(observeBatch ? { observeTokens: true } : {}),
        ...(diagnosticWidth === undefined ? {} : { diagnosticWidth }) }, signal);
      if (reply.kind !== 'embedded') {
        const error = new Error('Unexpected E5 embedding response');
        process.stop(error, 'invalid_response');
        throw error;
      }
      if (recordBatches) batches.push(reply.batch);
      if (observeBatch) {
        try { observeBatch([...texts], reply.batch); } catch { /* Preserve the embedding response. */ }
      }
      return reply.vectors;
    },
    close: process.close,
  };
}
