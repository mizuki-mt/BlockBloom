import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const base = '/Prototypes/playtest/';
const html = 'text/html; charset=utf-8';
const javascript = 'text/javascript; charset=utf-8';
const index = ['index.html', html];
const routes = new Map([
  [base, index],
  [base + 'index.html', index],
  [base + 'playtest.css', ['playtest.css', 'text/css; charset=utf-8']],
  [base + 'playtest.mjs', ['playtest.mjs', javascript]],
  [base + 'game.mjs', ['game.mjs', javascript]],
  [base + 'save.mjs', ['save.mjs', javascript]],
  ['/Prototypes/feasibility/solver.mjs', ['../feasibility/solver.mjs', javascript]],
]);

async function main() {
  const port = process.argv[2] ?? '4176';
  if (!/^\d+$/.test(port) || Number(port) > 65535) {
    throw new Error('ポート番号には0〜65535の整数を指定してください。');
  }

  const files = new Map();
  for (const [route, [path, type]] of routes) {
    files.set(route, { type, bytes: await readFile(new URL(path, import.meta.url)) });
  }

  const server = createServer((request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    }
    const path = request.url.split('?', 1)[0];
    if (path === '/' || path === base.slice(0, -1)) {
      return response.writeHead(302, { Location: base }).end();
    }
    const asset = files.get(path);
    if (!asset) return response.writeHead(404).end();

    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': asset.bytes.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    return response.end(request.method === 'HEAD' ? undefined : asset.bytes);
  });
  server.once('error', error => {
    const message = error.code === 'EADDRINUSE'
      ? `ポート ${port} は使用中です。既存のサーバーを停止するか、末尾に別の番号を指定してください（例: 4177）。`
      : error.message;
    console.error(message);
    process.exitCode = 1;
  });
  server.listen(Number(port), '127.0.0.1', () => {
    console.log(`http://127.0.0.1:${server.address().port}${base}`);
  });
}

main().catch(error => {
  console.error(`試作を起動できませんでした。 ${error.message}`);
  process.exitCode = 1;
});
