import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyModelFile(path: string, expected: { bytes: number; sha256: string }, signal?: AbortSignal) {
  if ((await stat(path)).size !== expected.bytes) throw new Error('Unexpected model artifact size: ' + path);
  const hash = createHash('sha256');
  for await (const block of createReadStream(path, { signal })) hash.update(block as Buffer);
  if (hash.digest('hex') !== expected.sha256) throw new Error('Unexpected model artifact SHA-256: ' + path);
}

export const readModelJson = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as unknown;

export async function verifyRuntimeVersions(runtimeDir: string, packages: Readonly<Record<string, string>>) {
  for (const [name, expected] of Object.entries(packages)) {
    const { version } = await readModelJson(join(runtimeDir, 'node_modules', name, 'package.json')) as { version: string };
    if (version !== expected) throw new Error('Unexpected runtime version for ' + name);
  }
}
