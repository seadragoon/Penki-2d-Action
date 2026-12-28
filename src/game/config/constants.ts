/** 論理画面解像度（16:9 HD基準） */
export const SCREEN_WIDTH = 1280;
export const SCREEN_HEIGHT = 720;

/** デフォルトのキーバインド設定 */
export const DEFAULT_KEY_BINDINGS: Record<string, string[]> = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'KeyZ', 'KeyW', 'ArrowUp'],
  attack: ['KeyX', 'KeyJ'],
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
  /** 重力加速度 (px/s^2) */
  gravity: 1650,
  /** 最大落下速度 (px/s) */
  maxFallSpeed: 920,
} as const;
