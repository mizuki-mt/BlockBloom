import { checkpoint, newProfile, openSave } from '../persistence/save';
import { abilities, abilityDescription, abilityIds, lockedIds, rarityOf, type ActiveId, type ManualId } from '../content/abilities';
import { characterIds, characters, type CharacterId } from '../content/characters';
import { difficulties, ruleNames, stages } from '../content/stages';
import type { Shape } from '../content/shapes';
import { placeOnBoard } from '../game/board';
import { activeIds, activeTargets, activeUses, advance, configureAbility, declineRescue, nextRules, place, previewActive, selectReward, startRun, useActive } from '../game/run';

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
    tile.dataset.anchor = `${x},${y}`;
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
  const difficultySelect = get<HTMLSelectElement>(document, '#difficulty');
  const availableDifficulty = (highest: number) => {
    const selected = Number(difficultySelect.value);
    difficultySelect.replaceChildren();
    for (const [id, difficulty] of difficulties.entries()) {
      const option = document.createElement('option');
      option.value = String(id);
      option.textContent = difficulty.name;
      option.disabled = id > highest;
      difficultySelect.append(option);
    }
    difficultySelect.value = String(Math.min(selected, highest));
  };
  availableDifficulty(0);
  const profile = get<HTMLElement>(document, '#character-abilities');
  const innate = get<HTMLElement>(document, '#innate-ability');
  const progress = get<HTMLProgressElement>(document, '#goal');
  const tray = get<HTMLElement>(document, '#tray');
  const stage = get<HTMLElement>(document, '#stage');
  const score = get<HTMLElement>(document, '#score');
  const combo = get<HTMLElement>(document, '#combo');
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

  let state = startRun(randomSeed());
  let progressData = newProfile();
  let storage: Awaited<ReturnType<typeof openSave>> | null = null;
  let pendingSave = Promise.resolve();
  let saveFailed = false;
  const saveStatus = get<HTMLElement>(document, '#save-status');
  const retry = get<HTMLButtonElement>(document, '#retry-save');
  const main = get<HTMLElement>(document, 'main');
  const catalog = get<HTMLElement>(document, '#catalog');
  const history = get<HTMLElement>(document, '#history');
  const motion = get<HTMLInputElement>(document, '#less-motion');
  const pause = get<HTMLDialogElement>(document, '#pause-menu');
  const pauseButton = get<HTMLButtonElement>(document, '#pause');

  function persist() {
    const session = state;
    const profile = progressData;
    pendingSave = pendingSave.then(async () => {
      if (!storage || saveFailed) return;
      try {
        const revision = await storage.write({ ...profile, revision: progressData.revision }, session);
        progressData = { ...progressData, revision };
      } catch (error) {
        saveFailed = true;
        saveStatus.hidden = false;
        saveStatus.textContent = error instanceof Error ? error.message : '保存できませんでした。';
        retry.hidden = false;
      }
    });
  }

  let clock: number | null = null;
  const clockActive = () => !document.hidden && !pause.open && !saveFailed &&
    !['won', 'lost', 'unproved'].includes(state.phase);

  function takeElapsed() {
    const now = performance.now();
    const elapsed = clock === null ? 0 : Math.max(0, Math.round(now - clock));
    clock = clockActive() ? now : null;
    return elapsed;
  }

  function update(next: typeof state, newRun = false) {
    if (saveFailed || next === state) return;
    const elapsed = takeElapsed();
    state = newRun ? next : { ...next, elapsedMs: state.elapsedMs + elapsed };
    clock = clockActive() ? clock ?? performance.now() : null;
    progressData = checkpoint(progressData, state);
    availableDifficulty(progressData.highest);
    persist();
  }

  let selected: number | null = null;
  let hover: number | null = null;
  let activeMode: ActiveId | null = null;
  let activeTarget: number | null = null;
  const activeName = (id: ActiveId) => id === 'iris' ? 'アイリスの再抽選' : abilities[id].name;
  const onBoard = (id: ActiveId | null) => id === 'SV02' || id === 'DS04';
  const onTray = (id: ActiveId | null) => id === 'OP01' || id === 'OP04' || id === 'OP03';

  function targetAbility(index: number) {
    activeTarget = index;
    render();
    const buttons = onTray(activeMode) ? pieceButtons : cells;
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
      if (onBoard(activeMode)) {
        targetAbility(index);
        return;
      }
      if (selected === null) return;
      const next = place(state, selected, index % 8, Math.floor(index / 8));
      if (next === state) {
        status.textContent = 'ここには配置できません。';
        return;
      }
      update(next);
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
  let drag: { id: number; x: number; y: number; ax: number; ay: number; moved: boolean } | null = null;
  function cancelDrag() {
    if (!drag) return;
    if (drag.moved) selected = null;
    drag = null;
    hover = null;
    paint();
  }
  function dragCell(event: PointerEvent, piece: Shape, ax: number, ay: number) {
    const box = board.getBoundingClientRect();
    const size = box.width / 8;
    const x = event.clientX - box.left;
    const y = event.clientY - box.top - (event.pointerType === 'touch' ? size : 0);
    if (x < 0 || y < 0 || x >= box.width || y >= box.height) return null;
    const col = Math.max(0, Math.min(7 - Math.max(...piece.cells.map(([dx]) => dx)), Math.floor(x / size) - ax));
    const row = Math.max(0, Math.min(7 - Math.max(...piece.cells.map(([, dy]) => dy)), Math.floor(y / size) - ay));
    return row * 8 + col;
  }
  const pieceButtons = Array.from({ length: 3 }, (_, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    let suppressClick = false;
    button.addEventListener('pointerdown', event => {
      suppressClick = false;
      if (drag || activeMode || state.phase !== 'playing' || saveFailed || event.button !== 0 || !event.isPrimary) return;
      const tile = (event.target as Element).closest<HTMLElement>('[data-anchor]');
      const [ax, ay] = tile?.dataset.anchor?.split(',').map(Number) ?? [0, 0];
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, ax, ay, moved: false };
      if (event.pointerType !== 'touch') button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointermove', event => {
      const piece = state.pieces[index];
      if (!piece || !drag || drag.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
      drag.moved = true;
      selected = index;
      hover = dragCell(event, piece, drag.ax, drag.ay);
      paint();
    });
    button.addEventListener('pointerup', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const moved = drag.moved;
      const piece = state.pieces[index];
      const destination = moved && piece ? dragCell(event, piece, drag.ax, drag.ay) : null;
      cancelDrag();
      if (!moved) return;
      suppressClick = true;
      if (destination !== null) {
        selected = index;
        cells[destination].click();
        selected = null;
        paint();
      }
    });
    for (const name of ['pointercancel', 'lostpointercapture']) {
      button.addEventListener(name, event => { if (drag?.id === (event as PointerEvent).pointerId) cancelDrag(); });
    }
    button.addEventListener('click', event => {
      if (suppressClick && event.detail) return;
      if (onTray(activeMode)) {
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
    const target = activeMode && activeTarget !== null ? previewActive(state, activeMode, activeTarget) : null;
    const removal = target && 'cells' in target ? target.cells : [];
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
    tray.hidden = state.phase !== 'playing' && !(state.phase === 'rescue' && onTray(activeMode));
    for (const [index, button] of cells.entries()) {
      const cell = state.board[index];
      button.disabled = activeMode && onBoard(activeMode) ? !previewActive(state, activeMode, index) :
        activeMode !== null || state.phase !== 'playing';
      button.dataset.cell = String(cell);
      button.setAttribute('aria-label',
        `${Math.floor(index / 8) + 1}行${index % 8 + 1}列、${['空き', '配置済み', '障害物'][cell]}`);
    }
    for (const [index, button] of pieceButtons.entries()) {
      const piece = state.pieces[index];
      const isTarget = activeMode !== null && onTray(activeMode) && activeTarget !== null && activeTarget >= 0 && activeTarget % 3 === index;
      const effect = isTarget && activeMode && activeTarget !== null ? previewActive(state, activeMode, activeTarget) : null;
      button.disabled = activeMode && onTray(activeMode) ?
        ![index, index + 3, index + 6].some(target => previewActive(state, activeMode!, target)) :
        activeMode !== null || !piece || state.phase !== 'playing';
      button.setAttribute('aria-pressed', String(isTarget || selected === index));
      button.setAttribute('aria-label', piece ? `ピース ${index + 1}、${piece.cells.length}マス` : `枠 ${index + 1}、使用済み`);
      const shown = effect && 'shape' in effect ? effect.shape : piece;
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
        update(selectReward(state, id));
        render();
        routes.querySelector('button')?.focus();
      });
      rewards.append(button);
    }

    activeControls.replaceChildren();
    if (state.phase === 'playing' || state.phase === 'rescue') {
      for (const id of activeIds) {
        if (id === 'iris' ? state.character !== 'CH04' : !state.levels[id]) continue;
        const button = document.createElement('button');
        const uses = activeUses(state, id);
        const available = activeTargets(id, id === 'iris' ? 1 : state.levels[id] ?? 0)
          .some(index => previewActive(state, id, index));
        button.type = 'button';
        button.dataset.active = id;
        button.textContent = `${activeName(id)} · 残り${uses}回`;
        button.disabled = activeMode !== null || !available;
        button.addEventListener('click', () => {
          selected = hover = null;
          activeMode = id;
          activeTarget = previewActive(state, id, -1) ? -1 : null;
          render();
          (onTray(id) ? pieceButtons : onBoard(id) ? cells : [confirm]).find(element => !element.disabled)?.focus();
        });
        activeControls.append(button);
      }
    }
    activePanel.hidden = activeMode === null;
    confirm.disabled = activeMode === null || activeTarget === null || !previewActive(state, activeMode, activeTarget);
    instructions.textContent = activeMode === 'SV04' ? '直前の配置を取り消します。'
      : activeMode === 'OP03' && state.levels.OP03 === 3 ? 'そのまま確定で全枠を再抽選します。残すピースは1つ選べます。'
      : activeMode === 'iris' || activeMode === 'OP03' ? '残りピースを再抽選します。'
      : onTray(activeMode) ? 'ピースを選び、変化後の形を確認してください。'
      : '対象位置を選び、消去範囲を確認してください。';
    if (activeMode === 'OP04' && activeTarget !== null && state.levels.OP04 === 3) {
      for (const [index, label] of ['単体', '横2連', '縦2連'].entries()) {
        const candidate = activeTarget % 3 + index * 3;
        const variant = document.createElement('button');
        variant.type = 'button';
        variant.textContent = label;
        variant.disabled = !previewActive(state, 'OP04', candidate);
        variant.setAttribute('aria-pressed', String(activeTarget === candidate));
        variant.addEventListener('click', () => targetAbility(candidate));
        instructions.append(' ', variant);
      }
    }

    routes.replaceChildren();
    if (state.phase === 'configure') {
      for (const id of activeIds) {
        if (id === 'iris' || !state.levels[id] || state.recharge.includes(id)) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${activeName(id)}の回数を増やす`;
        button.addEventListener('click', () => {
          update(configureAbility(state, id as ManualId));
          render();
          (routes.querySelector('button') ?? pieceButtons.find(item => !item.disabled))?.focus();
        });
        routes.append(button);
      }
    }
    if (state.phase === 'rescue' && activeMode === null) {
      const finish = document.createElement('button');
      finish.type = 'button';
      finish.textContent = state.automatic.redraw || state.automatic.stand ? '自動救済へ進む' : '救済せず終了';
      finish.addEventListener('click', () => {
        update(declineRescue(state));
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
        update(advance(state, rule));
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
      configure: state.recharge.length ? 'リチャージで追加する2つ目の能力を選んでください。' : 'リチャージの対象能力を選んでください。',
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
    catalog.replaceChildren();
    for (const id of abilityIds) {
      const item = document.createElement('li');
      const locked = lockedIds.some(candidate => candidate === id) && !progressData.unlocked.includes(id);
      item.textContent = `${abilities[id].name} · ${rarityOf(id)} · ${locked ? '未解放' :
        abilities[id].descriptions.map((description, index) => `Lv.${index + 1} ${description}`).join(' ／ ')}`;
      catalog.append(item);
    }
    history.replaceChildren();
    for (const result of progressData.history) {
      const item = document.createElement('li');
      item.textContent = `${characters[result.character].name} · ステージ${result.stage} · ${result.score}点${result.won ? ' · クリア' : ''}${result.elapsedMs === undefined ? '' : ` · ${Math.floor(result.elapsedMs / 1000)}秒`}`;
      history.append(item);
    }
    paint();
  }

  confirm.addEventListener('click', () => {
    if (activeMode === null || activeTarget === null) return;
    const next = useActive(state, activeMode, activeTarget);
    const failedDraw = !state.redrawLocked && next.redrawLocked;
    update(next);
    activeMode = activeTarget = null;
    render();
    if (failedDraw) status.textContent = '再抽選できませんでした。ピースと回数は保持されます。';
    (slots.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? activeControls.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? restart).focus();
  });
  cancel.addEventListener('click', () => {
    const mode = activeMode;
    activeMode = activeTarget = null;
    render();
    activeControls.querySelector<HTMLButtonElement>(`[data-active="${mode}"]`)?.focus();
  });
  restart.addEventListener('click', () => {
    if (saveFailed) return;
    if (state.phase !== 'won' && state.phase !== 'lost' && (state.score || state.stage > 1) &&
      !window.confirm('現在のランを終了して、最初から始めますか？')) return;
    progressData = { ...progressData, checkpoint: 0, resultSaved: false };
    update(startRun(randomSeed(), characterSelect.value as CharacterId, Number(difficultySelect.value), progressData.unlocked), true);
    selected = hover = null;
    activeMode = activeTarget = null;
    render();
  });
  new ResizeObserver(paint).observe(canvas);
  window.addEventListener('resize', () => { cancelDrag(); paint(); });
  function saveElapsed() {
    const elapsed = takeElapsed();
    if (!elapsed || saveFailed || !['playing', 'configure', 'reward', 'stage-clear', 'rescue'].includes(state.phase)) return;
    state = { ...state, elapsedMs: state.elapsedMs + elapsed };
    // An untouched launch must not claim the shared save slot.
    if (progressData.revision > 0 || state.stage > 1 || state.score > 0) persist();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelDrag();
    saveElapsed();
  });
  pause.addEventListener('close', () => { takeElapsed(); });
  retry.addEventListener('click', () => {
    saveFailed = false;
    retry.hidden = saveStatus.hidden = true;
    persist();
  });
  pauseButton.addEventListener('click', () => {
    cancelDrag();
    selected = hover = null;
    activeMode = activeTarget = null;
    render();
    pause.showModal();
    saveElapsed();
  });
  motion.addEventListener('change', () => {
    progressData = { ...progressData, reducedMotion: motion.checked };
    persist();
  });
  main.inert = true;
  void (async () => {
    try {
      storage = await openSave();
      const saved = await storage.read();
      if (saved) {
        state = saved.run;
        progressData = saved.profile;
        characterSelect.value = state.character;
      }
    } catch (error) {
      storage = null;
      saveStatus.hidden = false;
      saveStatus.textContent = `保存データを読み込めません。既存データを保護して試遊を続けます。 ${error instanceof Error ? error.message : ''}`;
    } finally {
      motion.checked = progressData.reducedMotion;
      availableDifficulty(progressData.highest);
      clock = clockActive() ? performance.now() : null;
      main.inert = false;
      render();
    }
  })();
}
