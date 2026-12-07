import { abilityIds, abilities, lockedIds, rarityOf, type AbilityId, type Levels, type Rarity } from '../content/abilities';
import { characters, type CharacterId } from '../content/characters';
import { shapes, type Shape } from '../content/shapes';
import type { Board } from './board';
import { randomStream } from './random';

const rarities = ['C', 'R', 'E'] as const;

export function drawRewards(
  levels: Levels, seed: number, character: CharacterId = 'CH01', stage = 1, favored = false, unlocked?: readonly AbilityId[],
) {
  const random = randomStream(seed);
  const pool = abilityIds.filter(id => (levels[id] ?? 0) < 3 &&
    (unlocked === undefined || levels[id] || !lockedIds.some(locked => locked === id) || unlocked.includes(id)));
  const choices: AbilityId[] = [];
  const relevantTags = new Set<string>(characters[character].tags);
  for (const id of abilityIds) {
    if (levels[id]) for (const tag of abilities[id].tags) relevantTags.add(tag);
  }
  const relevance = (id: AbilityId) => abilities[id].tags.filter(tag => relevantTags.has(tag)).length;
  const weights: Record<Rarity, number> = stage <= 3 ? { C: 70, R: 25, E: 5 }
    : stage <= 6 ? { C: 55, R: 35, E: 10 } : { C: 40, R: 40, E: 20 };
  if (favored) {
    weights.C -= 15;
    weights.R += 10;
    weights.E += 5;
  }

  function pick<T>(candidates: readonly T[], weight: (value: T) => number): T {
    let ticket = random.next() * candidates.reduce((sum, value) => sum + weight(value), 0);
    return candidates.find(value => (ticket -= weight(value)) < 0)!;
  }

  function choose(candidates: AbilityId[], weight: (id: AbilityId) => number = () => 1) {
    if (!candidates.length) return;
    const id = pick(candidates, weight);
    choices.push(id);
    pool.splice(pool.indexOf(id), 1);
  }

  function chooseNew(candidates: AbilityId[], weight?: (id: AbilityId) => number) {
    if (!candidates.length) return;
    const elevated = candidates.filter(id => rarityOf(id) !== 'C');
    const eligible = favored && !choices.slice(strengthened).some(id => rarityOf(id) !== 'C') && elevated.length
      ? elevated : candidates;
    const available = rarities.filter(rarity => eligible.some(id => rarityOf(id) === rarity));
    const rarity = pick(available, value => weights[value]);
    choose(eligible.filter(id => rarityOf(id) === rarity), weight);
  }

  choose(pool.filter(id => levels[id]));
  const strengthened = choices.length;
  const newAbilities = pool.filter(id => !levels[id]);
  const related = newAbilities.filter(id => relevance(id) > 0);
  chooseNew(related.length ? related : newAbilities, id => 1 + relevance(id));
  chooseNew(pool.filter(id => !levels[id]));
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

export function lastStand(board: Board, level: number) {
  const cells = board.slice();
  let removed = 0;
  function clearMostOccupied(lines: readonly number[][]) {
    let best: number[] = [];
    let count = 0;
    for (const line of lines) {
      const occupied = line.filter(index => cells[index] === 1);
      if (occupied.length > count) {
        best = occupied;
        count = occupied.length;
      }
    }
    for (const index of best) cells[index] = 0;
    removed += best.length;
  }

  const rows = Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, col) => row * 8 + col));
  for (let index = 0; index < level; index++) clearMostOccupied(rows);
  if (level === 3) {
    const columns = Array.from({ length: 8 }, (_, col) => rows.map(row => row[col]));
    clearMostOccupied(columns);
  }
  return { board: cells, removed };
}
