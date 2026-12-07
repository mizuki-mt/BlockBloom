import { obstaclesFor, stages, type Rule } from '../content/stages';
import type { Shape } from '../content/shapes';
import { occupancy, placeOnBoard, type Board, type Cell } from './board';
import { generateSet } from './solver';

type Phase = 'playing' | 'stage-clear' | 'won' | 'lost' | 'unproved';

export interface Run {
  readonly stage: number;
  readonly rule: Rule;
  readonly goal: number;
  readonly board: Board;
  readonly pieces: readonly (Shape | null)[];
  readonly seed: number;
  readonly score: number;
  readonly banked: number;
  readonly combo: number;
  readonly misses: number;
  readonly handsLeft: number | null;
  readonly phase: Phase;
  readonly last: { readonly placedPoints: number; readonly linePoints: number; readonly lines: number } | null;
}

function refill(state: Run): Run {
  const count = Math.min(3, state.handsLeft ?? 3);
  const result = generateSet(state.board, count, state.stage, state.seed);
  if (result.status !== 'proved') {
    return { ...state, seed: result.seed, phase: result.status === 'no-space' ? 'lost' : 'unproved' };
  }
  const pieces = result.steps.map(step => step.shape);
  return { ...state, seed: result.seed, pieces: Array.from({ length: 3 }, (_, slot) => pieces[slot] ?? null) };
}

function openStage(stage: number, rule: Rule, seed: number, banked: number): Run {
  const board = Array<Cell>(64).fill(0);
  for (const [x, y] of obstaclesFor(stage, rule)) board[y * 8 + x] = 2;
  return refill({
    stage, rule, goal: stages[stage - 1].goal, board, pieces: [], seed, score: 0, banked,
    combo: 0, misses: 0, handsLeft: rule === 'limited' ? 45 : null, phase: 'playing', last: null,
  });
}

export function startRun(seed: number) {
  return openStage(1, 'normal', seed, 0);
}

export function nextRules(state: Run): readonly Rule[] {
  return state.phase === 'stage-clear' ? stages[state.stage].rules : [];
}

export function advance(state: Run, rule: Rule): Run {
  return nextRules(state).includes(rule)
    ? openStage(state.stage + 1, rule, state.seed, state.banked + state.score)
    : state;
}

export function place(state: Run, slot: number, x: number, y: number): Run {
  const shape = state.pieces[slot];
  if (state.phase !== 'playing' || !shape) return state;
  const result = placeOnBoard(state.board, shape, x, y);
  if (!result) return state;

  const { board, lines } = result;
  const misses = !lines && state.combo > 0 ? state.misses + 1 : 0;
  const combo = lines ? state.combo + 1 : misses >= 3 ? 0 : state.combo;
  const comboPercent = Math.min(200, 100 + Math.max(0, combo - 1) * (state.rule === 'combo' ? 20 : 10));
  const linePercent = state.rule === 'combo' ? 75 : 100;
  const placedPoints = shape.cells.length * 10;
  const linePoints = Math.floor((50 * lines * (lines + 1) * comboPercent * linePercent + 5000) / 10000);
  const pieces = state.pieces.map((piece, index) => index === slot ? null : piece);
  const handsLeft = state.handsLeft === null ? null : state.handsLeft - 1;
  const updated: Run = {
    ...state, board, pieces, handsLeft, score: state.score + placedPoints + linePoints,
    combo, misses: combo ? misses : 0, last: { lines, placedPoints, linePoints },
  };

  if (updated.score >= state.goal) {
    return { ...updated, phase: state.stage === stages.length ? 'won' : 'stage-clear' };
  }
  if (handsLeft === 0) return { ...updated, phase: 'lost' };
  if (pieces.every(piece => piece === null)) return refill(updated);
  const bits = occupancy(board);
  return pieces.some(piece => piece?.moves.some(move => (move.mask & bits) === 0n))
    ? updated : { ...updated, phase: 'lost' };
}
