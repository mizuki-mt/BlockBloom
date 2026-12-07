import { fileURLToPath } from 'node:url';

const port = process.argv[2] ?? '5173';
let server;
try {
  if (process.argv.length > 3 || !/^\d+$/.test(port) || Number(port) > 65535) {
    throw new Error('使い方: node Tools/serve.mjs [ポート番号 0〜65535]');
  }

  const { createServer } = await import('vite');
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'warn',
    server: { host: '127.0.0.1', port: Number(port), strictPort: true },
  });
  await server.listen();
  const { port: actualPort } = server.httpServer.address();
  console.log(`http://127.0.0.1:${actualPort}${server.config.base}`);
} catch (error) {
  await server?.close();
  if (error.code === 'ERR_MODULE_NOT_FOUND' && error.message.includes("'vite'")) {
    console.error('BlockBloomのリポジトリルートで npm ci を実行してから、もう一度起動してください。');
  } else if (error.code === 'EADDRINUSE' || /Port \d+ is already in use/.test(error.message)) {
    console.error(`ポート ${port} は使用中です。既存のサーバーを停止するか、末尾に別のポートを指定してください。`);
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
}
