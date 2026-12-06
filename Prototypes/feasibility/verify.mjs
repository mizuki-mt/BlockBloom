import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { constructWitness, occupancy, replay, sampleAndSearch, shapes, solve } from './solver.mjs';
import { loadSave, storageKey, storeSave, targetCell } from './browser-core.mjs';
import { verifyBrowser } from './verify-browser.mjs';

const single = shapes.find((shape) => shape.id === 'single-0');
const large = shapes.find((shape) => shape.id === 'square-0');
const profiles = [[30, 55, 15], [25, 55, 20], [20, 55, 25], [5, 55, 40]];
const obstacles = [[], [18, 21, 42, 45], [18, 21, 42, 45, 27, 36]];

function rng(seed) {
  let value = seed | 0;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return (value >>> 0) / 0x100000000;
  };
}

function fixture(seed, blocked, filled) {
  const next = rng(seed);
  let board = Array(64).fill(0);
  for (const index of blocked) board[index] = 2;
  const order = Array.from({ length: 64 }, (_, i) => i);
  for (let i = 63; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let size = blocked.length;
  for (const index of order) {
    if (size >= filled) break;
    const placed = replay(board, [single], [{ slot: 0, x: index % 8, y: Math.floor(index / 8) }]);
    if (placed && placed.clearedLines === 0) {
      board = placed.board;
      size++;
    }
  }
  return { board, size };
}

function verifyEdges() {
  assert.deepEqual(['small', 'medium', 'large'].map((group) => shapes.filter((shape) => shape.group === group).length), [3, 25, 5]);
  assert.equal(new Set(shapes.map((shape) => JSON.stringify(shape.cells))).size, 33);
  const board = Array(64).fill(0);
  for (let i = 0; i < 8; i++) {
    board[3 * 8 + i] = 1;
    board[8 * i + 3] = 1;
  }
  board[27] = 0;
  board[24] = 2;
  board[3] = 2;
  assert.deepEqual(replay(board, [single], [{ slot: 0, x: 3, y: 3 }]), {
    board: Array(64).fill(0), clearedLines: 2, clearedObstacles: 2,
  });
  const needsClear = Array(64).fill(0);
  for (let x = 0; x < 7; x++) needsClear[x] = 1;
  const unlock = replay(needsClear, [single, large], [{ slot: 0, x: 7, y: 0 }, { slot: 1, x: 0, y: 0 }]);
  assert.equal(unlock.clearedLines, 1);
  const proved = solve(occupancy(needsClear), [large, single], 480);
  assert.equal(proved.status, 'proved');
  assert.ok(replay(needsClear, [large, single], proved.moves));
  assert.equal(solve(0n, [single], 0).status, 'budget');
  assert.equal(solve((1n << 64n) - 1n, [large], 480).status, 'unsatisfiable');

  const pack = sampleAndSearch(0n, { small: 30, medium: 55, large: 15 }, rng(1729));
  assert.equal(pack.status, 'proved');
  assert.ok(replay(Array(64).fill(0), pack.pieces, pack.moves));
  for (const remaining of [1, 2]) {
    assert.equal(replay(Array(64).fill(0), pack.pieces, pack.moves, remaining), null);
    const used = pack.moves.slice(0, remaining);
    assert.ok(replay(Array(64).fill(0), used.map((move) => pack.pieces[move.slot]),
                     used.map((move, slot) => ({ ...move, slot })), remaining));
  }
  assert.equal(replay(Array(64).fill(0), [single], [{ slot: 0, x: 8, y: 0 }]), null);
  assert.equal(replay(Array(64).fill(1), [single], [{ slot: 0, x: 0, y: 0 }]), null);
}

function compareAlgorithms() {
  const prototypes = { sample: sampleAndSearch, witness: constructWitness };
  return Object.fromEntries(Object.entries(prototypes).map(([name, algorithm]) => {
    const counts = { small: 0, medium: 0, large: 0 };
    const byObstacle = [];
    const byDensity = new Map();
    const elapsed = [];
    let budgetHits = 0, proved = 0, attempts = 0, idealLarge = 0;
    for (let variant = 0; variant < obstacles.length; variant++) {
      let successes = 0;
      for (let i = 0; i < 64; i++) {
        const [small, medium, large] = profiles[i % 4];
        const targetDensity = [12, 32, 46, 55][Math.floor(i / 16)];
        const seed = 1729 + variant * 64 + i;
        const input = fixture(seed, obstacles[variant], targetDensity);
        const start = performance.now();
        const result = algorithm(occupancy(input.board), { small, medium, large }, rng(seed + 50000));
        elapsed.push(performance.now() - start);
        if (!byDensity.has(targetDensity)) byDensity.set(targetDensity, { samples: 0, proved: 0, minActual: 64, maxActual: 0 });
        const density = byDensity.get(targetDensity);
        density.samples++;
        density.minActual = Math.min(density.minActual, input.size);
        density.maxActual = Math.max(density.maxActual, input.size);
        budgetHits += result.budgets;
        attempts += result.attempt;
        if (result.status !== 'proved') {
          assert.equal(result.pieces, undefined, 'unproven set was exposed');
          continue;
        }
        assert.ok(replay(input.board, result.pieces, result.moves), `witness replay failed: ${name} ${seed}`);
        for (const piece of result.pieces) counts[piece.group]++;
        successes++;
        density.proved++;
        proved++;
        idealLarge += large;
      }
      byObstacle.push({ obstacles: obstacles[variant].length, proved: successes, samples: 64 });
    }
    elapsed.sort((a, b) => a - b);
    const percentile = (p) => Number(elapsed[Math.ceil(elapsed.length * p) - 1].toFixed(3));
    assert.ok(proved > 0);
    return [name, { proved, total: elapsed.length, budgetHits, attempts, p50Ms: percentile(0.5),
                    p95Ms: percentile(0.95), maxMs: percentile(1), counts, meanTargetLargePct: idealLarge / proved,
                    byObstacle, byDensity: Object.fromEntries(byDensity) }];
  }));
}

function verifySaveAndInputFunctions() {
  assert.equal(targetCell({ left: 10, top: 20, width: 320, height: 320 }, 329.99, 339.99), 63);
  assert.equal(targetCell({ left: 10, top: 20, width: 320, height: 320 }, 330, 340), null);
  assert.equal(targetCell({ left: 10, top: 20, width: 320, height: 320 }, 30, 60, 0.5, 1), 0);
  let saved = null;
  const storage = { getItem: () => saved, setItem: (key, raw) => { assert.equal(key, storageKey); saved = raw; } };
  assert.equal(loadSave(storage).status, 'missing');
  for (const mode of ['playing', 'reward', 'route', 'rescue']) {
    const state = { version: 1, mode, board: Array(64).fill(0), reward: ['SC01', 'BL01', 'OP01'], random: 0xffffffff };
    assert.equal(storeSave(storage, state), 'saved');
    assert.deepEqual(loadSave(storage), { status: 'restored', data: state });
  }
  saved = '{';
  assert.equal(loadSave(storage).status, 'corrupt');
  assert.equal(saved, '{');
  saved = '{"version":2}';
  assert.equal(loadSave(storage).status, 'unsupported-version');
  assert.equal(storeSave({ setItem: () => { throw new DOMException('test', 'QuotaExceededError'); } }, {}), 'quota');
}

verifyEdges();
verifySaveAndInputFunctions();
console.log(JSON.stringify({ node: process.version, fixtures: 'passed', algorithms: compareAlgorithms() }));
const browser = await verifyBrowser();
console.log(JSON.stringify({ browser }));
