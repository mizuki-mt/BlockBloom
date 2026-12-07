import { abilities, chooseReward, place, rewardSets, rotatedPiece, start, useActive } from './game.mjs';
import { loadSave, storeSave } from './save.mjs';

const board = document.querySelector('#board');
const pieces = document.querySelector('#pieces');
const dragGhost = document.querySelector('#drag-ghost');
const feedback = document.querySelector('#feedback');
const rewardPanel = document.querySelector('#reward');
const choices = document.querySelector('#choices');
const profile = document.querySelector('#profile');
const activePanel = document.querySelector('#active');
const aim = document.querySelector('#aim');
const confirm = document.querySelector('#confirm');
const cancel = document.querySelector('#cancel');
const target = document.querySelector('#target');
const getStorage = () => window.localStorage;
const saved = loadSave(getStorage);
let state = saved.state ?? start();
let selected = null;
let aiming = false;
let activeTarget = null;
let drag = null;
let ignoreClick = false;

profile.value = state.profile;
const storageMessages = {
  restored: '保存した進行を再開しました。',
  unavailable: 'ブラウザ内保存にアクセスできません。',
  corrupt: '保存データを読み込めませんでした。',
  version: '保存データの版が異なります。',
  quota: 'ブラウザ内保存の空き容量がありません。',
};

function commit(updated) {
  endDrag();
  state = updated;
  selected = null;
  aiming = false;
  activeTarget = null;
  document.querySelector('#storage').textContent = storageMessages[storeSave(getStorage, state)] ?? '';
  render();
}

function tryPlace(index) {
  if (selected === null) return;
  const updated = place(state, selected, index % 8, Math.floor(index / 8));
  if (updated === state) {
    feedback.textContent = 'ここには配置できません。';
    return;
  }
  commit(updated);
  (state.phase === 'reward' ? choices.querySelector('button') :
    state.phase === 'rescue' ? aim :
      pieces.querySelector('button:not(:disabled)') ?? document.querySelector('#restart')).focus();
}

const cells = Array.from({ length: 64 }, (_, index) => {
  const cell = document.createElement('button');
  cell.type = 'button';
  for (const eventName of ['pointerenter', 'pointerdown', 'focus']) {
    cell.addEventListener(eventName, () => {
      if (selected !== null && !aiming && !drag) previewPlacement(selected, index);
    });
  }
  cell.addEventListener('blur', clearPreview);
  cell.addEventListener('click', () => {
    if (aiming && state.reward === 'SV02' && state.board[index]) {
      activeTarget = index;
      render();
    } else if (!aiming) {
      tryPlace(index);
    }
  });
  board.append(cell);
  return cell;
});

board.addEventListener('pointerleave', () => {
  if (!drag) clearPreview();
});

function dragTarget(event) {
  const first = cells[0].getBoundingClientRect();
  const last = cells[63].getBoundingClientRect();
  const step = (last.left - first.left) / 7;
  const x = event.clientX;
  const y = event.clientY - (drag.touch ? step : 0);
  const { cells: tiles } = state.pieces[drag.slot];
  const maxCol = 7 - Math.max(...tiles.map(([col]) => col));
  const maxRow = 7 - Math.max(...tiles.map(([, row]) => row));
  const col = Math.min(maxCol, Math.max(0, Math.floor((x - first.left) / step) - drag.anchor.x));
  const row = Math.min(maxRow, Math.max(0, Math.floor((y - first.top) / step) - drag.anchor.y));
  const inside = x >= first.left && x < last.right && y >= first.top && y < last.bottom;

  dragGhost.style.setProperty('--ghost-cell', `${first.width}px`);
  dragGhost.style.setProperty('--ghost-gap', `${step - first.width}px`);
  dragGhost.style.left = `${x - (drag.anchor.x + 0.5) * step}px`;
  dragGhost.style.top = `${y - (drag.anchor.y + 0.5) * step}px`;
  dragGhost.hidden = inside;
  return inside ? row * 8 + col : -1;
}

function previewPlacement(slot, index) {
  clearPreview();
  if (index < 0) return;
  const x = index % 8;
  const y = Math.floor(index / 8);
  const piece = state.pieces[slot];
  const valid = piece.moves.some(move => move.x === x && move.y === y) &&
    piece.cells.every(([dx, dy]) => !state.board[(y + dy) * 8 + x + dx]);
  for (const [dx, dy] of piece.cells) {
    if (x + dx < 8 && y + dy < 8) cells[(y + dy) * 8 + x + dx].classList.add(valid ? 'preview' : 'invalid');
  }
}

function clearPreview() {
  for (const cell of cells) cell.classList.remove('preview', 'invalid');
}

function endDrag() {
  drag = null;
  dragGhost.hidden = true;
  clearPreview();
}

function selectPiece(index) {
  selected = index;
  renderSelection();
  cells.find((cell, i) => !state.board[i])?.focus({ preventScroll: true });
}

const slots = Array.from({ length: 3 }, (_, index) => {
  const slot = document.createElement('button');
  slot.type = 'button';
  slot.addEventListener('pointerdown', event => {
    ignoreClick = false;
    if (aiming || state.phase !== 'playing' || drag || event.button !== 0 || !event.isPrimary) return;
    const piece = state.pieces[index];
    if (!piece) return;
    const tile = event.target.closest('[data-piece-cell]');
    const [x, y] = tile ? tile.dataset.pieceCell.split(',').map(Number) :
      [Math.floor(Math.max(...piece.cells.map(([col]) => col)) / 2),
        Math.floor(Math.max(...piece.cells.map(([, row]) => row)) / 2)];
    drag = { slot: index, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      touch: event.pointerType === 'touch', anchor: { x, y }, moved: false };
    // Touch already captures on the pressed tile, preserving its tap target.
    if (!drag.touch) slot.setPointerCapture(event.pointerId);
  });
  slot.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
      drag.moved = true;
      dragGhost.replaceChildren(piecePreview(state.pieces[index]));
    }
    previewPlacement(index, dragTarget(event));
  });
  slot.addEventListener('pointerup', event => {
    if (drag?.pointer !== event.pointerId) return;
    const { moved, touch } = drag;
    const destination = moved ? dragTarget(event) : -1;
    endDrag();
    if (!moved) {
      if (touch) selectPiece(index);
      return;
    }
    ignoreClick = true;
    if (destination >= 0) {
      selected = index;
      tryPlace(destination);
      if (selected !== null) renderSelection();
    }
  });
  for (const eventName of ['pointercancel', 'lostpointercapture']) {
    slot.addEventListener(eventName, event => {
      if (drag?.pointer !== event.pointerId) return;
      endDrag();
    });
  }
  slot.addEventListener('click', event => {
    if (ignoreClick && event.detail) return;
    if (aiming) {
      if (state.reward !== 'OP01') return;
      activeTarget = index;
      render();
      return;
    }
    selectPiece(index);
  });
  pieces.append(slot);
  return slot;
});

function piecePreview(piece) {
  const preview = document.createElement('span');
  preview.className = 'piece';
  preview.setAttribute('aria-hidden', 'true');
  for (const [x, y] of piece.cells) {
    const tile = document.createElement('span');
    tile.dataset.pieceCell = `${x},${y}`;
    tile.style.gridColumn = x + 1;
    tile.style.gridRow = y + 1;
    preview.append(tile);
  }
  return preview;
}

function renderSelection() {
  for (const [index, slot] of slots.entries()) {
    slot.setAttribute('aria-pressed', String(index === selected || (aiming && state.reward === 'OP01' && index === activeTarget)));
  }
}

function renderChoices() {
  choices.replaceChildren();
  for (const id of rewardSets[state.profile]) {
    const button = document.createElement('button');
    const title = document.createElement('strong');
    button.type = 'button';
    title.textContent = abilities[id].name;
    button.append(title, abilities[id].description);
    button.addEventListener('click', () => {
      commit(chooseReward(state, id));
      slots.find(slot => !slot.disabled)?.focus();
    });
    choices.append(button);
  }
}

function renderStats() {
  const stats = document.querySelector('#stats');
  stats.replaceChildren();
  const records = state.previous ? [state.previous, state] : [state];
  for (const [index, record] of records.entries()) {
    const row = document.createElement('p');
    const { hands, placement, maxCombo, lines, multiClears, special, activeUses, shown, startedAt, finishedAt } = record.stats;
    const elapsed = finishedAt === null ? '' : `・経過 ${Math.max(0, Math.round((finishedAt - startedAt) / 1000))}秒`;
    row.textContent = `ステージ${index + 1}　${hands}手${elapsed}・${record.score}点（配置 ${placement} / 消去 ${record.score - placement}）・最大コンボ ${maxCombo}・消去 ${lines}ライン（同時 ${multiClears}回、追加 ${special}マス）・能力使用 ${activeUses}回・提示 小/中/大 ${shown.join('/')}`;
    stats.append(row);
  }
}

function render() {
  const playing = state.phase === 'playing';
  const rescuing = state.phase === 'rescue';
  const rotation = state.reward === 'OP01';
  const activeReward = abilities[state.reward];
  document.querySelector('#progress').textContent =
    `ステージ ${state.stage}/2　得点 ${state.score} / ${state.goal}　コンボ ${state.combo}`;
  document.querySelector('#ability').textContent =
    `ミント・固有 ライン得点 +20% ／ ${state.reward === 'SC01' ? activeReward.name :
      ['ラインマスター Lv.1', activeReward?.name].filter(Boolean).join('、')}`;

  for (const [index, cell] of cells.entries()) {
    cell.classList.toggle('filled', Boolean(state.board[index]));
    cell.classList.toggle('active-target', aiming && !rotation && index === activeTarget);
    cell.setAttribute('aria-label',
      `${Math.floor(index / 8) + 1}行 ${index % 8 + 1}列、${state.board[index] ? '配置済み' : '空き'}`);
    cell.disabled = aiming ? rotation || !state.board[index] : !playing;
  }

  for (const [index, slot] of slots.entries()) {
    const piece = state.pieces[index];
    slot.disabled = !piece || (aiming ? !rotation : !playing);
    slot.setAttribute('aria-label', piece ? `ピース ${index + 1}、${piece.cells.length}マス` : `枠 ${index + 1}、使用済み`);
    slot.replaceChildren(piece ? piecePreview(aiming && rotation && index === activeTarget ? rotatedPiece(piece) : piece) : '使用済み');
  }
  renderSelection();

  document.querySelector('#play').hidden = !playing && !rescuing;
  rewardPanel.hidden = state.phase !== 'reward';
  if (!rewardPanel.hidden) renderChoices();

  activePanel.hidden = (!playing && !rescuing) || !state.charges;
  aim.textContent = state.charges ? `${activeReward.name}を使う（残り${state.charges}回）` : '';
  aim.hidden = aiming;
  confirm.hidden = cancel.hidden = !aiming;
  const canConfirm = activeTarget !== null &&
    (!rotation || rotatedPiece(state.pieces[activeTarget]) !== state.pieces[activeTarget]);
  confirm.disabled = !canConfirm;
  target.textContent = aiming ? (rotation ?
    (canConfirm ? '回転後の形状を表示中です。' : '回転で形が変わるピースを選んでください。') :
    (canConfirm ? '強調表示した1マスを消去します。' : '消去するブロックを選んでください。')) : '';

  const messages = {
    won: 'ステージ2クリア。',
    rescue: '置けるピースがありません。能力で続行できるか試せます。',
    lost: state.reason === 'draw' ? '盤面が埋まり、新しいピースを出せなくなりました。' : '置けるピースがなくなりました。',
    unproved: '解法を確認できるセットを生成できませんでした。最初から再試行できます。',
  };
  feedback.textContent = messages[state.phase] ?? (state.last ?
    `配置 +${state.last.placementPoints} ／ ${state.last.lines}ライン消去 +${state.last.linePoints}${state.last.special ? ' ／ 追加消去1マス' : ''}` : '');
  renderStats();
}

aim.addEventListener('click', () => {
  endDrag();
  aiming = true;
  selected = null;
  render();
  (state.reward === 'OP01' ? slots : cells).find(button => !button.disabled)?.focus();
});
cancel.addEventListener('click', () => {
  aiming = false;
  activeTarget = null;
  render();
  aim.focus();
});
confirm.addEventListener('click', () => {
  const updated = useActive(state, activeTarget);
  if (updated !== state) {
    commit(updated);
    (slots.find(slot => !slot.disabled) ?? document.querySelector('#restart')).focus();
  }
});

document.querySelector('#restart').addEventListener('click', () => commit(start(profile.value)));
document.querySelector('#storage').textContent = storageMessages[saved.status] ?? '';
if (saved.status === 'missing') {
  document.querySelector('#storage').textContent = storageMessages[storeSave(getStorage, state)] ?? '';
}
render();
