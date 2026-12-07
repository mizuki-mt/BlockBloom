import type { AbilityId } from './abilities';

export const characters = {
  CH01: { name: 'ミント', initial: 'SC01', tags: ['line', 'placement'], innate: 'ライン得点 +20%' },
  CH02: { name: 'ソル', initial: 'CB01', tags: ['combo'], innate: '5コンボ到達ごとに固定150点' },
} as const satisfies Record<string, { name: string; initial: AbilityId; tags: readonly string[]; innate: string }>;

export type CharacterId = keyof typeof characters;
export const characterIds = Object.keys(characters) as CharacterId[];
