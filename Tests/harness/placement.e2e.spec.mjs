import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

let server;
let url;

test.beforeAll(async () => {
  const outDir = process.env.BLOCK_BLOOM_TEST_BUILD;
  if (!outDir) throw new Error('Run npm run verify:harness to build the browser fixture first.');
  server = await preview({
    configFile: fileURLToPath(new URL('../../vite.config.ts', import.meta.url)),
    root: fileURLToPath(new URL('./site', import.meta.url)),
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  url = `http://127.0.0.1:${server.httpServer.address().port}/BlockBloom/`;
});

test.afterAll(async () => {
  if (server) await server.close();
});

test('bundled fixture starts under the release subpath and handles placement', async ({ page }) => {
  const response = await page.goto(url);
  expect(response?.status()).toBe(200);
  const place = page.getByRole('button', { name: '配置' });
  const score = page.getByRole('status');
  await expect(score).toHaveText('0');
  await place.click();
  const expectedPoints = process.env.BLOCK_BLOOM_EXPECT_FAILURE === 'browser' ? '11' : '10';
  await expect(score).toHaveText(expectedPoints, { timeout: 1_000 });
  await place.click();
  await expect(score).toHaveText('10');
});
