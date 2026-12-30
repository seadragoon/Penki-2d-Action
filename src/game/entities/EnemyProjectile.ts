import { Container, Graphics } from 'pixi.js';
import { intersectsAABB, type Rect } from '../../engine/physics/AABB';
import { createHitbox, type Hitbox } from '../../engine/physics/Combat';
import { ENEMY_CONFIG } from '../config/constants';

export type EnemyProjectileStyle = 'default' | 'ice';

export interface EnemyProjectileParams {
  id: string;
  /** 弾AABBの初期左上X座標 (px) */
  x: number;
  /** 弾AABBの初期左上Y座標 (px) */
  y: number;
  /** 進行方向 (1: 右, -1: 左) */
  direction: 1 | -1;
  speed?: number;
  /** 任意のX速度 (px/s、指定時は direction * speed より優先) */
  vx?: number;
  /** 任意のY速度 (px/s、斜め弾・扇状弾用) */
  vy?: number;
  maxRange?: number;
  damage?: number;
  size?: number;
  style?: EnemyProjectileStyle;
}

/**
 * 遠距離ショット型エネミー（ShooterEnemy）などが発射する敵弾エンティティ。
 * - 水平方向へ一定速度で直進し、射程限界・ステージ端・ソリッド壁衝突で消滅する
 * - faction: 'enemy' の Hitbox を持ち、プレイヤーに当たるとダメージを与えて消滅する
 */
export class EnemyProjectile {
  public readonly id: string;
  public readonly container = new Container();
  public readonly direction: 1 | -1;

  public x: number;
  public y: number;
  public readonly width: number;
  public readonly height: number;
  public readonly style: EnemyProjectileStyle;

  private readonly vx: number;
  private readonly vy: number;
  private readonly maxRange: number;
  private traveledDistance = 0;
  private animTimer = 0;
  private active = true;

  public readonly hitbox: Hitbox;
  private readonly orbGraphics = new Graphics();

  constructor(params: EnemyProjectileParams) {
    this.id = params.id;
    this.x = params.x;
    this.y = params.y;
    this.direction = params.direction;
    const speed = params.speed ?? ENEMY_CONFIG.shooter.projectileSpeed;
    this.vx = params.vx ?? this.direction * speed;
    this.vy = params.vy ?? 0;
    this.maxRange = params.maxRange ?? ENEMY_CONFIG.shooter.projectileRange;
    const size = params.size ?? ENEMY_CONFIG.shooter.projectileSize;
    this.width = size;
    this.height = size;
    this.style = params.style ?? 'default';

    this.hitbox = createHitbox({
      instanceId: `enemy-projectile-${params.id}`,
      skillId: 'enemy-projectile',
      faction: 'enemy',
      rect: this.bounds,
      damage: params.damage ?? ENEMY_CONFIG.contactDamage,
      knockbackDirX: this.vx >= 0 ? 1 : -1,
      oncePerSwing: true,
    });

    this.drawOrb();
    if (this.vy !== 0) {
      this.orbGraphics.rotation = Math.atan2(this.vy, this.vx);
    } else {
      this.orbGraphics.scale.x = this.direction;
    }
    this.container.addChild(this.orbGraphics);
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

    const dx = this.vx * dt;
    const dy = this.vy * dt;
    this.x += dx;
    this.y += dy;
    this.traveledDistance += Math.hypot(dx, dy);
    this.animTimer += dt;
    this.hitbox.rect = this.bounds;

    if (this.traveledDistance >= this.maxRange) {
      this.deactivate();
      return;
    }

    if (
      this.x + this.width < 0 ||
      (stageWidth !== undefined && this.x > stageWidth)
    ) {
      this.deactivate();
      return;
    }

    const currentBounds = this.bounds;
    for (const solid of solids) {
      if (intersectsAABB(currentBounds, solid)) {
        this.deactivate();
        return;
      }
    }

    const remainRatio = 1 - this.traveledDistance / Math.max(1, this.maxRange);
    const fade = remainRatio < 0.14 ? remainRatio / 0.14 : 1;
    const pulse = 1 + Math.sin(this.animTimer * 24) * 0.1;
    if (this.vy !== 0) {
      this.orbGraphics.scale.set(pulse, pulse);
      this.orbGraphics.rotation = Math.atan2(this.vy, this.vx);
    } else {
      this.orbGraphics.scale.set(this.direction * pulse, pulse);
    }
    this.container.alpha = Math.max(0, fade);
    this.syncPosition();
  }

  public deactivate(): void {
    this.active = false;
    this.container.visible = false;
  }

  private drawOrb(): void {
    const r = this.width * 0.5;
    if (this.style === 'ice') {
      // 氷のクリスタル弾（ボス飛び道具用）
      this.orbGraphics
        .poly([-r * 1.9, 0, -r * 0.4, -r * 0.65, -r * 0.4, r * 0.65])
        .fill({ color: 0x7dd3fc, alpha: 0.45 });
      this.orbGraphics
        .poly([r * 1.35, 0, 0, -r * 0.95, -r * 1.15, 0, 0, r * 0.95])
        .fill(0x38bdf8)
        .stroke({ color: 0xe0f2fe, width: 2 });
      this.orbGraphics
        .poly([r * 0.75, 0, 0, -r * 0.45, -r * 0.55, 0, 0, r * 0.45])
        .fill(0xffffff);
      return;
    }

    // 後方の小さな光の尾
    this.orbGraphics
      .circle(-r * 1.15, 0, r * 0.55)
      .fill({ color: 0xf472b6, alpha: 0.45 })
      .circle(-r * 1.75, 0, r * 0.32)
      .fill({ color: 0xfda4af, alpha: 0.3 });

    // 外側の鮮やかなピンク〜ローズの光球
    this.orbGraphics
      .circle(0, 0, r + 1.5)
      .fill({ color: 0xe11d48, alpha: 0.92 })
      .stroke({ color: 0xfef08a, width: 2 });

    // 中心の明るいコア
    this.orbGraphics.circle(r * 0.15, -r * 0.15, r * 0.48).fill(0xffffff);
  }

  private syncPosition(): void {
    this.container.position.set(this.x + this.width * 0.5, this.y + this.height * 0.5);
  }
}
