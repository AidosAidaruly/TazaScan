import { connectModelProcess, forkModelWorker } from './model-process';
import type { ModelChild } from './model-process';
import type { NliPair } from './mdeberta';

export type NliBatch = { size: number; tokens: number; width: number; tokenizeMs: number; inferenceMs: number };
export type NliReply =
  | { kind: 'ready'; artifactVerificationMs: number; tokenizerLoadMs: number; sessionLoadMs: number }
  | { kind: 'classified'; logits: number[][]; batch: NliBatch }
  | { kind: 'error'; message: string };

export function startNliProcess(artifactDir: string, runtimeDir: string) {
  return connectNliProcess(forkModelWorker('mdeberta-worker.ts', artifactDir, runtimeDir));
}

export function connectNliProcess(child: ModelChild) {
  const process = connectModelProcess<NliReply>(child, 'mDeBERTa');
  const batches: NliBatch[] = [];
  return {
    batches,
    get peakRssKiB() { return process.peakRssKiB; },
    get failure() { return process.failure; },
    async initialize(signal: AbortSignal) {
      const reply = await process.request({ pairs: null }, signal);
      if (reply.kind === 'ready') return reply;
      const error = new Error('Unexpected mDeBERTa initialization response');
      process.stop(error);
      throw error;
    },
    async classify(pairs: readonly NliPair[], signal: AbortSignal) {
      const reply = await process.request({ pairs }, signal);
      if (reply.kind !== 'classified' || !Array.isArray(reply.logits) || !reply.batch) {
        const error = new Error('Unexpected mDeBERTa classification response');
        process.stop(error);
        throw error;
      }
      batches.push(reply.batch);
      return reply.logits;
    },
    close: process.close,
  };
}
