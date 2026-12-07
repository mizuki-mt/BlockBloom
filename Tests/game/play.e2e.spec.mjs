import { expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';

let server;
let url;
let outDir;

test.beforeAll(async () => {
  outDir = await mkdtemp(join(tmpdir(), 'blockbloom-product-'));
  await build({ build: { outDir, emptyOutDir: true }, logLevel: 'warn' });
  server = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  url = `http://127.0.0.1:${server.httpServer.address().port}/BlockBloom/`;
});

test.afterAll(async () => {
  if (server) await server.close();
  if (outDir) await rm(outDir, { recursive: true, force: true });
});

test('places a piece, rejects overlap and starts a fresh run', async ({ page }) => {
  await page.addInitScript(() => {
    crypto.getRandomValues = array => { array[0] = 5; return array; };
  });
  expect((await page.goto(url))?.status()).toBe(200);
  await expect(page.locator('#cells button')).toHaveCount(64);
  const first = page.getByRole('button', { name: 'ピース 1、2マス' });
  await first.click();
  await page.getByRole('button', { name: '1行1列、空き' }).click();
  await expect(page.locator('#score')).toHaveText('20 / 1,000');
  await expect(page.locator('#cells [data-cell="1"]')).toHaveCount(2);
  await page.getByRole('button', { name: 'ピース 2、4マス' }).click();
  await page.getByRole('button', { name: '1行1列、配置済み' }).click();
  await expect(page.getByRole('status')).toHaveText('ここには配置できません。');
  await expect(page.locator('#score')).toHaveText('20 / 1,000');
  await page.getByRole('button', { name: '最初から' }).click();
  await expect(page.locator('#score')).toHaveText('0 / 1,000');
  await expect(page.locator('#cells [data-cell="1"]')).toHaveCount(0);
});
