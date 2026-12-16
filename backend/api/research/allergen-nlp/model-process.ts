import { fork } from 'node:child_process';
import type { ChildProcess, Serializable } from 'node:child_process';
import type { EventEmitter } from 'node:events';
import { resolve } from 'node:path';

export type ModelChild = Pick<EventEmitter, 'on' | 'once'> & Pick<ChildProcess, 'kill' | 'send'>;
type WorkerFailure = 'crash' | 'invalid_response' | 'worker_error' | 'aborted' | 'closed';
type FailureReply = { kind: 'error'; message: string };

export function forkModelWorker(script: string, artifactDir: string, runtimeDir: string, stderr: 'ignore' | 'inherit' = 'inherit') {
  return fork(resolve(__dirname, script), [artifactDir, runtimeDir], {
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', stderr, 'ipc'],
  });
}

export function connectModelProcess<Reply extends { kind: string }>(child: ModelChild, name: string) {
  let terminal: Error | undefined;
  let failureKind: WorkerFailure | null = null;
  let pending: { accept(reply: Reply): void; reject(error: Error): void } | undefined;
  let peakRssKiB = 0;

  function stop(error: Error, kind: WorkerFailure = 'worker_error') {
    if (terminal) return;
    terminal = error;
    failureKind = kind;
    pending?.reject(error);
    child.kill();
  }

  child.on('message', (message: (Reply | FailureReply) & { peakRssKiB: number }) => {
    if (terminal) return;
    if (!message || !Number.isFinite(message.peakRssKiB)) {
      stop(new Error(`Invalid ${name} worker message`), 'invalid_response');
      return;
    }
    peakRssKiB = Math.max(peakRssKiB, message.peakRssKiB);
    if (message.kind === 'error' && 'message' in message) stop(new Error(message.message));
    else pending?.accept(message as Reply);
  });
  child.on('error', error => stop(error, 'crash'));
  child.once('exit', (code, signal) => stop(new Error(`${name} child exited (code ${code}, signal ${signal})`), 'crash'));

  function request(payload: Serializable, signal: AbortSignal): Promise<Reply> {
    if (terminal) return Promise.reject(terminal);
    if (signal.aborted) {
      stop(new Error(`${name} request aborted`), 'aborted');
      return Promise.reject(terminal);
    }
    if (pending) return Promise.reject(new Error(`${name} process already has an active request`));
    return new Promise((resolveReply, reject) => {
      const end = () => {
        pending = undefined;
        signal.removeEventListener('abort', abort);
      };
      const abort = () => stop(new Error(`${name} request exceeded its deadline`), 'aborted');
      pending = {
        accept(reply) { end(); resolveReply(reply); },
        reject(error) { end(); reject(error); },
      };
      signal.addEventListener('abort', abort, { once: true });
      try {
        child.send(payload, error => { if (error) stop(error, 'crash'); });
      } catch (error) {
        stop(error instanceof Error ? error : new Error(`${name} send failed`), 'crash');
      }
    });
  }

  return {
    request,
    stop,
    get peakRssKiB() { return peakRssKiB; },
    get failure() { return terminal?.message ?? null; },
    get failureKind() { return failureKind; },
    close() { stop(new Error(`${name} process closed`), 'closed'); },
  };
}
