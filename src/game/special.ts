import type { Levels } from '../content/abilities';
import type { CharacterId } from '../content/characters';
import { chainBlast, lastStand } from './abilities';
import type { Board, placeOnBoard } from './board';

export interface SpecialState {
  levels: Levels;
  character: CharacterId;
  combo: number;
  linesTotal: number;
  misses: number;
}

type Placement = NonNullable<ReturnType<typeof placeOnBoard>>;

export function nextCombo(state: SpecialState, lines: number) {
  const misses = !lines && state.combo > 0 ? state.misses + 1 : 0;
  const grace = 2 + (state.levels.CB02 ?? 0) + Number(state.levels.CB01 === 3);
  const combo = lines ? (state.combo ? state.combo + 1 : 1 + (state.levels.CB04 ?? 0))
    : misses > grace ? 0 : state.combo;
  return { combo, misses: combo ? misses : 0 };
}

export function specialAfterPlacement(state: SpecialState, placement: Placement) {
  const linesTotal = state.linesTotal + placement.lines;
  const progress = nextCombo(state, placement.lines);
  const chain = chainBlast(placement.board, placement.lines, state.levels.DS01 ?? 0);
  let board = chain.board.slice();
  let extra = chain.removed.length;
  let fixed = 0;
  const remove = (indices: Iterable<number>) => {
    let removed = 0;
    for (const index of indices) if (board[index] === 1) {
      board[index] = 0;
      removed++;
    }
    extra += removed;
    return removed;
  };

  const crossed = (from: number, to: number, every: number) => Math.floor(to / every) - Math.floor(from / every);
  const cornerLevel = state.levels.DS02 ?? 0;
  if (cornerLevel) {
    const amount = crossed(state.linesTotal, linesTotal, 5 - cornerLevel) * (cornerLevel === 3 ? 2 : 1);
    const distance = (index: number) => {
      const x = index % 8;
      const y = Math.floor(index / 8);
      return Math.min(x, 7 - x) + Math.min(y, 7 - y);
    };
    const candidates = board.flatMap((cell, index) => cell === 1 ? [index] : []);
    candidates.sort((left, right) => distance(left) - distance(right) || left - right);
    remove(candidates.slice(0, amount));
  }
  const crossLevel = state.levels.DS03 ?? 0;
  if (crossLevel && placement.crossings.length) {
    const touched = board.flatMap((_, index) => placement.crossings.some(cross =>
      Math.abs(cross % 8 - index % 8) <= crossLevel &&
      Math.abs(Math.floor(cross / 8) - Math.floor(index / 8)) <= crossLevel) ? [index] : []);
    if (remove(touched) && crossLevel === 3) fixed += 200;
  }
  const waveLevel = state.levels.DS05 ?? 0;
  if (waveLevel && placement.lines) {
    const amount = crossed(state.combo, progress.combo, 6 - waveLevel);
    for (let step = 0; step < amount; step++) {
      const wave = lastStand(board, 1);
      const target = board.findIndex((cell, index) => cell === 1 && wave.board[index] === 0);
      if (target < 0) break;
      board = wave.board.slice();
      extra += wave.removed;
      if (waveLevel === 3) {
        const row = Math.floor(target / 8);
        remove(board.flatMap((cell, index) => cell === 1 && Math.abs(Math.floor(index / 8) - row) === 1
          ? [index] : []).slice(0, 2));
      }
    }
  }
  if (state.character === 'CH05') {
    for (let count = crossed(state.linesTotal, linesTotal, 5); count > 0; count--) {
      const innate = chainBlast(board, 2, 1);
      board = innate.board.slice();
      extra += innate.removed.length;
    }
  }
  return { board: board as Board, linesTotal, ...progress, extra, fixed };
}

export function bombCells(board: Board, target: number, level: number) {
  if (!Number.isInteger(target) || target < 0 || target >= 64 || !level) return [];
  const x = target % 8;
  const y = Math.floor(target / 8);
  const side = level >= 2 ? 3 : 2;
  const inside = (col: number, row: number) => col >= x && col < x + side && row >= y && row < y + side;
  if (x + side > 8 || y + side > 8) return [];
  const area: number[] = [];
  const border: number[] = [];
  for (const [index, cell] of board.entries()) {
    if (cell !== 1) continue;
    const col = index % 8;
    const row = Math.floor(index / 8);
    if (inside(col, row)) area.push(index);
    else if (level === 3 && (inside(col - 1, row) || inside(col + 1, row) ||
      inside(col, row - 1) || inside(col, row + 1))) border.push(index);
  }
  return [...area, ...border.slice(0, 2)];
}
