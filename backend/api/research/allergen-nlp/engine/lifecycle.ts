import { performance } from 'node:perf_hooks';
import type { ModelAvailability, OperationalFailure, SemanticRuntime } from './contracts';

export class RuntimeFault extends Error {
  constructor(readonly reason: OperationalFailure) { super(reason); }
}

export type RuntimeLimits = {
  queueCapacity: number; queueTimeoutMs: number; initializationTimeoutMs: number; requestTimeoutMs: number;
};

const defaults: RuntimeLimits = {
  queueCapacity: 8, queueTimeoutMs: 5_000, initializationTimeoutMs: 60_000, requestTimeoutMs: 15_000,
};

type Scheduled<T> = ({ value: T } | { failure: OperationalFailure }) & { queueWaitMs: number; inferenceMs: number };
type Job = { start(): void; reject(reason: OperationalFailure): void };

function faultReason(error: unknown, fallback: OperationalFailure): OperationalFailure {
  return error instanceof RuntimeFault ? error.reason : fallback;
}

/** The deadline settles the caller even when the runtime fails to observe its signal. */
async function bounded<T>(controller: AbortController, ms: number, timeout: OperationalFailure,
  run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const { signal } = controller;
  const expires = performance.now() + ms;
  let abort: () => void = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  const timer = setTimeout(() => controller.abort(new RuntimeFault(timeout)), ms);
  try {
    const value = await Promise.race([cancelled, Promise.resolve().then(() => {
      signal.throwIfAborted();
      return run(signal);
    })]);
    // A native reply can reach the event loop before an overdue timer callback.
    if (performance.now() >= expires) controller.abort(new RuntimeFault(timeout));
    signal.throwIfAborted();
    return value;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export class RuntimeSession {
  private readonly limits: RuntimeLimits;
  private state: ModelAvailability = { state: 'uninitialized' };
  private readonly queue = new Set<Job>();
  private initializing?: Promise<ModelAvailability>;
  private initialization?: AbortController;
  private active: AbortController | null = null;
  private closed?: Promise<void>;

  constructor(private readonly runtime: SemanticRuntime, limits: Partial<RuntimeLimits> = {}) {
    this.limits = { ...defaults, ...limits };
    for (const [key, value] of Object.entries(this.limits)) {
      const queue = key === 'queueCapacity';
      if (!Number.isInteger(value) || (queue ? value < 0 || value > 64 : value < 1 || value > 2_147_483_647)) {
        throw new RangeError(`Invalid runtime limit: ${key}`);
      }
    }
  }

  readiness(): ModelAvailability {
    if (this.state.state === 'ready') {
      const failure = this.runtime.failure();
      if (failure) this.terminate(failure);
      else return { ...this.state, childPeakRssKiB: this.runtime.peakRssKiB() };
    }
    return { ...this.state };
  }

  initialize(): Promise<ModelAvailability> {
    if (this.state.state === 'initializing') return this.initializing!;
    if (this.state.state !== 'uninitialized') return Promise.resolve(this.readiness());
    const started = performance.now();
    const controller = this.initialization = new AbortController();
    this.state = { state: 'initializing' };
    this.initializing = bounded(controller, this.limits.initializationTimeoutMs, 'initialization_timeout',
      signal => this.runtime.initialize(signal)).then(() => {
      if (this.state.state === 'initializing') {
        this.state = { state: 'ready', initializationMs: performance.now() - started, childPeakRssKiB: null };
      }
      return this.readiness();
    }, error => {
      this.terminate(faultReason(error, this.runtime.failure() ?? 'model_unavailable'));
      return this.readiness();
    });
    return this.initializing;
  }

  schedule<T>(run: (signal: AbortSignal) => Promise<T>, caller?: AbortSignal): Promise<Scheduled<T>> {
    const entered = performance.now();
    const immediate = (failure: OperationalFailure): Promise<Scheduled<T>> =>
      Promise.resolve({ failure, queueWaitMs: 0, inferenceMs: 0 });
    if (caller?.aborted) return immediate('cancelled');
    const availability = this.readiness();
    if (availability.state !== 'ready') return immediate(availability.state === 'closed' ? 'shutdown' : 'model_unavailable');
    if (this.active && this.queue.size >= this.limits.queueCapacity) return immediate('queue_saturated');

    return new Promise(resolve => {
      let queueTimer: ReturnType<typeof setTimeout> | undefined;
      const abortQueued = () => job.reject('cancelled');
      const dequeue = () => {
        this.queue.delete(job);
        clearTimeout(queueTimer);
        caller?.removeEventListener('abort', abortQueued);
      };
      const job: Job = {
        reject: failure => { dequeue(); resolve({ failure, queueWaitMs: performance.now() - entered, inferenceMs: 0 }); },
        start: () => {
          if (queueTimer !== undefined && performance.now() - entered >= this.limits.queueTimeoutMs) {
            job.reject('queue_timeout');
            return;
          }
          dequeue();
          const controller = this.active = new AbortController();
          const activeSince = performance.now();
          const abortActive = () => controller.abort(new RuntimeFault('cancelled'));
          caller?.addEventListener('abort', abortActive, { once: true });
          if (caller?.aborted) abortActive();

          void bounded(controller, this.limits.requestTimeoutMs, 'inference_timeout', run).then(
            value => finish({ value }),
            error => {
              const failure = faultReason(error, this.runtime.failure() ?? 'inference_error');
              this.terminate(failure);
              finish({ failure });
            },
          );

          const finish = (outcome: { value: T } | { failure: OperationalFailure }) => {
            caller?.removeEventListener('abort', abortActive);
            this.active = null;
            resolve({ ...outcome, queueWaitMs: activeSince - entered, inferenceMs: performance.now() - activeSince });
            while (!this.active && this.readiness().state === 'ready') {
              const next = this.queue.values().next().value;
              if (!next) break;
              next.start();
            }
          };
        },
      };
      if (this.active) {
        this.queue.add(job);
        caller?.addEventListener('abort', abortQueued, { once: true });
        queueTimer = setTimeout(() => job.reject('queue_timeout'), this.limits.queueTimeoutMs);
      } else job.start();
    });
  }

  private terminate(reason: OperationalFailure) {
    if (this.state.state === 'closed' || this.state.state === 'unavailable') return;
    this.state = { state: 'unavailable', reason };
    for (const job of this.queue) job.reject('model_unavailable');
    void this.closeRuntime().catch(() => { /* Shutdown can still observe cleanup failure. */ });
  }

  shutdown(): Promise<void> {
    this.state = { state: 'closed' };
    const shutdown = new RuntimeFault('shutdown');
    this.initialization?.abort(shutdown);
    this.active?.abort(shutdown);
    for (const job of this.queue) job.reject('shutdown');
    return this.closeRuntime();
  }

  private closeRuntime(): Promise<void> {
    return this.closed ??= Promise.resolve().then(() => this.runtime.close());
  }
}
