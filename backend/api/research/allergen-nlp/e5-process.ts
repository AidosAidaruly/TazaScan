import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import type { EventEmitter } from 'node:events';
import { resolve } from 'node:path';
import type { Embedding } from './e5';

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
  const child = fork(resolve(__dirname, 'e5-worker.ts'), [artifactDir, runtimeDir], {
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  return connectE5Process(child);
}

export function connectE5Process(child: Pick<EventEmitter, 'on' | 'once'> & Pick<ChildProcess, 'kill' | 'send'>) {
  let terminal: Error | undefined;
  let pending: { accept(reply: E5Reply): void; reject(error: Error): void } | undefined;
  const batches: E5Batch[] = [];
  let latestPeakRssKiB = 0;

  function stop(error: Error) {
    if (terminal) return;
    terminal = error;
    pending?.reject(error);
    child.kill();
  }

  child.on('message', (message: E5Reply & { peakRssKiB: number }) => {
    if (terminal) return;
    latestPeakRssKiB = Math.max(latestPeakRssKiB, message.peakRssKiB);
    if (message.kind === 'error') stop(new Error(message.message));
    else pending?.accept(message);
  });
  child.on('error', error => stop(error));
  child.once('exit', (code, signal) => stop(new Error(`E5 child exited (code ${code}, signal ${signal})`)));

  function request(texts: readonly string[] | null, signal: AbortSignal): Promise<E5Reply> {
    if (terminal) return Promise.reject(terminal);
    if (signal.aborted) {
      stop(new Error('E5 request aborted'));
      return Promise.reject(terminal);
    }
    if (pending) return Promise.reject(new Error('E5 process already has an active request'));
    return new Promise((resolveReply, reject) => {
      const end = () => {
        pending = undefined;
        signal.removeEventListener('abort', abort);
      };
      const abort = () => stop(new Error('E5 request exceeded its deadline'));
      pending = {
        accept(reply) { end(); resolveReply(reply); },
        reject(error) { end(); reject(error); },
      };
      signal.addEventListener('abort', abort, { once: true });
      child.send({ texts }, error => { if (error) stop(error); });
    });
  }

  return {
    batches,
    get peakRssKiB() { return latestPeakRssKiB; },
    get failure() { return terminal?.message ?? null; },
    async initialize(signal: AbortSignal): Promise<Ready> {
      const reply = await request(null, signal);
      if (reply.kind !== 'ready') throw new Error('Unexpected E5 initialization response');
      return reply;
    },
    async embed(texts: readonly string[], signal: AbortSignal): Promise<readonly Embedding[]> {
      const reply = await request(texts, signal);
      if (reply.kind !== 'embedded') throw new Error('Unexpected E5 embedding response');
      batches.push(reply.batch);
      return reply.vectors;
    },
    close() { stop(new Error('E5 process closed')); },
  };
}
