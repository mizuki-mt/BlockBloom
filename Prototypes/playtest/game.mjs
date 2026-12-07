import { constructWitness, occupancy, replay, shapes } from '../feasibility/solver.mjs';

const goals = [1000, 1600];
const fullBoard = (1n << 64n) - 1n;
const sizes = ['small', 'medium', 'large'];
export const abilities = {
  SC01: { name: 'ラインマスター Lv.2', description: 'ライン得点補正を +30% から +50% に強化' },
  CB01: { name: 'コンボマスター Lv.1', description: 'コンボ倍率の増加分を20%強化' },
  BL01: { name: 'スモールブースト Lv.1', description: '小型ピースの基準ウェイトを30から45に増加' },
  DS01: { name: 'チェインブラスト Lv.1', description: '2ライン以上の同時消去で、残ったブロックを追加で1マス消去' },
  OP01: { name: 'ローテーション Lv.1', description: 'ピースを時計回りに90度回転。1回まで' },
  SV02: { name: 'エマージェンシー Lv.1', description: '盤面のブロックを1マス消去。1回まで' },
};
export const rewardSets = {
  scoring: ['SC01', 'CB01', 'BL01'],
  clearing: ['SC01', 'DS01', 'SV02'],
  control: ['SC01', 'OP01', 'SV02'],
};

function stageState(stage, profile, random, reward = null, previous = null) {
  return {
    stage, goal: goals[stage - 1], profile, random, reward, previous, phase: 'playing',
    board: Array(64).fill(0), pieces: [], score: 0, combo: 0, graceUsed: 0,
    charges: Number(reward === 'OP01' || reward === 'SV02'), last: null, reason: null,
    stats: { hands: 0, maxCombo: 0, placement: 0, lines: 0, multiClears: 0,
      special: 0, activeUses: 0, shown: [0, 0, 0], startedAt: Date.now(), finishedAt: null },
  };
}

function finish(state, phase, reason = null) {
  return { ...state, phase, reason, stats: { ...state.stats, finishedAt: Date.now() } };
}

function draw(state) {
  const bits = occupancy(state.board);
  if (bits === fullBoard) return assess(state, 'draw');
  const weights = { small: state.reward === 'BL01' ? 45 : 30, medium: 55, large: 15 };
  let random = state.random;
  const set = constructWitness(bits, weights, () => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return random / 2 ** 32;
  });
  if (set.status !== 'proved' || !replay(state.board, set.pieces, set.moves)) {
    return finish({ ...state, random }, 'unproved', 'unproved');
  }
  const shown = state.stats.shown.slice();
  for (const piece of set.pieces) shown[sizes.indexOf(piece.group)]++;
  return { ...state, random, pieces: set.pieces, stats: { ...state.stats, shown } };
}

export function start(profile = 'scoring', seed = Math.floor(Math.random() * 2 ** 32)) {
  return draw(stageState(1, profile, seed));
}

export function chooseReward(state, id) {
  if (state.phase !== 'reward' || !rewardSets[state.profile].includes(id)) return state;
  return draw(stageState(2, state.profile, state.random, id, { score: state.score, stats: state.stats }));
}

function densestCell(board) {
  let target = -1;
  let best = -1;
  for (let index = 0; index < board.length; index++) {
    if (!board[index]) continue;
    const x = index % 8;
    const y = Math.floor(index / 8);
    let count = 0;
    for (let row = Math.max(0, y - 1); row <= Math.min(7, y + 1); row++) {
      for (let col = Math.max(0, x - 1); col <= Math.min(7, x + 1); col++) count += board[row * 8 + col];
    }
    if (count > best) {
      best = count;
      target = index;
    }
  }
  return target;
}

export function rotatedPiece(piece) {
  if (!piece) return null;
  const bottom = Math.max(...piece.cells.map(([, y]) => y));
  const rotated = piece.cells.map(([x, y]) => [bottom - y, x]);
  return shapes.find(shape => shape.family === piece.family &&
    rotated.every(([x, y]) => shape.cells.some(([col, row]) => x === col && y === row)));
}

function fits(piece, bits) {
  return piece?.moves.some(move => !(move.mask & bits));
}

function assess(state, reason = 'no-move') {
  const bits = occupancy(state.board);
  if (state.pieces.some(piece => fits(piece, bits))) return { ...state, phase: 'playing', reason: null };
  if (state.charges) {
    if (state.reward === 'OP01' && state.pieces.some(piece => fits(rotatedPiece(piece), bits))) {
      return { ...state, phase: 'rescue', reason };
    }
    if (state.reward === 'SV02' && state.board.some((cell, index) => {
      if (!cell) return false;
      const cleared = bits & ~(1n << BigInt(index));
      return reason === 'draw' || state.pieces.some(piece => fits(piece, cleared));
    })) return { ...state, phase: 'rescue', reason };
  }
  return finish(state, 'lost', reason);
}

export function useActive(state, target) {
  if (!['playing', 'rescue'].includes(state.phase) || !state.charges || !Number.isInteger(target)) return state;
  const board = state.board.slice();
  const pieces = state.pieces.slice();
  if (state.reward === 'OP01') {
    const rotated = rotatedPiece(pieces[target]);
    if (!rotated || rotated === pieces[target]) return state;
    pieces[target] = rotated;
  } else if (state.reward === 'SV02' && board[target]) {
    board[target] = 0;
  } else {
    return state;
  }
  const updated = { ...state, board, pieces, charges: state.charges - 1, last: null,
    stats: { ...state.stats, activeUses: state.stats.activeUses + 1 } };
  return state.reason === 'draw' ? draw(updated) : assess(updated);
}

export function place(state, slot, x, y) {
  const piece = state.pieces[slot];
  if (state.phase !== 'playing' || !piece) return state;
  const result = replay(state.board, [piece], [{ slot: 0, x, y }]);
  if (!result) return state;

  const lines = result.clearedLines;
  const special = lines >= 2 && state.reward === 'DS01' ? densestCell(result.board) : -1;
  if (special !== -1) result.board[special] = 0;
  const graceUsed = lines || state.combo === 0 ? 0 : state.graceUsed + 1;
  const combo = lines ? state.combo + 1 : graceUsed >= 3 ? 0 : state.combo;
  const comboPercent = Math.min(200, 100 + Math.max(0, combo - 1) * (state.reward === 'CB01' ? 12 : 10));
  const linePercent = state.reward === 'SC01' ? 170 : 150;
  const linePoints = Math.floor((50 * lines * (lines + 1) * comboPercent * linePercent + 5000) / 10000);
  const placementPoints = piece.cells.length * 10;
  const score = state.score + placementPoints + linePoints;
  const pieces = state.pieces.map((entry, index) => index === slot ? null : entry);
  const stats = state.stats;
  const updated = {
    ...state, board: result.board, pieces, score, combo, graceUsed,
    last: { lines, placementPoints, linePoints, special: Number(special !== -1) },
    stats: { ...stats, hands: stats.hands + 1, maxCombo: Math.max(stats.maxCombo, combo),
      placement: stats.placement + placementPoints, lines: stats.lines + lines,
      multiClears: stats.multiClears + Number(lines >= 2), special: stats.special + Number(special !== -1) },
  };
  if (score >= state.goal) return finish(updated, state.stage === 1 ? 'reward' : 'won');
  return pieces.every(entry => !entry) ? draw(updated) : assess(updated);
}
