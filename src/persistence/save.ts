import { abilityIds, type AbilityId } from '../content/abilities';
import { characterIds, type CharacterId } from '../content/characters';
import { shapes } from '../content/shapes';
import type { Run } from '../game/run';

type Frame = Omit<Run, 'undo' | 'pieces'> & { pieces: readonly (string | null)[] };
type StoredRun = Frame & { undo: Frame | null };
export interface Profile {
  revision: number;
  highest: number;
  unlocked: AbilityId[];
  large: number;
  checkpoint: number;
  resultSaved: boolean;
  reducedMotion: boolean;
  history: { character: CharacterId; stage: number; score: number; won: boolean; elapsedMs?: number }[];
}
export const newProfile = (): Profile => ({ revision: 0, highest: 0, unlocked: [], large: 0,
  checkpoint: 0, resultSaved: false, reducedMotion: false, history: [] });

function pack(state: Omit<Run, 'undo'>): Frame {
  return { ...state, pieces: state.pieces.map(piece => piece?.id ?? null) };
}
function unpack(frame: Frame): Omit<Run, 'undo'> {
  const phases = ['configure', 'playing', 'reward', 'stage-clear', 'rescue', 'won', 'lost', 'unproved'];
  if (!frame || (frame.elapsedMs !== undefined && (!Number.isSafeInteger(frame.elapsedMs) || frame.elapsedMs < 0)) || !characterIds.includes(frame.character) || !phases.includes(frame.phase) ||
      !['normal', 'obstacles', 'limited', 'combo'].includes(frame.rule) ||
      !Array.isArray(frame.board) || frame.board.length !== 64 || frame.board.some(cell => ![0, 1, 2].includes(cell)) ||
      !Array.isArray(frame.pieces) || ![0, 3].includes(frame.pieces.length) ||
      !Number.isInteger(frame.stage) || frame.stage < 1 || frame.stage > 10 ||
      !Number.isInteger(frame.difficulty) || frame.difficulty < 0 || frame.difficulty > 3 ||
      !Array.isArray(frame.rewards) || !frame.rewards.every(id => abilityIds.includes(id)) ||
      !Array.isArray(frame.unlocked) || !frame.unlocked.every(id => abilityIds.includes(id)) ||
      !Array.isArray(frame.recharge) || !frame.active || !frame.automatic || !frame.levels ||
      !Object.entries(frame.levels).every(([id, level]) => abilityIds.includes(id as AbilityId) &&
        Number.isInteger(level) && level >= 1 && level <= 3) ||
      ![frame.seed, frame.rewardSeed, frame.score, frame.combo, frame.banked, frame.linesTotal, frame.goal,
        frame.peakCombo, frame.activeUsed, frame.largePlaced, frame.misses].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('保存データが破損しています。');
  }
  const pieces = frame.pieces.map(id => {
    if (id === null) return null;
    const piece = shapes.find(candidate => candidate.id === id);
    if (!piece) throw new Error('保存データに不明なピースがあります。');
    return piece;
  });
  return { ...frame, elapsedMs: frame.elapsedMs ?? 0, pieces };
}

export function checkpoint(profile: Profile, run: Run): Profile {
  const terminal = run.phase === 'won' || run.phase === 'lost';
  if (run.phase !== 'reward' && run.phase !== 'stage-clear' && !terminal) return profile;
  if (terminal && profile.resultSaved) return profile;
  const next = { ...profile, large: profile.large + Math.max(0, run.largePlaced - profile.checkpoint),
    checkpoint: run.largePlaced };
  const earned: [AbilityId, boolean][] = [
    ['DS03', run.clearedCross], ['OP04', next.large >= 20], ['SV04', run.activeUsed >= 3],
    ['SC05', run.emptyClear], ['CB05', run.peakCombo >= 10], ['SV05', run.stageFive],
  ];
  next.unlocked = [...new Set([...profile.unlocked, ...earned.filter(([, met]) => met).map(([id]) => id)])];
  if (terminal) {
    next.resultSaved = true;
    if (run.phase === 'won') next.highest = Math.max(profile.highest, Math.min(3, run.difficulty + 1));
    next.history = [{ character: run.character, stage: run.stage, score: run.banked + run.score,
      won: run.phase === 'won', elapsedMs: run.elapsedMs }, ...profile.history].slice(0, 50);
  }
  return next;
}

export async function openSave() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('block-bloom', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('save');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('別タブを閉じて再読み込みしてください。'));
  });
  return {
    async read(): Promise<{ profile: Profile; run: Run } | null> {
      const data = await new Promise<{ version: number; profile: Profile; run: StoredRun } | undefined>((resolve, reject) => {
        const request = db.transaction('save').objectStore('save').get('current');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (!data) return null;
      if (data.version !== 1) throw new Error('未対応の保存データです。');
      const p = data.profile;
      if (!p || ![p.revision, p.highest, p.large, p.checkpoint].every(n => Number.isSafeInteger(n) && n >= 0) ||
          p.highest > 3 || !Array.isArray(p.history) || !Array.isArray(p.unlocked) ||
          !p.unlocked.every(id => abilityIds.includes(id))) throw new Error('保存データが破損しています。');
      const { undo, ...current } = data.run;
      return { profile: p, run: { ...unpack(current), undo: undo ? unpack(undo) : null } };
    },
    async write(profile: Profile, run: Run) {
      return new Promise<number>((resolve, reject) => {
        const tx = db.transaction('save', 'readwrite');
        const store = tx.objectStore('save');
        const request = store.get('current');
        const revision = profile.revision + 1;
        request.onsuccess = () => {
          if (request.result ? request.result.version !== 1 || request.result.profile?.revision !== profile.revision : profile.revision !== 0) {
            reject(new Error('別タブで更新されました。再読み込みしてください。'));
            tx.abort();
            return;
          }
          const { undo, ...state } = run;
          store.put({ version: 1, profile: { ...profile, revision }, run: { ...pack(state), undo: undo ? pack(undo) : null } }, 'current');
        };
        tx.oncomplete = () => resolve(revision);
        tx.onabort = () => reject(tx.error ?? new Error('保存できませんでした。'));
      });
    },
  };
}
