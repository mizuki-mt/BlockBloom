import type { Shape } from '../content/shapes';

export type Cell = 0 | 1 | 2;
export type Board = readonly Cell[];

export function occupancy(board: Board): bigint {
  return board.reduce((bits, cell, index) => cell ? bits | (1n << BigInt(index)) : bits, 0n);
}

const lineIndices = Array.from({ length: 16 }, (_, line) =>
  Array.from({ length: 8 }, (_, offset) => line < 8 ? line * 8 + offset : (line - 8) + offset * 8));

export function placeOnBoard(board: Board, shape: Shape, x: number, y: number) {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return null;
  const positions: number[] = [];
  for (const [dx, dy] of shape.cells) {
    const col = x + dx;
    const row = y + dy;
    const index = row * 8 + col;
    if (col >= 8 || row >= 8 || board[index] !== 0) return null;
    positions.push(index);
  }
  const next = board.slice();
  for (const index of positions) next[index] = 1;
  const completed = lineIndices.filter(line => line.every(index => next[index] !== 0));
  const cleared = new Set(completed.flat());
  for (const index of cleared) next[index] = 0;
  const crossings = completed.filter(line => line[0] % 8 === 0 && line[1] === line[0] + 1)
    .flatMap(row => completed.filter(line => line[1] === line[0] + 8).map(column => row[0] + column[0]));
  return { board: next, lines: completed.length, cleared, crossings };
}
