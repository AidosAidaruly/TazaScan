import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { InventoryInputError, readAuthorizedInventory } from '../scripts/inventory.mjs';
import { openWorkspace, schema } from './workspace.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/model.mjs', ['model.mjs', 'text/javascript']], ['/styles.css', ['styles.css', 'text/css']],
  ['/assessment-policy.mjs', ['../scripts/assessment-policy.mjs', 'text/javascript']],
]);
const headers = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const maxBody = 2 * 1024 * 1024;

function send(response, status, body, type = 'application/json') {
  response.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` });
  response.end(type === 'application/json' ? JSON.stringify(body) : body);
}

async function requestBody(request) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let text = '';
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBody) {
      request.resume();
      throw Object.assign(new Error('Request exceeds the 2 MiB limit.'), { status: 413 });
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}

export async function startServer({ path, mode, datasetVersion, port = 4313, inventoryInput, developmentImport,
  developmentAssistance, clearClosedProposalView }) {
  if (inventoryInput !== undefined && mode !== 'research') throw new InventoryInputError('The inventory view requires research mode.');
  // Validate the separate authorized bundle before opening the annotation workspace.
  const inventory = inventoryInput === undefined ? null : await readAuthorizedInventory(inventoryInput);
  const staticFiles = new Map(await Promise.all([...assets].map(async ([route, [file, type]]) =>
    [route, { type, data: await readFile(new URL(file, import.meta.url)) }])));
  const workspace = await openWorkspace({ path, mode, datasetVersion, developmentImport, developmentAssistance, clearClosedProposalView });
  let origin;
  const server = createServer({ requestTimeout: 15000 }, async (request, response) => {
    try {
      if (request.headers.host !== origin.slice('http://'.length) ||
          (request.headers.origin && request.headers.origin !== origin) ||
          ['cross-site', 'same-site'].includes(request.headers['sec-fetch-site'])) {
        return send(response, 403, { error: 'Use this server’s exact local origin.' });
      }
      if (!request.url?.startsWith('/') || request.url.startsWith('//')) return send(response, 400, { error: 'Invalid request path.' });
      const url = new URL(request.url, origin);
      if (request.method === 'GET') {
        if (url.pathname === '/api/workspace') return send(response, 200, {
          ...workspace.summary(),
          ...(inventory && !workspace.hasBlindReview() ? { inventory } : {}),
        });
        if (url.pathname === '/api/record') return send(response, 200, workspace.display(url.searchParams.get('id')));
        if (url.pathname === '/api/schema') return send(response, 200, schema);
        const asset = staticFiles.get(url.pathname);
        if (asset) return send(response, 200, asset.data, asset.type);
      }
      if (request.method === 'POST' && url.pathname === '/api/action') {
        if (request.headers.origin !== origin) return send(response, 403, { error: 'A same-origin request is required.' });
        if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
          return send(response, 415, { error: 'Expected application/json.' });
        }
        if (Number(request.headers['content-length']) > maxBody) return send(response, 413, { error: 'Request exceeds the 2 MiB limit.' });
        return send(response, 200, await workspace.action(await requestBody(request)));
      }
      return send(response, 404, { error: 'Route not found.' });
    } catch (error) {
      const status = error.status ?? (error instanceof SyntaxError || error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? 400 : 500);
      if (status === 500) console.error(error.message);
      const message = status === 500 ? 'Local operation failed. Saved data is retained. Check the server terminal.' : error.message;
      if (!response.headersSent) send(response, status, { error: message, issues: error.issues,
        code: status === 409 ? error.code : undefined });
    }
  });
  try {
    await new Promise((ready, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        origin = `http://127.0.0.1:${server.address().port}`;
        server.off('error', reject);
        ready();
      });
    });
  } catch (error) {
    await workspace.close();
    throw error;
  }
  return {
    origin, root: workspace.root,
    async close() {
      await new Promise((ready, reject) => {
        server.close(error => error ? reject(error) : ready());
        // An open browser connection must not keep this stopped workspace locked.
        server.closeAllConnections();
      });
      await workspace.close();
    },
  };
}

async function main() {
  const { values } = parseArgs({ options: {
    workspace: { type: 'string' }, demo: { type: 'boolean' }, 'dataset-version': { type: 'string' },
    port: { type: 'string', default: '4313' }, 'authorized-development-input': { type: 'string' },
    'development-import': { type: 'string' }, 'development-assistance': { type: 'string' },
    'confirm-all-proposal-tabs-closed': { type: 'boolean' },
  } });
  if (!/^\d{1,5}$/u.test(values.port) || Number(values.port) > 65535) throw new Error('Invalid port.');
  const mode = values.demo ? 'demo' : 'research';
  let local;
  try {
    local = await startServer({ mode, path: values.workspace, datasetVersion: values['dataset-version'], port: Number(values.port),
      inventoryInput: values['authorized-development-input'], developmentImport: values['development-import'],
      developmentAssistance: values['development-assistance'], clearClosedProposalView: values['confirm-all-proposal-tabs-closed'] });
  } catch (error) {
    if (values['authorized-development-input'] && !(error instanceof InventoryInputError)) {
      throw new Error('Could not open the authorized inventory or annotation workspace.');
    }
    throw error;
  }
  console.log(`TazaScan annotation tool (${mode})\n${local.origin}\nPrivate workspace: ${local.root}`);
  const stop = async () => {
    try {
      await local.close();
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
