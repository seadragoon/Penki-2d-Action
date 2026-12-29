import { Container, Graphics } from 'pixi.js';
import { intersectsAABB, type Rect } from '../../engine/physics/AABB';
import { createHitbox, type Hitbox } from '../../engine/physics/Combat';
import { PLAYER_CONFIG } from '../config/constants';

export interface SwordShockwaveParams {
  id: string;
  /** 衝撃波AABBの初期左上X座標 */
  x: number;
  /** 衝撃波AABBの初期左上Y座標 */
  y: number;
  /** 飛んでいく水平方向 (1: 右, -1: 左) */
  direction: 1 | -1;
  speed?: number;
  maxRange?: number;
  damage?: number;
}

/**
 * 剣の溜め攻撃で前方へ水平に飛ぶ三日月型の衝撃波（ソードビーム）。
 * - 上下方向には広がらず、プレイヤー前方の胴体高さのみを真っ直ぐ飛行する
 * - 通常剣攻撃の前方リーチ（約82px）の約3倍（既定 256px）進んで消滅する
 * - ソリッド地形（壁）に当たった場合もその場で消滅する
 */
export class SwordShockwave {
  public readonly id: string;
  public readonly container = new Container();
  public readonly direction: 1 | -1;

  public x: number;
  public y: number;
  public readonly width = PLAYER_CONFIG.swordShockwaveWidth;
  public readonly height = PLAYER_CONFIG.swordShockwaveHeight;

  private readonly speed: number;
  private readonly maxRange: number;
  private traveledDistance = 0;
  private animTimer = 0;
  private active = true;

  public readonly hitbox: Hitbox;
  private readonly waveGraphics = new Graphics();

  constructor(params: SwordShockwaveParams) {
    this.id = params.id;
    this.x = params.x;
    this.y = params.y;
    this.direction = params.direction;
    this.speed = params.speed ?? PLAYER_CONFIG.swordShockwaveSpeed;
    this.maxRange = params.maxRange ?? PLAYER_CONFIG.swordShockwaveRange;

    this.hitbox = createHitbox({
      instanceId: `sword-shockwave-${params.id}`,
      skillId: 'sword-shockwave',
      faction: 'player',
      rect: this.bounds,
      damage: params.damage ?? PLAYER_CONFIG.swordShockwaveDamage,
      knockbackDirX: this.direction,
      // 軌道上の複数の敵を貫通しつつ、同一の敵には1回だけヒットする
      oncePerSwing: true,
    });

    this.drawWave();
    this.waveGraphics.scale.x = this.direction;
    this.container.addChild(this.waveGraphics);
    this.syncPosition();
  }

  /** 現在飛行中で当たり判定が有効か */
  public get isAlive(): boolean {
    return this.active;
  }

  /** これまでに飛行した距離 (px) */
  public get distanceTraveled(): number {
    return this.traveledDistance;
  }

  /** ワールド空間での当たり判定矩形 */
  public get bounds(): Rect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }

  /** 固定タイムステップごとの水平飛行と壁衝突・射程限界チェック */
  public fixedUpdate(dt: number, solids: readonly Rect[], stageWidth?: number): void {
    if (!this.active) {
      this.container.visible = false;
      return;
    }

    const step = this.speed * dt;
    this.x += this.direction * step;
    this.traveledDistance += step;
    this.animTimer += dt;
    this.hitbox.rect = this.bounds;

    // 1. 最大射程（剣リーチの約3倍）に到達したら消滅
    if (this.traveledDistance >= this.maxRange) {
      this.deactivate();
      return;
    }

    // 2. ステージ外周端を超えたら消滅
    if (
      this.x + this.width < 0 ||
      (stageWidth !== undefined && this.x > stageWidth)
    ) {
      this.deactivate();
      return;
    }

    // 3. ソリッド壁に衝突したら消滅
    const currentBounds = this.bounds;
    for (const solid of solids) {
      if (intersectsAABB(currentBounds, solid)) {
        this.deactivate();
        return;
      }
    }

    // 射程終盤（残り18%）で滑らかにフェードアウトしつつ脈動
    const remainRatio = 1 - this.traveledDistance / Math.max(1, this.maxRange);
    const fade = remainRatio < 0.18 ? remainRatio / 0.18 : 1;
    const pulse = 1 + Math.sin(this.animTimer * 28) * 0.06;
    this.waveGraphics.scale.set(this.direction * pulse, pulse);
    this.container.alpha = Math.max(0, fade);

    this.syncPosition();
  }

  public deactivate(): void {
    this.active = false;
    this.container.visible = false;
  }

  private drawWave(): void {
    const halfH = this.height * 0.5;

    // 後方に引くスピード残像ライン
    this.waveGraphics
      .roundRect(-24, -halfH * 0.55, 20, 3.5, 1.5)
      .fill({ color: 0x7dd3fc, alpha: 0.65 })
      .roundRect(-28, -1.5, 24, 3.5, 1.5)
      .fill({ color: 0xfef08a, alpha: 0.72 })
      .roundRect(-24, halfH * 0.55 - 3, 20, 3.5, 1.5)
      .fill({ color: 0x7dd3fc, alpha: 0.65 });

    // 外側のスカイブルー＆ゴールドの鋭い前方三日月衝撃波（上下には広げず compact な高さ）
    this.waveGraphics
      .poly([
        -6,
        -halfH,
        8,
        -halfH * 0.72,
        16,
        0,
        8,
        halfH * 0.72,
        -6,
        halfH,
        2,
        halfH * 0.52,
        6,
        0,
        2,
        -halfH * 0.52,
      ])
      .fill({ color: 0x38bdf8, alpha: 0.92 })
      .stroke({ color: 0xfacc15, width: 2.2 });

    // 内側のホワイトコア光刃
    this.waveGraphics
      .poly([
        -1,
        -halfH * 0.75,
        11,
        -halfH * 0.42,
        14,
        0,
        11,
        halfH * 0.42,
        -1,
        halfH * 0.75,
        5,
        0,
      ])
      .fill(0xffffff);
  }

  private syncPosition(): void {
    this.container.position.set(this.x + this.width * 0.5, this.y + this.height * 0.5);
  }
}
