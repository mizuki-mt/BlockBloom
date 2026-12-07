export function placeOnEmptyCell(occupied: boolean): { placed: boolean; points: number } {
  return { placed: !occupied, points: occupied ? 0 : 10 };
}
