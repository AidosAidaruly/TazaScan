import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { nliRuntime } from './mdeberta';
import type { NliPair } from './mdeberta';
import { readModelJson } from './model-artifacts';

type Tokenizer = {
  encode(text: string, options: { text_pair: string; add_special_tokens: true }): { ids: number[]; attention_mask: number[] };
};

export async function diagnosticTokenizer(artifactDir: string, runtimeDir: string): Promise<Tokenizer> {
  const load = createRequire(resolve(runtimeDir, 'package.json'));
  const { Tokenizer: LocalTokenizer } = load('@huggingface/tokenizers') as {
    Tokenizer: new (data: unknown, config: unknown) => Tokenizer;
  };
  return new LocalTokenizer(await readModelJson(join(artifactDir, 'tokenizer.json')),
    await readModelJson(join(artifactDir, 'tokenizer_config.json')));
}

export function encodeDiagnosticPair(tokenizer: Tokenizer, pair: NliPair): number[] {
  const { ids, attention_mask: mask } = tokenizer.encode(pair.premise, { text_pair: pair.hypothesis, add_special_tokens: true });
  if (ids.length > nliRuntime.maxTokens || ids[0] !== 1 || ids.at(-1) !== 2 ||
      ids.filter(id => id === 2).length !== 2 || ids.includes(0) || mask.length !== ids.length ||
      mask.some(value => value !== 1)) throw new Error('Unexpected diagnostic pair encoding');
  return ids;
}
