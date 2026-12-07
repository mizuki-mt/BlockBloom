import { abilities, abilityDescription, abilityIds, rarityOf, type ActiveId } from '../content/abilities';
import { characterIds, characters, type CharacterId } from '../content/characters';
import { ruleNames, stages } from '../content/stages';
import type { Shape } from '../content/shapes';
import { placeOnBoard } from '../game/board';
import { activeUses, advance, declineRescue, nextRules, place, previewActive, selectReward, startRun, useActive } from '../game/run';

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
  const rewards = get<HTMLElement>(document, '#rewards');
  const loadout = get<HTMLElement>(document, '#loadout');
  const activeControls = get<HTMLElement>(document, '#active-controls');
  const activePanel = get<HTMLElement>(document, '#active-target');
  const confirm = get<HTMLButtonElement>(document, '#confirm-ability');
  const cancel = get<HTMLButtonElement>(document, '#cancel-ability');
  const instructions = get<HTMLElement>(document, '#active-instructions');
  const restart = get<HTMLButtonElement>(document, '#restart');
  const characterSelect = get<HTMLSelectElement>(document, '#character');
  for (const id of characterIds) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = characters[id].name;
    characterSelect.append(option);
  }
  const profile = get<HTMLElement>(document, '#character-abilities');
  const innate = get<HTMLElement>(document, '#innate-ability');
  const progress = get<HTMLProgressElement>(document, '#goal');
  const tray = get<HTMLElement>(document, '#tray');
  const stage = get<HTMLElement>(document, '#stage');
  const score = get<HTMLElement>(document, '#score');
  const combo = get<HTMLElement>(document, '#combo');
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

  let state = startRun(randomSeed());
  let selected: number | null = null;
  let hover: number | null = null;
  let activeMode: ActiveId | null = null;
  let activeTarget: number | null = null;

  function targetAbility(index: number) {
    activeTarget = index;
    render();
    const buttons = activeMode === 'OP01' ? pieceButtons : cells;
    buttons[index]?.focus({ preventScroll: true });
  }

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
      if (activeMode === 'SV02') {
        targetAbility(index);
        return;
      }
      if (selected === null) return;
      const next = place(state, selected, index % 8, Math.floor(index / 8));
      if (next === state) {
        status.textContent = 'ここには配置できません。';
        return;
      }
      state = next;
      selected = null;
      render();
      (rewards.querySelector('button') ?? routes.querySelector('button') ?? slots.querySelector('button:not(:disabled)') ??
        activeControls.querySelector('button:not(:disabled)') ?? restart).focus();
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
      if (activeMode === 'OP01') {
        targetAbility(index);
        return;
      }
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
    const target = activeMode === 'SV02' && activeTarget !== null ? previewActive(state, 'SV02', activeTarget) : null;
    const removal = target?.kind === 'SV02' ? target.cells : [];
    const preview = new Set(piece && hover !== null ?
      piece.cells.filter(([dx, dy]) => x + dx < 8 && y + dy < 8)
        .map(([dx, dy]) => (y + dy) * 8 + x + dx) : []);

    for (const [index, value] of state.board.entries()) {
      const left = (index % 8) * cell + 1;
      const top = Math.floor(index / 8) * cell + 1;
      ctx.fillStyle = (forecast?.cleared.has(index) || removal.includes(index)) ? '#ead187' :
        preview.has(index) ? (forecast ? '#77bfa5' : '#b16d62') : ['#213d36', '#9edec0', '#875c43'][value];
      ctx.fillRect(left, top, cell - 2, cell - 2);
      if (value === 2 || removal.includes(index) || (preview.has(index) && !forecast)) {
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
    tray.hidden = state.phase !== 'playing' && !(state.phase === 'rescue' && activeMode === 'OP01');
    for (const [index, button] of cells.entries()) {
      const cell = state.board[index];
      button.disabled = activeMode === 'SV02' ? !previewActive(state, 'SV02', index) :
        activeMode !== null || state.phase !== 'playing';
      button.dataset.cell = String(cell);
      button.setAttribute('aria-label',
        `${Math.floor(index / 8) + 1}行${index % 8 + 1}列、${['空き', '配置済み', '障害物'][cell]}`);
    }
    for (const [index, button] of pieceButtons.entries()) {
      const piece = state.pieces[index];
      const isTarget = activeMode === 'OP01' && activeTarget === index;
      const effect = isTarget ? previewActive(state, 'OP01', index) : null;
      button.disabled = activeMode === 'OP01' ? !previewActive(state, 'OP01', index) :
        activeMode !== null || !piece || state.phase !== 'playing';
      button.setAttribute('aria-pressed', String(isTarget || selected === index));
      button.setAttribute('aria-label', piece ? `ピース ${index + 1}、${piece.cells.length}マス` : `枠 ${index + 1}、使用済み`);
      const shown = effect?.kind === 'OP01' ? effect.shape : piece;
      button.replaceChildren(shown ? previewIcon(document, shown) : '使用済み');
    }
    const character = characters[state.character];
    profile.textContent = `${character.name}の能力`;
    innate.textContent = `固有能力 · ${character.innate}`;
    loadout.replaceChildren();
    for (const id of abilityIds) {
      const level = state.levels[id];
      if (!level) continue;
      const item = document.createElement('li');
      item.textContent = `${abilities[id].name} Lv.${level} · ${abilityDescription(id, level)}`;
      loadout.append(item);
    }

    rewards.replaceChildren();
    for (const id of state.rewards) {
      const button = document.createElement('button');
      button.type = 'button';
      const level = (state.levels[id] ?? 0) + 1;
      button.textContent = `${abilities[id].name} Lv.${level} · ${rarityOf(id)} · ${abilityDescription(id, level)}`;
      button.addEventListener('click', () => {
        state = selectReward(state, id);
        render();
        routes.querySelector('button')?.focus();
      });
      rewards.append(button);
    }

    activeControls.replaceChildren();
    if (state.phase === 'playing' || state.phase === 'rescue') {
      for (const id of ['OP01', 'SV02'] as const) {
        if (!state.levels[id]) continue;
        const button = document.createElement('button');
        const uses = activeUses(state, id);
        const available = id === 'OP01' ? state.pieces.some((_, index) => previewActive(state, id, index))
          : state.board.some((_, index) => previewActive(state, id, index));
        button.type = 'button';
        button.dataset.active = id;
        button.textContent = `${abilities[id].name} · 残り${uses}回`;
        button.disabled = activeMode !== null || !available;
        button.addEventListener('click', () => {
          selected = hover = null;
          activeMode = id;
          render();
          (id === 'OP01' ? pieceButtons : cells).find(element => !element.disabled)?.focus();
        });
        activeControls.append(button);
      }
    }
    activePanel.hidden = activeMode === null;
    confirm.disabled = activeMode === null || activeTarget === null || !previewActive(state, activeMode, activeTarget);
    instructions.textContent = activeMode === 'OP01' ? 'ピースを選び、回転後の形を確認してください。'
      : '消すブロックを選び、対象を確認してください。';

    routes.replaceChildren();
    if (state.phase === 'rescue' && activeMode === null) {
      const finish = document.createElement('button');
      finish.type = 'button';
      finish.textContent = state.automatic.redraw || state.automatic.stand ? '自動救済へ進む' : '救済せず終了';
      finish.addEventListener('click', () => {
        state = declineRescue(state);
        render();
        restart.focus();
      });
      routes.append(finish);
    }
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
      reward: 'ステージクリア。報酬を1つ選んでください。',
      rescue: '置けるピースがありません。使える手動能力を選んでください。',
      'stage-clear': 'ステージクリア。次のステージへ進めます。',
      won: `全ステージクリア。累計 ${total}点。`,
      lost: state.handsLeft === 0 ? `手数を使い切りました。累計 ${total}点。`
        : `置けるピースがありません。累計 ${total}点。`,
      unproved: '解法を確認できるセットを生成できませんでした。最初から再試行できます。',
    };
    const last = state.last;
    const additions = last?.extra ? ` ／ 追加消去 ${last.extra}マス` : '';
    const fixed = last?.fixedPoints ? ` ／ 固定加点 +${last.fixedPoints}` : '';
    const rescue = state.lastRescue === 'redraw' ? 'リカバリーで残りピースを再抽選しました。'
      : state.lastRescue === 'stand' ? 'ラストスタンドで盤面を消去しました。' : '';
    status.textContent = state.phase === 'playing' ? (rescue || (last ?
      `配置 +${last.placedPoints} ／ ${last.lines}ライン消去 +${last.linePoints}${additions}${fixed}` : ''))
      : messages[state.phase];
    paint();
  }

  confirm.addEventListener('click', () => {
    if (activeMode === null || activeTarget === null) return;
    state = useActive(state, activeMode, activeTarget);
    activeMode = activeTarget = null;
    render();
    (slots.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? activeControls.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? restart).focus();
  });
  cancel.addEventListener('click', () => {
    const mode = activeMode;
    activeMode = activeTarget = null;
    render();
    activeControls.querySelector<HTMLButtonElement>(`[data-active="${mode}"]`)?.focus();
  });
  restart.addEventListener('click', () => {
    state = startRun(randomSeed(), characterSelect.value as CharacterId);
    selected = hover = null;
    activeMode = activeTarget = null;
    render();
  });
  new ResizeObserver(paint).observe(canvas);
  window.addEventListener('resize', paint);
  render();
}
