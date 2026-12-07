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

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    crypto.getRandomValues = array => { array[0] = 5; return array; };
  });
  expect((await page.goto(url))?.status()).toBe(200);
  await expect(page.locator('#cells button')).toHaveCount(64);
});

test('places a piece, rejects overlap and starts a fresh run', async ({ page }) => {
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

test('shows a placement preview only while the mouse is over the board', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'Mouse hover and keyboard focus regression');
  const slot = page.getByRole('button', { name: 'ピース 1、2マス' });
  const cell = page.getByRole('button', { name: '1行1列、空き' });
  const firstCellColor = () => page.locator('canvas').evaluate(canvas =>
    Array.from(canvas.getContext('2d').getImageData(canvas.width / 16, canvas.height / 16, 1, 1).data));
  const empty = [33, 61, 54, 255];
  const preview = [119, 191, 165, 255];

  await slot.click();
  await expect(slot).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(firstCellColor).toEqual(empty);

  await cell.hover();
  await expect.poll(firstCellColor).toEqual(preview);
  await slot.hover();
  await expect.poll(firstCellColor).toEqual(empty);
  await expect(slot).toHaveAttribute('aria-pressed', 'true');

  await slot.focus();
  await slot.press('Enter');
  await expect(cell).toBeFocused();
  await expect.poll(firstCellColor).toEqual(preview);
  await cell.press('Enter');
  await expect(page.locator('#score')).toHaveText('20 / 1,000');
});
