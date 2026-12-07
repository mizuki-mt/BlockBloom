import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './Tests',
  testMatch: '**/*.e2e.spec.mjs',
  outputDir: process.env.BLOCK_BLOOM_TEST_OUTPUT ?? 'test-results',
  timeout: 15_000,
  globalTimeout: 60_000,
  workers: 2,
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'desktop-webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'android-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'ios-webkit', use: { ...devices['iPhone 13'] } },
  ],
});
