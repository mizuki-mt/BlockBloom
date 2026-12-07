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
  DS02: { name: 'コーナーブレイク', tags: ['line', 'clear'], descriptions:
    ['累計4ラインごとに角付近1マス消去', '累計3ラインごとに角付近1マス消去', '累計2ラインごとに角付近2マス消去'] },
  DS03: { name: 'クロスバースト', tags: ['line', 'multi', 'clear'], descriptions:
    ['縦横の交差点周辺3×3を消去', '縦横の交差点周辺5×5を消去', '縦横の交差点周辺7×7を消去。成功時に固定200点'] },
  DS04: { name: 'ボム', tags: ['control', 'rescue', 'clear'], descriptions:
    ['指定2×2を消去、1回/ステージ', '指定3×3を消去、1回/ステージ', '指定3×3と外周2マスを消去、2回/ステージ'] },
  DS05: { name: 'ブロックウェーブ', tags: ['combo', 'clear'], descriptions:
    ['5コンボごとに横1列を消去', '4コンボごとに横1列を消去', '3コンボごとに横1列と隣接行の2マスを消去'] },
  BL02: { name: 'ミドルブースト', tags: ['placement'], descriptions:
    ['中型の抽選ウェイト +15', '中型の抽選ウェイト +30', '中型の抽選ウェイト +45、中型の配置点 +50%'] },
  BL04: { name: 'バラエティ', tags: ['placement', 'control'], descriptions:
    ['セット内で既出の形状系統の重み0.7倍', '既出の重み0.4倍', '既出の重み0.1倍。異なる3種を使い切ると固定50点'] },
  BL05: { name: 'スマートドロー', tags: ['placement', 'control', 'rescue'], descriptions:
    ['占有率50%以上で小型ウェイト +15', '占有率50%以上で小型ウェイト +30',
      '占有率50%以上で小型ウェイト +45、75%以上ではさらに +20'] },
  OP03: { name: 'リロール', tags: ['control', 'rescue'], descriptions:
    ['残りピースを再抽選、1回/ステージ', '残りピースを再抽選、2回/ステージ', '残りピースを再抽選、3回/ステージ。1個保持可能'] },
  OP04: { name: 'モーフィング', tags: ['control', 'rescue'], descriptions:
    ['ピースを単体に変更、1回/ステージ', 'ピースを単体に変更、2回/ステージ', 'ピースを単体か2連に変更、3回/ステージ'] },
  OP05: { name: 'リチャージ', tags: ['control'], descriptions:
    ['選択した手動能力の回数 +1', '選択した手動能力の回数 +2', '選択した手動能力の回数 +3。別の手動能力にも +1'] },
  SV01: { name: 'ピンチブースト', tags: ['rescue'], descriptions:
    ['占有率75%以上でライン得点 +30%', '占有率75%以上でライン得点 +50%',
      '占有率75%以上でライン得点 +70%、90%以上ならさらに +30%'] },
  SV04: { name: 'リワインド', tags: ['control', 'rescue'], descriptions:
    ['直前の配置を取り消す、1回/ステージ', '直前の配置を取り消す、2回/ステージ',
      '直前の配置を取り消す、3回/ステージ。次回の消去点 +20%'] },
} as const;

export type AbilityId = keyof typeof abilities;
export const manualIds = ['OP01', 'SV02', 'DS04', 'OP03', 'OP04', 'SV04'] as const;
export type ManualId = typeof manualIds[number];
export type ActiveId = ManualId | 'iris';
export const lockedIds = ['DS03', 'OP04', 'SV04', 'SC05', 'CB05', 'SV05'] as const satisfies readonly AbilityId[];
export type Levels = Readonly<Partial<Record<AbilityId, number>>>;
export const abilityIds = Object.keys(abilities) as AbilityId[];

export function abilityDescription(id: AbilityId, level: number) {
  return abilities[id].descriptions[level - 1];
}

export type Rarity = 'C' | 'R' | 'E';
const rare = new Set<AbilityId>(['SC04', 'CB03', 'CB04', 'DS03', 'DS04', 'BL04', 'OP03', 'OP04', 'SV03', 'SV04']);
const epic = new Set<AbilityId>(['SC05', 'CB05', 'DS05', 'BL05', 'OP05', 'SV05']);

export function rarityOf(id: AbilityId): Rarity {
  return epic.has(id) ? 'E' : rare.has(id) ? 'R' : 'C';
}
