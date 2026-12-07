import { manualIds, type AbilityId, type ActiveId, type Levels, type ManualId } from '../content/abilities';
import { characters, type CharacterId } from '../content/characters';
import { difficulties, obstaclesFor, stages, type Rule } from '../content/stages';
import type { Shape } from '../content/shapes';
import { drawRewards, emergencyCells, lastStand, rotateShape } from './abilities';
import { occupancy, placeOnBoard, type Board, type Cell } from './board';
import { randomStream } from './random';
import { generateSet } from './solver';
import { scorePlacement } from './scoring';
import { bombCells, specialAfterPlacement } from './special';
import { shapes } from '../content/shapes';

type Phase = 'configure' | 'playing' | 'reward' | 'stage-clear' | 'rescue' | 'won' | 'lost' | 'unproved';

export interface Run {
  readonly character: CharacterId;
  readonly difficulty: number;
  readonly elapsedMs: number;
  readonly unlocked: readonly AbilityId[];
  readonly linesTotal: number;
  readonly clearedCross: boolean;
  readonly emptyClear: boolean;
  readonly peakCombo: number;
  readonly largePlaced: number;
  readonly activeUsed: number;
  readonly stageFive: boolean;
  readonly rewindPending: boolean;
  readonly redrawLocked: boolean;
  readonly varietyEligible: boolean;
  readonly recharge: readonly ManualId[];
  readonly undo: Omit<Run, 'undo'> | null;
  readonly stage: number;
  readonly rule: Rule;
  readonly goal: number;
  readonly board: Board;
  readonly pieces: readonly (Shape | null)[];
  readonly seed: number;
  readonly rewardSeed: number;
  readonly levels: Levels;
  readonly rewards: readonly AbilityId[];
  readonly active: Readonly<Partial<Record<ActiveId, number>> & { freeRotate: boolean }>;
  readonly automatic: Readonly<{ redraw: number; stand: boolean }>;
  readonly operationPending: boolean;
  readonly recoveryPending: boolean;
  readonly perfectUsed: boolean;
  readonly lastRescue: 'redraw' | 'stand' | null;
  readonly score: number;
  readonly banked: number;
  readonly combo: number;
  readonly misses: number;
  readonly handsLeft: number | null;
  readonly phase: Phase;
  readonly last: { readonly placedPoints: number; readonly linePoints: number; readonly fixedPoints: number; readonly lines: number; readonly extra: number } | null;
}

type ActiveEffect =
  | { kind: 'OP01' | 'OP04'; slot: number; shape: Shape }
  | { kind: 'SV02' | 'DS04'; cells: number[] }
  | { kind: 'OP03' | 'iris'; pieces: Run['pieces']; seed: number; proved: boolean }
  | { kind: 'SV04'; previous: Omit<Run, 'undo'> };

export const activeIds = [...manualIds, 'iris'] as const;

export function hasPlacement(board: Board, pieces: Run['pieces']) {
  const bits = occupancy(board);
  return pieces.some(piece => piece?.moves.some(move => (move.mask & bits) === 0n));
}

export function activeUses(state: Run, kind: ActiveId) {
  return (state.active[kind] ?? 0) + Number(kind === 'OP01' && state.active.freeRotate);
}

export function activeTargets(kind: ActiveId, level: number): number[] {
  switch (kind) {
    case 'OP01': return [0, 1, 2];
    case 'OP04': return Array.from({ length: level === 3 ? 9 : 3 }, (_, index) => index);
    case 'OP03': return level === 3 ? [-1, 0, 1, 2] : [-1];
    case 'iris':
    case 'SV04': return [-1];
    default: return Array.from({ length: 64 }, (_, index) => index);
  }
}

function applyEffect(state: Run, effect: ActiveEffect): Run {
  if (effect.kind === 'SV04') return { ...effect.previous, undo: null };
  if ('shape' in effect) {
    return { ...state, pieces: state.pieces.map((piece, index) => index === effect.slot ? effect.shape : piece) };
  }
  if ('pieces' in effect) return { ...state, pieces: effect.pieces, seed: effect.seed };
  const board = state.board.slice();
  for (const index of effect.cells) board[index] = 0;
  return { ...state, board };
}

export function previewActive(state: Run, kind: ActiveId, target: number): ActiveEffect | null {
  if ((state.phase !== 'playing' && state.phase !== 'rescue') || activeUses(state, kind) === 0) return null;
  let effect: ActiveEffect;
  if (kind === 'SV04') {
    if (!state.undo) return null;
    effect = { kind, previous: state.undo };
  } else if (kind === 'OP03' || kind === 'iris') {
    if (state.redrawLocked) return null;
    const pieces = state.pieces.filter(Boolean);
    const held = target >= 0 ? state.pieces[target] : null;
    if (!pieces.length || (target >= 0 && (kind !== 'OP03' || state.levels.OP03 !== 3 || !held || pieces.length < 2))) return null;
    const result = generateOffer(state, pieces.length, held ?? undefined);
    if (result.status !== 'proved') {
      return state.phase === 'rescue' ? null : { kind, pieces: state.pieces, seed: result.seed, proved: false };
    }
    const offered = result.steps.slice(held ? 1 : 0).map(step => step.shape);
    const replacement = state.pieces.map((piece, slot) => slot === target ? held : piece ? offered.shift()! : null);
    const proved = replacement.some((piece, index) => piece !== state.pieces[index]);
    if (!proved && state.phase === 'rescue') return null;
    effect = { kind, pieces: replacement, seed: result.seed, proved };
  } else if (kind === 'OP01' || kind === 'OP04') {
    const slot = kind === 'OP04' ? target % 3 : target;
    const original = state.pieces[slot];
    const shape = original && (kind === 'OP01' ? rotateShape(original) : shapes[Math.floor(target / 3)]);
    if (!shape || shape === original || (kind === 'OP04' && (!Number.isInteger(target) || target < 0 ||
      (state.levels.OP04 !== 3 && target >= 3) || target >= 9 || shape.cells.length >= original.cells.length))) return null;
    effect = { kind, slot, shape };
  } else {
    const cells = kind === 'DS04' ? bombCells(state.board, target, state.levels.DS04 ?? 0)
      : emergencyCells(state.board, target, state.levels.SV02 ?? 0);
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
  const canUse = activeIds.some(id => activeUses(rescue, id) && activeTargets(id, id === 'iris' ? 1 : state.levels[id] ?? 0)
    .some(index => previewActive(rescue, id, index)));
  return canUse ? rescue : automaticRescue(rescue);
}

function generateOffer(state: Run, count: number, held?: Shape) {
  const occupied = state.board.filter(Boolean).length;
  const smart = state.levels.BL05 ?? 0;
  const shift = difficulties[state.difficulty].shift;
  const special = state.character === 'CH05' || state.levels.DS01 || state.levels.DS02 ||
    state.levels.DS03 || state.levels.DS05 ? state : undefined;
  return generateSet(state.board, count, state.stage, state.seed, {
    smallWeight: (state.levels.BL01 ?? 0) * 15 - shift + (occupied >= 32 ? smart * 15 : 0) +
      (smart === 3 && occupied >= 48 ? 20 : 0),
    mediumWeight: (state.levels.BL02 ?? 0) * 15,
    largeWeight: (state.levels.BL03 ?? 0) * 10 + shift, variety: state.levels.BL04, special, held,
  });
}

function automaticRescue(state: Run): Run {
  let unproved = false;
  if (state.automatic.redraw) {
    const available = state.pieces.filter(Boolean).length;
    const result = generateOffer(state, available || Math.min(3, state.handsLeft ?? 3));
    state = { ...state, seed: result.seed };
    if (result.status === 'proved') {
      const drawn = result.steps.map(step => step.shape);
      const pieces = available ? state.pieces.map(piece => piece ? drawn.shift()! : null)
        : Array.from({ length: 3 }, (_, index) => drawn[index] ?? null);
      return { ...state, pieces, phase: 'playing', lastRescue: 'redraw', undo: null, varietyEligible: false,
        automatic: { ...state.automatic, redraw: state.automatic.redraw - 1 },
        recoveryPending: state.recoveryPending || state.levels.SV03 === 3 };
    }
    unproved = result.status === 'unproved';
  }

  if (state.automatic.stand) {
    const wave = lastStand(state.board, state.levels.SV05 ?? 0);
    if (wave.removed) {
      const next = { ...state, board: wave.board, undo: null, redrawLocked: false, automatic: { ...state.automatic, stand: false },
        lastRescue: 'stand' } as const;
      if (!next.pieces.some(Boolean)) return refill(next);
      if (hasPlacement(next.board, next.pieces)) return { ...next, phase: 'playing' };
      return rescueOrLose(next);
    }
  }
  return { ...state, phase: unproved ? 'unproved' : 'lost' };
}

function refill(state: Run): Run {
  const count = Math.min(3, state.handsLeft ?? 3);
  const result = generateOffer(state, count);
  if (result.status === 'no-space') return rescueOrLose({ ...state, seed: result.seed });
  if (result.status !== 'proved') return { ...state, seed: result.seed, phase: 'unproved' };
  const pieces = result.steps.map(step => step.shape);
  return { ...state, seed: result.seed, phase: 'playing', redrawLocked: false,
    varietyEligible: pieces.length === 3 && new Set(pieces.map(piece => piece.family)).size === 3,
    pieces: Array.from({ length: 3 }, (_, slot) => pieces[slot] ?? null) };
}

function openStage(stage: number, rule: Rule, seed: number, rewardSeed: number, banked: number,
  levels: Levels, character: CharacterId, carry: Pick<Run, 'difficulty' | 'elapsedMs' | 'unlocked' | 'clearedCross' | 'emptyClear' | 'peakCombo' | 'largePlaced' | 'activeUsed' | 'stageFive'>): Run {
  const board = Array<Cell>(64).fill(0);
  for (const [x, y] of obstaclesFor(stage, rule)) board[y * 8 + x] = 2;
  const state: Run = {
    ...carry, stage, rule, goal: Math.round(stages[stage - 1].goal * difficulties[carry.difficulty].rate / 1000) * 10,
    board, pieces: [], seed, rewardSeed, score: 0, banked, character, linesTotal: 0, rewindPending: false,
    redrawLocked: false, varietyEligible: false, recharge: [], undo: null,
    levels, rewards: [], active: {
      OP01: levels.OP01 ?? 0, SV02: levels.SV02 ?? 0, DS04: levels.DS04 === 3 ? 2 : Number(Boolean(levels.DS04)),
      OP03: levels.OP03 ?? 0, OP04: levels.OP04 ?? 0, SV04: levels.SV04 ?? 0,
      iris: Number(character === 'CH04'), freeRotate: levels.OP01 === 3,
    },
    automatic: { redraw: levels.SV03 ?? 0, stand: Boolean(levels.SV05) }, lastRescue: null,
    operationPending: false, recoveryPending: false, perfectUsed: false,
    combo: 0, misses: 0, handsLeft: rule === 'limited' ? 45 : null, phase: 'playing', last: null,
  };
  return levels.OP05 && manualIds.some(id => levels[id]) ? { ...state, phase: 'configure' } : refill(state);
}

export function startRun(seed: number, character: CharacterId = 'CH01', difficulty = 0,
  unlocked: readonly AbilityId[] = []) {
  const rewards = randomStream(seed ^ 0xa5a5a5a5);
  rewards.next();
  return openStage(1, 'normal', seed, rewards.state, 0, { [characters[character].initial]: 1 }, character, {
    difficulty, elapsedMs: 0, unlocked, clearedCross: false, emptyClear: false, peakCombo: 0, largePlaced: 0, activeUsed: 0, stageFive: false,
  });
}

export function configureAbility(state: Run, id: ManualId): Run {
  if (state.phase !== 'configure' || !state.levels[id] || state.recharge.includes(id)) return state;
  const recharge = [...state.recharge, id];
  const next = { ...state, recharge, active: { ...state.active,
    [id]: (state.active[id] ?? 0) + (recharge.length === 1 ? state.levels.OP05 ?? 0 : 1) } };
  const second = state.levels.OP05 === 3 && recharge.length === 1 && manualIds.some(candidate => candidate !== id && state.levels[candidate]);
  return second ? next : refill(next);
}

export function nextRules(state: Run): readonly Rule[] {
  return state.phase === 'stage-clear' ? stages[state.stage].rules : [];
}

export function advance(state: Run, rule: Rule): Run {
  return nextRules(state).includes(rule)
    ? openStage(state.stage + 1, rule, state.seed, state.rewardSeed, state.banked + state.score, state.levels, state.character, state)
    : state;
}

export function selectReward(state: Run, id: AbilityId): Run {
  if (state.phase !== 'reward' || !state.rewards.includes(id)) return state;
  return { ...state, levels: { ...state.levels, [id]: (state.levels[id] ?? 0) + 1 }, phase: 'stage-clear', rewards: [] };
}

export function declineRescue(state: Run): Run {
  return state.phase === 'rescue' ? automaticRescue(state) : state;
}

export function useActive(state: Run, kind: ActiveId, target: number): Run {
  const effect = previewActive(state, kind, target);
  if (!effect) return state;
  if ('proved' in effect && !effect.proved) {
    return { ...state, seed: effect.seed === state.seed ? (Math.imul(state.seed, 1664525) + 1013904223) >>> 0 : effect.seed, redrawLocked: true };
  }
  const free = kind === 'OP01' && state.active.freeRotate;
  const active = effect.kind === 'SV04' ? { ...effect.previous.active, SV04: state.active.SV04 } : state.active;
  const next: Run = { ...applyEffect(state, effect), phase: 'playing', undo: null,
    operationPending: Boolean(state.levels.OP02) || state.operationPending, lastRescue: null,
    rewindPending: effect.kind === 'SV04' ? state.levels.SV04 === 3 : state.rewindPending,
    redrawLocked: false, activeUsed: state.activeUsed + 1, elapsedMs: state.elapsedMs,
    varietyEligible: effect.kind !== 'SV04' && effect.kind !== 'OP03' && effect.kind !== 'iris' &&
      effect.kind !== 'OP04' && state.varietyEligible,
    active: { ...active, [kind]: (active[kind] ?? 0) - Number(!free), freeRotate: active.freeRotate && !free } };
  if (!next.pieces.some(Boolean)) return refill(next);
  return hasPlacement(next.board, next.pieces) ? next : rescueOrLose(next);
}

export function place(state: Run, slot: number, x: number, y: number): Run {
  const shape = state.pieces[slot];
  if (state.phase !== 'playing' || !shape) return state;
  const result = placeOnBoard(state.board, shape, x, y);
  if (!result) return state;

  const { lines } = result;
  const special = specialAfterPlacement(state, result);
  const board = special.board;
  const scoring = scorePlacement(state, shape, lines, board);
  const { placedPoints, linePoints, fixedPoints: baseFixed, ...progress } = scoring;
  const pieces = state.pieces.map((piece, index) => index === slot ? null : piece);
  const handsLeft = state.handsLeft === null ? null : state.handsLeft - 1;
  const fixedPoints = baseFixed + special.fixed +
    (state.levels.BL04 === 3 && state.varietyEligible && pieces.every(piece => !piece) ? 50 : 0);
  const { undo: _previousUndo, ...undo } = state;
  const updated: Run = {
    ...state, ...progress, board, pieces, handsLeft, score: state.score + placedPoints + linePoints + fixedPoints,
    lastRescue: null, last: { lines, placedPoints, linePoints, fixedPoints, extra: special.extra },
    linesTotal: special.linesTotal, clearedCross: state.clearedCross || result.crossings.length > 0,
    emptyClear: state.emptyClear || (lines > 0 && board.every(cell => cell === 0)),
    peakCombo: Math.max(state.peakCombo, progress.combo), largePlaced: state.largePlaced + Number(shape.group === 'large'),
    redrawLocked: false, undo,
  };

  if (updated.score >= state.goal) {
    if (state.stage === stages.length) return { ...updated, phase: 'won' };
    const reward = drawRewards(state.levels, state.rewardSeed, state.character, state.stage,
      state.rule === 'obstacles' || state.stage === 7, state.unlocked);
    return { ...updated, undo: null, stageFive: state.stageFive || state.stage === 5, rewards: reward.choices, rewardSeed: reward.seed,
      phase: reward.choices.length ? 'reward' : 'stage-clear' };
  }
  if (handsLeft === 0) return { ...updated, phase: 'lost' };
  if (pieces.every(piece => piece === null)) return refill(updated);
  return hasPlacement(board, pieces) ? updated : rescueOrLose(updated);
}
