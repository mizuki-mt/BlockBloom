export const abilities = {
  SC01: { name: 'ラインマスター', tags: ['line', 'multi'], descriptions:
    ['ライン得点 +30%', 'ライン得点 +50%', 'ライン得点 +70%。同時2ライン以上はさらに +20%'] },
  CB01: { name: 'コンボマスター', tags: ['combo'], descriptions:
    ['コンボ倍率の増加分 +20%', 'コンボ倍率の増加分 +35%', 'コンボ倍率の増加分 +50%、猶予 +1手'] },
  DS01: { name: 'チェインブラスト', tags: ['line', 'multi', 'clear'], descriptions:
    ['同時2ライン以上で追加1マス消去', '同時2ライン以上で追加2マス消去',
      '同時2ライン以上で追加3マス消去。1ラインでも追加1マス消去'] },
  BL01: { name: 'スモールブースト', tags: ['combo', 'placement'], descriptions:
    ['小型の抽選ウェイト +15', '小型の抽選ウェイト +30', '小型の抽選ウェイト +45、小型の配置点 +50%'] },
  OP01: { name: 'ローテーション', tags: ['control'], descriptions:
    ['時計回りに90度回転、1回/ステージ', '時計回りに90度回転、2回/ステージ',
      '時計回りに90度回転、3回/ステージ。最初の有効な回転は無料'] },
  SV02: { name: 'エマージェンシー', tags: ['control', 'rescue', 'clear'], descriptions:
    ['指定の通常ブロックを消去、1回/ステージ', '指定の通常ブロックを消去、2回/ステージ',
      '指定と隣接の通常ブロックを最大2マス消去、3回/ステージ'] },
} as const;

export type AbilityId = keyof typeof abilities;
export type ActiveId = 'OP01' | 'SV02';
export type Levels = Readonly<Partial<Record<AbilityId, number>>>;
export const abilityIds = Object.keys(abilities) as AbilityId[];

export function abilityDescription(id: AbilityId, level: number) {
  return abilities[id].descriptions[level - 1];
}
