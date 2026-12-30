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
  // 属性特殊攻撃3ボタン（炎 / 氷 / 雷）のキーボード割り当て
  special1: ['KeyC', 'KeyK'],
  special2: ['KeyV', 'KeyL'],
  special3: ['KeyB', 'KeyI'],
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

  /** 剣装備時の通常攻撃（3連撃コンボ：1・2段目は円弧、3段目は前方横長楕円フィニッシュ） */
  swordSlashStartup: 0.025,
  swordSlashActive: 0.17,
  swordSlashCooldown: 0.27,
  swordSlashDamage: 1,
  swordSlashWidth: 114,
  swordSlashHeight: 104,
  swordSlashOffsetX: 32,
  swordSlashOffsetY: -42,
  /** 剣3段目（前方へ伸びる楕円円弧フィニッシュ）の当たり判定サイズとオフセット (px) */
  swordCombo3Width: 158,
  swordCombo3Height: 104,
  swordCombo3OffsetX: 32,
  swordCombo3OffsetY: -42,
  /** 剣3連撃コンボ：攻撃終了後の次段受付猶予時間 (秒) */
  swordComboWindow: 0.36,
  /** 剣3連撃コンボ：各段のクールダウン (秒) */
  swordCombo1Cooldown: 0.18,
  swordCombo2Cooldown: 0.18,
  swordCombo3Cooldown: 0.3,
  /** 剣3連撃コンボ：各段のノックバック倍率（1・2段目は軽めで繋がりやすく、3段目でドカンと吹き飛ばす） */
  swordCombo1KnockbackX: 0.6,
  swordCombo1KnockbackY: 0.7,
  swordCombo2KnockbackX: 0.65,
  swordCombo2KnockbackY: 0.78,
  swordCombo3KnockbackX: 2.25,
  swordCombo3KnockbackY: 1.35,
  /** 剣3連撃2段目・3段目の地上踏み込み速度補助 (px/s) */
  swordCombo2StepSpeed: 120,
  swordCombo3StepSpeed: 165,

  /** 剣の溜め攻撃（前方へ飛ばす衝撃波）：剣の前方リーチ(82px)の約3.1倍(256px)飛行、上下範囲は広げず前方胴体高さのみ */
  /** 攻撃ボタン長押しで溜め構え・エフェクトが見え始める秒数 */
  swordChargeVisualStart: 0.07,
  /** 溜め完了（衝撃波発射可能）になる長押し秒数 */
  swordChargeDuration: 0.55,
  /** 衝撃波のダメージ量 */
  swordShockwaveDamage: 1,
  /** 衝撃波の飛行速度 (px/s) */
  swordShockwaveSpeed: 620,
  /** 衝撃波の最大飛行距離 (px, 通常剣リーチ約82pxの約3.1倍) */
  swordShockwaveRange: 256,
  /** 衝撃波の当たり判定サイズ (px, 上下には広げず前方のみ) */
  swordShockwaveWidth: 34,
  swordShockwaveHeight: 38,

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

  // ===== MP & 特殊攻撃パラメータ =====
  /** 最大MP */
  maxMp: 10,
  /** 通常攻撃（羽スイング・剣スラッシュ・衝撃波）が敵にヒットした際のMP回復量 */
  mpGainOnNormalHit: 1,
  /** 非戦闘・探索時のMP自動回復間隔 (秒 / +1 MP) */
  mpAutoRegenInterval: 2.0,
  /** ボス戦中のMP自動回復上限（火炎攻撃1回分の最低保証） */
  mpBossAutoRegenCap: 2,

  /** 特殊攻撃1：火炎放射（唐辛子で習得）— 近〜中距離・高火力・面制圧 */
  flameBreathMpCost: 2,
  flameBreathDamage: 2,
  /** 火炎放射の持続時間 (秒) */
  flameBreathDuration: 0.55,
  /** 火炎放射の前方最大リーチ (px) */
  flameBreathRange: 210,
  /** 火炎放射の上下厚み (px) */
  flameBreathHeight: 54,
  /** 火炎放射後の再発動クールダウン (秒) */
  flameBreathCooldown: 0.45,

  /** 特殊攻撃2：氷攻撃（フロストランス）— 長距離狙撃・敵貫通・凍結足止め */
  iceAttackMpCost: 2,
  iceAttackDamage: 1,
  /** 氷槍の飛行速度 (px/s) */
  iceAttackSpeed: 640,
  /** 氷槍の最大射程 (px, 火炎放射の約2倍) */
  iceAttackRange: 420,
  /** 氷槍＋上下冷気帯の当たり判定サイズ (px) */
  iceAttackWidth: 62,
  iceAttackHeight: 52,
  /** 通常敵の凍結時間 (秒) */
  iceFreezeDuration: 2.5,
  /** ボス敵の凍結短縮時間 (秒) */
  iceBossFreezeDuration: 0.9,
  /** 氷攻撃後の再発動クールダウン (秒) */
  iceAttackCooldown: 0.42,

  /** 特殊攻撃3：雷攻撃（サンダーチェイン）— 周囲＆上空カバー・即着弾・敵間連鎖＋感電しびれ */
  thunderAttackMpCost: 2,
  thunderAttackDamage: 1,
  /** 最初のターゲットを捕捉する索敵半径 (px) */
  thunderSearchRadius: 260,
  /** 敵から次の敵へ連鎖する最大距離 (px) */
  thunderChainRadius: 230,
  /** 1回の発動で連鎖ヒットする最大敵数 */
  thunderMaxTargets: 3,
  /** 落雷ビジュアルの持続時間 (秒) */
  thunderVisualDuration: 0.44,
  /** 通常敵の感電しびれ時間 (秒) */
  thunderShockDuration: 0.75,
  /** ボス敵の感電短縮時間 (秒) */
  thunderBossShockDuration: 0.35,
  /** 雷攻撃後の再発動クールダウン (秒) */
  thunderAttackCooldown: 0.48,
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

  /** 4. トゲかぶり型（マップ2〜：踏みつけ無効のゆっくりパトロール） */
  spiky: {
    width: 38,
    height: 34,
    hp: 2,
    moveSpeed: 75,
  },

  /** 5. 遠距離ショット型（マップ2〜：定点からプレイヤー方向へ直線弾を発射） */
  shooter: {
    width: 38,
    height: 40,
    hp: 2,
    /** 弾の発射間隔（予備動作時間を含む合計秒数） */
    fireInterval: 2.3,
    /** 発射直前の膨らみ＆発光予備動作時間 (秒) */
    telegraphDuration: 0.45,
    /** 発射する弾の速度 (px/s) */
    projectileSpeed: 220,
    /** 発射する弾の最大射程 (px) */
    projectileRange: 560,
    /** 発射する弾の当たり判定サイズ (px) */
    projectileSize: 16,
    /** プレイヤーを検知して発射を開始する水平・垂直距離 (px) */
    detectRangeX: 580,
    detectRangeY: 360,
  },

  /** 6. 群れ・ミニ系（マップ2〜：小柄でHP1・素早くちょこちょこ往復） */
  mini: {
    width: 24,
    height: 22,
    hp: 1,
    moveSpeed: 125,
  },

  /** 7. 氷結アーマー型（マップ3〜：火炎攻撃・みかん無敵のみ有効、踏みつけ無効） */
  iceArmor: {
    width: 40,
    height: 38,
    hp: 2,
    moveSpeed: 65,
  },

  /** 8. 盾持ち・ガード型（マップ3〜：正面通常攻撃ガード、背後・踏みつけ・火炎貫通有効） */
  shield: {
    width: 40,
    height: 38,
    hp: 3,
    moveSpeed: 65,
  },

  /** 9. 重装甲・タンク型（マップ3〜：高HP・強ノックバック耐性） */
  heavy: {
    width: 52,
    height: 50,
    hp: 6,
    moveSpeed: 55,
    knockbackResist: 0.3,
  },

  /** 10. 中ボス (MidBossEnemy): 突進＆大ジャンプ＋マップ3以降は氷弾飛び道具 */
  midBoss: {
    width: 68,
    height: 66,
    hp: 7,
    chargeSpeed: 235,
    jumpSpeedX: 165,
    jumpVelocity: -640,
    telegraphDuration: 0.55,
    idleDuration: 0.75,
    hurtInvincibleDuration: 0.35,
    knockbackResist: 0.35,
    projectileSpeed: 270,
    projectileRange: 720,
    projectileSize: 18,
  },

  /** 11. 大ボス (BigBossEnemy): HP50%以下で怒り第2形態へ移行＋マップ3以降は3方向氷弾 */
  boss: {
    width: 84,
    height: 82,
    hp: 14,
    chargeSpeed: 260,
    enragedChargeSpeed: 335,
    jumpSpeedX: 190,
    jumpVelocity: -700,
    telegraphDuration: 0.52,
    enragedTelegraphDuration: 0.34,
    idleDuration: 0.68,
    enragedIdleDuration: 0.42,
    hurtInvincibleDuration: 0.38,
    knockbackResist: 0.25,
    projectileSpeed: 290,
    enragedProjectileSpeed: 340,
    projectileRange: 820,
    projectileSize: 20,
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

  /** 装備アイテム：剣（フィールド配置用） */
  sword: {
    width: 30,
    height: 30,
    bobAmplitude: 4.5,
    bobAngularSpeed: 3.3,
    collectDuration: 0.28,
  },

  /** 1UPアイテム：ドクターイエロー（自機 +1） */
  doctorYellow: {
    width: 38,
    height: 24,
    /** 取得時の残機増加数 */
    extraLives: 1,
    bobAmplitude: 4.0,
    bobAngularSpeed: 3.8,
    collectDuration: 0.34,
  },

  /** 技習得アイテム：唐辛子（特殊攻撃1「火炎放射」を永続習得） */
  chili: {
    width: 28,
    height: 30,
    bobAmplitude: 4.5,
    bobAngularSpeed: 3.8,
    collectDuration: 0.3,
  },

  /** 被弾時にぴょーんと飛ばされるドロップ剣 */
  droppedSword: {
    width: 28,
    height: 28,
    /** 弾き飛ばされる水平初速・上向き初速 (px/s) */
    launchSpeedX: 195,
    launchSpeedY: -440,
    /** 重力加速度 (px/s^2) */
    gravity: 1450,
    /** 飛び出した直後に重なりっぱなしで即回収されないための猶予時間 (秒) */
    pickupGraceDuration: 0.28,
    /** 回収可能になってから消滅するまでの制限時間 (秒, 約3秒) */
    collectibleDuration: 3.0,
  },

  /** 宝箱ギミック（マス上でジャンプボタンを押して開封） */
  chest: {
    width: 40,
    height: 34,
    /** 開封時に飛び出す獲得アイテム演出の表示時間 (秒) */
    revealDuration: 1.35,
  },

  /** 氷の壁ギミック（火炎攻撃を規定回数当てると溶けて通れるようになる） */
  iceWall: {
    /** 標準の氷壁の耐久回数（火炎攻撃ヒット数） */
    defaultMaxHits: 1,
    /** 分厚い氷壁の耐久回数（火炎攻撃4回で融解） */
    thickMaxHits: 4,
    /** 被弾フラッシュ時間 (秒) */
    hitFlashDuration: 0.18,
  },

  /** 落ちる氷の足場（一定時間乗っているとヒビ＆震えのあとに落下し、数秒後に再出現） */
  fallingIce: {
    defaultWidth: 80,
    defaultHeight: 20,
    /** 乗ってから落下開始までの猶予（震え予告）時間 (秒) */
    shakeDuration: 0.65,
    /** 落下開始から元の位置へ再出現するまでの待機時間 (秒) */
    respawnDelay: 2.8,
    /** 落下時の重力加速度・最大落下速度（プレイヤーの重力より緩やかにして落下中もジャンプしやすく保つ） */
    fallGravity: 980,
    maxFallSpeed: 420,
    /** この距離だけ落下したら非表示にして再出現を待つ (px) */
    fallDistanceLimit: 480,
  },
} as const;

/** スコア加算テーブル */
export const SCORE_CONFIG = {
  enemyDefeat: {
    patrol: 100,
    flyer: 150,
    jumper: 200,
    spiky: 150,
    shooter: 200,
    mini: 50,
    'ice-armor': 250,
    shield: 250,
    heavy: 350,
    'mid-boss': 800,
    boss: 2000,
  },
  /** ケーキ取得時のスコア */
  cakeCollect: 50,
  /** みかん取得時のスコア */
  mikanCollect: 100,
  /** 剣取得時のスコア */
  swordCollect: 100,
  /** ドクターイエロー（1UP）取得時のスコア */
  doctorYellowCollect: 300,
  /** 唐辛子（火炎放射習得）取得時のスコア */
  chiliCollect: 200,
  /** 宝箱開封ボーナス */
  chestOpenBonus: 100,
  /** チェックポイント初回通過ボーナス */
  checkpointBonus: 200,
  /** ステージクリア基本ボーナス */
  stageClearBonus: 500,
} as const;
