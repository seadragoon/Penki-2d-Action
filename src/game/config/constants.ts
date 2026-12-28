/** 論理画面解像度（16:9 HD基準） */
export const SCREEN_WIDTH = 1280;
export const SCREEN_HEIGHT = 720;

/** デフォルトのキーバインド設定 */
export const DEFAULT_KEY_BINDINGS: Record<string, string[]> = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['Space', 'KeyZ', 'KeyW', 'ArrowUp'],
  attack: ['KeyX', 'KeyJ'],
  confirm: ['Enter', 'Space', 'KeyZ'],
  back: ['Escape'],
  reset: ['KeyR'],
  nextStage: ['KeyN'],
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
} as const;
