import { randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, open, realpath, rename, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonl } from '../scripts/validate.mjs';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const filename = 'workspace.jsonl';
const backup = 'workspace.previous.jsonl';
const exposure = 'exposure-register.jsonl';

async function info(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function contains(parent, child) {
  const path = relative(parent, child);
  return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
}

async function assertFile(path) {
  const stat = await info(path);
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error(`Expected an ordinary private file at ${path}.`);
  if (stat && process.platform !== 'win32' && (stat.mode & 0o077)) {
    throw new Error(`Restrict file permissions before opening ${path}.`);
  }
  return stat !== null;
}

export async function workspacePath(path, mode) {
  if (!path && mode === 'research') throw new Error('Research mode requires an existing private --workspace directory.');
  const requested = path ?? await mkdtemp(join(tmpdir(), 'tazascan-demo-'));
  if (!isAbsolute(requested) || !(await info(requested))?.isDirectory()) {
    throw new Error('Workspace must be an absolute path to an existing directory, without a symlink or junction at its root.');
  }
  const root = await realpath(requested);
  const repository = await realpath(repo);
  if (contains(repository, root) || contains(root, repository)) throw new Error('Workspace must be outside the Git repository.');
  for (let directory = root; ; directory = dirname(directory)) {
    if (await info(join(directory, '.git'))) throw new Error('Workspace must be outside Git working trees.');
    if (dirname(directory) === directory) break;
  }
  const stat = await lstat(root);
  if (process.platform !== 'win32' && (stat.mode & 0o077)) {
    throw new Error('Workspace directory permissions must restrict access to your user (chmod 700).');
  }
  return root;
}

const jsonl = values => values.map(value => `${JSON.stringify(value)}\n`).join('');

async function writeNew(path, data) {
  const handle = await open(path, 'wx', 0o600);
  try {
    await handle.writeFile(data, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function removeIfPresent(path) {
  try {
    await unlink(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function replace(root, name, data) {
  const target = join(root, name);
  await assertFile(target);
  const temp = join(root, `.write-${randomUUID()}`);
  try {
    await writeNew(temp, data);
    await rename(temp, target);
  } finally {
    await removeIfPresent(temp);
  }
}

export async function openStorage(path, mode) {
  const root = await workspacePath(path, mode);
  const lock = join(root, 'workspace.lock');
  try {
    await writeNew(lock, `${process.pid}\n`);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Workspace is locked. Check that the recorded PID has stopped before removing ${lock}.`);
  }
  return {
    root,
    async read() {
      const target = join(root, filename);
      if (!await assertFile(target)) {
        if (await assertFile(join(root, backup))) throw new Error(`Workspace snapshot missing. Inspect ${join(root, backup)} before recovery.`);
        return null;
      }
      try {
        return readJsonl(target).map(row => row.value);
      } catch (error) {
        throw new Error(`${error.message}. Current file retained. Inspect ${join(root, backup)} for recovery.`, { cause: error });
      }
    },
    async exposure() {
      const target = join(root, exposure);
      return await assertFile(target) ? readJsonl(target) : [];
    },
    async write(rows, previous) {
      if (previous) await replace(root, backup, jsonl(previous));
      await replace(root, filename, jsonl(rows));
    },
    async export(records, sources, exposureRows = []) {
      const id = randomUUID();
      const temporary = join(root, `.export-${id}`);
      const name = `export-${id}`;
      await mkdir(temporary, { mode: 0o700 });
      try {
        await writeNew(join(temporary, 'records.jsonl'), jsonl(records));
        await writeNew(join(temporary, 'source-manifest.jsonl'), jsonl(sources));
        if (exposureRows.length) await writeNew(join(temporary, exposure), jsonl(exposureRows));
        await rename(temporary, join(root, name));
      } catch (error) {
        await removeIfPresent(join(temporary, 'records.jsonl'));
        await removeIfPresent(join(temporary, 'source-manifest.jsonl'));
        await removeIfPresent(join(temporary, exposure));
        await rmdir(temporary);
        throw error;
      }
      return name;
    },
    close: () => unlink(lock),
  };
}
