import {
  moveAndSlideAABB,
  type OneWayPlatformRect,
  type Rect,
} from '../../engine/physics/AABB';
import { ENEMY_CONFIG } from '../config/constants';
import {
  BigBossEnemy,
  MidBossEnemy,
  type BossProjectilePattern,
} from './BossEnemy';
import {
  approachValue,
  Enemy,
  hasFloorAhead,
  hasHazardAhead,
  type AttackDefenseResult,
  type EnemyKind,
  type EnemyUpdateContext,
} from './Enemy';
import {
  FlyerEnemyVisual,
  HeavyEnemyVisual,
  IceArmorEnemyVisual,
  JumperEnemyVisual,
  MiniEnemyVisual,
  PatrolEnemyVisual,
  ShieldEnemyVisual,
  ShooterEnemyVisual,
  SpikyEnemyVisual,
  type IEnemyVisual,
} from './EnemyVisual';

/** 遠距離ショット型エネミーから GameScene へ渡す弾発射リクエスト */
export interface PendingEnemyProjectile {
  readonly x: number;
  readonly y: number;
  readonly direction: 1 | -1;
  readonly speed: number;
  readonly maxRange: number;
  readonly damage: number;
}

/** ステージデータやテストから敵を生成するための共通スポーン設定 */
export interface EnemySpawnData {
  /** 敵の行動タイプ */
  kind: EnemyKind;
  /** スポーンAABB左上X座標 (px) */
  x: number;
  /** スポーンAABB左上Y座標 (px) */
  y: number;
  /** 初期の向き (1: 右, -1: 左。省略時は -1) */
  initialFacing?: 1 | -1;
  /** 最大HPの上書き（省略時は各タイプの既定HP） */
  maxHp?: number;
  /** 水平方向の往復範囲（スポーン位置からの片道px距離） */
  patrolRange?: number;
  /** 移動速度の上書き (px/s) */
  speed?: number;
  /** 崖端で折り返すか（地上型のみ、既定 true） */
  detectLedge?: boolean;
  /** ジャンプ間隔の上書き (秒, jumper用) */
  jumpInterval?: number;
  /** ジャンプ初速の上書き (px/s, 上向き負, jumper用) */
  jumpVelocity?: number;
  /** サイン波の上下振幅の上書き (px, flyer用) */
  waveAmplitude?: number;
  /** サイン波の角速度の上書き (rad/s, flyer用) */
  waveAngularSpeed?: number;
  /** サイン波の初期位相 (rad, flyer用) */
  initialPhase?: number;
  /** 弾の発射間隔の上書き (秒, shooter用) */
  fireInterval?: number;
  /** 弾速の上書き (px/s, shooter用) */
  projectileSpeed?: number;
  /** 弾の最大射程の上書き (px, shooter用) */
  projectileRange?: number;
  /** プレイヤー索敵水平距離の上書き (px, shooter用) */
  detectRangeX?: number;
  /** ボス用飛び道具パターン ('none' | 'ice-line' | 'ice-spread') */
  projectilePattern?: BossProjectilePattern;
}

/**
 * 1. 往復パトロール型エネミー（PatrolEnemy）
 * - 足場の上を一定速度で左右に往復する
 * - 壁への衝突、足場の崖端（detectLedge=true時）、または patrolRange 到達時に反転する
 */
export class PatrolEnemy extends Enemy {
  private readonly moveSpeed: number;
  private readonly patrolRange?: number;
  private readonly detectLedge: boolean;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'patrol',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.patrol.width,
      height: ENEMY_CONFIG.patrol.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.patrol.hp,
      initialFacing: data.initialFacing ?? -1,
      visual: data.visual ?? new PatrolEnemyVisual(),
    });

    this.moveSpeed = data.speed ?? ENEMY_CONFIG.patrol.moveSpeed;
    this.patrolRange = data.patrolRange;
    this.detectLedge = data.detectLedge ?? true;
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 750 * dt);
    } else {
      // 1. 往復距離上限による折り返し
      if (this.patrolRange !== undefined && this.patrolRange > 0) {
        if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
          this.facing = -1;
        } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
          this.facing = 1;
        }
      }

      // 2. 接地中の崖端センサー＆前方のトゲ（危険床）回避による折り返し
      const stepLookahead = Math.max(6, this.moveSpeed * dt + 4);
      if (
        this.isPathBlockedAhead(
          this.facing,
          solids,
          oneWayPlatforms,
          context?.hazardRects,
          stepLookahead,
        )
      ) {
        const opposite: 1 | -1 = this.facing === 1 ? -1 : 1;
        if (
          !this.isPathBlockedAhead(
            opposite,
            solids,
            oneWayPlatforms,
            context?.hazardRects,
            stepLookahead,
          )
        ) {
          this.facing = opposite;
          this.vx = this.facing * this.moveSpeed;
        } else {
          // 両側とも崖やトゲで挟まれている場合はその場で停止する
          this.vx = 0;
        }
      } else {
        this.vx = this.facing * this.moveSpeed;
      }
    }

    // 3. 重力と地形衝突解決
    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    // 4. 壁衝突による折り返し
    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }

  private isPathBlockedAhead(
    dir: 1 | -1,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    hazardRects: readonly Rect[] | undefined,
    lookaheadX: number,
  ): boolean {
    if (hasHazardAhead(this.bounds, dir, hazardRects, lookaheadX)) {
      return true;
    }
    if (
      this.grounded &&
      this.detectLedge &&
      !hasFloorAhead(this.bounds, dir, solids, oneWayPlatforms)
    ) {
      return true;
    }
    return false;
  }
}

/**
 * 2. ジャンプ型エネミー（JumperEnemy）
 * - 地上で一定間隔待機し、ジャンプ直前にしゃがみ予備動作を見せてから前方斜め上（または真上）へ跳躍する
 * - 壁衝突・崖端・往復範囲を超えた場合は反対向きへ折り返して跳ねる
 */
export class JumperEnemy extends Enemy {
  private readonly jumpInterval: number;
  private readonly telegraphDuration: number;
  private readonly jumpVelocity: number;
  private readonly horizontalJumpSpeed: number;
  private readonly patrolRange?: number;
  private readonly detectLedge: boolean;

  private waitTimer = 0;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'jumper',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.jumper.width,
      height: ENEMY_CONFIG.jumper.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.jumper.hp,
      initialFacing: data.initialFacing ?? -1,
      visual: data.visual ?? new JumperEnemyVisual(),
    });

    this.jumpInterval = data.jumpInterval ?? ENEMY_CONFIG.jumper.jumpInterval;
    this.telegraphDuration = Math.min(
      this.jumpInterval,
      ENEMY_CONFIG.jumper.telegraphDuration,
    );
    this.jumpVelocity = data.jumpVelocity ?? ENEMY_CONFIG.jumper.jumpVelocity;
    this.horizontalJumpSpeed =
      data.speed ?? ENEMY_CONFIG.jumper.horizontalJumpSpeed;
    this.patrolRange = data.patrolRange;
    this.detectLedge = data.detectLedge ?? true;
  }

  protected override onReset(): void {
    this.waitTimer = 0;
  }

  protected override getVisualActionParam(): number {
    if (!this.grounded || this.isHurtStunned) return 0;
    const telegraphStart = Math.max(0, this.jumpInterval - this.telegraphDuration);
    if (this.waitTimer <= telegraphStart || this.telegraphDuration <= 0) {
      return 0;
    }
    return Math.min(1, (this.waitTimer - telegraphStart) / this.telegraphDuration);
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.grounded) {
      if (this.isHurtStunned) {
        this.vx = approachValue(this.vx, 0, 900 * dt);
      } else {
        this.vx = 0;
        this.waitTimer += dt;

        if (this.waitTimer >= this.jumpInterval) {
          this.waitTimer = 0;

          // 往復範囲に達していたら反対方向へ向ける
          if (this.patrolRange !== undefined && this.patrolRange > 0) {
            if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
              this.facing = -1;
            } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
              this.facing = 1;
            }
          }

          let horizontalSpeed = this.horizontalJumpSpeed;
          if (horizontalSpeed > 0) {
            // 1回のジャンプ着地距離内にトゲや崖があれば反対側へ折り返す
            const estAirTime = (Math.abs(this.jumpVelocity) * 2) / ENEMY_CONFIG.gravity;
            const jumpReachX = Math.max(24, estAirTime * horizontalSpeed + 10);

            if (
              !this.canSafelyJumpToward(
                this.facing,
                solids,
                oneWayPlatforms,
                context?.hazardRects,
                jumpReachX,
              )
            ) {
              const opposite: 1 | -1 = this.facing === 1 ? -1 : 1;
              if (
                this.canSafelyJumpToward(
                  opposite,
                  solids,
                  oneWayPlatforms,
                  context?.hazardRects,
                  jumpReachX,
                )
              ) {
                this.facing = opposite;
              } else {
                // 両側とも危険な場合はその場で真上にジャンプする
                horizontalSpeed = 0;
              }
            }
          }

          this.vy = this.jumpVelocity;
          this.vx = this.facing * horizontalSpeed;
          this.grounded = false;
        }
      }
    }

    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }

  private canSafelyJumpToward(
    dir: 1 | -1,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    hazardRects: readonly Rect[] | undefined,
    jumpReachX: number,
  ): boolean {
    if (hasHazardAhead(this.bounds, dir, hazardRects, jumpReachX)) {
      return false;
    }
    if (
      this.detectLedge &&
      !hasFloorAhead(this.bounds, dir, solids, oneWayPlatforms, 18, 12)
    ) {
      return false;
    }
    return true;
  }
}

/**
 * 3. 飛行・サイン波型エネミー（FlyerEnemy）
 * - 重力の影響を受けず、空中で水平往復しながらサイン波（正弦波）軌道で上下にふわふわ移動する
 * - ソリッド壁に当たった場合または patrolRange 到達時に水平方向を折り返す
 */
export class FlyerEnemy extends Enemy {
  private readonly horizontalSpeed: number;
  private readonly patrolRange: number;
  private readonly waveAmplitude: number;
  private readonly waveAngularSpeed: number;
  private readonly initialPhase: number;

  private waveTime = 0;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'flyer',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.flyer.width,
      height: ENEMY_CONFIG.flyer.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.flyer.hp,
      initialFacing: data.initialFacing ?? -1,
      visual: data.visual ?? new FlyerEnemyVisual(),
    });

    this.horizontalSpeed = data.speed ?? ENEMY_CONFIG.flyer.horizontalSpeed;
    this.patrolRange = data.patrolRange ?? ENEMY_CONFIG.flyer.defaultPatrolRange;
    this.waveAmplitude = data.waveAmplitude ?? ENEMY_CONFIG.flyer.waveAmplitude;
    this.waveAngularSpeed =
      data.waveAngularSpeed ?? ENEMY_CONFIG.flyer.waveAngularSpeed;
    this.initialPhase = data.initialPhase ?? 0;
  }

  protected override onReset(): void {
    this.waveTime = 0;
  }

  protected override onDamaged(knockbackDir: -1 | 1): void {
    // 飛行型は基準高度（spawnY）を維持するため水平ノックバックのみ付与
    this.vx = knockbackDir * ENEMY_CONFIG.knockbackSpeedX * 0.75;
  }

  protected updateBehavior(dt: number, solids: readonly Rect[]): void {
    this.waveTime += dt * this.waveAngularSpeed;

    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 650 * dt);
    } else {
      if (this.patrolRange > 0) {
        if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
          this.facing = -1;
        } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
          this.facing = 1;
        }
      }
      this.vx = this.facing * this.horizontalSpeed;
    }

    // サイン波による目標Y座標から今フレームのY速度を算出
    const targetY =
      this.spawnY +
      Math.sin(this.waveTime + this.initialPhase) * this.waveAmplitude;
    this.vy = dt > 0 ? (targetY - this.y) / dt : 0;

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids);

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = false;

    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }
}

/**
 * 4. トゲかぶり型エネミー（SpikyEnemy）— マップ2〜
 * - 上から踏みつけ無効（isStompImmune = true）。剣や羽スイング、属性攻撃で横から倒す
 * - PatrolEnemy と同様に足場上をゆっくり往復し、壁・崖端・トゲ床・patrolRange で折り返す
 */
export class SpikyEnemy extends Enemy {
  private readonly moveSpeed: number;
  private readonly patrolRange?: number;
  private readonly detectLedge: boolean;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'spiky',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.spiky.width,
      height: ENEMY_CONFIG.spiky.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.spiky.hp,
      initialFacing: data.initialFacing ?? -1,
      stompImmune: true,
      visual: data.visual ?? new SpikyEnemyVisual(),
    });

    this.moveSpeed = data.speed ?? ENEMY_CONFIG.spiky.moveSpeed;
    this.patrolRange = data.patrolRange;
    this.detectLedge = data.detectLedge ?? true;
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 750 * dt);
    } else {
      if (this.patrolRange !== undefined && this.patrolRange > 0) {
        if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
          this.facing = -1;
        } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
          this.facing = 1;
        }
      }

      const stepLookahead = Math.max(6, this.moveSpeed * dt + 4);
      if (
        this.isPathBlockedAhead(
          this.facing,
          solids,
          oneWayPlatforms,
          context?.hazardRects,
          stepLookahead,
        )
      ) {
        const opposite: 1 | -1 = this.facing === 1 ? -1 : 1;
        if (
          !this.isPathBlockedAhead(
            opposite,
            solids,
            oneWayPlatforms,
            context?.hazardRects,
            stepLookahead,
          )
        ) {
          this.facing = opposite;
          this.vx = this.facing * this.moveSpeed;
        } else {
          this.vx = 0;
        }
      } else {
        this.vx = this.facing * this.moveSpeed;
      }
    }

    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }

  private isPathBlockedAhead(
    dir: 1 | -1,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    hazardRects: readonly Rect[] | undefined,
    lookaheadX: number,
  ): boolean {
    if (hasHazardAhead(this.bounds, dir, hazardRects, lookaheadX)) {
      return true;
    }
    if (
      this.grounded &&
      this.detectLedge &&
      !hasFloorAhead(this.bounds, dir, solids, oneWayPlatforms)
    ) {
      return true;
    }
    return false;
  }
}

/**
 * 5. 遠距離ショット型エネミー（ShooterEnemy）— マップ2〜
 * - 足場上に留まり、プレイヤーが索敵範囲内にいるとプレイヤー方向へ向き直り、
 *   一定間隔＋予備動作発光のあとに水平直線弾（EnemyProjectile）を発射する
 */
export class ShooterEnemy extends Enemy {
  private readonly fireInterval: number;
  private readonly telegraphDuration: number;
  private readonly projectileSpeed: number;
  private readonly projectileRange: number;
  private readonly detectRangeX: number;
  private readonly detectRangeY: number;

  private fireTimer = 0;
  private pendingProjectile: PendingEnemyProjectile | null = null;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'shooter',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.shooter.width,
      height: ENEMY_CONFIG.shooter.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.shooter.hp,
      initialFacing: data.initialFacing ?? -1,
      visual: data.visual ?? new ShooterEnemyVisual(),
    });

    this.fireInterval = data.fireInterval ?? ENEMY_CONFIG.shooter.fireInterval;
    this.telegraphDuration = Math.min(
      this.fireInterval,
      ENEMY_CONFIG.shooter.telegraphDuration,
    );
    this.projectileSpeed =
      data.projectileSpeed ?? ENEMY_CONFIG.shooter.projectileSpeed;
    this.projectileRange =
      data.projectileRange ?? ENEMY_CONFIG.shooter.projectileRange;
    this.detectRangeX = data.detectRangeX ?? ENEMY_CONFIG.shooter.detectRangeX;
    this.detectRangeY = ENEMY_CONFIG.shooter.detectRangeY;
  }

  /** 発射待ちの敵弾リクエストを取り出す（GameScene が毎フレーム回収する） */
  public consumePendingProjectile(): PendingEnemyProjectile | null {
    const req = this.pendingProjectile;
    this.pendingProjectile = null;
    return req;
  }

  protected override onReset(): void {
    this.fireTimer = 0;
    this.pendingProjectile = null;
  }

  protected override onDamaged(
    knockbackDir: -1 | 1,
    fromStomp = false,
    knockbackScaleX = 1,
    knockbackScaleY = 1,
  ): void {
    super.onDamaged(knockbackDir, fromStomp, knockbackScaleX, knockbackScaleY);
    // 被弾時は予備動作を少し戻して理不尽な即撃ちを防ぐ
    const telegraphStart = Math.max(0, this.fireInterval - this.telegraphDuration);
    if (this.fireTimer > telegraphStart) {
      this.fireTimer = Math.max(0, telegraphStart - 0.35);
    }
  }

  protected override getVisualActionParam(): number {
    if (!this.isAlive || this.isHurtStunned || this.isFrozen || this.isShocked) {
      return 0;
    }
    const telegraphStart = Math.max(0, this.fireInterval - this.telegraphDuration);
    if (this.fireTimer <= telegraphStart || this.telegraphDuration <= 0) {
      return 0;
    }
    return Math.min(1, (this.fireTimer - telegraphStart) / this.telegraphDuration);
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 850 * dt);
    } else {
      this.vx = approachValue(this.vx, 0, 1200 * dt);

      const playerX = context?.playerCenterX;
      const playerY = context?.playerCenterY;
      const inRange =
        playerX !== undefined &&
        Math.abs(playerX - this.centerX) <= this.detectRangeX &&
        (playerY === undefined ||
          Math.abs(playerY - this.centerY) <= this.detectRangeY);

      if (inRange) {
        // 予備動作中は直前で向きを変えすぎないよう、チャージ開始前のみプレイヤー側へ向き直す
        const telegraphStart = Math.max(0, this.fireInterval - this.telegraphDuration);
        if (this.fireTimer < telegraphStart && Math.abs(playerX - this.centerX) > 8) {
          this.facing = playerX >= this.centerX ? 1 : -1;
        }

        this.fireTimer += dt;
        if (this.fireTimer >= this.fireInterval) {
          this.fireTimer = 0;
          const size = ENEMY_CONFIG.shooter.projectileSize;
          const spawnX =
            this.facing === 1 ? this.x + this.width - 2 : this.x - size + 2;
          const spawnY = this.y + Math.round(this.height * 0.34 - size * 0.5);
          this.pendingProjectile = {
            x: spawnX,
            y: spawnY,
            direction: this.facing,
            speed: this.projectileSpeed,
            maxRange: this.projectileRange,
            damage: this.contactDamage,
          };
        }
      } else {
        // 索敵範囲外ではチャージをリセットして、近づいた瞬間の不意打ちを防ぐ
        this.fireTimer = Math.min(
          this.fireTimer,
          Math.max(0, this.fireInterval - this.telegraphDuration - 0.5),
        );
      }
    }

    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;
  }
}

/**
 * 6. 群れ・ミニ系エネミー（MiniEnemy）— マップ2〜
 * - 小柄・HP 1・やや素早い地上往復パトロール敵
 * - 複数体並べて剣の広範囲スラッシュや属性攻撃で一気に薙ぎ払う爽快感要員
 */
export class MiniEnemy extends Enemy {
  private readonly moveSpeed: number;
  private readonly patrolRange?: number;
  private readonly detectLedge: boolean;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'mini',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.mini.width,
      height: ENEMY_CONFIG.mini.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.mini.hp,
      initialFacing: data.initialFacing ?? -1,
      visual: data.visual ?? new MiniEnemyVisual(),
    });

    this.moveSpeed = data.speed ?? ENEMY_CONFIG.mini.moveSpeed;
    this.patrolRange = data.patrolRange;
    this.detectLedge = data.detectLedge ?? true;
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 750 * dt);
    } else {
      if (this.patrolRange !== undefined && this.patrolRange > 0) {
        if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
          this.facing = -1;
        } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
          this.facing = 1;
        }
      }

      const stepLookahead = Math.max(5, this.moveSpeed * dt + 4);
      if (
        this.isPathBlockedAhead(
          this.facing,
          solids,
          oneWayPlatforms,
          context?.hazardRects,
          stepLookahead,
        )
      ) {
        const opposite: 1 | -1 = this.facing === 1 ? -1 : 1;
        if (
          !this.isPathBlockedAhead(
            opposite,
            solids,
            oneWayPlatforms,
            context?.hazardRects,
            stepLookahead,
          )
        ) {
          this.facing = opposite;
          this.vx = this.facing * this.moveSpeed;
        } else {
          this.vx = 0;
        }
      } else {
        this.vx = this.facing * this.moveSpeed;
      }
    }

    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }

  private isPathBlockedAhead(
    dir: 1 | -1,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    hazardRects: readonly Rect[] | undefined,
    lookaheadX: number,
  ): boolean {
    if (hasHazardAhead(this.bounds, dir, hazardRects, lookaheadX)) {
      return true;
    }
    if (
      this.grounded &&
      this.detectLedge &&
      !hasFloorAhead(this.bounds, dir, solids, oneWayPlatforms)
    ) {
      return true;
    }
    return false;
  }
}

/**
 * 7. 氷結アーマー型エネミー（IceArmorEnemy）— マップ3〜
 * - 踏みつけ無効＆通常攻撃・氷・雷が無効。火炎攻撃🔥（またはみかん無敵体当たり）のみダメージが通る
 */
export class IceArmorEnemy extends Enemy {
  private readonly moveSpeed: number;
  private readonly patrolRange?: number;
  private readonly detectLedge: boolean;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'ice-armor',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.iceArmor.width,
      height: ENEMY_CONFIG.iceArmor.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.iceArmor.hp,
      initialFacing: data.initialFacing ?? -1,
      stompImmune: true,
      visual: data.visual ?? new IceArmorEnemyVisual(),
    });

    this.moveSpeed = data.speed ?? ENEMY_CONFIG.iceArmor.moveSpeed;
    this.patrolRange = data.patrolRange;
    this.detectLedge = data.detectLedge ?? true;
  }

  public override checkAttackDefense(
    skillId: string,
    _attackerCenterX?: number,
  ): AttackDefenseResult {
    if (skillId === 'flame-breath' || skillId === 'mikan-touch') {
      return { blocked: false };
    }
    return { blocked: true, reason: 'fire-only' };
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 750 * dt);
    } else {
      if (this.patrolRange !== undefined && this.patrolRange > 0) {
        if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
          this.facing = -1;
        } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
          this.facing = 1;
        }
      }

      const stepLookahead = Math.max(6, this.moveSpeed * dt + 4);
      if (
        hasHazardAhead(this.bounds, this.facing, context?.hazardRects, stepLookahead) ||
        (this.grounded &&
          this.detectLedge &&
          !hasFloorAhead(this.bounds, this.facing, solids, oneWayPlatforms))
      ) {
        const opposite: 1 | -1 = this.facing === 1 ? -1 : 1;
        if (
          !hasHazardAhead(this.bounds, opposite, context?.hazardRects, stepLookahead) &&
          (!this.grounded ||
            !this.detectLedge ||
            hasFloorAhead(this.bounds, opposite, solids, oneWayPlatforms))
        ) {
          this.facing = opposite;
          this.vx = this.facing * this.moveSpeed;
        } else {
          this.vx = 0;
        }
      } else {
        this.vx = this.facing * this.moveSpeed;
      }
    }

    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }
}

/**
 * 8. 盾持ち・ガード型エネミー（ShieldEnemy）— マップ3〜
 * - 正面からの通常攻撃（羽・剣・衝撃波）を盾で弾く
 * - 背後からの攻撃、上からの踏みつけ、火炎放射🔥（盾貫通）、氷・雷・みかん無敵は有効
 */
export class ShieldEnemy extends Enemy {
  private readonly moveSpeed: number;
  private readonly patrolRange?: number;
  private readonly detectLedge: boolean;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'shield',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.shield.width,
      height: ENEMY_CONFIG.shield.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.shield.hp,
      initialFacing: data.initialFacing ?? -1,
      visual: data.visual ?? new ShieldEnemyVisual(),
    });

    this.moveSpeed = data.speed ?? ENEMY_CONFIG.shield.moveSpeed;
    this.patrolRange = data.patrolRange;
    this.detectLedge = data.detectLedge ?? true;
  }

  public override checkAttackDefense(
    skillId: string,
    attackerCenterX?: number,
  ): AttackDefenseResult {
    const isBlockablePhysical =
      skillId === 'wing-swing' ||
      skillId.startsWith('sword-slash') ||
      skillId === 'sword-shockwave';
    if (!isBlockablePhysical || attackerCenterX === undefined) {
      return { blocked: false };
    }

    // 攻撃者が敵の向いている正面側にいれば盾でガードする
    const attackerInFront =
      this.facing === 1
        ? attackerCenterX >= this.centerX
        : attackerCenterX <= this.centerX;
    return attackerInFront
      ? { blocked: true, reason: 'shield-guard' }
      : { blocked: false };
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 750 * dt);
    } else {
      if (this.patrolRange !== undefined && this.patrolRange > 0) {
        if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
          this.facing = -1;
        } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
          this.facing = 1;
        }
      }

      const stepLookahead = Math.max(6, this.moveSpeed * dt + 4);
      if (
        hasHazardAhead(this.bounds, this.facing, context?.hazardRects, stepLookahead) ||
        (this.grounded &&
          this.detectLedge &&
          !hasFloorAhead(this.bounds, this.facing, solids, oneWayPlatforms))
      ) {
        const opposite: 1 | -1 = this.facing === 1 ? -1 : 1;
        if (
          !hasHazardAhead(this.bounds, opposite, context?.hazardRects, stepLookahead) &&
          (!this.grounded ||
            !this.detectLedge ||
            hasFloorAhead(this.bounds, opposite, solids, oneWayPlatforms))
        ) {
          this.facing = opposite;
          this.vx = this.facing * this.moveSpeed;
        } else {
          this.vx = 0;
        }
      } else {
        this.vx = this.facing * this.moveSpeed;
      }
    }

    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }
}

/**
 * 9. 重装甲・タンク型エネミー（HeavyEnemy）— マップ3〜
 * - 高HP（6）・大型サイズ・強ノックバック耐性を持ち、火炎放射の高火力で豪快に溶かすターゲット
 */
export class HeavyEnemy extends Enemy {
  private readonly moveSpeed: number;
  private readonly patrolRange?: number;
  private readonly detectLedge: boolean;

  constructor(
    entityId: string,
    data: Omit<EnemySpawnData, 'kind'> & { visual?: IEnemyVisual },
  ) {
    super({
      entityId,
      kind: 'heavy',
      x: data.x,
      y: data.y,
      width: ENEMY_CONFIG.heavy.width,
      height: ENEMY_CONFIG.heavy.height,
      maxHp: data.maxHp ?? ENEMY_CONFIG.heavy.hp,
      initialFacing: data.initialFacing ?? -1,
      visual: data.visual ?? new HeavyEnemyVisual(),
    });

    this.knockbackResist = ENEMY_CONFIG.heavy.knockbackResist;
    this.moveSpeed = data.speed ?? ENEMY_CONFIG.heavy.moveSpeed;
    this.patrolRange = data.patrolRange;
    this.detectLedge = data.detectLedge ?? true;
  }

  protected updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isHurtStunned) {
      this.vx = approachValue(this.vx, 0, 900 * dt);
    } else {
      if (this.patrolRange !== undefined && this.patrolRange > 0) {
        if (this.facing === 1 && this.x >= this.spawnX + this.patrolRange) {
          this.facing = -1;
        } else if (this.facing === -1 && this.x <= this.spawnX - this.patrolRange) {
          this.facing = 1;
        }
      }

      const stepLookahead = Math.max(6, this.moveSpeed * dt + 4);
      if (
        hasHazardAhead(this.bounds, this.facing, context?.hazardRects, stepLookahead) ||
        (this.grounded &&
          this.detectLedge &&
          !hasFloorAhead(this.bounds, this.facing, solids, oneWayPlatforms))
      ) {
        const opposite: 1 | -1 = this.facing === 1 ? -1 : 1;
        if (
          !hasHazardAhead(this.bounds, opposite, context?.hazardRects, stepLookahead) &&
          (!this.grounded ||
            !this.detectLedge ||
            hasFloorAhead(this.bounds, opposite, solids, oneWayPlatforms))
        ) {
          this.facing = opposite;
          this.vx = this.facing * this.moveSpeed;
        } else {
          this.vx = 0;
        }
      } else {
        this.vx = this.facing * this.moveSpeed;
      }
    }

    this.vy = Math.min(
      this.vy + ENEMY_CONFIG.gravity * dt,
      ENEMY_CONFIG.maxFallSpeed,
    );

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    if (result.hitWallRight) {
      this.facing = -1;
    } else if (result.hitWallLeft) {
      this.facing = 1;
    }
  }
}

/** EnemySpawnData から対応する Enemy サブクラスインスタンスを生成するファクトリ */
export function createEnemy(
  entityId: string,
  data: EnemySpawnData,
  visual?: IEnemyVisual,
): Enemy {
  switch (data.kind) {
    case 'patrol':
      return new PatrolEnemy(entityId, { ...data, visual });
    case 'jumper':
      return new JumperEnemy(entityId, { ...data, visual });
    case 'flyer':
      return new FlyerEnemy(entityId, { ...data, visual });
    case 'spiky':
      return new SpikyEnemy(entityId, { ...data, visual });
    case 'shooter':
      return new ShooterEnemy(entityId, { ...data, visual });
    case 'mini':
      return new MiniEnemy(entityId, { ...data, visual });
    case 'ice-armor':
      return new IceArmorEnemy(entityId, { ...data, visual });
    case 'shield':
      return new ShieldEnemy(entityId, { ...data, visual });
    case 'heavy':
      return new HeavyEnemy(entityId, { ...data, visual });
    case 'mid-boss':
      return new MidBossEnemy(entityId, { ...data, visual });
    case 'boss':
      return new BigBossEnemy(entityId, { ...data, visual });
  }
}
