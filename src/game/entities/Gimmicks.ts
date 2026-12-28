import { Container, Graphics } from 'pixi.js';
import type { OneWayPlatformRect, Rect } from '../../engine/physics/AABB';
import { createHitbox, type Hitbox } from '../../engine/physics/Combat';
import { GIMMICK_CONFIG } from '../config/constants';

/** トゲ（ダメージ床）の配置データ */
export interface SpikeSpawnData {
  x: number;
  y: number;
  width: number;
  height?: number;
}

/**
 * 1. トゲ（ダメージ床 / SpikeHazard）
 * - 触れたプレイヤーに継続ダメージ＆ノックバックを与える環境ハザード（faction: 'hazard'）
 * - 理不尽な角当たりを防ぐため、視覚上の三角形先端よりわずかに内側へ Hitbox を設定する
 */
export class SpikeHazard {
  public readonly container = new Container();
  public readonly bounds: Rect;
  public readonly hitbox: Hitbox;

  private readonly graphics = new Graphics();

  constructor(id: string, data: SpikeSpawnData) {
    const height = data.height ?? GIMMICK_CONFIG.spike.visualHeight;
    this.bounds = {
      x: data.x,
      y: data.y,
      width: data.width,
      height,
    };

    const insetX = Math.min(GIMMICK_CONFIG.spike.hitboxInsetX, data.width * 0.25);
    const topInset = Math.min(GIMMICK_CONFIG.spike.hitboxTopInset, height * 0.4);

    this.hitbox = createHitbox({
      instanceId: `spike-${id}`,
      skillId: 'spike-hazard',
      faction: 'hazard',
      rect: {
        x: data.x + insetX,
        y: data.y + topInset,
        width: Math.max(4, data.width - insetX * 2),
        height: Math.max(4, height - topInset),
      },
      damage: GIMMICK_CONFIG.spike.damage,
      knockbackDirX: 0,
      oncePerSwing: false,
    });

    this.drawSpikes();
    this.container.position.set(this.bounds.x, this.bounds.y);
    this.container.addChild(this.graphics);
  }

  private drawSpikes(): void {
    const { width, height } = this.bounds;
    const toothWidth = 20;
    const count = Math.max(1, Math.round(width / toothWidth));
    const step = width / count;

    for (let i = 0; i < count; i++) {
      const leftX = i * step;
      const midX = leftX + step * 0.5;
      const rightX = leftX + step;

      // クリスタル風トゲ本体（ローズレッド）＋光沢ハイライト
      this.graphics
        .poly([leftX + 1, height, midX, 1, rightX - 1, height])
        .fill(0xf43f5e)
        .stroke({ color: 0x881337, width: 1.5 });

      this.graphics
        .poly([leftX + 3, height - 3, midX, 4, midX + 1, height - 3])
        .fill({ color: 0xffe4e6, alpha: 0.72 });
    }

    // 足元の台座バー
    this.graphics
      .roundRect(0, height - 5, width, 5, 2.5)
      .fill(0x9f1239);
  }
}

/** 動く足場（移動リフト）の配置データ */
export interface MovingPlatformSpawnData {
  /** 起点左上X座標 (px) */
  x: number;
  /** 起点左上Y座標 (px) */
  y: number;
  /** 足場の幅 (px, 省略時 120) */
  width?: number;
  /** 足場の厚み (px, 省略時 18) */
  height?: number;
  /** 起点からの水平移動距離 (px) */
  moveX: number;
  /** 起点からの垂直移動距離 (px, 上向きが負) */
  moveY: number;
  /** 1往復にかかる周期 (秒, 省略時 3.6) */
  period?: number;
  /** 初期位相 (rad, 省略時 0) */
  initialPhase?: number;
  /** すり抜け床として扱うか（省略時 true） */
  oneWay?: boolean;
}

/**
 * 2. 動く足場（MovingPlatform）
 * - 起点 (startX, startY) と終点 (startX + moveX, startY + moveY) の間をサイン補間で滑らかに往復する
 * - 毎フレームの移動差分 (deltaX, deltaY) を保持し、上に乗っているプレイヤーや敵を一緒に運ぶ
 */
export class MovingPlatform {
  public readonly container = new Container();

  public readonly startX: number;
  public readonly startY: number;
  public readonly width: number;
  public readonly height: number;
  public readonly moveX: number;
  public readonly moveY: number;
  public readonly period: number;
  public readonly initialPhase: number;
  public readonly oneWay: boolean;

  public x: number;
  public y: number;
  public prevX: number;
  public prevY: number;
  public deltaX = 0;
  public deltaY = 0;

  private elapsed = 0;
  private wingPhase = 0;

  private readonly deckGraphics = new Graphics();
  private readonly leftWing = new Graphics();
  private readonly rightWing = new Graphics();

  constructor(data: MovingPlatformSpawnData) {
    this.startX = data.x;
    this.startY = data.y;
    this.width = data.width ?? GIMMICK_CONFIG.movingPlatform.defaultWidth;
    this.height = data.height ?? GIMMICK_CONFIG.movingPlatform.defaultHeight;
    this.moveX = data.moveX;
    this.moveY = data.moveY;
    this.period = Math.max(0.4, data.period ?? GIMMICK_CONFIG.movingPlatform.defaultPeriod);
    this.initialPhase = data.initialPhase ?? 0;
    this.oneWay = data.oneWay ?? true;

    const initialPos = this.computePositionAt(0);
    this.x = initialPos.x;
    this.y = initialPos.y;
    this.prevX = this.x;
    this.prevY = this.y;

    this.buildVisual();
    this.syncContainerPosition();
  }

  /** 物理衝突解決に渡すコライダー矩形（前フレームY座標付き） */
  public get collider(): OneWayPlatformRect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
      prevY: this.prevY,
    };
  }

  /** 指定エンティティが前フレーム時点でこの足場の上面に乗っていたか判定する */
  public isEntityRiding(entityBounds: Rect, isGrounded: boolean): boolean {
    if (!isGrounded) return false;
    const overlapsX =
      entityBounds.x + 2 < this.prevX + this.width &&
      entityBounds.x + entityBounds.width - 2 > this.prevX;
    if (!overlapsX) return false;

    const entityBottom = entityBounds.y + entityBounds.height;
    return Math.abs(entityBottom - this.prevY) <= 3;
  }

  public reset(): void {
    this.elapsed = 0;
    this.wingPhase = 0;
    const pos = this.computePositionAt(0);
    this.x = pos.x;
    this.y = pos.y;
    this.prevX = this.x;
    this.prevY = this.y;
    this.deltaX = 0;
    this.deltaY = 0;
    this.syncContainerPosition();
  }

  public fixedUpdate(dt: number): void {
    this.prevX = this.x;
    this.prevY = this.y;

    this.elapsed += dt;
    this.wingPhase += dt * 8;

    const next = this.computePositionAt(this.elapsed);
    this.x = next.x;
    this.y = next.y;
    this.deltaX = this.x - this.prevX;
    this.deltaY = this.y - this.prevY;

    const flutter = Math.sin(this.wingPhase) * 0.22;
    this.leftWing.rotation = flutter;
    this.rightWing.rotation = -flutter;

    this.syncContainerPosition();
  }

  private computePositionAt(timeSec: number): { x: number; y: number } {
    const omega = (Math.PI * 2) / this.period;
    const t = 0.5 * (1 - Math.cos(timeSec * omega + this.initialPhase));
    return {
      x: this.startX + this.moveX * t,
      y: this.startY + this.moveY * t,
    };
  }

  private buildVisual(): void {
    // 左右の小さな羽飾り（空飛ぶ雲リフト表現）
    this.leftWing
      .poly([0, 0, -13, -7, -15, 1, -5, 6])
      .fill(0xfef9c3)
      .stroke({ color: 0x38bdf8, width: 1.5 });
    this.leftWing.position.set(2, this.height * 0.5);

    this.rightWing
      .poly([0, 0, 13, -7, 15, 1, 5, 6])
      .fill(0xfef9c3)
      .stroke({ color: 0x38bdf8, width: 1.5 });
    this.rightWing.position.set(this.width - 2, this.height * 0.5);

    // パステル雲クッション風のデッキ本体＋中央のお星さまマーク
    this.deckGraphics
      .roundRect(2, 4, Math.max(0, this.width - 4), this.height, 8)
      .fill(0x0284c7)
      .roundRect(0, 0, this.width, this.height, 8)
      .fill(0xe0f2fe)
      .stroke({ color: 0x38bdf8, width: 2 })
      .roundRect(5, 2.5, Math.max(0, this.width - 10), 4.5, 2.5)
      .fill(0xffffff);

    const cx = this.width * 0.5;
    const cy = this.height * 0.55;
    this.deckGraphics
      .circle(cx, cy, 5)
      .fill(0xfacc15)
      .circle(cx - 24, cy, 2.5)
      .fill(0x7dd3fc)
      .circle(cx + 24, cy, 2.5)
      .fill(0x7dd3fc);

    this.container.addChild(this.leftWing, this.rightWing, this.deckGraphics);
  }

  private syncContainerPosition(): void {
    this.container.position.set(this.x, this.y);
  }
}

/** チェックポイント旗の配置データ */
export interface CheckpointSpawnData {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/**
 * 3. チェックポイント（Checkpoint）
 * - プレイヤーが触れると点灯し、以降の落下ミスやHP0ミス時のリスポーン地点を更新する中間旗
 */
export class Checkpoint {
  public readonly id: string;
  public readonly container = new Container();
  public readonly bounds: Rect;

  private activated = false;
  private animTimer = 0;
  private popTimer = 0;

  private readonly baseGraphics = new Graphics();
  private readonly flagGraphics = new Graphics();
  private readonly sparkleGraphics = new Graphics();

  constructor(id: string, data: CheckpointSpawnData) {
    this.id = id;
    const width = data.width ?? GIMMICK_CONFIG.checkpoint.width;
    const height = data.height ?? GIMMICK_CONFIG.checkpoint.height;

    this.bounds = {
      x: data.x,
      y: data.y,
      width,
      height,
    };

    this.drawBase();
    this.redrawFlag(0);

    this.container.position.set(this.bounds.x, this.bounds.y);
    this.container.addChild(this.baseGraphics, this.flagGraphics, this.sparkleGraphics);
  }

  /** 点灯済みか */
  public get isActivated(): boolean {
    return this.activated;
  }

  /** プレイヤーのサイズに合わせたリスポーン左上座標を返す */
  public getRespawnPosition(playerWidth: number, playerHeight: number): { x: number; y: number } {
    return {
      x: Math.round(this.bounds.x + (this.bounds.width - playerWidth) * 0.5),
      y: this.bounds.y + this.bounds.height - playerHeight,
    };
  }

  /** チェックポイントを点灯させる（新規点灯時のみ true を返す） */
  public activate(): boolean {
    if (this.activated) return false;
    this.activated = true;
    this.popTimer = 0.35;
    this.redrawFlag(0);
    return true;
  }

  /** ステージ全体リセット時に未点灯へ戻す */
  public reset(): void {
    this.activated = false;
    this.animTimer = 0;
    this.popTimer = 0;
    this.container.scale.set(1, 1);
    this.sparkleGraphics.clear();
    this.redrawFlag(0);
  }

  public fixedUpdate(dt: number): void {
    this.animTimer += dt;

    if (this.popTimer > 0) {
      this.popTimer = Math.max(0, this.popTimer - dt);
      const p = 1 - this.popTimer / 0.35;
      const bounce = 1 + Math.sin(p * Math.PI) * 0.22;
      this.flagGraphics.scale.set(bounce, bounce);
    } else {
      this.flagGraphics.scale.set(1, 1);
    }

    if (this.activated) {
      const wave = Math.sin(this.animTimer * 5.5) * 3;
      this.redrawFlag(wave);
      this.drawSparkles();
    }
  }

  private drawBase(): void {
    const { width, height } = this.bounds;
    const poleX = width * 0.5;

    this.baseGraphics
      .roundRect(4, height - 10, width - 8, 10, 5)
      .fill(0x64748b)
      .roundRect(poleX - 3, 10, 6, height - 18, 3)
      .fill(0xf8fafc);
  }

  private redrawFlag(waveOffsetY: number): void {
    const { width } = this.bounds;
    const poleX = width * 0.5;
    this.flagGraphics.clear();
    this.flagGraphics.pivot.set(poleX, 24);
    this.flagGraphics.position.set(poleX, 24);

    if (!this.activated) {
      // 未点灯：淡いブルーグレーの眠っている旗
      this.flagGraphics
        .poly([poleX + 2, 14, poleX + 22, 24, poleX + 2, 34])
        .fill(0x94a3b8)
        .circle(poleX, 9, 5.5)
        .fill(0xcbd5e1);
      return;
    }

    // 点灯済み：元気になびくミントグリーン＆イエローのリボン旗
    this.flagGraphics
      .poly([
        poleX + 2,
        12,
        poleX + 28,
        21 + waveOffsetY,
        poleX + 2,
        33,
      ])
      .fill(0x34d399)
      .stroke({ color: 0xffffff, width: 1.5 })
      .poly([
        poleX + 4,
        17,
        poleX + 20,
        21 + waveOffsetY * 0.7,
        poleX + 4,
        28,
      ])
      .fill(0xfef08a)
      .circle(poleX, 8, 6.5)
      .fill(0xfacc15)
      .stroke({ color: 0xffffff, width: 1.5 });
  }

  private drawSparkles(): void {
    this.sparkleGraphics.clear();
    const poleX = this.bounds.width * 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(this.animTimer * 6);
    const yOff = Math.sin(this.animTimer * 3) * 4;

    this.sparkleGraphics
      .circle(poleX - 11, 14 + yOff, 2.5 * pulse + 1)
      .fill({ color: 0xfef08a, alpha: 0.85 })
      .circle(poleX + 24, 11 - yOff, 2 * pulse + 1)
      .fill({ color: 0xa7f3d0, alpha: 0.85 });
  }
}
