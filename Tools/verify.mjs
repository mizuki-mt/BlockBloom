import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const timeout = 45_000;

function run({ name, command = process.execPath, args, env, expected, marker, timeoutMs = timeout }) {
  if (args[0]?.startsWith('node_modules/') && !existsSync(join(root, args[0]))) {
    console.log(JSON.stringify({ name, expected, actual: 'unavailable', reason: 'Run npm ci' }));
    return expected === 'unavailable';
  }
  const { status, error, signal, stdout, stderr } = spawnSync(command, args, {
    cwd: root,
    env,
    timeout: timeoutMs,
    encoding: 'utf8',
    maxBuffer: 512 * 1024,
    windowsHide: true,
  });
  const output = (stdout ?? '') + (stderr ?? '');
  const result = error?.code === 'ETIMEDOUT' ? 'timeout' :
    error?.code === 'ENOENT' ? 'unavailable' :
    error || signal ? 'error' :
    name.startsWith('Playwright') && /Executable doesn't exist|Host system is missing dependencies|error while loading shared libraries/.test(output) ? 'unavailable' :
    status === 0 ? 'passed' : 'failed';
  const outcome = result === 'unavailable' || result === 'timeout' || result === 'error' ? result : status;
  console.log(JSON.stringify({ name, expected, actual: outcome, result, status, error: error?.code, signal }));
  if (output.trim()) console.log(output.trim());
  return outcome === expected && (!marker || marker.test(output));
}

function harness() {
  const scratch = mkdtempSync(join(tmpdir(), 'blockbloom-s06-'));
  try {
    const build = join(scratch, 'dist');
    const env = { ...process.env, BLOCK_BLOOM_TEST_BUILD: build, BLOCK_BLOOM_TEST_OUTPUT: join(scratch, 'results') };
    delete env.BLOCK_BLOOM_EXPECT_FAILURE;
    const tsc = 'node_modules/typescript/bin/tsc';
    const vite = 'node_modules/vite/bin/vite.js';
    const vitest = 'node_modules/vitest/vitest.mjs';
    const playwright = 'node_modules/@playwright/test/cli.js';
    const adf = ['-B', '.adf/framework/Tools/adf.py'];
    const unitFixture = [vitest, 'run', 'Tests/harness/placement.unit.test.ts'];
    const browserFixture = [playwright, 'test', 'Tests/harness/placement.e2e.spec.mjs'];
    const cases = [
      { name: 'TypeScript accepts valid fixture', args: [tsc, '--noEmit'], expected: 0 },
      { name: 'TypeScript rejects invalid value', args: [tsc, '--noEmit', '--strict', '--target', 'ES2022', '--module', 'ESNext', '--moduleResolution', 'Bundler', 'Tests/harness/rejected.ts'], expected: 2, marker: /TS2322/ },
      { name: 'Vitest accepts placement fixture', args: unitFixture, expected: 0, marker: /2 passed/ },
      { name: 'Vitest reports an intentional assertion failure', args: unitFixture, env: { ...env, BLOCK_BLOOM_EXPECT_FAILURE: 'unit' }, expected: 1, marker: /1 failed/ },
      { name: 'Vite builds valid fixture', args: [vite, 'build', 'Tests/harness/site', '--config', 'vite.config.ts', '--outDir', build, '--emptyOutDir'], expected: 0, marker: /built in/ },
      { name: 'Vite rejects missing module', args: [vite, 'build', 'Tests/harness/broken-site', '--config', 'vite.config.ts', '--outDir', join(scratch, 'broken')], expected: 1, marker: /missing-entry\.ts/ },
      { name: 'Playwright verifies built fixture', args: browserFixture, expected: 0, marker: /5 passed/, timeoutMs: 75_000 },
      { name: 'Playwright reports an intentional assertion failure', args: [...browserFixture, '--project=desktop-chromium'], env: { ...env, BLOCK_BLOOM_EXPECT_FAILURE: 'browser' }, expected: 1, marker: /1 failed/ },
      { name: 'Playwright reports an unavailable browser', args: [...browserFixture, '--project=desktop-chromium'], env: { ...env, PLAYWRIGHT_BROWSERS_PATH: join(scratch, 'uninstalled-browsers') }, expected: 'unavailable', marker: /Executable doesn't exist/ },
      { name: 'ADF accepts the repository records', command: 'python', args: [...adf, 'validate'], expected: 0, marker: /"valid": true/ },
      { name: 'ADF rejects an invalid stage', command: 'python', args: [...adf, 'gate', '--stage', 'invalid-harness-stage'], expected: 2, marker: /unknown stage/ },
      { name: 'Runner reports an unavailable executable', command: join(scratch, 'missing-executable'), args: [], expected: 'unavailable' },
      { name: 'Runner reports timeout', args: ['-e', 'setInterval(() => {}, 1000)'], expected: 'timeout', timeoutMs: 500 },
    ];
    for (const testCase of cases) {
      if (!run({ env, ...testCase })) return 1;
    }
    console.log(JSON.stringify({ mode: 'harness', checks: cases.length, result: 'passed' }));
    return 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function product() {
  const scratch = mkdtempSync(join(tmpdir(), 'blockbloom-product-check-'));
  try {
    const env = { ...process.env, BLOCK_BLOOM_TEST_OUTPUT: join(scratch, 'results') };
    delete env.BLOCK_BLOOM_EXPECT_FAILURE;
    const cases = [
      { name: 'TypeScript checks product', args: ['node_modules/typescript/bin/tsc', '--noEmit'], expected: 0 },
      { name: 'Vitest runs product tests', args: ['node_modules/vitest/vitest.mjs', 'run', 'Tests/game'], expected: 0, marker: /Tests\s+\d+ passed/ },
      { name: 'Vite builds product', args: ['node_modules/vite/bin/vite.js', 'build', '--outDir', join(scratch, 'dist'), '--emptyOutDir'], expected: 0 },
      { name: 'Playwright verifies product', args: ['node_modules/@playwright/test/cli.js', 'test', 'Tests/game'], expected: 0, marker: /\d+ passed/, timeoutMs: 75_000 },
    ];
    if (!cases.every(check => run({ env, ...check }))) return 1;
    console.log(JSON.stringify({ mode: 'product', checks: cases.length, result: 'passed' }));
    return 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

// Feature acceptance is the automated portion of S07-C1.  Keep it explicit
// so the ADF command remains reproducible while sharing the product checks.
function feature() {
  return product();
}

// Integration/release are intentionally conservative until their manual
// device and material gates are recorded; their automated subset is the
// same product regression suite.
function integration() {
  return product();
}

function release() {
  return product();
}

const mode = process.argv[2];
if (process.argv.length !== 3 || !['harness', 'product', 'feature', 'integration', 'release'].includes(mode)) {
  console.error('Usage: node Tools/verify.mjs harness|product|feature|integration|release');
  process.exitCode = 2;
} else {
  process.exitCode = ({ harness, product, feature, integration, release }[mode])();
}
