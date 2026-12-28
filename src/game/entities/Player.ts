import { Container } from 'pixi.js';
import type { InputManager } from '../../engine/input/InputManager';
import { moveAndSlideAABB, type Rect } from '../../engine/physics/AABB';
import { getPlayerTextures } from '../assets/playerAssets';
import { PLAYER_CONFIG } from '../config/constants';
import {
  PenguinSpriteVisual,
  PlaceholderPenguinVisual,
  type ICharacterVisual,
} from './PlayerVisual';

/**
 * プレイヤーエンティティ。
 * 物理・当たり判定（AABB）と見た目（ICharacterVisual）を分離して保持する。
 */
export class Player {
  public readonly container = new Container();

  /** ワールド空間でのAABB左上座標とサイズ */
  public x = 0;
  public y = 0;
  public readonly width = PLAYER_CONFIG.hitboxWidth;
  public readonly height = PLAYER_CONFIG.hitboxHeight;

  /** 速度 (px/s) */
  public vx = 0;
  public vy = 0;

  /** 状態フラグ */
  public grounded = false;
  public facing: 1 | -1 = 1;

  private visual: ICharacterVisual;

  constructor(visual?: ICharacterVisual) {
    if (visual) {
      this.visual = visual;
    } else {
      const textures = getPlayerTextures();
      this.visual = textures
        ? new PenguinSpriteVisual(textures)
        : new PlaceholderPenguinVisual();
    }
    this.container.addChild(this.visual.view);
  }

  /** 後からキャラクタービジュアルを差し替えるためのメソッド */
  public setVisual(nextVisual: ICharacterVisual): void {
    this.container.removeChild(this.visual.view);
    this.visual.view.destroy({ children: true });
    this.visual = nextVisual;
    this.container.addChild(this.visual.view);
    this.syncContainerPosition();
  }

  /** 指定座標（足元ではなくAABB左上、またはスポーン位置）へ配置し速度をリセットする */
  public spawnAt(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.facing = 1;
    this.syncContainerPosition();
  }

  /** 現在の当たり判定矩形を返す */
  public get bounds(): Rect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }

  /** カメラ追従用の中心X座標 */
  public get centerX(): number {
    return this.x + this.width * 0.5;
  }

  /** カメラ追従用の中心Y座標 */
  public get centerY(): number {
    return this.y + this.height * 0.5;
  }

  /** 固定タイムステップごとの入力・物理更新 */
  public fixedUpdate(dt: number, input: InputManager, solids: readonly Rect[]): void {
    const moveAxis = input.getAxis('left', 'right');

    // 1. 左右の加減速
    if (moveAxis !== 0) {
      this.facing = moveAxis > 0 ? 1 : -1;
      const accel = this.grounded ? PLAYER_CONFIG.groundAccel : PLAYER_CONFIG.airAccel;
      const targetVx = moveAxis * PLAYER_CONFIG.moveSpeed;
      this.vx = approach(this.vx, targetVx, accel * dt);
    } else {
      const decel = this.grounded ? PLAYER_CONFIG.groundDecel : PLAYER_CONFIG.airDecel;
      this.vx = approach(this.vx, 0, decel * dt);
    }

    // 2. ジャンプ（接地中にジャンプ入力された瞬間）
    if (this.grounded && input.isJustPressed('jump')) {
      this.vy = PLAYER_CONFIG.jumpVelocity;
      this.grounded = false;
    }

    // 3. 重力加算
    this.vy = Math.min(this.vy + PLAYER_CONFIG.gravity * dt, PLAYER_CONFIG.maxFallSpeed);

    // 4. AABB軸分離移動と衝突解決
    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids);
    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    // 5. 見た目更新と座標同期
    this.visual.update(
      {
        facing: this.facing,
        vx: this.vx,
        vy: this.vy,
        grounded: this.grounded,
      },
      dt,
    );
    this.syncContainerPosition();
  }

  /** AABB足元中央に描画コンテナ原点を合わせる */
  private syncContainerPosition(): void {
    this.container.position.set(this.x + this.width * 0.5, this.y + this.height);
  }
}

/** 現在値を目標値へ最大 maxDelta だけ近づけるヘルパー関数 */
function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) {
    return Math.min(current + maxDelta, target);
  }
  if (current > target) {
    return Math.max(current - maxDelta, target);
  }
  return target;
}
