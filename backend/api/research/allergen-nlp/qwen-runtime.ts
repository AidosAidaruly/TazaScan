import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { verifyModelFile } from './model-artifacts';
import { parseQwenOutput, qwenArtifact, qwenSettings } from './qwen';
import type { QwenEvaluation, QwenRequest } from './qwen';

const llamaExecutable = {
  bytes: 3477504, sha256: '16a1b479791a82be64b2227739b13eaee96d53d57420e3939d8262fc6e0377fb',
};

export function guardQwenDeadline(outer: AbortSignal, terminate: () => void) {
  const signal = AbortSignal.any([outer, AbortSignal.timeout(qwenSettings.requestTimeoutMs)]);
  if (signal.aborted) terminate();
  else signal.addEventListener('abort', terminate, { once: true });
  return { signal, dispose: () => signal.removeEventListener('abort', terminate) };
}

async function reservePort() {
  const socket = createServer();
  const port = await new Promise<number>((found, rejected) => {
    socket.once('error', rejected);
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address();
      if (typeof address !== 'object' || address === null) rejected(new Error('Missing Qwen loopback address'));
      else found(address.port);
    });
  });
  await new Promise<void>((done, failed) => socket.close(error => error ? failed(error) : done()));
  return port;
}

type Completion = {
  content?: string; stop_type?: string; truncated?: boolean; tokens_evaluated?: number; tokens_cached?: number;
  tokens_predicted?: number; timings?: { prompt_n?: number; cache_n?: number; prompt_ms?: number; predicted_ms?: number };
};

export function decodeQwenCompletion(result: Completion, request: QwenRequest, elapsed: number): QwenEvaluation {
  if (typeof result.content !== 'string' || typeof result.stop_type !== 'string') {
    return { status: 'failed', reason: 'inference' };
  }
  const validated = performance.now();
  const complete = !result.truncated && (result.tokens_predicted ?? 0) <= request.n &&
    ['eos', 'word'].includes(result.stop_type);
  const parsed = parseQwenOutput(result.content, request.anchors, complete);
  return { ...parsed, raw: result.content, timing: {
    milliseconds: elapsed, promptTokens: result.timings?.prompt_n ?? result.tokens_evaluated ?? 0,
    cachedTokens: result.timings?.cache_n ?? result.tokens_cached ?? 0, generatedTokens: result.tokens_predicted ?? 0,
    promptMs: result.timings?.prompt_ms ?? 0, generationMs: result.timings?.predicted_ms ?? 0,
    validationMs: performance.now() - validated, stop: result.stop_type,
  } };
}

export async function startQwenRuntime(modelFile: string, executable: string, gpuLayers: 0 | 99, logVerbosity = 3) {
  const began = performance.now();
  await verifyModelFile(resolve(modelFile), qwenArtifact);
  await verifyModelFile(resolve(executable), llamaExecutable);
  const verified = performance.now();
  const origin = 'http://127.0.0.1:' + await reservePort();
  const alias = 'tazascan-qwen-' + randomUUID();
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('LLAMA_ARG_')));
  const child = spawn(resolve(executable), [
    'serve', '--host', '127.0.0.1', '--port', new URL(origin).port,
    '--alias', alias, '--model', resolve(modelFile), '--ctx-size', String(qwenSettings.context),
    '--threads', String(qwenSettings.cpuThreads), '--threads-batch', String(qwenSettings.cpuThreads), '--parallel', '1',
    '--n-gpu-layers', String(gpuLayers), '--device', gpuLayers ? 'CUDA0' : 'none',
    '--no-webui', '--no-warmup', '--no-context-shift', '--log-verbosity', String(logVerbosity),
  ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env });
  let log = '';
  let terminal = false;
  let active = false;
  const exit = new Promise<void>(done => child.once('close', () => { terminal = true; done(); }));
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (bytes: Buffer) => { log = (log + bytes.toString('utf8')).slice(-65536); });
  }
  child.on('error', error => { terminal = true; log += error.message; });
  function stop() {
    if (!terminal) {
      terminal = true;
      child.kill();
    }
  }
  async function localJson(path: string, signal: AbortSignal, body?: unknown) {
    const response = await fetch(origin + path, { signal, redirect: 'error', ...(body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }) });
    if (!response.ok) throw new Error('llama.cpp request failed with HTTP ' + response.status);
    return await response.json() as unknown;
  }

  try {
    const startup = AbortSignal.timeout(90_000);
    while (true) {
      startup.throwIfAborted();
      if (terminal) throw new Error('llama.cpp exited before becoming ready: ' + log.slice(-2500));
      try {
        const models = await localJson('/v1/models', AbortSignal.any([startup, AbortSignal.timeout(1000)])) as { data?: { id?: string }[] };
        if (models.data?.some(model => model.id === alias)) break;
      } catch {
        // Poll while the verified child loads its graph.
      }
      await delay(100, undefined, { signal: startup });
    }
  } catch (error) {
    stop();
    await exit;
    throw error;
  }
  const ready = performance.now();
  const initialLog = log;
  return {
    pid: child.pid,
    initialLog,
    artifactVerificationMs: verified - began,
    initializationMs: ready - verified,
    async inspectTokens(prompt: string) {
      return await localJson('/tokenize', AbortSignal.timeout(5000), { content: prompt, add_special: false, parse_special: true }) as { tokens: number[] };
    },
    async classify(request: QwenRequest, signal: AbortSignal): Promise<QwenEvaluation> {
      if (terminal) return { status: 'failed', reason: 'unavailable' };
      if (signal.aborted) { stop(); return { status: 'failed', reason: 'timeout' }; }
      if (active) return { status: 'failed', reason: 'unavailable' };
      active = true;
      const deadline = guardQwenDeadline(signal, stop);
      const start = performance.now();
      try {
        const result = await localJson('/completion', deadline.signal, {
          prompt: request.prompt, grammar: request.grammar, n_predict: request.n, stream: false,
          temperature: qwenSettings.temperature, seed: qwenSettings.seed, top_k: qwenSettings.top_k,
          top_p: qwenSettings.top_p, min_p: qwenSettings.min_p, repeat_penalty: qwenSettings.repeat_penalty,
          cache_prompt: qwenSettings.cache_prompt, stop: qwenSettings.stop,
        }) as Completion;
        const decoded = decodeQwenCompletion(result, request, performance.now() - start);
        if (decoded.status === 'failed') stop();
        return decoded;
      } catch {
        stop();
        return { status: 'failed', reason: deadline.signal.aborted ? 'timeout' : 'inference' };
      } finally {
        deadline.dispose();
        active = false;
      }
    },
    async close() { stop(); await exit; },
  };
}
