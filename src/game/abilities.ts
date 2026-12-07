import { abilityIds, abilities, type AbilityId, type Levels } from '../content/abilities';
import { shapes, type Shape } from '../content/shapes';
import type { Board } from './board';
import { randomStream } from './random';

export function drawRewards(levels: Levels, seed: number) {
  const random = randomStream(seed);
  const pool = abilityIds.filter(id => (levels[id] ?? 0) < 3);
  const choices: AbilityId[] = [];
  const relevantTags = new Set<string>(['line', 'placement']);
  for (const id of abilityIds) {
    if (levels[id]) for (const tag of abilities[id].tags) relevantTags.add(tag);
  }
  const relevance = (id: AbilityId) => abilities[id].tags.filter(tag => relevantTags.has(tag)).length;

  function choose(candidates: AbilityId[], weight: (id: AbilityId) => number = () => 1) {
    if (!candidates.length) return;
    let ticket = random.next() * candidates.reduce((sum, id) => sum + weight(id), 0);
    const id = candidates.find(id => (ticket -= weight(id)) < 0)!;
    choices.push(id);
    pool.splice(pool.indexOf(id), 1);
  }

  choose(pool.filter(id => levels[id]));
  const related = pool.filter(id => !levels[id] && relevance(id) > 0);
  choose(related.length ? related : pool.filter(id => !levels[id]), id => 1 + relevance(id));
  choose(pool.filter(id => !levels[id]));
  while (choices.length < 3 && pool.length) choose(pool);
  return { choices, seed: random.state };
}

export function chainBlast(board: Board, lines: number, level: number) {
  const count = lines >= 2 ? level : lines === 1 && level === 3 ? 1 : 0;
  if (!count) return { board, removed: [] as number[] };
  const next = board.slice();
  const removed: number[] = [];
  for (let step = 0; step < count; step++) {
    let best = -1;
    let bestNeighbors = -1;
    for (const [index, value] of next.entries()) {
      if (value !== 1) continue;
      const x = index % 8;
      const y = Math.floor(index / 8);
      let neighbors = 0;
      for (let row = Math.max(0, y - 1); row <= Math.min(7, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(7, x + 1); col++) {
          if (next[row * 8 + col] !== 0) neighbors++;
        }
      }
      if (neighbors > bestNeighbors) {
        best = index;
        bestNeighbors = neighbors;
      }
    }
    if (best < 0) break;
    next[best] = 0;
    removed.push(best);
  }
  return { board: next, removed };
}

export function rotateShape(shape: Shape) {
  const bottom = Math.max(...shape.cells.map(([, y]) => y));
  const target = shape.cells.map(([x, y]) => [bottom - y, x]);
  return shapes.find(candidate => candidate.family === shape.family &&
    target.every(([x, y]) => candidate.cells.some(([cx, cy]) => x === cx && y === cy)));
}

export function emergencyCells(board: Board, index: number, level: number) {
  if (!Number.isInteger(index) || board[index] !== 1) return [];
  if (level < 3) return [index];
  const col = index % 8;
  const adjacent = [index - 8, col > 0 ? index - 1 : -1, col < 7 ? index + 1 : -1, index + 8];
  const second = adjacent.find(cell => board[cell] === 1);
  return second === undefined ? [index] : [index, second];
}
