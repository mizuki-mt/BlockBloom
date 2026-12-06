import { loadSave, storeSave, targetCell } from './browser-core.mjs';

const canvas = document.querySelector('#board');
const ctx = canvas.getContext('2d');
const piece = document.querySelector('#piece');
const status = document.querySelector('#status');
const restored = loadSave(localStorage);
const state = restored.data ?? { version: 1, mode: 'playing', board: Array(64).fill(0), random: 7821, reward: [] };
let dragging = null;
let preview = null;

const labels = {
  missing: '配置待ち', restored: '保存から再開しました', saved: '配置を保存しました',
  corrupt: '保存を読み込めません', 'unsupported-version': '保存のバージョンが異なります',
  unavailable: '保存にアクセスできません', quota: '保存容量が不足しています',
};

function readout(result) {
  status.dataset.result = result;
  status.textContent = labels[result];
  canvas.dataset.placed = String(state.board.filter((cell) => cell === 1).length);
  canvas.dataset.mode = state.mode;
}

function paint() {
  const cell = canvas.width / 8;
  for (let i = 0; i < 64; i++) {
    ctx.fillStyle = i === preview && state.board[i] === 0 ? '#8cd6a7' :
      ['#244b44', '#c4eed3', '#bd925a'][state.board[i]];
    ctx.fillRect((i % 8) * cell, Math.floor(i / 8) * cell, cell - 2, cell - 2);
  }
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const width = Math.round(rect.width * devicePixelRatio);
  if (width !== canvas.width || width !== canvas.height) {
    canvas.width = width;
    canvas.height = width;
  }
  paint();
}

function candidate(event) {
  const rect = canvas.getBoundingClientRect();
  const lift = dragging.touch ? rect.height / 8 : 0;
  return targetCell(rect, event.clientX, event.clientY - lift);
}

function cancel() {
  const previous = dragging;
  dragging = null;
  preview = null;
  if (previous && piece.hasPointerCapture(previous.id)) piece.releasePointerCapture(previous.id);
  paint();
}

piece.addEventListener('pointerdown', (event) => {
  if (dragging || state.mode !== 'playing' || event.button !== 0 || !event.isTrusted) return;
  dragging = { id: event.pointerId, touch: event.pointerType === 'touch' };
  piece.setPointerCapture(event.pointerId);
  event.preventDefault();
});
piece.addEventListener('pointermove', (event) => {
  if (event.pointerId !== dragging?.id) return;
  preview = candidate(event);
  paint();
});
piece.addEventListener('pointerup', (event) => {
  if (event.pointerId !== dragging?.id) return;
  const target = candidate(event);
  if (target !== null && state.board[target] === 0) {
    state.board[target] = 1;
    readout(storeSave(localStorage, state));
  }
  cancel();
});
for (const name of ['pointercancel', 'lostpointercapture']) {
  piece.addEventListener(name, (event) => { if (event.pointerId === dragging?.id) cancel(); });
}
window.addEventListener('resize', () => { cancel(); resize(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
readout(restored.status);
resize();
