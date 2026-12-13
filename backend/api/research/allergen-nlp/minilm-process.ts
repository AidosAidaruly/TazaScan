import { connectModelProcess, forkModelWorker } from './model-process';
import type { ModelChild } from './model-process';
import { nliScores } from './mdeberta';
import type { NliPair } from './mdeberta';
import type { MiniArtifact } from './minilm';

export type MiniBatch = { size: number; width: number; lengths: number[]; tokenizeMs: number; inferenceMs: number };
export type MiniReply =
  | { kind: 'ready'; verifyMs: number; tokenizerMs: number; sessionMs: number; inputs: readonly string[] }
  | { kind: 'classified'; logits: number[][]; batch: MiniBatch };

export function startMiniProcess(artifactDir: string, runtimeDir: string) {
  return connectMiniProcess(forkModelWorker('minilm-worker.ts', artifactDir, runtimeDir));
}

export function connectMiniProcess(child: ModelChild) {
  const process = connectModelProcess<MiniReply>(child, 'MiniLM');
  const batches: MiniBatch[] = [];
  function invalid(message: string): never {
    const error = new Error(message);
    process.stop(error);
    throw error;
  }
  return {
    batches,
    get peakRssKiB() { return process.peakRssKiB; },
    get failure() { return process.failure; },
    async initialize(artifact: MiniArtifact, signal: AbortSignal) {
      const reply = await process.request({ artifact }, signal);
      if (reply.kind !== 'ready') invalid('Unexpected MiniLM initialization reply');
      return reply;
    },
    async classify(pairs: readonly NliPair[], signal: AbortSignal) {
      const reply = await process.request({ pairs }, signal);
      if (reply.kind !== 'classified' || !Array.isArray(reply.logits) || reply.logits.length !== pairs.length ||
          reply.batch?.size !== pairs.length || !Array.isArray(reply.batch.lengths) || reply.batch.lengths.length !== pairs.length) {
        invalid('Unexpected MiniLM classification reply');
      }
      try {
        reply.logits.forEach(nliScores);
      } catch {
        invalid('Malformed MiniLM worker logits');
      }
      batches.push(reply.batch);
      return reply.logits;
    },
    close: process.close,
  };
}
