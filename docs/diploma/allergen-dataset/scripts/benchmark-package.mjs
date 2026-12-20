import { createHash } from 'node:crypto';
import { link, lstat, mkdir, open, realpath, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { workspacePath } from '../tool/storage.mjs';

export class BenchmarkExportError extends Error {
  constructor(message, report) {
    super(message);
    this.report = report;
  }
}

export const inputNames = ['records.jsonl', 'source-manifest.jsonl', 'exposure-register.jsonl'];
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

export const json = value => JSON.stringify(canonical(value)) + '\n';
export const jsonl = rows => rows.map(json).join('');

function outsideProtectedPilot(path) {
  if (!process.env.LOCALAPPDATA) return true;
  const protectedRoot = join(process.env.LOCALAPPDATA, 'TazaScanResearch', 'TAZA-13-pilot');
  const subpath = relative(protectedRoot, path);
  return isAbsolute(subpath) || subpath === '..' || subpath.startsWith(`..${sep}`);
}

async function safeDirectory(path) {
  if (!isAbsolute(path ?? '') || !outsideProtectedPilot(resolve(path))) throw new Error('Invalid private directory');
  if (!(await lstat(path)).isDirectory()) throw new Error('Invalid private directory');
  const canonical = await realpath(path);
  if (!outsideProtectedPilot(canonical)) throw new Error('Invalid private directory');
  const root = await workspacePath(canonical, 'research');
  if (!outsideProtectedPilot(root)) throw new Error('Invalid private directory');
  return root;
}

async function readPrivateFile(path, limit) {
  if (!isAbsolute(path ?? '') || !outsideProtectedPilot(resolve(path))) throw new Error('Invalid private file');
  const parent = await safeDirectory(dirname(path));
  const target = join(parent, basename(path));
  const listed = await lstat(target);
  if (!listed.isFile() || listed.nlink !== 1 || listed.size > limit) throw new Error('Invalid private file');
  const handle = await open(target, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== listed.size || stat.dev !== listed.dev || stat.ino !== listed.ino ||
        (process.platform !== 'win32' && (stat.mode & 0o077))) throw new Error('Invalid private file');
    const buffer = Buffer.alloc(stat.size + 1);
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await handle.read(buffer, used, buffer.length - used, used);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used !== stat.size) throw new Error('Input size changed during reading');
    return buffer.subarray(0, used);
  } finally {
    await handle.close();
  }
}

const utf8 = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

export async function readAuthorization(path, checkAuthorization) {
  try {
    if (!path?.endsWith('.json')) throw new Error('Expected a JSON authorization file');
    const bytes = await readPrivateFile(path, 1024 * 1024);
    const authorization = JSON.parse(utf8(bytes));
    checkAuthorization(authorization);
    return { authorization, authorizationHash: sha256(bytes) };
  } catch {
    throw new BenchmarkExportError('Expected a valid, explicitly authorized private development plan.');
  }
}

export async function readInputs(path, expectedHashes) {
  try {
    const root = await safeDirectory(path);
    return Object.fromEntries(await Promise.all(inputNames.map(async name => {
      const bytes = await readPrivateFile(join(root, name), 32 * 1024 * 1024);
      if (sha256(bytes) !== expectedHashes[name]) throw new Error('Input does not match the authorized hash');
      return [name, utf8(bytes).split(/\r?\n/u).filter(line => line.trim()).map(line => JSON.parse(line))];
    })));
  } catch {
    throw new BenchmarkExportError('Could not read the authorized private JSONL inputs. Check paths, permissions, format, and hashes.');
  }
}

async function writeNew(path, bytes, written) {
  const file = await open(path, 'wx', 0o600);
  written.push(path);
  try {
    await file.writeFile(bytes, 'utf8');
    await file.sync();
  } finally {
    await file.close();
  }
}

export async function publishBenchmark(path, files, manifest) {
  let root;
  const written = [];
  let published = false;
  try {
    if (!isAbsolute(path ?? '') || !outsideProtectedPilot(resolve(path)) ||
        !/^[a-z0-9][a-z0-9._-]{0,127}$/iu.test(basename(path)) || [...files.keys()].some(name =>
          !/^[a-z0-9][a-z0-9._-]{0,127}$/u.test(name) || name === 'manifest.json')) throw new Error('Invalid destination');
    const destination = join(await safeDirectory(dirname(path)), basename(path));
    await mkdir(destination, { mode: 0o700 });
    root = destination;
    for (const [name, content] of files) {
      const target = join(root, name);
      await writeNew(target, content, written);
    }
    const pending = join(root, '.manifest.pending');
    await writeNew(pending, json(manifest), written);
    // The marker becomes visible atomically and cannot replace an existing file.
    await link(pending, join(root, 'manifest.json'));
    published = true;
    await unlink(pending);
  } catch {
    if (!published) {
      for (const target of written) await unlink(target).catch(() => {});
      if (root) await rmdir(root).catch(() => {});
      throw new BenchmarkExportError('Could not publish a complete private benchmark package. Use a new destination outside Git.');
    }
    // A complete manifest already exists. A leftover private staging link does not invalidate it.
  }
}
