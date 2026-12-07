import { shapes } from '../feasibility/solver.mjs';
import { rewardSets } from './game.mjs';

export const storageKey = 'blockbloom-s04-playtest';
const shapeById = new Map(shapes.map(shape => [shape.id, shape]));
const phases = ['playing', 'rescue', 'reward', 'won', 'lost', 'unproved'];
const integer = value => Number.isSafeInteger(value) && value >= 0;

function validStats(stats) {
  return stats && ['hands', 'maxCombo', 'placement', 'lines', 'multiClears',
    'special', 'activeUses', 'startedAt'].every(key => integer(stats[key])) &&
    Array.isArray(stats.shown) && stats.shown.length === 3 && stats.shown.every(integer) &&
    (stats.finishedAt === null || integer(stats.finishedAt));
}

export function loadSave(getStorage) {
  let raw;
  try {
    raw = getStorage().getItem(storageKey);
  } catch {
    return { status: 'unavailable' };
  }
  if (raw === null) return { status: 'missing' };
  try {
    const {version, state} = JSON.parse(raw);
    if (version !== 1) return { status: 'version' };
    if (![1, 2].includes(state.stage) || !Object.hasOwn(rewardSets, state.profile) ||
        !phases.includes(state.phase) || state.goal !== (state.stage === 1 ? 1000 : 1600) ||
        !['random', 'score', 'combo', 'graceUsed', 'charges'].every(key => integer(state[key])) ||
        state.random > 0xffffffff || state.charges > 1 || state.graceUsed > 3 ||
        ![null, 'draw', 'no-move', 'unproved'].includes(state.reason) ||
        !Array.isArray(state.board) || state.board.length !== 64 || !state.board.every(cell => cell === 0 || cell === 1) ||
        !Array.isArray(state.pieces) || ![0, 3].includes(state.pieces.length) ||
        !state.pieces.every(id => id === null || shapeById.has(id)) ||
        !validStats(state.stats) ||
        (state.last !== null && !['lines', 'placementPoints', 'linePoints', 'special'].every(key => integer(state.last?.[key]))) ||
        (state.stage === 1 ? state.reward !== null || state.previous !== null || state.phase === 'won' :
          !rewardSets[state.profile].includes(state.reward) || !integer(state.previous?.score) ||
          !validStats(state.previous?.stats) || state.phase === 'reward')) return { status: 'corrupt' };

    return { status: 'restored', state: { ...state, pieces: state.pieces.map(id => id === null ? null : shapeById.get(id)) } };
  } catch {
    return { status: 'corrupt' };
  }
}

export function storeSave(getStorage, state) {
  try {
    const pieces = state.pieces.map(piece => piece?.id ?? null);
    getStorage().setItem(storageKey, JSON.stringify({ version: 1, state: { ...state, pieces } }));
    return 'saved';
  } catch (error) {
    return error.name === 'QuotaExceededError' ? 'quota' : 'unavailable';
  }
}
