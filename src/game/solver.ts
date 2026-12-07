import { shapes, type Group, type Move, type Shape } from '../content/shapes';
import { occupancy, placeOnBoard, type Board } from './board';
import { randomStream } from './random';
import { chainBlast } from './abilities';

const groups = ['small', 'medium', 'large'] as const;
const single = shapes[0];

const lines = Array.from({ length: 16 }, (_, line) => {
  let mask = 0n;
  for (let i = 0; i < 8; i++) {
    mask |= 1n << BigInt(line < 8 ? line * 8 + i : i * 8 + line - 8);
  }
  return mask;
});

function clearLines(bits: bigint) {
  let cleared = 0n;
  for (const line of lines) if ((bits & line) === line) cleared |= line;
  return bits & ~cleared;
}

function weightedShape(legal: readonly Shape[], weights: Record<Group, number>, next: () => number) {
  const eligible = groups.filter(group => legal.some(shape => shape.group === group));
  let ticket = next() * eligible.reduce((sum, group) => sum + weights[group], 0);
  const group = eligible.find(group => (ticket -= weights[group]) < 0);
  const choices = legal.filter(shape => shape.group === group);
  const families = [...new Set(choices.map(shape => shape.family))];
  const family = families[Math.floor(next() * families.length)];
  const directions = choices.filter(shape => shape.family === family);
  return directions[Math.floor(next() * directions.length)];
}

export interface WitnessStep { shape: Shape; move: Move }

export function replayWitness(board: Board, steps: readonly WitnessStep[], chainLevel = 0) {
  let current = board;
  for (const { shape, move } of steps) {
    const placed = placeOnBoard(current, shape, move.x, move.y);
    if (!placed) return null;
    current = chainBlast(placed.board, placed.lines, chainLevel).board;
  }
  return current;
}

export function generateSet(board: Board, count: number, stage: number, seed: number, bonuses: { smallWeight?: number; largeWeight?: number; chainLevel?: number } = {}) {
  const random = randomStream(seed);
  const initial = occupancy(board);
  const weights = { small: (stage <= 3 ? 30 : stage <= 7 ? 25 : 20) + (bonuses.smallWeight ?? 0), medium: 55,
    large: (stage <= 3 ? 15 : stage <= 7 ? 20 : 25) + (bonuses.largeWeight ?? 0) };

  // Each generated step follows a legal move. Verify the witness separately
  // against the array board before exposing any of the candidate pieces.
  for (let attempt = 0; attempt <= 8; attempt++) {
    const fallback = attempt === 8;
    const steps: WitnessStep[] = [];
    let bits = initial;
    let current = board;
    for (let slot = 0; slot < count; slot++) {
      const legal = (fallback ? [single] : shapes)
        .filter(shape => shape.moves.some(move => (bits & move.mask) === 0n));
      if (legal.length === 0) break;
      const shape = fallback ? single : weightedShape(legal, weights, random.next);
      const moves = shape.moves.filter(move => (bits & move.mask) === 0n);
      const move = fallback ? moves[0] : moves[Math.floor(random.next() * moves.length)];
      steps.push({ shape, move });
      if (bonuses.chainLevel) {
        const placed = placeOnBoard(current, shape, move.x, move.y);
        if (!placed) break;
        current = chainBlast(placed.board, placed.lines, bonuses.chainLevel).board;
        bits = occupancy(current);
      } else {
        bits = clearLines(bits | move.mask);
      }
    }
    if (steps.length === count && replayWitness(board, steps, bonuses.chainLevel)) {
      return { status: 'proved', steps, seed: random.state } as const;
    }
  }
  const noSpace = board.every(cell => cell !== 0);
  return { status: noSpace ? 'no-space' : 'unproved', seed: random.state } as const;
}
