import { expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { drawRewards } from '../../src/game/abilities.ts';
import { place, startRun } from '../../src/game/run.ts';
import { generateSet } from '../../src/game/solver.ts';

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
  page.once('dialog', dialog => dialog.accept());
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

test('earns a reward, then cancels and confirms an active ability on stage two', async ({ page }) => {
  test.setTimeout(25_000);
  const startSeed = Array.from({ length: 100 }, (_, index) => index + 1)
    .find(candidate => drawRewards({ SC01: 1 }, startRun(candidate).rewardSeed, 'CH01', 1, false, []).choices.includes('SV02'));
  expect(startSeed).toBeDefined();
  await page.evaluate(seed => {
    crypto.getRandomValues = array => { array[0] = seed; return array; };
  }, startSeed);
  await page.getByRole('button', { name: '最初から' }).click();
  let state = startRun(startSeed);
  let seed = startSeed;
  for (let setNumber = 0; state.phase === 'playing' && setNumber < 24; setNumber++) {
    const offer = generateSet(state.board, 3, 1, seed);
    expect(offer.status).toBe('proved');
    seed = offer.seed;
    for (const [slot, step] of offer.steps.entries()) {
      await page.locator('#slots button').nth(slot).click();
      await page.locator('#cells button').nth(step.move.y * 8 + step.move.x).click();
      state = place(state, slot, step.move.x, step.move.y);
      if (state.phase !== 'playing') break;
    }
  }
  await expect(page.locator('#rewards button')).toHaveCount(3);
  await expect(page.locator('#routes button')).toHaveCount(0);
  await page.getByRole('button', { name: /エマージェンシー Lv.1/ }).click();
  await page.getByRole('button', { name: '次へ · 通常' }).click();
  await expect(page.locator('#stage')).toContainText('ステージ 2/10');

  // A fresh tray can place its first piece at the origin on the empty board.
  await page.locator('#slots button').first().click();
  await page.locator('#cells button').first().click();
  const occupied = page.locator('#cells [data-cell="1"]');
  const before = await occupied.count();
  expect(before).toBeGreaterThan(0);
  const active = page.getByRole('button', { name: 'エマージェンシー · 残り1回' });
  await active.click();
  await occupied.first().click();
  await page.getByRole('button', { name: '取消' }).click();
  await expect(active).toBeEnabled();
  await expect(occupied).toHaveCount(before);
  await active.click();
  await occupied.first().click();
  const score = await page.locator('#score').textContent();
  await page.getByRole('button', { name: '能力を使う' }).click();
  await expect(occupied).toHaveCount(before - 1);
  await expect(page.locator('#score')).toHaveText(score);
  await expect(page.getByRole('button', { name: 'エマージェンシー · 残り0回' })).toBeDisabled();
});


test('starts a run as Sol and presents his innate and initial abilities', async ({ page }) => {
  await page.getByLabel('次のランのキャラ').selectOption('CH02');
  await expect(page.getByRole('heading', { name: 'ミントの能力' })).toBeVisible();
  await page.getByRole('button', { name: '最初から' }).click();
  await expect(page.getByRole('heading', { name: 'ソルの能力' })).toBeVisible();
  await expect(page.locator('#innate-ability')).toContainText('5コンボ到達ごとに固定150点');
  await expect(page.locator('#loadout')).toContainText('コンボマスター Lv.1');
  await expect(page.getByRole('heading', { name: 'ミントの能力' })).toHaveCount(0);
});


test('restores the board and score after reloading a saved run', async ({ page }) => {
  await page.locator('#slots button').first().click();
  await page.locator('#cells button').first().click();
  await page.waitForFunction(async () => new Promise(resolve => {
    const request = indexedDB.open('block-bloom', 1);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('save').objectStore('save').get('current');
      read.onsuccess = () => { db.close(); resolve(read.result?.run.score === 20); };
      read.onerror = () => { db.close(); resolve(false); };
    };
    request.onerror = () => resolve(false);
  }));
  await page.reload();
  await expect(page.locator('#score')).toHaveText('20 / 1,000');
  await expect(page.locator('#cells [data-cell="1"]')).toHaveCount(2);
});

test('a stale tab cannot overwrite a saved placement', async ({ page, context }) => {
  const stale = await context.newPage();
  try {
    await stale.addInitScript(() => {
      crypto.getRandomValues = array => { array[0] = 5; return array; };
    });
    await stale.goto(url);
    await expect(stale.locator('#slots button')).toHaveCount(3);
    await page.locator('#slots button').first().click();
    await page.locator('#cells button').first().click();
    await expect(page.locator('#score')).toHaveText('20 / 1,000');
    await page.waitForFunction(async () => new Promise(resolve => {
      const request = indexedDB.open('block-bloom', 1);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction('save').objectStore('save').get('current');
        read.onsuccess = () => { db.close(); resolve(read.result?.run.score === 20); };
        read.onerror = () => { db.close(); resolve(false); };
      };
      request.onerror = () => resolve(false);
    }), undefined, { polling: 100 });

    await stale.locator('#slots button').first().click();
    await stale.locator('#cells button').nth(8).click();
    await expect(stale.locator('#save-status')).toContainText('別タブで更新');
    await stale.reload();
    await expect(stale.locator('#cells [data-cell="1"]')).toHaveCount(2);
    await expect(stale.locator('#cells button').first()).toHaveAttribute('data-cell', '1');
    await expect(stale.locator('#cells button').nth(8)).toHaveAttribute('data-cell', '0');
  } finally {
    await stale.close();
  }
});
