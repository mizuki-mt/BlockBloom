import type { Shape } from '../content/shapes';
import type { Board } from './board';
import type { Run } from './run';
import { nextCombo } from './special';

function roundedPoints(points: number, basisPoints: readonly number[]) {
  const numerator = basisPoints.reduce((total, rate) => total * BigInt(rate), BigInt(points));
  const denominator = 10_000n ** BigInt(basisPoints.length);
  return Number((numerator + denominator / 2n) / denominator);
}

export function scorePlacement(state: Run, shape: Shape, lines: number, board: Board) {
  const level = (id: keyof Run['levels']) => state.levels[id] ?? 0;
  const { combo, misses } = nextCombo(state, lines);
  const comboPercent = [100, 120, 135, 150][level('CB01')];
  const cap = [20_000, 25_000, 30_000, 35_000][level('CB05')];
  const multiplier = Math.min(cap, 10_000 + Math.max(0, combo - 1) * (state.rule === 'combo' ? 20 : 10) * comboPercent);
  const largeOrSmall = (shape.group === 'small' && level('BL01') === 3) ||
    (shape.group === 'large' && level('BL03') === 3) || (shape.group === 'medium' && level('BL02') === 3);
  const placedPoints = roundedPoints(10 * shape.cells.length, [10_000 + 3_000 * level('SC02') + (largeOrSmall ? 5_000 : 0)]);

  const basic = 100 + (state.character === 'CH01' ? 20 : 0) + [0, 30, 50, 70][level('SC01')];
  const conditional = 100 + (lines === 1 ? [0, 50, 80, 110][level('SC04')] :
    [0, 30, 50, 70][level('SC03')] + (level('SC01') === 3 ? 20 : 0) + (level('SC03') === 3 && lines >= 3 ? 30 : 0));
  const atCap = level('CB05') === 3 && multiplier === cap ? 120 : 100;
  const operation = 100 + (state.operationPending ? [0, 40, 70, 100][level('OP02')] : 0) +
    (state.rewindPending ? 20 : 0);
  const occupiedBefore = state.board.filter(Boolean).length;
  const pinch = occupiedBefore >= 48 ? 100 + [0, 30, 50, 70][level('SV01')] +
    (level('SV01') === 3 && occupiedBefore >= 58 ? 30 : 0) : 100;
  const linePoints = roundedPoints(50 * lines * (lines + 1), [
    multiplier, state.rule === 'combo' ? 7500 : 10_000, basic * 100, conditional * 100,
    atCap * 100, operation * 100, pinch * 100,
  ]);

  let fixedPoints = level('SC02') === 3 && shape.cells.length >= 5 ? 20 : 0;
  if (state.character === 'CH03' && lines >= 3) fixedPoints += 300;
  let perfectUsed = state.perfectUsed;
  if (lines) {
    const crossed = (threshold: number) => Math.floor(combo / threshold) - Math.floor(state.combo / threshold);
    fixedPoints += crossed(5) * ([0, 150, 250, 400][level('CB03')] + (state.character === 'CH02' ? 150 : 0));
    if (level('CB03') === 3) fixedPoints += crossed(10) * 400;
    if (level('SC04') === 3 && lines === 1) fixedPoints += 50;
    if (level('CB02') === 3 && state.combo > 0 && state.misses >= 2) fixedPoints += 100;
    if (level('CB04') === 3 && state.combo === 0) fixedPoints += 100;
    if (state.operationPending && level('OP02') === 3) fixedPoints += 100;
    if (state.recoveryPending) fixedPoints += 100;
    if (level('SC05') && board.every(cell => cell === 0)) {
      fixedPoints += [0, 500, 800, 1200][level('SC05')];
      if (level('SC05') === 3 && !perfectUsed) fixedPoints += 300;
      perfectUsed = true;
    }
  }
  return { combo, misses: combo ? misses : 0, placedPoints, linePoints, fixedPoints, perfectUsed,
    operationPending: !lines && state.operationPending, recoveryPending: !lines && state.recoveryPending,
    rewindPending: !lines && state.rewindPending };
}
