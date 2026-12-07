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
  SC02: { name: 'ブロックマスター', tags: ['placement'], descriptions:
    ['配置点 +30%', '配置点 +60%', '配置点 +90%。5マス以上で固定20点'] },
  SC03: { name: 'マルチブラスト', tags: ['line', 'multi'], descriptions:
    ['同時2ライン以上の消去点 +30%', '同時2ライン以上の消去点 +50%',
      '同時2ライン以上の消去点 +70%。3ライン以上はさらに +30%'] },
  SC04: { name: 'プレシジョン', tags: ['line', 'combo'], descriptions:
    ['1ラインのみの消去点 +50%', '1ラインのみの消去点 +80%', '1ラインのみの消去点 +110%と固定50点'] },
  SC05: { name: 'パーフェクトクリア', tags: ['clear'], descriptions:
    ['全消去で固定500点', '全消去で固定800点', '全消去で固定1200点。各ステージ初回はさらに300点'] },
  CB02: { name: 'コンボキープ', tags: ['combo'], descriptions:
    ['猶予 +1手', '猶予 +2手', '猶予 +3手。非消去2手以上から継続すると固定100点'] },
  CB03: { name: 'コンボフィーバー', tags: ['combo'], descriptions:
    ['5コンボごとに固定150点', '5コンボごとに固定250点', '5コンボごとに固定400点。10コンボごとにさらに400点'] },
  CB04: { name: 'クイックスタート', tags: ['combo'], descriptions:
    ['2コンボから開始', '3コンボから開始', '4コンボから開始。開始時に固定100点'] },
  CB05: { name: 'オーバードライブ', tags: ['combo'], descriptions:
    ['コンボ倍率の上限2.5倍', 'コンボ倍率の上限3倍', 'コンボ倍率の上限3.5倍。上限到達時は消去点 +20%'] },
  BL03: { name: 'ラージブースト', tags: ['placement', 'multi'], descriptions:
    ['大型の抽選ウェイト +10', '大型の抽選ウェイト +20', '大型の抽選ウェイト +30、大型の配置点 +50%'] },
  OP02: { name: 'オペレーションボーナス', tags: ['control'], descriptions:
    ['手動能力後の次回消去点 +40%', '手動能力後の次回消去点 +70%', '手動能力後の次回消去点 +100%と固定100点'] },
  SV03: { name: 'リカバリー', tags: ['rescue'], descriptions:
    ['配置不能時に自動再抽選1回/ステージ', '配置不能時に自動再抽選2回/ステージ',
      '配置不能時に自動再抽選3回/ステージ。救済後の次回消去に固定100点'] },
  SV05: { name: 'ラストスタンド', tags: ['rescue', 'clear'], descriptions:
    ['配置不能時に横1列を消去、1回/ステージ', '配置不能時に横2列を消去、1回/ステージ',
      '配置不能時に横3列と縦1列を消去、1回/ステージ'] },
} as const;

export type AbilityId = keyof typeof abilities;
export type ActiveId = 'OP01' | 'SV02';
export type Levels = Readonly<Partial<Record<AbilityId, number>>>;
export const abilityIds = Object.keys(abilities) as AbilityId[];

export function abilityDescription(id: AbilityId, level: number) {
  return abilities[id].descriptions[level - 1];
}

export type Rarity = 'C' | 'R' | 'E';
const rare = new Set<AbilityId>(['SC04', 'CB03', 'CB04', 'SV03']);
const epic = new Set<AbilityId>(['SC05', 'CB05', 'SV05']);

export function rarityOf(id: AbilityId): Rarity {
  return epic.has(id) ? 'E' : rare.has(id) ? 'R' : 'C';
}
