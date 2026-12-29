/** 論理画面解像度（16:9 HD基準） */
export const SCREEN_WIDTH = 1280;
export const SCREEN_HEIGHT = 720;

/** デフォルトのキーバインド設定 */
export const DEFAULT_KEY_BINDINGS: Record<string, string[]> = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['Space', 'KeyZ', 'KeyW', 'ArrowUp'],
  attack: ['KeyX', 'KeyJ'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'Space', 'KeyZ'],
  back: ['Escape'],
  reset: ['KeyR'],
  nextStage: ['KeyN'],
  toggleMute: ['KeyM'],
  toggleDebug: ['F2'],
  // 将来の条件付き特殊攻撃2ボタン用の予約アクション名（キーボード初期割り当て）
  special1: ['KeyC', 'KeyK'],
  special2: ['KeyV', 'KeyL'],
};

/** プレイヤー物理・アクション調整パラメータ */
export const PLAYER_CONFIG = {
  /** 当たり判定（AABB）の幅・高さ（ぬいぐるみスプライト表示高さ 76px に対し少し内側で優しい判定） */
  hitboxWidth: 38,
  hitboxHeight: 64,
  /** スプライトのゲーム内表示高さ (px) */
  visualHeight: 76,
  /** スプライト下端の余白・丸みに合わせて足元を地面になじませるYオフセット (px, 下向きが正) */
  visualFootOffsetY: 5,

  /** 左右移動の最高速度 (px/s) */
  moveSpeed: 310,
  /** 地上での加速度・減速度 (px/s^2) */
  groundAccel: 2400,
  groundDecel: 2600,
  /** 空中での加速度・減速度 (px/s^2) */
  airAccel: 1650,
  airDecel: 750,

  /** ジャンプ初速 (px/s, 上向きが負) */
  jumpVelocity: -670,
  /** 可変ジャンプ：上昇中にジャンプボタンを離した際のY速度減衰率 (0.0 ~ 1.0) */
  jumpCutMultiplier: 0.48,
  /** コヨーテタイム：足場から踏み外した直後にジャンプ可能な猶予時間 (秒) */
  coyoteTime: 0.1,
  /** ジャンプバッファ：着地直前のジャンプ先行入力を保持する時間 (秒) */
  jumpBufferTime: 0.12,

  /** すり抜け床を「下＋ジャンプ」で降りる際の衝突無効化時間 (秒) */
  oneWayDropDuration: 0.14,
  /** すり抜け床から降り始める際の下向き初速 (px/s) */
  oneWayDropVelocity: 90,

  /** 重力加速度 (px/s^2) */
  gravity: 1650,
  /** 最大落下速度 (px/s) */
  maxFallSpeed: 920,

  // ===== 戦闘・Hitbox / Hurtbox パラメータ =====
  /** 最大HP */
  maxHp: 3,
  /** ゲーム開始時の初期残機数 */
  initialLives: 3,
  /** 地形AABBから内側に縮める被弾判定（Hurtbox）のマージン (px) */
  hurtboxInsetX: 5,
  hurtboxInsetY: 6,

  /** 通常攻撃（羽スイング）の発生前隙・攻撃判定持続・全体クールダウン (秒) */
  wingSwingStartup: 0.035,
  wingSwingActive: 0.14,
  wingSwingCooldown: 0.25,
  /** 羽スイング攻撃のダメージ量 */
  wingSwingDamage: 1,
  /** 羽スイング Hitbox の幅・高さとプレイヤー前面からのオフセット (px) */
  wingSwingWidth: 46,
  wingSwingHeight: 48,
  wingSwingOffsetX: 6,
  wingSwingOffsetY: 8,

  /** 踏みつけ攻撃のダメージ量 */
  stompDamage: 1,
  /** 踏みつけ成功時に敵の上で跳ねる小ジャンプ初速 (px/s, 上向きが負) */
  stompBounceVelocity: -450,
  /** 踏みつけ判定（足元センサー）の左右内側マージンと高さ (px) */
  stompFootInsetX: 3,
  stompFootHeight: 18,
  /** 前フレーム足元座標が敵上端から許容されるめり込み量 (px) */
  stompTopTolerance: 18,

  /** 被弾時のノックバック初速 (px/s) */
  knockbackSpeedX: 230,
  knockbackSpeedY: -330,
  /** 被弾時の操作不能ノックバック硬直時間 (秒) */
  hurtStunDuration: 0.22,
  /** 被弾後の無敵時間（点滅持続時間, 秒） */
  invincibleDuration: 1.2,
} as const;

/** 敵キャラクター共通およびタイプ別の物理・戦闘調整パラメータ */
export const ENEMY_CONFIG = {
  /** プレイヤー接触時に与える基本ダメージ */
  contactDamage: 1,
  /** 地形AABBから内側に縮める被弾判定（Hurtbox）のマージン (px) */
  hurtboxInsetX: 2,
  hurtboxInsetY: 2,
  /** 地形AABBから内側に縮める接触攻撃判定（Hitbox）のマージン (px) */
  contactHitboxInsetX: 5,
  contactHitboxInsetY: 5,

  /** 被弾時の白フラッシュ・硬直時間 (秒) */
  hurtFlashDuration: 0.16,
  hurtStunDuration: 0.14,
  /** 被弾時のノックバック初速 (px/s) */
  knockbackSpeedX: 145,
  knockbackSpeedY: -190,
  /** 撃破時のポップ演出時間 (秒) */
  defeatDuration: 0.3,

  /** 地上型エネミー共通の重力加速度・最大落下速度 */
  gravity: 1650,
  maxFallSpeed: 860,

  /** 1. 往復パトロール型（トコトコ歩き） */
  patrol: {
    width: 36,
    height: 32,
    hp: 1,
    moveSpeed: 95,
    /** 足場端の落下防止センサー先読み距離・深さ (px) */
    ledgeProbeOffsetX: 6,
    ledgeProbeDepth: 8,
  },

  /** 2. ジャンプ型（溜め→ぴょんぴょん跳躍） */
  jumper: {
    width: 38,
    height: 36,
    hp: 2,
    /** 着地から次のジャンプまでの待機時間（予備動作を含む合計秒数） */
    jumpInterval: 1.05,
    /** ジャンプ直前のしゃがみ予備動作時間 (秒) */
    telegraphDuration: 0.28,
    /** ジャンプ初速 (px/s, 上向きが負) */
    jumpVelocity: -570,
    /** ジャンプ中の水平移動速度 (px/s) */
    horizontalJumpSpeed: 115,
  },

  /** 3. 飛行型（サイン波ふわふわ移動） */
  flyer: {
    width: 36,
    height: 32,
    hp: 1,
    /** 水平往復の移動速度 (px/s) */
    horizontalSpeed: 115,
    /** スポーン基準位置からの片道往復距離 (px) */
    defaultPatrolRange: 150,
    /** サイン波の上下振幅 (px) */
    waveAmplitude: 38,
    /** サイン波の角速度 (rad/s) */
    waveAngularSpeed: 3.4,
  },
} as const;

/** ステージギミック（トゲ・動く足場・チェックポイント）およびアイテム（ケーキ）の調整パラメータ */
export const GIMMICK_CONFIG = {
  /** トゲ（ダメージ床） */
  spike: {
    /** 1タイルあたりの視覚高さ (px) */
    visualHeight: 24,
    /** 接触時に与えるダメージ量 */
    damage: 1,
    /** 見た目より少し内側に縮めて理不尽な角当たりを防ぐマージン (px) */
    hitboxInsetX: 5,
    hitboxTopInset: 6,
  },

  /** 動く足場（移動リフト） */
  movingPlatform: {
    defaultWidth: 120,
    defaultHeight: 18,
    /** 横移動リフト記号 ('H') のデフォルト移動量 (px) */
    defaultHorizontalMoveX: 160,
    /** 縦移動リフト記号 ('V') のデフォルト移動量 (px, 上向き負) */
    defaultVerticalMoveY: -140,
    /** 1往復にかかる標準周期 (秒) */
    defaultPeriod: 3.6,
  },

  /** チェックポイント旗 */
  checkpoint: {
    width: 36,
    height: 68,
  },

  /** 回復アイテム：ケーキ */
  cake: {
    width: 30,
    height: 30,
    /** 取得時のHP回復量 */
    healAmount: 1,
    /** ふわふわ上下浮遊の振幅 (px) と角速度 (rad/s) */
    bobAmplitude: 4.5,
    bobAngularSpeed: 3.2,
    /** 取得時のポップ消滅演出時間 (秒) */
    collectDuration: 0.28,
  },

  /** パワーアップアイテム：みかん（一定時間無敵＋空中無限ジャンプ） */
  mikan: {
    width: 30,
    height: 26,
    /** 無敵＆空中無限ジャンプの持続時間 (秒) */
    powerDuration: 8.0,
    /** 効果終了間際の点滅予告を開始する残り秒数 */
    warningThreshold: 1.8,
    /** ふわふわ上下浮遊の振幅 (px) と角速度 (rad/s) */
    bobAmplitude: 4.5,
    bobAngularSpeed: 3.5,
    /** 取得時のポップ消滅演出時間 (秒) */
    collectDuration: 0.28,
  },
} as const;

/** スコア加算テーブル */
export const SCORE_CONFIG = {
  enemyDefeat: {
    patrol: 100,
    flyer: 150,
    jumper: 200,
  },
  /** ケーキ取得時のスコア */
  cakeCollect: 50,
  /** みかん取得時のスコア */
  mikanCollect: 100,
  /** チェックポイント初回通過ボーナス */
  checkpointBonus: 200,
  /** ステージクリア基本ボーナス */
  stageClearBonus: 500,
} as const;
