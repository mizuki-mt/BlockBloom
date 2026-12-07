import { describe, expect, test } from 'vitest';
import { shapes } from '../../src/content/shapes';
import { stages } from '../../src/content/stages';
import { placeOnBoard, type Cell } from '../../src/game/board';
import { advance, nextRules, place, selectReward, startRun, type Run } from '../../src/game/run';
import { generateSet, replayWitness } from '../../src/game/solver';

const single = shapes[0];
const empty = () => Array<Cell>(64).fill(0);
const cross = () => Array.from({ length: 64 }, (_, index): Cell =>
  index > 0 && (index < 8 || index % 8 === 0) ? 1 : 0);
const base = (): Run => ({ ...startRun(5), pieces: [single, single, single] });

describe('board and run', () => {
  test('contains 14 families and 33 unique orientations', () => {
    expect(shapes).toHaveLength(33);
    expect(new Set(shapes.map(shape => shape.family)).size).toBe(14);
    for (const [group, count] of [['small', 3], ['medium', 25], ['large', 5]] as const) {
      expect(shapes.filter(shape => shape.group === group)).toHaveLength(count);
    }
  });

  test('clears the completed row and column together, including an obstacle', () => {
    const board = cross();
    board[4] = 2;
    expect(placeOnBoard(board, single, 4, 0)).toBeNull();
    expect(placeOnBoard(board, single, -1, 0)).toBeNull();
    const result = placeOnBoard(board, single, 0, 0)!;
    expect(result.lines).toBe(2);
    expect(result.cleared.size).toBe(15);
    expect(result.board).toEqual(empty());
    expect(board[4]).toBe(2);
    const update = place({ ...base(), board, combo: 4 }, 0, 0, 0);
    expect(update.score).toBe(640);
    expect(update.combo).toBe(5);
  });

  test('keeps a combo for two misses and resets it on the third', () => {
    const original = { ...base(), combo: 5, board: empty() };
    expect(place(original, 0, 8, 0)).toBe(original);
    const first = place(original, 0, 0, 0);
    expect(place(first, 0, 1, 0)).toBe(first);
    const second = place(first, 1, 1, 0);
    expect([first.combo, second.combo]).toEqual([5, 5]);
    expect(place(second, 2, 2, 0).combo).toBe(0);
  });

  test('prioritizes clear on the final hand and applies combo-stage scoring', () => {
    const lastHand = { ...base(), goal: 460, board: cross(), rule: 'limited', handsLeft: 1 } as const;
    expect(place(lastHand, 0, 0, 0).phase).toBe('reward');
    expect(place({ ...lastHand, goal: 461 }, 0, 0, 0).phase).toBe('lost');
    const combo = place({ ...base(), board: cross(), combo: 1, rule: 'combo' }, 0, 0, 0);
    expect(combo.score).toBe(415);
  });

  test('distinguishes a blocked tray from one with a remaining legal move', () => {
    const big = shapes.find(shape => shape.id === 'square-0')!;
    const board = Array.from({ length: 64 }, (_, index): Cell => (index % 2 + Math.floor(index / 8) % 2) % 2 ? 1 : 0);
    const state = { ...base(), board, pieces: [single, big, null] };
    expect(place(state, 0, 0, 0).phase).toBe('lost');
    expect(place({ ...state, pieces: [single, big, single] }, 0, 0, 0).phase).toBe('playing');
  });

  test('advances all ten stages, offering routes and resetting stage state', () => {
    let run = startRun(5);
    let total = 0;
    for (const [index, stage] of stages.entries()) {
      if (index > 0) {
        const rule = stage.rules.at(-1)!;
        expect(nextRules(run)).toEqual(stage.rules);
        run = advance(run, rule);
        expect(run.phase).toBe('playing');
        expect(run.goal).toBe(stage.goal);
        expect(run.score).toBe(0);
        expect(run.combo).toBe(0);
        expect(run.board.filter(cell => cell === 2)).toHaveLength(index === 2 ? 4 : index === 4 ? 6 : 0);
      }
      run = place({ ...run, score: run.goal - 10, pieces: [single] }, 0, 0, 0);
      expect(run.phase).toBe(index === 9 ? 'won' : 'reward');
      total += run.score;
      if (run.phase === 'reward') run = selectReward(run, run.rewards[0]);
    }
    expect(run.banked + run.score).toBe(total);
  });

  test('uses up to the remaining hand count for a new set', () => {
    const before = { ...base(), pieces: [single, null, null], handsLeft: 2 };
    const after = place(before, 0, 0, 0);
    expect(after.handsLeft).toBe(1);
    expect(after.pieces.filter(Boolean)).toHaveLength(1);
  });

  test('independently replays deterministic offers on varied boards', () => {
    for (let seed = 0; seed < 160; seed++) {
      const board = Array.from({ length: 64 }, (_, index): Cell => {
        const occupied = ((index * 131 + seed * 47) % 101) < seed % 92;
        return occupied ? (index % 7 === 0 ? 2 : 1) : 0;
      });
      const count = seed % 3 + 1;
      const answer = generateSet(board, count, seed % 10 + 1, seed);
      expect(answer).toEqual(generateSet(board, count, seed % 10 + 1, seed));
      expect(answer.status).toBe('proved');
      if (answer.status === 'proved') {
        expect(answer.steps).toHaveLength(count);
        expect(replayWitness(board, answer.steps)).not.toBeNull();
      }
    }
    expect(generateSet(Array<Cell>(64).fill(1), 3, 1, 7).status).toBe('no-space');
  });
});
