const families = [
  ['small', 'single', [[0, 0]]],
  ['small', 'pair', [[0, 0], [1, 0]]],
  ['medium', 'triple', [[0, 0], [1, 0], [2, 0]]],
  ['medium', 'short-l', [[0, 0], [0, 1], [1, 1]]],
  ['medium', 'i', [[0, 0], [1, 0], [2, 0], [3, 0]]],
  ['medium', 'o', [[0, 0], [1, 0], [0, 1], [1, 1]]],
  ['medium', 't', [[0, 0], [1, 0], [2, 0], [1, 1]]],
  ['medium', 'l', [[0, 0], [0, 1], [0, 2], [1, 2]]],
  ['medium', 'j', [[1, 0], [1, 1], [1, 2], [0, 2]]],
  ['medium', 's', [[1, 0], [2, 0], [0, 1], [1, 1]]],
  ['medium', 'z', [[0, 0], [1, 0], [1, 1], [2, 1]]],
  ['large', 'five', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]],
  ['large', 'rectangle', [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]],
  ['large', 'square', [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]],
];

const bit = (x, y) => 1n << BigInt(x + 8 * y);
const lines = Array.from({ length: 16 }, (_, line) => {
  let mask = 0n;
  for (let i = 0; i < 8; i++) mask |= line < 8 ? bit(i, line) : bit(line - 8, i);
  return mask;
});

function directions(base) {
  const unique = new Map();
  let points = base;
  for (let i = 0; i < 4; i++) {
    const left = Math.min(...points.map(([x]) => x));
    const top = Math.min(...points.map(([, y]) => y));
    const cells = points.map(([x, y]) => [x - left, y - top]).sort(([x, y], [u, v]) => y - v || x - u);
    unique.set(JSON.stringify(cells), cells);
    points = points.map(([x, y]) => [-y, x]);
  }
  return [...unique.values()];
}

export const shapes = families.flatMap(([group, family, base]) =>
  directions(base).map((cells, index) => {
    const moves = [];
    const width = Math.max(...cells.map(([x]) => x)) + 1;
    const height = Math.max(...cells.map(([, y]) => y)) + 1;
    for (let y = 0; y <= 8 - height; y++) {
      for (let x = 0; x <= 8 - width; x++) {
        moves.push({ x, y, mask: cells.reduce((mask, [dx, dy]) => mask | bit(x + dx, y + dy), 0n) });
      }
    }
    return { group, family, id: `${family}-${index}`, cells, moves };
  }),
);

export function occupancy(cells) {
  return cells.reduce((mask, value, i) => value ? mask | (1n << BigInt(i)) : mask, 0n);
}

function clearLines(board) {
  let erased = 0n;
  for (const line of lines) if ((board & line) === line) erased |= line;
  return board & ~erased;
}

export function solve(board, pieces, limit) {
  let visited = 0;
  function visit(current, remaining) {
    if (!remaining.length) return { status: 'proved', moves: [] };
    const tested = new Set();
    for (const slot of remaining) {
      const piece = pieces[slot];
      if (tested.has(piece.id)) continue;
      tested.add(piece.id);
      for (const move of piece.moves) {
        if (current & move.mask) continue;
        if (visited === limit) return { status: 'budget' };
        visited++;
        const tail = visit(clearLines(current | move.mask), remaining.filter((index) => index !== slot));
        if (tail.status === 'budget') return tail;
        if (tail.status === 'proved') {
          return { status: 'proved', moves: [{ slot, x: move.x, y: move.y }, ...tail.moves] };
        }
      }
    }
    return { status: 'unsatisfiable' };
  }
  return { ...visit(board, pieces.map((_, slot) => slot)), visited };
}

function choose(entries, next) {
  return entries[Math.floor(next() * entries.length)];
}

function weightedShape(eligible, weights, next) {
  const byGroup = new Map();
  for (const shape of eligible) {
    if (!byGroup.has(shape.group)) byGroup.set(shape.group, new Map());
    const group = byGroup.get(shape.group);
    if (!group.has(shape.family)) group.set(shape.family, []);
    group.get(shape.family).push(shape);
  }
  const groups = [...byGroup.keys()].filter((group) => weights[group] > 0);
  let offset = next() * groups.reduce((total, group) => total + weights[group], 0);
  for (const group of groups) {
    offset -= weights[group];
    if (offset < 0) return choose(choose([...byGroup.get(group).values()], next), next);
  }
  return undefined;
}

export function sampleAndSearch(board, weights, next, attempts = 8, budgetPerAttempt = 480) {
  let budgets = 0;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const pieces = Array.from({ length: 3 }, () => weightedShape(shapes, weights, next));
    const result = solve(board, pieces, budgetPerAttempt);
    if (result.status === 'proved') return { ...result, pieces, attempt, budgets };
    if (result.status === 'budget') budgets++;
  }
  return { status: 'no-set-proved', attempt: attempts, budgets };
}

export function constructWitness(board, weights, next, attempts = 8) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let current = board;
    const pieces = [];
    const moves = [];
    for (let slot = 0; slot < 3; slot++) {
      const piece = weightedShape(shapes.filter((shape) =>
        shape.moves.some((move) => !(move.mask & current))), weights, next);
      if (!piece) break;
      const move = choose(piece.moves.filter((option) => !(option.mask & current)), next);
      current = clearLines(current | move.mask);
      pieces.push(piece);
      moves.push({ slot, x: move.x, y: move.y });
    }
    if (pieces.length === 3) return { status: 'proved', pieces, moves, attempt, budgets: 0 };
  }
  return { status: 'no-set-proved', attempt: attempts, budgets: 0 };
}

// Intentionally independent of the bitboard implementation. Values: 0 empty, 1 normal, 2 obstacle.
export function replay(initial, pieces, moves, remainingHands = Infinity) {
  if (moves.length !== pieces.length || moves.length > remainingHands) return null;
  const board = initial.slice();
  const used = new Set();
  let clearedLines = 0;
  let clearedObstacles = 0;
  for (const { slot, x, y } of moves) {
    if (used.has(slot) || !pieces[slot] || !Number.isInteger(x) || !Number.isInteger(y)) return null;
    const positions = [];
    for (const [dx, dy] of pieces[slot].cells) {
      const px = x + dx, py = y + dy;
      if (px < 0 || py < 0 || px >= 8 || py >= 8 || board[py * 8 + px]) return null;
      positions.push(py * 8 + px);
    }
    used.add(slot);
    for (const index of positions) board[index] = 1;
    const cleared = new Set();
    for (let i = 0; i < 8; i++) {
      const row = Array.from({ length: 8 }, (_, j) => i * 8 + j);
      const column = Array.from({ length: 8 }, (_, j) => j * 8 + i);
      for (const line of [row, column]) {
        if (!line.every((index) => board[index])) continue;
        clearedLines++;
        for (const index of line) cleared.add(index);
      }
    }
    for (const index of cleared) {
      if (board[index] === 2) clearedObstacles++;
      board[index] = 0;
    }
  }
  return { board, clearedLines, clearedObstacles };
}
