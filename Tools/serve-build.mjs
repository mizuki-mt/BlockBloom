import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';

const base = '/BlockBloom/';
const root = new URL('../dist/', import.meta.url);
const types = {
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
};
const port = process.argv[2] ?? '5173';

async function main() {
  if (process.argv.length > 3 || !/^\d+$/.test(port) || Number(port) > 65535) {
    throw new Error('使い方: node Tools/serve-build.mjs [ポート番号 0〜65535]');
  }

  const routes = new Map();
  const html = await readFile(new URL('index.html', root));
  routes.set(base, { body: html, type: 'text/html; charset=utf-8' });
  const assets = new URL('assets/', root);
  for (const file of await readdir(assets, { withFileTypes: true })) {
    const extension = file.name.split('.').at(-1);
    if (!file.isFile() || !Object.hasOwn(types, extension)) continue;
    const body = await readFile(new URL(encodeURIComponent(file.name), assets));
    routes.set(`${base}assets/${encodeURIComponent(file.name)}`, { body, type: types[extension] });
  }

  const server = createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    }
    const path = request.url.split('?', 1)[0];
    if (path === '/' || path === base.slice(0, -1)) {
      return response.writeHead(302, { Location: base }).end();
    }
    const asset = routes.get(path);
    if (!asset) return response.writeHead(404).end();

    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': asset.body.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    return response.end(request.method === 'HEAD' ? undefined : asset.body);
  });

  server.once('error', error => {
    console.error(error.code === 'EADDRINUSE'
      ? `ポート ${port} は使用中です。末尾に別の番号を指定してください（例: 5174）。`
      : error.message);
    process.exitCode = 1;
  });
  server.listen(Number(port), '127.0.0.1', () => {
    console.log(`http://127.0.0.1:${server.address().port}${base}`);
  });
}

main().catch(error => {
  console.error(error.code === 'ENOENT'
    ? 'ビルド済みファイルが見つかりません。ZIPをすべて展開し、Tools と dist が並んでいることを確認してください。'
    : error.message);
  process.exitCode = 1;
});
