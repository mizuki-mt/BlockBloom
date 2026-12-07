import { expect, test } from 'vitest';
import { abilityIds, rarityOf, type Levels } from '../../src/content/abilities';
import { shapes } from '../../src/content/shapes';
import { chainBlast, drawRewards, emergencyCells, rotateShape } from '../../src/game/abilities';
import type { Cell } from '../../src/game/board';
import { activeUses, advance, declineRescue, place, previewActive, selectReward, startRun, useActive } from '../../src/game/run';
import { generateSet, replayWitness } from '../../src/game/solver';

const empty = () => Array<Cell>(64).fill(0);
const single = shapes[0];
const square = shapes.find(shape => shape.id === 'square-0')!;
const domino = shapes.find(shape => shape.id === 'pair-0')!;

test('rewards are deterministic and distinct, and capped abilities are excluded', () => {
  const levels = { SC01: 1, CB01: 3, DS01: 3, BL01: 2, OP01: 3, SV02: 0 };
  const drawn = drawRewards(levels, 19);
  expect(drawn).toEqual(drawRewards(levels, 19));
  expect(new Set(drawn.choices).size).toBe(3);
  expect(drawn.choices.every(id => levels[id as keyof typeof levels] !== 3)).toBe(true);
  expect(['SC01', 'BL01']).toContain(drawn.choices[0]);
  const capped = Object.fromEntries(abilityIds.map(id => [id, 3]));
  expect(drawRewards(capped, 1).choices).toEqual([]);
  expect(drawRewards({ ...capped, SV02: 2 }, 1).choices).toEqual(['SV02']);
});

test('applies one reward before advancing and refreshes active uses only at stage start', () => {
  const initial = startRun(5);
  expect(initial.levels).toEqual({ SC01: 1 });
  const reward = place({ ...initial, score: 990, pieces: [single] }, 0, 0, 0);
  expect(reward.phase).toBe('reward');
  expect(advance(reward, 'normal')).toBe(reward);
  expect(reward.rewards[0]).toBe('SC01');
  const selected = selectReward(reward, 'SC01');
  expect(selected.levels.SC01).toBe(2);
  expect(selectReward(selected, 'SC01')).toBe(selected);
  const chosen = { ...selected, levels: { ...selected.levels, OP01: 3, SV02: 2 } };
  expect(activeUses(chosen, 'OP01')).toBe(0);
  const next = advance(chosen, 'normal');
  expect(activeUses(next, 'OP01')).toBe(4);
  expect(activeUses(next, 'SV02')).toBe(2);
});

test('applies Mint, line, combo and small-piece bonuses at their level boundaries', () => {
  const board = Array.from({ length: 64 }, (_, index): Cell =>
    index > 0 && (index < 8 || index % 8 === 0) ? 1 : 0);
  const initial = { ...startRun(3), board, pieces: [single, single, single] };
  for (const [level, expected] of [[1, 460], [2, 520], [3, 694]]) {
    expect(place({ ...initial, levels: { SC01: level } }, 0, 0, 0).score).toBe(expected);
  }
  for (const [level, expected] of [[1, 514], [2, 521], [3, 528]]) {
    expect(place({ ...initial, combo: 1, levels: { SC01: 1, CB01: level } }, 0, 0, 0).score).toBe(expected);
  }
  const noLine = { ...initial, board: empty(), combo: 3, misses: 2, levels: { BL01: 3, CB01: 3 } };
  const third = place(noLine, 0, 0, 0);
  expect(third.score).toBe(15);
  expect(third.combo).toBe(3);
  expect(place(third, 1, 1, 0).combo).toBe(0);
});

test('chain blast removes densest normal cells in row order and keeps obstacles', () => {
  const board = empty();
  board[1] = 2;
  board[2] = board[10] = board[18] = board[63] = 1;
  expect(chainBlast(board, 1, 2).removed).toEqual([]);
  expect(chainBlast(board, 1, 3).removed).toEqual([10]);
  const result = chainBlast(board, 2, 3);
  expect(result.removed).toEqual([10, 2, 18]);
  expect(result.board[1]).toBe(2);
  expect(board[10]).toBe(1);
});

test('replays ability-modified boards across all chain blast levels', () => {
  for (const chainLevel of [1, 2, 3]) {
    for (let seed = 0; seed < 80; seed++) {
      const board = Array.from({ length: 64 }, (_, index): Cell =>
        (index * 67 + seed * 43) % 101 < seed ? (index % 5 ? 1 : 2) : 0);
      const set = generateSet(board, 3, 5, seed, { chainLevel, smallWeight: 45 });
      expect(set.status).toBe('proved');
      if (set.status === 'proved') expect(replayWitness(board, set.steps, chainLevel)).not.toBeNull();
    }
  }
});

test('rotation and emergency only consume on effective confirms and preserve score and hands', () => {
  const board = empty();
  board[1] = board[8] = 1;
  board[9] = 2;
  const levels: Levels = { OP01: 3, SV02: 3 };
  const start = { ...startRun(7), board, levels, pieces: [domino, square, single],
    active: { OP01: 3, SV02: 3, freeRotate: true }, handsLeft: 7 };
  expect(useActive(start, 'OP01', 1)).toBe(start);
  expect(useActive(start, 'SV02', 9)).toBe(start);
  expect(useActive(start, 'SV02', 0)).toBe(start);
  expect(emergencyCells(board, 1, 3)).toEqual([1]);

  const rotated = useActive(start, 'OP01', 0);
  expect(rotated.pieces[0]).toBe(rotateShape(domino));
  expect(rotated.active.OP01).toBe(3);
  expect(rotated.active.freeRotate).toBe(false);
  const rotatedAgain = useActive(rotated, 'OP01', 0);
  expect(rotatedAgain.active.OP01).toBe(2);
  const cleared = useActive(rotatedAgain, 'SV02', 8);
  expect(cleared.board[8]).toBe(0);
  expect(cleared.board[9]).toBe(2);
  expect(cleared.active.SV02).toBe(2);
  expect([cleared.score, cleared.handsLeft, cleared.combo]).toEqual([0, 7, 0]);
});

test('offers only effective recovery targets before ending a blocked run', () => {
  const board = Array<Cell>(64).fill(2);
  // One horizontal domino must be rotated to fit the only open vertical pair.
  board[0] = board[8] = 0;
  board[1] = 1;
  const state = { ...startRun(5), phase: 'rescue', board, pieces: [domino, null, null],
    active: { OP01: 1, SV02: 1, freeRotate: false }, levels: { OP01: 1, SV02: 1 } } as const;
  expect(previewActive(state, 'SV02', 9)).toBeNull();
  expect(useActive(state, 'OP01', 0).phase).toBe('playing');
  expect(useActive(state, 'SV02', 1).phase).toBe('playing');
  expect(declineRescue(state).phase).toBe('lost');
});


test('Sol starts with combo mastery and stacks independent fixed threshold bonuses', () => {
  const sol = startRun(5, 'CH02');
  expect(sol.levels).toEqual({ CB01: 1 });
  const board = Array.from({ length: 64 }, (_, index): Cell =>
    index > 0 && (index < 8 || index % 8 === 0) ? 1 : 0);
  const result = place({ ...sol, board, combo: 4, levels: { ...sol.levels, CB03: 1 }, pieces: [single] }, 0, 0, 0);
  expect(result.combo).toBe(5);
  expect(result.last?.linePoints).toBe(444);
  expect(result.last?.fixedPoints).toBe(300);
  expect(result.score).toBe(754);
});

test('adds within multiplier groups and consumes an operation bonus only on a clear', () => {
  const mint = startRun(5);
  const cross = Array.from({ length: 64 }, (_, index): Cell =>
    index > 0 && (index < 8 || index % 8 === 0) ? 1 : 0);
  const multi = place({ ...mint, board: cross, levels: { SC01: 3, SC03: 3 }, pieces: [single] }, 0, 0, 0);
  expect(multi.score).toBe(1093);

  const row = Array.from({ length: 64 }, (_, index): Cell => index > 0 && index < 8 ? 1 : 0);
  row[33] = 1;
  const before = { ...mint, board: row, levels: { SC01: 1, SC04: 3, OP02: 3, SV02: 1 },
    active: { OP01: 0, SV02: 1, freeRotate: false }, pieces: [single, single, single] };
  const armed = useActive(before, 'SV02', 33);
  expect(armed.operationPending).toBe(true);
  const afterMiss = place(armed, 1, 1, 4);
  expect(afterMiss.operationPending).toBe(true);
  const clear = place(afterMiss, 0, 0, 0);
  expect(clear.last?.linePoints).toBe(630);
  expect(clear.last?.fixedPoints).toBe(150);
  expect(clear.operationPending).toBe(false);
});

test('awards the extra perfect-clear points once and uses actual post-clear occupancy', () => {
  const row = Array.from({ length: 64 }, (_, index): Cell => index > 0 && index < 8 ? 1 : 0);
  const before = { ...startRun(5), board: row, goal: 9999, levels: { SC05: 3 }, pieces: [single, single, single] };
  const first = place(before, 0, 0, 0);
  expect(first.last?.fixedPoints).toBe(1500);
  expect(first.perfectUsed).toBe(true);
  const again = place({ ...first, board: row }, 1, 0, 0);
  expect(again.last?.fixedPoints).toBe(1200);
  const blocked = row.slice();
  blocked[16] = 2;
  expect(place({ ...before, board: blocked }, 0, 0, 0).last?.fixedPoints).toBe(0);
});

test('favored rewards retain the upgrade slot and include a legal new rare or epic', () => {
  for (let seed = 0; seed < 100; seed++) {
    const { choices } = drawRewards({ SC01: 1 }, seed * 1_000_003, 'CH01', 5, true);
    expect(choices[0]).toBe('SC01');
    expect(choices.slice(1).some(id => rarityOf(id) !== 'C')).toBe(true);
    expect(new Set(choices).size).toBe(3);
  }
});

test('tries recovery before last stand, preserves used slots and consumes only the successful rescue', () => {
  const board = Array.from({ length: 64 }, (_, index): Cell => (index + Math.floor(index / 8)) % 2 ? 1 : 0);
  const base = { ...startRun(4), phase: 'rescue', board, pieces: [null, square, null],
    levels: { SV03: 3, SV05: 1 }, automatic: { redraw: 3, stand: true } } as const;
  const redrawn = declineRescue(base);
  expect(redrawn.phase).toBe('playing');
  expect(redrawn.lastRescue).toBe('redraw');
  expect(redrawn.pieces).toEqual([null, single, null]);
  expect(redrawn.automatic).toEqual({ redraw: 2, stand: true });
  expect(redrawn.recoveryPending).toBe(true);

  const full = Array<Cell>(64).fill(2);
  full[0] = full[1] = 1;
  const stand = declineRescue({ ...base, board: full, pieces: [null, domino, null] });
  expect(stand.phase).toBe('playing');
  expect(stand.lastRescue).toBe('stand');
  expect(stand.automatic).toEqual({ redraw: 3, stand: false });
  expect(stand.board[0]).toBe(0);
  expect(stand.board[2]).toBe(2);
});
