import type { AbilityId } from './abilities';

export const characters = {
  CH01: { name: 'ミント', initial: 'SC01', tags: ['line', 'placement'], innate: 'ライン得点 +20%' },
  CH02: { name: 'ソル', initial: 'CB01', tags: ['combo'], innate: '5コンボ到達ごとに固定150点' },
  CH03: { name: 'アクア', initial: 'SC03', tags: ['multi', 'line'], innate: '3ライン以上の同時消去で固定300点' },
  CH04: { name: 'アイリス', initial: 'OP01', tags: ['control', 'rescue'], innate: '残りピースを再抽選、1回/ステージ' },
  CH05: { name: 'ロゼ', initial: 'DS01', tags: ['clear', 'multi'], innate: '累計5ライン消去ごとに追加1マス消去' },
} as const satisfies Record<string, { name: string; initial: AbilityId; tags: readonly string[]; innate: string }>;

export type CharacterId = keyof typeof characters;
export const characterIds = Object.keys(characters) as CharacterId[];
