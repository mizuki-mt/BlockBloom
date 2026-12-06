export function targetCell(rect, clientX, clientY, anchorX = 0, anchorY = 0) {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const col = Math.floor(((clientX - rect.left) * 8) / rect.width - anchorX);
  const row = Math.floor(((clientY - rect.top) * 8) / rect.height - anchorY);
  return col >= 0 && col < 8 && row >= 0 && row < 8 ? row * 8 + col : null;
}

export const storageKey = 'blockbloom-s03-prototype';

export function loadSave(storage) {
  let raw;
  try {
    raw = storage.getItem(storageKey);
  } catch {
    return { status: 'unavailable' };
  }
  if (raw === null) return { status: 'missing' };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { status: 'corrupt' };
  }
  if (!data || typeof data !== 'object' || !Number.isInteger(data.version)) return { status: 'corrupt' };
  if (data.version !== 1) return { status: 'unsupported-version' };
  const knownMode = ['playing', 'reward', 'route', 'rescue'].includes(data.mode);
  const validCells = Array.isArray(data.board) && data.board.length === 64 && data.board.every((cell) => [0, 1, 2].includes(cell));
  const validRandom = Number.isInteger(data.random) && data.random >= 0 && data.random <= 0xffffffff;
  const validReward = Array.isArray(data.reward) && data.reward.every((id) => /^[A-Z]{2}\d{2}$/.test(id)) && new Set(data.reward).size === data.reward.length;
  if (!knownMode || !validCells || !validRandom || !validReward) return { status: 'corrupt' };
  return { status: 'restored', data };
}

export function storeSave(storage, data) {
  try {
    storage.setItem(storageKey, JSON.stringify(data));
    return 'saved';
  } catch (error) {
    return error.name === 'QuotaExceededError' ? 'quota' : 'unavailable';
  }
}
