import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { readModelJson, verifyModelFile, verifyRuntimeVersions } from './model-artifacts';
import { miniRuntime, miniTokenizer } from './minilm';
import type { MiniTokenizer } from './minilm';

export async function verifyMiniTokenizer(artifactDir: string, runtimeDir: string) {
  for (const [name, artifact] of Object.entries(miniTokenizer)) await verifyModelFile(join(artifactDir, name), artifact);
  await verifyRuntimeVersions(runtimeDir, { '@huggingface/tokenizers': miniRuntime.tokenizer, 'onnxruntime-node': miniRuntime.onnxruntime });
}

export async function loadMiniTokenizer(artifactDir: string, runtimeDir: string): Promise<MiniTokenizer> {
  const load = createRequire(resolve(runtimeDir, 'package.json'));
  const { Tokenizer } = load('@huggingface/tokenizers') as { Tokenizer: new (data: unknown, settings: unknown) => MiniTokenizer };
  return new Tokenizer(await readModelJson(join(artifactDir, 'tokenizer.json')),
    await readModelJson(join(artifactDir, 'tokenizer_config.json')));
}
