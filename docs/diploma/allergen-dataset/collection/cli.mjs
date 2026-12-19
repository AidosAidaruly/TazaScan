import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readJsonl } from '../scripts/validate.mjs';
import { workspacePath } from '../tool/storage.mjs';
import { assertCaptureBundle, assertExposure, authorized, captureBundle, prepareBatch } from './batch.mjs';
import { collectionSummary, manualCapture, screenCaptures } from './candidates.mjs';
import { createOpenFoodFacts } from './off.mjs';

const blocked = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'TazaScanResearch', 'TAZA-13-pilot');
function checkPath(path) {
  if (blocked) {
    const child = relative(blocked, path);
    if (!isAbsolute(child) && child !== '..' && !child.startsWith(`..${sep}`)) throw Error('protected_workspace');
  }
}

async function load(path) {
  if (!path || extname(path).toLowerCase() !== '.json') throw Error('explicit_json_file_required');
  const requested = resolve(path);
  checkPath(requested);
  const stat = await lstat(requested);
  const canonical = await realpath(requested);
  checkPath(canonical);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16 * 1024 * 1024) throw Error('invalid_collection_file');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readFile(canonical)));
}

async function outputPath(path) {
  if (!path || extname(path).toLowerCase() !== '.json') throw Error('explicit_json_output_required');
  const target = resolve(path);
  checkPath(target);
  const root = await workspacePath(dirname(target), 'research');
  checkPath(root);
  try { await lstat(target); } catch (error) {
    if (error.code === 'ENOENT') return target;
    throw error;
  }
  throw Error('collection_output_exists');
}

const write = (path, contents) => writeFile(path, JSON.stringify(contents, null, 2) + '\n', { flag: 'wx', mode: 0o600 });

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const { values } = parseArgs({ args, options: {
    input: { type: 'string' }, output: { type: 'string' }, plan: { type: 'string' }, exposure: { type: 'string' },
    'authorize-development': { type: 'boolean' }, 'user-agent': { type: 'string' },
    barcode: { type: 'string' }, country: { type: 'string' }, category: { type: 'string' }, brand: { type: 'string' },
    language: { type: 'string' }, pages: { type: 'string' }, 'page-size': { type: 'string' },
  } });
  if (!values['authorize-development']) throw Error('development_authorization_required');
  if (!['off', 'mock-off', 'manual', 'screen', 'prepare'].includes(command)) throw Error('invalid_collection_command');
  const output = command === 'screen' ? null : await outputPath(values.output);
  const publicRegister = readJsonl(fileURLToPath(new URL('../sources/exposure-register.jsonl', import.meta.url))).map(row => row.value);
  const privateRegister = values.exposure ? await load(values.exposure) : [];
  if (!Array.isArray(privateRegister)) throw Error('invalid_exposure_register');
  const registered = [...publicRegister, ...privateRegister];
  assertExposure(registered);

  let bundle;
  if (command === 'off' || command === 'mock-off') {
    if (values.barcode && [values.country, values.category, values.brand, values.language, values.pages, values['page-size']].some(Boolean)) {
      throw Error('choose_lookup_or_search');
    }
    let off;
    if (command === 'mock-off') {
      const mock = await load(values.input);
      if (mock?.classification !== 'synthetic_demo' || !Array.isArray(mock.products)) throw Error('synthetic_fixture_required');
      const now = () => Date.parse(mock.retrieved_at);
      off = createOpenFoodFacts({ userAgent: 'TazaScanResearch/1.0 (https://example.invalid)', now, sleep: async () => {},
        fetcher: async url => {
          if (!values.barcode) return Response.json({ products: mock.products, count: mock.products.length });
          const product = mock.products.find(row => row.code === url.pathname.split('/').at(-1));
          return product ? Response.json({ status: 'success', product }) : Response.json({ status: 'failure' }, { status: 404 });
        } });
    } else {
      if (values.input) throw Error('unexpected_collection_input');
      off = createOpenFoodFacts({ userAgent: values['user-agent'] });
    }
    const result = values.barcode ? [await off.lookup(values.barcode)].filter(Boolean) : await off.search({
      country: values.country, category: values.category, brand: values.brand, originalLanguage: values.language,
      pages: values.pages === undefined ? 1 : Number(values.pages), pageSize: values['page-size'] === undefined ? 12 : Number(values['page-size']),
    });
    bundle = captureBundle(command === 'mock-off' ? 'synthetic_demo' : 'development_only', result);
  } else if (command === 'manual') {
    const manual = await load(values.input);
    if (manual?.authorization !== authorized || manual.partition !== 'development' ||
        !Array.isArray(manual.captures) || manual.captures.length > 100) throw Error('invalid_manual_capture_file');
    bundle = captureBundle(manual.classification, manual.captures.map(manualCapture));
  } else {
    bundle = await load(values.input);
    assertCaptureBundle(bundle);
  }
  if (command === 'prepare') {
    const { batch, summary } = prepareBatch(bundle, await load(values.plan), registered);
    if (batch.entries.length && !summary.inventory.totals.validationFailures && !Object.keys(summary.refused).length) {
      await write(output, batch);
    } else process.exitCode = 1;
    console.log(JSON.stringify(summary, null, 2));
  } else {
    if (command !== 'screen') await write(output, bundle);
    console.log(JSON.stringify(collectionSummary(bundle.captures, screenCaptures(bundle.captures, registered)), null, 2));
  }
}

try { await main(); } catch (error) {
  const code = error instanceof Error && /^[a-z]+(?:_[a-z]+)+$/u.test(error.message) ? error.message : 'collection_failed';
  console.error(code);
  process.exitCode = 1;
}
