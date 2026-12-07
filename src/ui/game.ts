import { ruleNames, stages } from '../content/stages';
import type { Shape } from '../content/shapes';
import { placeOnBoard } from '../game/board';
import { advance, nextRules, place, startRun } from '../game/run';

function get<T extends Element>(document: Document, selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

function previewIcon(document: Document, piece: Shape) {
  const icon = document.createElement('span');
  icon.className = 'piece';
  icon.setAttribute('aria-hidden', 'true');
  for (const [x, y] of piece.cells) {
    const tile = document.createElement('span');
    tile.style.gridColumn = String(x + 1);
    tile.style.gridRow = String(y + 1);
    icon.append(tile);
  }
  return icon;
}

export function mount(document: Document) {
  const canvas = get<HTMLCanvasElement>(document, 'canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');
  const board = get<HTMLElement>(document, '#cells');
  const slots = get<HTMLElement>(document, '#slots');
  const status = get<HTMLElement>(document, '#status');
  const routes = get<HTMLElement>(document, '#routes');
  const restart = get<HTMLButtonElement>(document, '#restart');
  const progress = get<HTMLProgressElement>(document, '#goal');
  const tray = get<HTMLElement>(document, '#tray');
  const stage = get<HTMLElement>(document, '#stage');
  const score = get<HTMLElement>(document, '#score');
  const combo = get<HTMLElement>(document, '#combo');
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

  let state = startRun(randomSeed());
  let selected: number | null = null;
  let hover: number | null = null;

  const cells = Array.from({ length: 64 }, (_, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('pointerenter', () => { hover = index; paint(); });
    button.addEventListener('focus', () => {
      if (!button.matches(':focus-visible')) return;
      hover = index;
      paint();
    });
    button.addEventListener('click', () => {
      if (selected === null) return;
      const next = place(state, selected, index % 8, Math.floor(index / 8));
      if (next === state) {
        status.textContent = 'ここには配置できません。';
        return;
      }
      state = next;
      selected = null;
      render();
      (routes.querySelector('button') ?? slots.querySelector('button:not(:disabled)') ?? restart).focus();
    });
    board.append(button);
    return button;
  });
  board.addEventListener('pointerleave', () => { hover = null; paint(); });
  board.addEventListener('focusout', event => {
    if (!(event.relatedTarget instanceof Node) || !board.contains(event.relatedTarget)) {
      hover = null;
      paint();
    }
  });
  const pieceButtons = Array.from({ length: 3 }, (_, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', event => {
      selected = index;
      for (const [slot, element] of pieceButtons.entries()) {
        element.setAttribute('aria-pressed', String(slot === index));
      }
      if (event.detail === 0) {
        cells.find((_, cell) => !state.board[cell])?.focus({ preventScroll: true });
      }
      paint();
    });
    slots.append(button);
    return button;
  });

  function paint() {
    const ctx = context;
    if (!ctx) return;
    const size = canvas.clientWidth;
    if (size === 0) return;
    const pixels = Math.round(size * window.devicePixelRatio);
    if (canvas.width !== pixels || canvas.height !== pixels) canvas.width = canvas.height = pixels;
    const cell = pixels / 8;
    ctx.clearRect(0, 0, pixels, pixels);

    const piece = selected === null ? null : state.pieces[selected];
    const x = hover === null ? -1 : hover % 8;
    const y = hover === null ? -1 : Math.floor(hover / 8);
    const forecast = piece ? placeOnBoard(state.board, piece, x, y) : null;
    const preview = new Set(piece && hover !== null ?
      piece.cells.filter(([dx, dy]) => x + dx < 8 && y + dy < 8)
        .map(([dx, dy]) => (y + dy) * 8 + x + dx) : []);

    for (const [index, value] of state.board.entries()) {
      const left = (index % 8) * cell + 1;
      const top = Math.floor(index / 8) * cell + 1;
      ctx.fillStyle = forecast?.cleared.has(index) ? '#ead187' :
        preview.has(index) ? (forecast ? '#77bfa5' : '#b16d62') : ['#213d36', '#9edec0', '#875c43'][value];
      ctx.fillRect(left, top, cell - 2, cell - 2);
      if (value === 2 || (preview.has(index) && !forecast)) {
        ctx.strokeStyle = '#fff1dd';
        ctx.beginPath();
        ctx.moveTo(left + cell * 0.25, top + cell * 0.25);
        ctx.lineTo(left + cell * 0.75, top + cell * 0.75);
        ctx.moveTo(left + cell * 0.75, top + cell * 0.25);
        ctx.lineTo(left + cell * 0.25, top + cell * 0.75);
        ctx.stroke();
      }
    }
  }

  function render() {
    stage.textContent = `ステージ ${state.stage}/${stages.length}　${ruleNames[state.rule]}` +
      (state.handsLeft === null ? '' : `　残り${state.handsLeft}手`);
    score.textContent = `${state.score.toLocaleString('ja-JP')} / ${state.goal.toLocaleString('ja-JP')}`;
    combo.textContent = `コンボ ${state.combo}`;
    progress.max = state.goal;
    progress.value = Math.min(state.score, state.goal);
    tray.hidden = state.phase !== 'playing';
    for (const [index, button] of cells.entries()) {
      const cell = state.board[index];
      button.disabled = state.phase !== 'playing';
      button.dataset.cell = String(cell);
      button.setAttribute('aria-label',
        `${Math.floor(index / 8) + 1}行${index % 8 + 1}列、${['空き', '配置済み', '障害物'][cell]}`);
    }
    for (const [index, button] of pieceButtons.entries()) {
      const piece = state.pieces[index];
      button.disabled = !piece || state.phase !== 'playing';
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', piece ? `ピース ${index + 1}、${piece.cells.length}マス` : `枠 ${index + 1}、使用済み`);
      button.replaceChildren(piece ? previewIcon(document, piece) : '使用済み');
    }
    routes.replaceChildren();
    for (const rule of nextRules(state)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `次へ · ${ruleNames[rule]}`;
      button.addEventListener('click', () => {
        state = advance(state, rule);
        selected = hover = null;
        render();
        pieceButtons.find(element => !element.disabled)?.focus();
      });
      routes.append(button);
    }
    const total = (state.banked + state.score).toLocaleString('ja-JP');
    const messages = {
      'stage-clear': 'ステージクリア。次のステージへ進めます。',
      won: `全ステージクリア。累計 ${total}点。`,
      lost: state.handsLeft === 0 ? `手数を使い切りました。累計 ${total}点。`
        : `置けるピースがありません。累計 ${total}点。`,
      unproved: '解法を確認できるセットを生成できませんでした。最初から再試行できます。',
    };
    status.textContent = state.phase === 'playing' ? (state.last ?
      `配置 +${state.last.placedPoints} ／ ${state.last.lines}ライン消去 +${state.last.linePoints}` : '')
      : messages[state.phase];
    paint();
  }

  restart.addEventListener('click', () => {
    state = startRun(randomSeed());
    selected = hover = null;
    render();
  });
  new ResizeObserver(paint).observe(canvas);
  window.addEventListener('resize', paint);
  render();
}
