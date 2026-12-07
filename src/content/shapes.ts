export type Point = readonly [number, number];
export type Group = 'small' | 'medium' | 'large';
const families: readonly (readonly [Group, string, readonly Point[]])[] = [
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

const bit = (x: number, y: number) => 1n << BigInt(x + 8 * y);

export interface Move { readonly x: number; readonly y: number; readonly mask: bigint }
export interface Shape {
  readonly id: string;
  readonly group: Group;
  readonly family: string;
  readonly cells: readonly Point[];
  readonly moves: readonly Move[];
}

function directions(base: readonly Point[]): Point[][] {
  const unique = new Map<string, Point[]>();
  let points = base;
  for (let i = 0; i < 4; i++) {
    const left = Math.min(...points.map(([x]) => x));
    const top = Math.min(...points.map(([, y]) => y));
    const cells = points.map(([x, y]): Point => [x - left, y - top]).sort(([x, y], [u, v]) => y - v || x - u);
    unique.set(JSON.stringify(cells), cells);
    points = points.map(([x, y]) => [-y, x]);
  }
  return [...unique.values()];
}

export const shapes: readonly Shape[] = families.flatMap(([group, family, base]) =>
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
