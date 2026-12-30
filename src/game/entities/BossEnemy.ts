import { Container, Graphics } from 'pixi.js';
import {
  moveAndSlideAABB,
  type OneWayPlatformRect,
  type Rect,
} from '../../engine/physics/AABB';
import { ENEMY_CONFIG } from '../config/constants';
import { approachValue, Enemy, type EnemyUpdateContext } from './Enemy';
import type { EnemyProjectileStyle } from './EnemyProjectile';
import type { EnemyVisualState, IEnemyVisual } from './EnemyVisual';

export type BossAiState = 'idle' | 'telegraph' | 'charge' | 'leap' | 'shoot';

/** ボスが使用する飛び道具攻撃パターン（マップ3以降の中ボス・大ボスで有効化） */
export type BossProjectilePattern = 'none' | 'ice-line' | 'ice-spread';

/** ボスから GameScene へ渡す飛び道具発射リクエスト */
export interface BossPendingProjectile {
  readonly x: number;
  readonly y: number;
  readonly direction: 1 | -1;
  readonly speed: number;
  readonly vx?: number;
  readonly vy?: number;
  readonly maxRange: number;
  readonly damage: number;
  readonly size?: number;
  readonly style?: EnemyProjectileStyle;
}

/**
 * 中ボス・大ボス共通のポップ＆ファンタジックな仮グラフィック。
 * - 王冠・ふわふわマント・予備動作中の震え＆発光・怒りフェーズ時の赤オーラを表現
 */
export class BossEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly bodyContainer = new Container();
  private readonly auraGraphics = new Graphics();
  private readonly bodyGraphics = new Graphics();
  private readonly flashOverlay = new Graphics();
  private readonly isBigBoss: boolean;
  private readonly width: number;
  private readonly height: number;
  private animTime = 0;

  constructor(options: { isBigBoss: boolean; width: number; height: number }) {
    this.isBigBoss = options.isBigBoss;
    this.width = options.width;
    this.height = options.height;

    this.drawBaseBody();
    this.bodyContainer.addChild(
      this.auraGraphics,
      this.bodyGraphics,
      this.flashOverlay,
    );
    this.view.addChild(this.bodyContainer);
  }

  private drawBaseBody(): void {
    const w = this.width;
    const h = this.height;
    const rx = w * 0.5;
    const bodyColor = this.isBigBoss ? 0x7c3aed : 0xec4899;
    const bellyColor = this.isBigBoss ? 0xede9fe : 0xfce7f3;
    const strokeColor = 0x1e293b;

    this.bodyGraphics.clear();
    // 足元影
    this.bodyGraphics.ellipse(0, 0, rx * 0.85, 7).fill({ color: 0x0f172a, alpha: 0.25 });

    // ふわふわマント（後ろ）
    this.bodyGraphics
      .poly([-rx * 0.85, -h * 0.52, rx * 0.85, -h * 0.52, rx * 1.05, -6, -rx * 1.05, -6])
      .fill(this.isBigBoss ? 0xbe123c : 0x7e22ce)
      .stroke({ color: strokeColor, width: 2.5 });

    // ぷっくり丸い本体
    this.bodyGraphics
      .roundRect(-rx, -h, w, h - 4, rx * 0.82)
      .fill(bodyColor)
      .stroke({ color: strokeColor, width: 3 });

    // お腹の明るいパッチ
    this.bodyGraphics
      .ellipse(0, -h * 0.34, rx * 0.62, h * 0.28)
      .fill(bellyColor);

    // 眉＆目（向きで反転されるため右向き基準）
    this.bodyGraphics.circle(rx * 0.22, -h * 0.64, 5.5).fill(0xffffff);
    this.bodyGraphics.circle(rx * 0.28, -h * 0.64, 3).fill(0x0f172a);
    this.bodyGraphics.circle(-rx * 0.14, -h * 0.64, 5).fill(0xffffff);
    this.bodyGraphics.circle(-rx * 0.08, -h * 0.64, 2.8).fill(0x0f172a);
    // キリッとした眉
    this.bodyGraphics
      .moveTo(-rx * 0.28, -h * 0.76)
      .lineTo(rx * 0.04, -h * 0.7)
      .stroke({ color: strokeColor, width: 3 });
    this.bodyGraphics
      .moveTo(rx * 0.42, -h * 0.76)
      .lineTo(rx * 0.1, -h * 0.7)
      .stroke({ color: strokeColor, width: 3 });

    // 王冠（大ボスは豪華な3つ山ゴールド王冠、中ボスはミニ王冠）
    const crownW = this.isBigBoss ? 36 : 24;
    const crownH = this.isBigBoss ? 20 : 14;
    this.bodyGraphics
      .poly([
        -crownW * 0.5,
        -h + 2,
        -crownW * 0.55,
        -h - crownH,
        -crownW * 0.18,
        -h - crownH * 0.4,
        0,
        -h - crownH * 1.15,
        crownW * 0.18,
        -h - crownH * 0.4,
        crownW * 0.55,
        -h - crownH,
        crownW * 0.5,
        -h + 2,
      ])
      .fill(0xfacc15)
      .stroke({ color: 0xb45309, width: 2.2 });

    // 被弾フラッシュ用白オーバーレイ
    this.flashOverlay.clear();
    this.flashOverlay
      .roundRect(-rx, -h, w, h - 4, rx * 0.82)
      .fill({ color: 0xffffff, alpha: 0.78 });
    this.flashOverlay.visible = false;
  }

  public update(state: EnemyVisualState, dt: number): void {
    this.animTime += dt;

    if (state.defeatProgress !== null) {
      const p = Math.max(0, Math.min(1, state.defeatProgress));
      this.bodyContainer.alpha = 1 - p;
      this.bodyContainer.scale.set(1 + p * 0.35, 1 - p * 0.45);
      this.bodyContainer.rotation = p * 0.4;
      this.flashOverlay.visible = p < 0.4;
      return;
    }

    this.bodyContainer.alpha = 1;
    this.bodyContainer.rotation = 0;

    // actionParam: 0〜1 は予備動作（ため）、2以上は怒りフェーズ中フラグ合成
    const rawParam = state.actionParam ?? 0;
    const isEnraged = rawParam >= 2;
    const telegraphRatio = isEnraged ? rawParam - 2 : rawParam;

    // 怒りオーラまたは予備動作発光
    this.auraGraphics.clear();
    if (isEnraged || telegraphRatio > 0.05) {
      const pulse = 1 + Math.sin(this.animTime * 18) * 0.08;
      const auraColor = isEnraged ? 0xf43f5e : 0xfacc15;
      this.auraGraphics
        .ellipse(0, -this.height * 0.5, this.width * 0.62 * pulse, this.height * 0.6 * pulse)
        .fill({ color: auraColor, alpha: isEnraged ? 0.28 : 0.24 });
    }

    const squashX = telegraphRatio > 0 ? 1 + telegraphRatio * 0.16 : 1;
    const squashY = telegraphRatio > 0 ? 1 - telegraphRatio * 0.14 : 1;
    const bob = state.grounded ? Math.sin(this.animTime * 6) * 0.03 : 0;

    this.bodyContainer.scale.set(
      state.facing * (squashX - bob),
      squashY + bob,
    );
    const shakeX = telegraphRatio > 0.1 ? Math.sin(this.animTime * 65) * 2.5 : 0;
    this.bodyContainer.position.set(shakeX, 0);

    this.flashOverlay.visible = state.isHurtFlashing;
  }
}

/**
 * ボス戦（中ボス／大ボス）共通のステート駆動エネミー基底クラス。
 * - idle → telegraph（ため予備動作）→ charge（突進） / leap（大ジャンプ） / shoot（飛び道具）を実行
 * - アリーナ左右端（context.arenaBounds）または壁で綺麗に折り返す
 */
export abstract class BaseBossEnemy extends Enemy {
  protected aiState: BossAiState = 'idle';
  protected aiTimer = 0.7;
  protected nextAttack: 'charge' | 'leap' | 'shoot' = 'charge';
  protected lastMeleeAttack: 'charge' | 'leap' = 'leap';
  protected remainingHops = 0;
  protected readonly projectilePattern: BossProjectilePattern;
  private shootSecondShotPending = false;
  private pendingProjectiles: BossPendingProjectile[] = [];

  constructor(
    params: ConstructorParameters<typeof Enemy>[0] & {
      projectilePattern?: BossProjectilePattern;
    },
  ) {
    super(params);
    this.projectilePattern = params.projectilePattern ?? 'none';
  }

  /** 現在のAI状態（テスト確認用） */
  public get currentAiState(): BossAiState {
    return this.aiState;
  }

  /** 発射待ちのボス飛び道具リクエストを取り出す */
  public consumePendingProjectiles(): BossPendingProjectile[] {
    if (this.pendingProjectiles.length === 0) return [];
    const list = this.pendingProjectiles;
    this.pendingProjectiles = [];
    return list;
  }

  /** 怒りフェーズ（HP 50%以下）に入っているか */
  public abstract get isEnraged(): boolean;

  protected abstract getIdleDuration(): number;
  protected abstract getTelegraphDuration(): number;
  protected abstract getChargeSpeed(): number;
  protected abstract getJumpSpeedX(): number;
  protected abstract getJumpVelocity(): number;
  protected abstract getLeapHopCount(): number;
  protected abstract getProjectileSpeed(): number;
  protected abstract getProjectileRange(): number;
  protected abstract getProjectileSize(): number;

  protected override onReset(): void {
    this.aiState = 'idle';
    this.aiTimer = this.getIdleDuration();
    this.nextAttack = 'charge';
    this.lastMeleeAttack = 'leap';
    this.remainingHops = 0;
    this.shootSecondShotPending = false;
    this.pendingProjectiles = [];
  }

  protected override getVisualActionParam(): number {
    const base =
      this.aiState === 'telegraph'
        ? Math.max(0, Math.min(1, 1 - this.aiTimer / Math.max(0.05, this.getTelegraphDuration())))
        : 0;
    return this.isEnraged ? 2 + base : base;
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    const arenaMinX = context?.arenaBounds?.minX;
    const arenaMaxX = context?.arenaBounds?.maxX;

    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 900 * dt);
    } else {
      this.updateBossAi(dt, context);
    }

    // 重力適用
    this.vy = Math.min(
      ENEMY_CONFIG.maxFallSpeed,
      this.vy + ENEMY_CONFIG.gravity * dt,
    );

    const moved = moveAndSlideAABB(
      this.bounds,
      this.vx,
      this.vy,
      dt,
      solids,
      { oneWayPlatforms },
    );

    this.x = moved.x;
    this.y = moved.y;
    this.grounded = moved.grounded;
    if (moved.grounded || moved.hitCeiling) {
      this.vy = 0;
    }

    // アリーナ左右端または壁ヒット時の反転・突進終了処理
    let hitWallOrEdge = moved.hitWallLeft || moved.hitWallRight;
    if (arenaMinX !== undefined && this.x < arenaMinX) {
      this.x = arenaMinX;
      hitWallOrEdge = true;
    }
    if (arenaMaxX !== undefined && this.x + this.width > arenaMaxX) {
      this.x = arenaMaxX - this.width;
      hitWallOrEdge = true;
    }

    if (hitWallOrEdge && this.aiState === 'charge') {
      this.vx = 0;
      this.facing = this.facing === 1 ? -1 : 1;
      this.enterIdle();
    } else if (hitWallOrEdge && this.aiState === 'leap') {
      this.facing = this.facing === 1 ? -1 : 1;
      this.vx = this.facing * this.getJumpSpeedX();
    }
  }

  private updateBossAi(dt: number, context?: EnemyUpdateContext): void {
    const facePlayer = () => {
      if (context?.playerCenterX !== undefined) {
        this.facing = context.playerCenterX >= this.centerX ? 1 : -1;
      }
    };

    if (this.aiState === 'idle') {
      this.vx = approachValue(this.vx, 0, 1200 * dt);
      facePlayer();
      this.aiTimer -= dt;
      if (this.aiTimer <= 0 && this.grounded) {
        this.aiState = 'telegraph';
        this.aiTimer = this.getTelegraphDuration();
      }
      return;
    }

    if (this.aiState === 'telegraph') {
      this.vx = approachValue(this.vx, 0, 1500 * dt);
      facePlayer();
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        if (this.nextAttack === 'charge') {
          this.aiState = 'charge';
          this.aiTimer = 1.25;
          this.vx = this.facing * this.getChargeSpeed();
          this.lastMeleeAttack = 'charge';
          this.nextAttack =
            this.projectilePattern !== 'none' ? 'shoot' : 'leap';
        } else if (this.nextAttack === 'shoot') {
          this.aiState = 'shoot';
          this.vx = 0;
          this.fireBossProjectiles();
          this.shootSecondShotPending = this.projectilePattern === 'ice-line';
          this.aiTimer = this.projectilePattern === 'ice-line' ? 0.45 : 0.36;
          this.nextAttack =
            this.lastMeleeAttack === 'charge' ? 'leap' : 'charge';
        } else {
          this.aiState = 'leap';
          this.remainingHops = this.getLeapHopCount();
          this.launchLeapHop(context);
          this.lastMeleeAttack = 'leap';
          this.nextAttack =
            this.projectilePattern !== 'none' ? 'shoot' : 'charge';
        }
      }
      return;
    }

    if (this.aiState === 'shoot') {
      this.vx = approachValue(this.vx, 0, 1500 * dt);
      this.aiTimer -= dt;
      if (this.shootSecondShotPending && this.aiTimer <= 0.22) {
        this.shootSecondShotPending = false;
        this.fireBossProjectiles();
      }
      if (this.aiTimer <= 0) {
        this.enterIdle();
      }
      return;
    }

    if (this.aiState === 'charge') {
      this.vx = this.facing * this.getChargeSpeed();
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        this.enterIdle();
      }
      return;
    }

    if (this.aiState === 'leap') {
      if (this.grounded && this.vy >= 0) {
        this.remainingHops--;
        if (this.remainingHops > 0) {
          this.launchLeapHop(context);
        } else {
          this.enterIdle();
        }
      }
    }
  }

  private launchLeapHop(context?: EnemyUpdateContext): void {
    if (context?.playerCenterX !== undefined) {
      this.facing = context.playerCenterX >= this.centerX ? 1 : -1;
    }
    this.vx = this.facing * this.getJumpSpeedX();
    this.vy = this.getJumpVelocity();
    this.grounded = false;
  }

  private fireBossProjectiles(): void {
    const size = this.getProjectileSize();
    const speed = this.getProjectileSpeed();
    const maxRange = this.getProjectileRange();
    const spawnX = this.facing === 1 ? this.x + this.width - 4 : this.x - size + 4;
    const spawnY = this.y + Math.round(this.height * 0.44 - size * 0.5);

    if (this.projectilePattern === 'ice-line') {
      this.pendingProjectiles.push({
        x: spawnX,
        y: spawnY,
        direction: this.facing,
        speed,
        vx: this.facing * speed,
        vy: 0,
        maxRange,
        damage: this.contactDamage,
        size,
        style: 'ice',
      });
      return;
    }

    if (this.projectilePattern === 'ice-spread') {
      const anglesDeg = this.isEnraged ? [-26, -13, 0, 13, 26] : [-18, 0, 18];
      for (const deg of anglesDeg) {
        const rad = (deg * Math.PI) / 180;
        this.pendingProjectiles.push({
          x: spawnX,
          y: spawnY,
          direction: this.facing,
          speed,
          vx: Math.cos(rad) * speed * this.facing,
          vy: Math.sin(rad) * speed,
          maxRange,
          damage: this.contactDamage,
          size,
          style: 'ice',
        });
      }
    }
  }

  private enterIdle(): void {
    this.aiState = 'idle';
    this.aiTimer = this.getIdleDuration();
    this.vx = 0;
  }
}

/**
 * 中ボス（MidBossEnemy）
 * - 突進＆大ジャンプを交互に繰り出す分かりやすいボス戦導入エネミー
 */
export class MidBossEnemy extends BaseBossEnemy {
  constructor(
    entityId: string,
    data: {
      x: number;
      y: number;
      maxHp?: number;
      initialFacing?: 1 | -1;
      projectilePattern?: BossProjectilePattern;
      visual?: IEnemyVisual;
    },
  ) {
    const cfg = ENEMY_CONFIG.midBoss;
    super({
      entityId,
      kind: 'mid-boss',
      x: data.x,
      y: data.y,
      width: cfg.width,
      height: cfg.height,
      maxHp: data.maxHp ?? cfg.hp,
      initialFacing: data.initialFacing ?? -1,
      projectilePattern: data.projectilePattern ?? 'none',
      visual:
        data.visual ??
        new BossEnemyVisual({
          isBigBoss: false,
          width: cfg.width,
          height: cfg.height,
        }),
    });
    this.hurtInvincibleDuration = cfg.hurtInvincibleDuration;
    this.knockbackResist = cfg.knockbackResist;
    this.aiTimer = cfg.idleDuration;
  }

  public get isEnraged(): boolean {
    return false;
  }

  protected getIdleDuration(): number {
    return ENEMY_CONFIG.midBoss.idleDuration;
  }

  protected getTelegraphDuration(): number {
    return ENEMY_CONFIG.midBoss.telegraphDuration;
  }

  protected getChargeSpeed(): number {
    return ENEMY_CONFIG.midBoss.chargeSpeed;
  }

  protected getJumpSpeedX(): number {
    return ENEMY_CONFIG.midBoss.jumpSpeedX;
  }

  protected getJumpVelocity(): number {
    return ENEMY_CONFIG.midBoss.jumpVelocity;
  }

  protected getLeapHopCount(): number {
    return 1;
  }

  protected getProjectileSpeed(): number {
    return ENEMY_CONFIG.midBoss.projectileSpeed;
  }

  protected getProjectileRange(): number {
    return ENEMY_CONFIG.midBoss.projectileRange;
  }

  protected getProjectileSize(): number {
    return ENEMY_CONFIG.midBoss.projectileSize;
  }
}

/**
 * 大ボス（BigBossEnemy）
 * - HP 50% 以下で怒りフェーズ（第2形態）へ移行し、速度UP＆2連大ジャンプ攻撃を行う
 * - マップ3以降は3方向（怒り時5方向）の氷弾飛び道具も使用する
 */
export class BigBossEnemy extends BaseBossEnemy {
  constructor(
    entityId: string,
    data: {
      x: number;
      y: number;
      maxHp?: number;
      initialFacing?: 1 | -1;
      projectilePattern?: BossProjectilePattern;
      visual?: IEnemyVisual;
    },
  ) {
    const cfg = ENEMY_CONFIG.boss;
    super({
      entityId,
      kind: 'boss',
      x: data.x,
      y: data.y,
      width: cfg.width,
      height: cfg.height,
      maxHp: data.maxHp ?? cfg.hp,
      initialFacing: data.initialFacing ?? -1,
      projectilePattern: data.projectilePattern ?? 'none',
      visual:
        data.visual ??
        new BossEnemyVisual({
          isBigBoss: true,
          width: cfg.width,
          height: cfg.height,
        }),
    });
    this.hurtInvincibleDuration = cfg.hurtInvincibleDuration;
    this.knockbackResist = cfg.knockbackResist;
    this.aiTimer = cfg.idleDuration;
  }

  /** HP が 50% 以下になると怒り第2形態へ移行 */
  public get isEnraged(): boolean {
    return this.hp > 0 && this.hp <= Math.ceil(this.maxHp * 0.5);
  }

  protected getIdleDuration(): number {
    return this.isEnraged
      ? ENEMY_CONFIG.boss.enragedIdleDuration
      : ENEMY_CONFIG.boss.idleDuration;
  }

  protected getTelegraphDuration(): number {
    return this.isEnraged
      ? ENEMY_CONFIG.boss.enragedTelegraphDuration
      : ENEMY_CONFIG.boss.telegraphDuration;
  }

  protected getChargeSpeed(): number {
    return this.isEnraged
      ? ENEMY_CONFIG.boss.enragedChargeSpeed
      : ENEMY_CONFIG.boss.chargeSpeed;
  }

  protected getJumpSpeedX(): number {
    return this.isEnraged
      ? ENEMY_CONFIG.boss.jumpSpeedX * 1.2
      : ENEMY_CONFIG.boss.jumpSpeedX;
  }

  protected getJumpVelocity(): number {
    return ENEMY_CONFIG.boss.jumpVelocity;
  }

  protected getLeapHopCount(): number {
    return this.isEnraged ? 2 : 1;
  }

  protected getProjectileSpeed(): number {
    return this.isEnraged
      ? ENEMY_CONFIG.boss.enragedProjectileSpeed
      : ENEMY_CONFIG.boss.projectileSpeed;
  }

  protected getProjectileRange(): number {
    return ENEMY_CONFIG.boss.projectileRange;
  }

  protected getProjectileSize(): number {
    return ENEMY_CONFIG.boss.projectileSize;
  }
}
