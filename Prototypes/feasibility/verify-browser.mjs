import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const prefix = '/BlockBloom/';
const assets = new Map([
  ['', ['index.html', 'text/html; charset=utf-8']],
  ['prototype.css', ['prototype.css', 'text/css; charset=utf-8']],
  ['browser.mjs', ['browser.mjs', 'text/javascript; charset=utf-8']],
  ['browser-core.mjs', ['browser-core.mjs', 'text/javascript; charset=utf-8']],
]);

async function serve(port = 0) {
  const files = new Map();
  for (const [path, [name, type]] of assets) {
    files.set(prefix + path, { bytes: await readFile(new URL(name, import.meta.url)), type });
  }
  const server = createServer((request, response) => {
    if (request.method !== 'GET') return response.writeHead(405).end();
    const asset = files.get(new URL(request.url, 'http://localhost').pathname);
    if (!asset) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-store' }).end(asset.bytes);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

export async function verifyBrowser() {
  const { server, origin } = await serve();
  try {
    const html = await fetch(origin + prefix);
    assert.equal(html.status, 200);
    const page = await html.text();
    for (const relative of [...page.matchAll(/(?:href|src)="([^"]+)"/g)].map((entry) => entry[1])) {
      const url = new URL(relative, origin + prefix);
      assert.ok(url.pathname.startsWith(prefix));
      const asset = await fetch(url);
      assert.equal(asset.status, 200);
      await asset.text();
    }
    const js = await fetch(origin + prefix + 'browser.mjs');
    const source = await js.text();
    for (const [, relative] of source.matchAll(/from '\s*(\.[^']+)'/g)) {
      const url = new URL(relative, origin + prefix + 'browser.mjs');
      assert.ok(url.pathname.startsWith(prefix));
      const dependency = await fetch(url);
      assert.equal(dependency.status, 200);
      assert.match(dependency.headers.get('content-type'), /javascript/);
      await dependency.text();
    }
    for (const rootPath of ['/browser.mjs', '/prototype.css', '/unknown']) {
      const response = await fetch(origin + rootPath);
      assert.equal(response.status, 404);
    }
    return { staticHttp: 'passed', route: prefix, browserInteraction: 'verify separately on a launched browser' };
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 4175);
  const { origin } = await serve(port);
  console.log(origin + prefix);
}
