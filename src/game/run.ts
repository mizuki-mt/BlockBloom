import type { AbilityId, ActiveId, Levels } from '../content/abilities';
import { obstaclesFor, stages, type Rule } from '../content/stages';
import type { Shape } from '../content/shapes';
import { chainBlast, drawRewards, emergencyCells, rotateShape } from './abilities';
import { occupancy, placeOnBoard, type Board, type Cell } from './board';
import { randomStream } from './random';
import { generateSet } from './solver';

type Phase = 'playing' | 'reward' | 'stage-clear' | 'rescue' | 'won' | 'lost' | 'unproved';

export interface Run {
  readonly stage: number;
  readonly rule: Rule;
  readonly goal: number;
  readonly board: Board;
  readonly pieces: readonly (Shape | null)[];
  readonly seed: number;
  readonly rewardSeed: number;
  readonly levels: Levels;
  readonly rewards: readonly AbilityId[];
  readonly active: Readonly<{ OP01: number; SV02: number; freeRotate: boolean }>;
  readonly score: number;
  readonly banked: number;
  readonly combo: number;
  readonly misses: number;
  readonly handsLeft: number | null;
  readonly phase: Phase;
  readonly last: { readonly placedPoints: number; readonly linePoints: number; readonly lines: number; readonly extra: number } | null;
}

type ActiveEffect = { kind: 'OP01'; slot: number; shape: Shape } | { kind: 'SV02'; cells: number[] };

function hasPlacement(board: Board, pieces: Run['pieces']) {
  const bits = occupancy(board);
  return pieces.some(piece => piece?.moves.some(move => (move.mask & bits) === 0n));
}

export function activeUses(state: Run, kind: ActiveId) {
  return state.active[kind] + Number(kind === 'OP01' && state.active.freeRotate);
}

function applyEffect(state: Run, effect: ActiveEffect) {
  if (effect.kind === 'OP01') {
    return { board: state.board, pieces: state.pieces.map((piece, index) => index === effect.slot ? effect.shape : piece) };
  }
  const board = state.board.slice();
  for (const index of effect.cells) board[index] = 0;
  return { board, pieces: state.pieces };
}

export function previewActive(state: Run, kind: ActiveId, target: number): ActiveEffect | null {
  if ((state.phase !== 'playing' && state.phase !== 'rescue') || activeUses(state, kind) === 0) return null;
  let effect: ActiveEffect;
  if (kind === 'OP01') {
    const original = state.pieces[target];
    const shape = original && rotateShape(original);
    if (!shape || shape === original) return null;
    effect = { kind, slot: target, shape };
  } else {
    const cells = emergencyCells(state.board, target, state.levels.SV02 ?? 0);
    if (!cells.length) return null;
    effect = { kind, cells };
  }
  if (state.phase === 'rescue') {
    const changes = applyEffect(state, effect);
    if (changes.pieces.some(Boolean) && !hasPlacement(changes.board, changes.pieces)) return null;
  }
  return effect;
}

function rescueOrLose(state: Run): Run {
  const rescue = { ...state, phase: 'rescue' } as const;
  const canRotate = state.pieces.some((_, index) => previewActive(rescue, 'OP01', index));
  const canClear = state.board.some((cell, index) => cell === 1 && previewActive(rescue, 'SV02', index));
  return canRotate || canClear ? rescue : { ...state, phase: 'lost' };
}

function refill(state: Run): Run {
  const count = Math.min(3, state.handsLeft ?? 3);
  const result = generateSet(state.board, count, state.stage, state.seed, {
    smallWeight: (state.levels.BL01 ?? 0) * 15, chainLevel: state.levels.DS01,
  });
  if (result.status === 'no-space') return rescueOrLose({ ...state, seed: result.seed });
  if (result.status !== 'proved') return { ...state, seed: result.seed, phase: 'unproved' };
  const pieces = result.steps.map(step => step.shape);
  return { ...state, seed: result.seed, phase: 'playing',
    pieces: Array.from({ length: 3 }, (_, slot) => pieces[slot] ?? null) };
}

function openStage(stage: number, rule: Rule, seed: number, rewardSeed: number, banked: number, levels: Levels): Run {
  const board = Array<Cell>(64).fill(0);
  for (const [x, y] of obstaclesFor(stage, rule)) board[y * 8 + x] = 2;
  return refill({
    stage, rule, goal: stages[stage - 1].goal, board, pieces: [], seed, rewardSeed, score: 0, banked,
    levels, rewards: [], active: { OP01: levels.OP01 ?? 0, SV02: levels.SV02 ?? 0, freeRotate: levels.OP01 === 3 },
    combo: 0, misses: 0, handsLeft: rule === 'limited' ? 45 : null, phase: 'playing', last: null,
  });
}

export function startRun(seed: number) {
  const rewards = randomStream(seed ^ 0xa5a5a5a5);
  rewards.next();
  return openStage(1, 'normal', seed, rewards.state, 0, { SC01: 1 });
}

export function nextRules(state: Run): readonly Rule[] {
  return state.phase === 'stage-clear' ? stages[state.stage].rules : [];
}

export function advance(state: Run, rule: Rule): Run {
  return nextRules(state).includes(rule)
    ? openStage(state.stage + 1, rule, state.seed, state.rewardSeed, state.banked + state.score, state.levels)
    : state;
}

export function selectReward(state: Run, id: AbilityId): Run {
  if (state.phase !== 'reward' || !state.rewards.includes(id)) return state;
  return { ...state, levels: { ...state.levels, [id]: (state.levels[id] ?? 0) + 1 }, phase: 'stage-clear', rewards: [] };
}

export function declineRescue(state: Run): Run {
  return state.phase === 'rescue' ? { ...state, phase: 'lost' } : state;
}

export function useActive(state: Run, kind: ActiveId, target: number): Run {
  const effect = previewActive(state, kind, target);
  if (!effect) return state;
  const free = kind === 'OP01' && state.active.freeRotate;
  const next: Run = { ...state, ...applyEffect(state, effect), phase: 'playing',
    active: { ...state.active, [kind]: state.active[kind] - Number(!free), freeRotate: state.active.freeRotate && !free } };
  if (!next.pieces.some(Boolean)) return refill(next);
  return hasPlacement(next.board, next.pieces) ? next : rescueOrLose(next);
}

export function place(state: Run, slot: number, x: number, y: number): Run {
  const shape = state.pieces[slot];
  if (state.phase !== 'playing' || !shape) return state;
  const result = placeOnBoard(state.board, shape, x, y);
  if (!result) return state;

  const { lines } = result;
  const { board, removed } = chainBlast(result.board, lines, state.levels.DS01 ?? 0);
  const misses = !lines && state.combo > 0 ? state.misses + 1 : 0;
  const combo = lines ? state.combo + 1 : misses >= (state.levels.CB01 === 3 ? 4 : 3) ? 0 : state.combo;
  const comboBonus = [100, 120, 135, 150][state.levels.CB01 ?? 0];
  const comboRate = Math.min(20_000, 10_000 + Math.max(0, combo - 1) * (state.rule === 'combo' ? 20 : 10) * comboBonus);
  const stageRate = state.rule === 'combo' ? 75 : 100;
  const lineRate = 120 + [0, 30, 50, 70][state.levels.SC01 ?? 0];
  const multiRate = state.levels.SC01 === 3 && lines >= 2 ? 120 : 100;
  const placedPoints = shape.cells.length * (shape.group === 'small' && state.levels.BL01 === 3 ? 15 : 10);
  const linePoints = Math.round(50 * lines * (lines + 1) * comboRate * stageRate * lineRate * multiRate / 10_000_000_000);
  const pieces = state.pieces.map((piece, index) => index === slot ? null : piece);
  const handsLeft = state.handsLeft === null ? null : state.handsLeft - 1;
  const updated: Run = {
    ...state, board, pieces, handsLeft, score: state.score + placedPoints + linePoints,
    combo, misses: combo ? misses : 0, last: { lines, placedPoints, linePoints, extra: removed.length },
  };

  if (updated.score >= state.goal) {
    if (state.stage === stages.length) return { ...updated, phase: 'won' };
    const reward = drawRewards(state.levels, state.rewardSeed);
    return { ...updated, rewards: reward.choices, rewardSeed: reward.seed,
      phase: reward.choices.length ? 'reward' : 'stage-clear' };
  }
  if (handsLeft === 0) return { ...updated, phase: 'lost' };
  if (pieces.every(piece => piece === null)) return refill(updated);
  return hasPlacement(board, pieces) ? updated : rescueOrLose(updated);
}
