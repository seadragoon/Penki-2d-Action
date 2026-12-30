import { Container, Graphics } from 'pixi.js';
import {
  moveAndSlideAABB,
  type OneWayPlatformRect,
  type Rect,
} from '../../engine/physics/AABB';
import { createHitbox, type Hitbox, type Hurtbox } from '../../engine/physics/Combat';
import { ENEMY_CONFIG } from '../config/constants';
import type { IEnemyVisual } from './EnemyVisual';

/** 敵キャラクターの行動タイプ識別子 */
export type EnemyKind =
  | 'patrol'
  | 'jumper'
  | 'flyer'
  | 'spiky'
  | 'shooter'
  | 'mini'
  | 'ice-armor'
  | 'shield'
  | 'heavy'
  | 'mid-boss'
  | 'boss';

/** 敵の防御・耐性判定結果（火炎専用敵・正面盾ガード敵などで使用） */
export interface AttackDefenseResult {
  readonly blocked: boolean;
  readonly reason?: 'fire-only' | 'shield-guard';
}

/** 敵更新時に必要に応じて参照できるコンテキスト（プレイヤー座標・トゲ等の危険地帯矩形・ボスアリーナ範囲） */
export interface EnemyUpdateContext {
  readonly playerCenterX?: number;
  readonly playerCenterY?: number;
  /** 地上型の敵が踏み込まず手前で折り返す危険地帯（トゲ床など）の矩形リスト */
  readonly hazardRects?: readonly Rect[];
  /** ボス戦アリーナ等で敵の行動を制限する左右範囲 */
  readonly arenaBounds?: { readonly minX: number; readonly maxX: number };
}

/** Enemy 基底クラスの初期化パラメータ */
export interface EnemyBaseParams {
  entityId: string;
  kind: EnemyKind;
  x: number;
  y: number;
  width: number;
  height: number;
  maxHp: number;
  initialFacing?: 1 | -1;
  contactDamage?: number;
  /** true の場合、上から踏みつけできず接触ダメージとなる（トゲかぶり敵など） */
  stompImmune?: boolean;
  visual: IEnemyVisual;
}

/**
 * 全敵キャラクター共通の抽象基底クラス。
 * - 地形衝突判定（bounds: AABB）
 * - 被弾判定（hurtbox: Hurtbox）
 * - プレイヤーへの接触ダメージ判定（getActiveHitboxes(): Hitbox[]）
 * - 被弾フラッシュ・ノックバック硬直・撃破ポップ演出
 * - 描画表現（IEnemyVisual）の分離とリスポーンリセット
 */
export abstract class Enemy {
  public readonly entityId: string;
  public readonly kind: EnemyKind;
  public readonly container = new Container();

  /** ワールド空間での地形衝突用AABB左上座標とサイズ */
  public x: number;
  public y: number;
  public readonly width: number;
  public readonly height: number;

  /** 速度 (px/s) */
  public vx = 0;
  public vy = 0;

  /** 接地・向き状態 */
  public grounded = false;
  public facing: 1 | -1;

  /** HP・接触ダメージ・踏みつけ耐性 */
  public readonly maxHp: number;
  public hp: number;
  public readonly contactDamage: number;
  public readonly isStompImmune: boolean;

  /** リトライ時の初期スポーン情報 */
  protected readonly spawnX: number;
  protected readonly spawnY: number;
  protected readonly initialFacing: 1 | -1;

  /** 被弾・撃破・状態異常（凍結・感電）演出タイマー */
  protected hurtFlashTimer = 0;
  protected hurtStunTimer = 0;
  protected hurtInvincibleTimer = 0;
  protected hurtInvincibleDuration = 0;
  protected knockbackResist = 1;
  protected freezeTimer = 0;
  protected shockTimer = 0;
  private statusAnimTime = 0;
  private defeatTimer = 0;
  private defeated = false;

  private readonly contactHitbox: Hitbox;
  private readonly statusOverlay = new Graphics();
  private visual: IEnemyVisual;

  constructor(params: EnemyBaseParams) {
    this.entityId = params.entityId;
    this.kind = params.kind;
    this.x = params.x;
    this.y = params.y;
    this.spawnX = params.x;
    this.spawnY = params.y;
    this.width = params.width;
    this.height = params.height;
    this.maxHp = Math.max(1, params.maxHp);
    this.hp = this.maxHp;
    this.initialFacing = params.initialFacing ?? -1;
    this.facing = this.initialFacing;
    this.contactDamage = params.contactDamage ?? ENEMY_CONFIG.contactDamage;
    this.isStompImmune = params.stompImmune ?? false;

    this.contactHitbox = createHitbox({
      instanceId: `${this.entityId}-contact`,
      skillId: 'enemy-contact',
      faction: 'enemy',
      rect: this.computeContactHitboxRect(),
      damage: this.contactDamage,
      knockbackDirX: 0,
      oncePerSwing: false,
    });

    this.visual = params.visual;
    this.container.addChild(this.visual.view, this.statusOverlay);
    this.syncContainerPosition();
  }

  /** 生存しており戦闘・行動が有効か */
  public get isAlive(): boolean {
    return !this.defeated && this.hp > 0;
  }

  /** HPが0になり撃破状態（撃破演出中または消滅済み）か */
  public get isDefeated(): boolean {
    return this.defeated;
  }

  /** 撃破演出まで完了し、フィールド上から完全に消滅したか */
  public get isRemoved(): boolean {
    return this.defeated && this.defeatTimer >= ENEMY_CONFIG.defeatDuration;
  }

  /** 被弾直後のノックバック硬直中か */
  public get isHurtStunned(): boolean {
    return this.hurtStunTimer > 0;
  }

  /** 氷攻撃による凍結状態中か */
  public get isFrozen(): boolean {
    return this.freezeTimer > 0;
  }

  /** 雷攻撃による感電しびれ状態中か */
  public get isShocked(): boolean {
    return this.shockTimer > 0;
  }

  /** ボス系エネミー（中ボス・大ボス）か */
  public get isBoss(): boolean {
    return this.kind === 'mid-boss' || this.kind === 'boss';
  }

  /**
   * プレイヤーからの攻撃が敵の耐性・盾ガードで弾かれるかを判定する。
   * サブクラス（IceArmorEnemy / ShieldEnemy 等）でオーバーライドする。
   */
  public checkAttackDefense(
    _skillId: string,
    _attackerCenterX?: number,
  ): AttackDefenseResult {
    return { blocked: false };
  }

  /** 凍結状態を付与する（ボスは短縮時間） */
  public applyFreeze(durationSec: number): void {
    if (!this.isAlive || durationSec <= 0) return;
    this.freezeTimer = Math.max(this.freezeTimer, durationSec);
    this.vx = 0;
    this.vy = 0;
  }

  /** 凍結状態を即時解除する（氷砕け時） */
  public clearFreeze(): boolean {
    if (this.freezeTimer <= 0) return false;
    this.freezeTimer = 0;
    this.statusOverlay.clear();
    return true;
  }

  /** 感電しびれ状態を付与する */
  public applyShock(durationSec: number): void {
    if (!this.isAlive || durationSec <= 0) return;
    this.shockTimer = Math.max(this.shockTimer, durationSec);
    this.vx *= 0.25;
  }

  /** 地形衝突用の AABB 矩形 */
  public get bounds(): Rect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }

  /** 中心X座標 */
  public get centerX(): number {
    return this.x + this.width * 0.5;
  }

  /** 中心Y座標 */
  public get centerY(): number {
    return this.y + this.height * 0.5;
  }

  /**
   * プレイヤー攻撃を受ける被弾判定（Hurtbox）。
   * 撃破後は active = false となり当たり判定が消える。
   */
  public get hurtbox(): Hurtbox {
    const ix = ENEMY_CONFIG.hurtboxInsetX;
    const iy = ENEMY_CONFIG.hurtboxInsetY;
    return {
      entityId: this.entityId,
      faction: 'enemy',
      rect: {
        x: this.x + ix,
        y: this.y + iy,
        width: Math.max(4, this.width - ix * 2),
        height: Math.max(4, this.height - iy * 2),
      },
      active: this.isAlive && this.hurtInvincibleTimer <= 0,
    };
  }

  /**
   * プレイヤーへ接触ダメージを与える攻撃判定（Hitbox）。
   * 生存中かつ被弾硬直・凍結・感電中でない場合のみ有効。
   */
  public getActiveHitboxes(): readonly Hitbox[] {
    if (!this.isAlive || this.isHurtStunned || this.isFrozen || this.isShocked) {
      return [];
    }
    this.contactHitbox.rect = this.computeContactHitboxRect();
    return [this.contactHitbox];
  }

  /** 後からスプライト等のビジュアルへ差し替える */
  public setVisual(nextVisual: IEnemyVisual): void {
    this.container.removeChild(this.visual.view);
    this.visual.view.destroy({ children: true });
    this.visual = nextVisual;
    this.container.addChildAt(this.visual.view, 0);
    this.syncContainerPosition();
  }

  /** ステージリトライ時に初期スポーン位置・HP・行動状態へ復元する */
  public reset(): void {
    this.x = this.spawnX;
    this.y = this.spawnY;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.facing = this.initialFacing;
    this.hp = this.maxHp;
    this.hurtFlashTimer = 0;
    this.hurtStunTimer = 0;
    this.hurtInvincibleTimer = 0;
    this.freezeTimer = 0;
    this.shockTimer = 0;
    this.statusOverlay.clear();
    this.defeatTimer = 0;
    this.defeated = false;
    this.container.visible = true;

    this.onReset();
    this.contactHitbox.rect = this.computeContactHitboxRect();
    this.updateVisual(0);
    this.syncContainerPosition();
  }

  /**
   * プレイヤーの攻撃を受けた際のダメージ・ノックバック・撃破遷移処理。
   * fromStomp = true の場合は上方向へ跳ね上げず、その場または下向きに押し潰す挙動にする。
   * knockbackScaleX / knockbackScaleY で剣3連撃フィニッシュ等の吹き飛ばし倍率を指定可能。
   * 既に撃破済みの場合などは false を返す。
   */
  public takeDamage(
    amount: number,
    knockbackDir: -1 | 1,
    fromStomp = false,
    knockbackScaleX = 1,
    knockbackScaleY = 1,
  ): boolean {
    if (!this.isAlive || amount <= 0 || this.hurtInvincibleTimer > 0) {
      return false;
    }

    this.hp = Math.max(0, this.hp - amount);
    this.hurtFlashTimer = ENEMY_CONFIG.hurtFlashDuration;
    this.hurtInvincibleTimer = this.hurtInvincibleDuration;

    if (this.hp <= 0) {
      this.defeated = true;
      this.defeatTimer = 0;
      this.hurtStunTimer = 0;
      this.hurtInvincibleTimer = 0;
      this.freezeTimer = 0;
      this.shockTimer = 0;
      this.statusOverlay.clear();
      this.vx = 0;
      this.vy = 0;
      return true;
    }

    this.hurtStunTimer =
      ENEMY_CONFIG.hurtStunDuration *
      this.knockbackResist *
      Math.max(0.85, Math.min(1.6, knockbackScaleX));
    this.onDamaged(knockbackDir, fromStomp, knockbackScaleX, knockbackScaleY);
    return true;
  }

  /** 固定タイムステップごとの更新 */
  public fixedUpdate(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[] = [],
    context?: EnemyUpdateContext,
  ): void {
    if (this.isRemoved) {
      this.container.visible = false;
      return;
    }

    if (this.defeated) {
      this.defeatTimer += dt;
      if (this.defeatTimer >= ENEMY_CONFIG.defeatDuration) {
        this.container.visible = false;
        return;
      }
      this.updateVisual(dt);
      this.syncContainerPosition();
      return;
    }

    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    }
    if (this.hurtStunTimer > 0) {
      this.hurtStunTimer = Math.max(0, this.hurtStunTimer - dt);
    }
    if (this.hurtInvincibleTimer > 0) {
      this.hurtInvincibleTimer = Math.max(0, this.hurtInvincibleTimer - dt);
    }
    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    }
    if (this.shockTimer > 0) {
      this.shockTimer = Math.max(0, this.shockTimer - dt);
    }
    this.statusAnimTime += dt;

    // 凍結・感電中は行動AIを一時停止する（凍結は完全に静止、感電はその場でしびれ）
    if (this.isFrozen || this.isShocked) {
      this.vx = 0;
      this.vy = 0;
    } else {
      this.updateBehavior(dt, solids, oneWayPlatforms, context);
    }
    this.contactHitbox.rect = this.computeContactHitboxRect();
    this.updateVisual(dt);
    this.redrawStatusOverlay();
    this.syncContainerPosition();
  }

  /** サブクラスごとの移動・AIロジック */
  protected abstract updateBehavior(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[],
    context?: EnemyUpdateContext,
  ): void;

  /** 動く足場の上に乗っている際、足場のフレーム移動量 (dx, dy) に追従させる */
  public applyPlatformCarry(
    dx: number,
    dy: number,
    staticSolids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[] = [],
  ): void {
    if (!this.isAlive || (dx === 0 && dy === 0)) return;
    const carried = moveAndSlideAABB(this.bounds, dx, dy, 1, staticSolids, {
      oneWayPlatforms,
    });
    this.x = carried.x;
    this.y = carried.y;
    this.syncContainerPosition();
  }

  /** サブクラス固有のビジュアル補助値（ジャンプ溜め進行度など） */
  protected getVisualActionParam(): number {
    return 0;
  }

  /** サブクラス固有のリセット処理フック */
  protected onReset(): void {}

  /** 生存ダメージを受けた際のノックバック付与フック */
  protected onDamaged(
    knockbackDir: -1 | 1,
    fromStomp = false,
    knockbackScaleX = 1,
    knockbackScaleY = 1,
  ): void {
    if (fromStomp) {
      this.vx = knockbackDir * ENEMY_CONFIG.knockbackSpeedX * 0.35 * this.knockbackResist;
      this.vy = this.grounded ? 0 : Math.max(80, this.vy);
      return;
    }
    this.vx =
      knockbackDir * ENEMY_CONFIG.knockbackSpeedX * this.knockbackResist * knockbackScaleX;
    this.vy = ENEMY_CONFIG.knockbackSpeedY * this.knockbackResist * knockbackScaleY;
    this.grounded = false;
  }

  /** 凍結（氷結晶ブロック）および感電（黄色ジグザグスパーク）の状態異常オーバーレイを描画する */
  private redrawStatusOverlay(): void {
    const g = this.statusOverlay;
    g.clear();
    if (!this.isAlive) return;

    const halfW = this.width * 0.5 + 5;
    const h = this.height + 6;

    if (this.isFrozen) {
      const flicker = this.freezeTimer < 0.45 && Math.floor(this.freezeTimer * 18) % 2 === 0;
      const alpha = flicker ? 0.45 : 0.78;
      // 氷結晶ブロック外殻
      g.roundRect(-halfW, -h + 2, halfW * 2, h, 8)
        .fill({ color: 0x38bdf8, alpha: alpha * 0.38 })
        .stroke({ color: 0xe0f2fe, width: 2.4, alpha });
      // 斜めハイライト反射ライン
      g.poly([
        -halfW + 6,
        -h + 8,
        -halfW + 14,
        -h + 8,
        -halfW + 5,
        -h + 22,
        -halfW + 2,
        -h + 18,
      ]).fill({ color: 0xffffff, alpha: alpha * 0.85 });
      // 上部の氷柱アクセント
      g.poly([-6, -h + 2, 0, -h - 7, 6, -h + 2]).fill({
        color: 0xbae6fd,
        alpha: alpha * 0.9,
      });
    }

    if (this.isShocked) {
      const t = this.statusAnimTime;
      const cy = -this.height * 0.5;
      // 周囲に走る2本のミニ電撃アーク
      for (let i = 0; i < 2; i++) {
        const phase = t * 28 + i * 3.1;
        const sx = Math.cos(phase) * (halfW - 2);
        const sy = cy + Math.sin(phase * 1.3) * (this.height * 0.4);
        const mx = Math.cos(phase + 1.1) * (halfW + 4);
        const my = cy + Math.sin(phase + 1.7) * (this.height * 0.3);
        const ex = Math.cos(phase + 2.2) * (halfW - 2);
        const ey = cy + Math.sin(phase + 2.4) * (this.height * 0.4);
        g.moveTo(sx, sy)
          .lineTo(mx, my)
          .lineTo(ex, ey)
          .stroke({ color: 0xfacc15, width: 2.6, alpha: 0.95 })
          .moveTo(sx, sy)
          .lineTo(mx, my)
          .lineTo(ex, ey)
          .stroke({ color: 0xffffff, width: 1.2, alpha: 0.95 });
      }
    }
  }

  private computeContactHitboxRect(): Rect {
    const ix = ENEMY_CONFIG.contactHitboxInsetX;
    const iy = ENEMY_CONFIG.contactHitboxInsetY;
    return {
      x: this.x + ix,
      y: this.y + iy,
      width: Math.max(4, this.width - ix * 2),
      height: Math.max(4, this.height - iy * 2),
    };
  }

  private updateVisual(dt: number): void {
    const defeatProgress = this.defeated
      ? Math.min(1, this.defeatTimer / Math.max(0.001, ENEMY_CONFIG.defeatDuration))
      : null;

    this.visual.update(
      {
        facing: this.facing,
        vx: this.vx,
        vy: this.vy,
        grounded: this.grounded,
        isHurtFlashing: this.hurtFlashTimer > 0,
        defeatProgress,
        actionParam: this.getVisualActionParam(),
      },
      dt,
    );
  }

  /** AABB足元中央に描画コンテナ原点を同期する（感電中は小刻みに振動） */
  private syncContainerPosition(): void {
    const jitterX = this.isShocked ? Math.sin(this.statusAnimTime * 95) * 3 : 0;
    this.container.position.set(this.x + this.width * 0.5 + jitterX, this.y + this.height);
  }
}

/**
 * 進行方向の足元前方に床（ソリッドまたはすり抜け床）が存在するか判定するヘルパー。
 * 崖端での折り返し判定に使用する。
 */
export function hasFloorAhead(
  bounds: Rect,
  facing: 1 | -1,
  solids: readonly Rect[],
  oneWayPlatforms: readonly Rect[],
  probeOffsetX: number = ENEMY_CONFIG.patrol.ledgeProbeOffsetX,
  probeDepth: number = ENEMY_CONFIG.patrol.ledgeProbeDepth,
): boolean {
  const probeX = facing === 1 ? bounds.x + bounds.width + probeOffsetX : bounds.x - probeOffsetX;
  const footY = bounds.y + bounds.height;

  for (const plat of solids) {
    if (
      probeX >= plat.x &&
      probeX <= plat.x + plat.width &&
      footY <= plat.y + 2 &&
      footY + probeDepth >= plat.y
    ) {
      return true;
    }
  }

  for (const plat of oneWayPlatforms) {
    if (
      probeX >= plat.x &&
      probeX <= plat.x + plat.width &&
      footY <= plat.y + 2 &&
      footY + probeDepth >= plat.y
    ) {
      return true;
    }
  }

  return false;
}

/**
 * 進行方向の足元前方にトゲ（ダメージ床）などの危険領域があるか判定するヘルパー。
 * 地上型の敵がトゲの上を歩いたり飛び込んだりせず手前で折り返すために使用する。
 */
export function hasHazardAhead(
  bounds: Rect,
  facing: 1 | -1,
  hazardRects: readonly Rect[] | undefined,
  lookaheadX = 6,
): boolean {
  if (!hazardRects || hazardRects.length === 0 || lookaheadX <= 0) {
    return false;
  }

  const probeLeft = facing === 1 ? bounds.x + bounds.width : bounds.x - lookaheadX;
  const probeRight = probeLeft + lookaheadX;
  const probeTop = bounds.y - 4;
  const probeBottom = bounds.y + bounds.height + 6;

  for (const hz of hazardRects) {
    const overlapsX = probeLeft < hz.x + hz.width && probeRight > hz.x;
    const overlapsY = probeTop < hz.y + hz.height && probeBottom > hz.y;
    if (overlapsX && overlapsY) {
      return true;
    }
  }

  return false;
}

/** 数値を目標値へ最大 maxDelta だけ近づける */
export function approachValue(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}
