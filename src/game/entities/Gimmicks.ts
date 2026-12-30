import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { OneWayPlatformRect, Rect } from '../../engine/physics/AABB';
import { createHitbox, type Hitbox } from '../../engine/physics/Combat';
import { GIMMICK_CONFIG } from '../config/constants';
import {
  createStageItemVisual,
  type IStageItemVisual,
  type StageItemKind,
} from './StageItem';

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

/** 宝箱の配置データ */
export interface TreasureChestSpawnData {
  x: number;
  y: number;
  /** 宝箱から獲得できるアイテム種別 ('sword' | 'mikan' | 'cake') */
  contents: StageItemKind;
  width?: number;
  height?: number;
}

const CHEST_REVEAL_META: Record<
  StageItemKind,
  { label: string; badgeBorder: number; rayColor: number }
> = {
  sword: {
    label: '★ けん をゲット！ ★',
    badgeBorder: 0x38bdf8,
    rayColor: 0x7dd3fc,
  },
  mikan: {
    label: '★ みかん をゲット！ ★',
    badgeBorder: 0xf97316,
    rayColor: 0xfdba74,
  },
  cake: {
    label: '★ ケーキ をゲット！ ★',
    badgeBorder: 0xf472b6,
    rayColor: 0xf9a8d4,
  },
  'doctor-yellow': {
    label: '★ 1UP! ドクターイエロー ★',
    badgeBorder: 0xfacc15,
    rayColor: 0xfef08a,
  },
  chili: {
    label: '★ かえんほうしゃ 習得！ ★',
    badgeBorder: 0xef4444,
    rayColor: 0xfb923c,
  },
};

/**
 * 4. 宝箱（TreasureChest）
 * - 未開封時に重なると「▲ JUMP」吹き出しガイドを表示する
 * - マス上でジャンプボタンを押すとフタが弾けて開き、獲得したアイテムが光輪＆ラベル付きで飛び出す分かりやすいショーケース演出を再生する
 */
export class TreasureChest {
  public readonly id: string;
  public readonly contents: StageItemKind;
  public readonly container = new Container();
  public readonly bounds: Rect;

  private opened = false;
  private animTimer = 0;
  private openPopTimer = 0;
  private revealTimer = 0;

  private readonly chestRoot = new Container();
  private readonly boxGraphic = new Graphics();
  private readonly lidGraphic = new Graphics();
  private readonly promptContainer = new Container();
  private readonly revealContainer = new Container();
  private readonly revealRays = new Graphics();
  private readonly revealItemVisual: IStageItemVisual;

  constructor(id: string, data: TreasureChestSpawnData) {
    this.id = id;
    this.contents = data.contents;
    const width = data.width ?? GIMMICK_CONFIG.chest.width;
    const height = data.height ?? GIMMICK_CONFIG.chest.height;

    this.bounds = {
      x: data.x,
      y: data.y,
      width,
      height,
    };

    // 足元中央を chestRoot の変形原点にして開封時のスクワッシュ伸縮を綺麗に見せる
    this.chestRoot.position.set(width * 0.5, height);
    this.drawClosedOrOpenChest(false);
    this.chestRoot.addChild(this.boxGraphic, this.lidGraphic);

    // 接近時の「▲ JUMP」操作プロンプト
    this.buildPromptBadge(width * 0.5);

    // 開封時に飛び出す獲得アイテムショーケース
    this.revealItemVisual = createStageItemVisual(this.contents);
    this.buildRevealShowcase(width * 0.5);

    this.container.position.set(this.bounds.x, this.bounds.y);
    this.container.addChild(this.chestRoot, this.promptContainer, this.revealContainer);
  }

  /** すでに開封済みか */
  public get isOpened(): boolean {
    return this.opened;
  }

  /** 獲得アイテム演出が現在再生中か */
  public get isRevealing(): boolean {
    return this.opened && this.revealTimer < GIMMICK_CONFIG.chest.revealDuration;
  }

  /** プレイヤーが宝箱マスに重なっているかを更新する（ガイド吹き出し表示制御） */
  public setPlayerNearby(nearby: boolean): void {
    this.promptContainer.visible = !this.opened && nearby;
  }

  /**
   * 宝箱を開封し、中身のアイテム種別を返す（開封済みなら null）。
   */
  public open(): StageItemKind | null {
    if (this.opened) return null;

    this.opened = true;
    this.openPopTimer = 0.34;
    this.revealTimer = 0;
    this.promptContainer.visible = false;
    this.revealContainer.visible = true;
    this.drawClosedOrOpenChest(true);
    this.updateRevealAnimation(0);
    return this.contents;
  }

  /** リトライ時に未開封状態へ戻す */
  public reset(): void {
    this.opened = false;
    this.animTimer = 0;
    this.openPopTimer = 0;
    this.revealTimer = 0;
    this.chestRoot.scale.set(1, 1);
    this.promptContainer.visible = false;
    this.revealContainer.visible = false;
    this.drawClosedOrOpenChest(false);
  }

  public fixedUpdate(dt: number): void {
    this.animTimer += dt;

    if (!this.opened) {
      if (this.promptContainer.visible) {
        this.promptContainer.position.y = -14 + Math.sin(this.animTimer * 6) * 3;
      }
      return;
    }

    if (this.openPopTimer > 0) {
      this.openPopTimer = Math.max(0, this.openPopTimer - dt);
      const p = 1 - this.openPopTimer / 0.34;
      const bounce = Math.sin(p * Math.PI) * 0.22;
      this.chestRoot.scale.set(1 + bounce * 0.6, 1 + bounce);
    } else {
      this.chestRoot.scale.set(1, 1);
    }

    if (this.revealContainer.visible) {
      this.revealTimer += dt;
      if (this.revealTimer >= GIMMICK_CONFIG.chest.revealDuration) {
        this.revealContainer.visible = false;
      } else {
        this.updateRevealAnimation(dt);
      }
    }
  }

  private drawClosedOrOpenChest(isOpen: boolean): void {
    const w = this.bounds.width;
    const h = this.bounds.height;
    const halfW = w * 0.5;

    this.boxGraphic.clear();
    this.lidGraphic.clear();

    // 宝箱の下部ボックス本体（ベリーウッド＆ゴールド縁取り）
    const boxH = Math.round(h * 0.62);
    this.boxGraphic
      .roundRect(-halfW, -boxH, w, boxH, 5)
      .fill(0xb45309)
      .stroke({ color: 0xfacc15, width: 2.2 })
      .rect(-halfW + 3, -boxH + 4, w - 6, boxH - 8)
      .fill(0xd97706)
      .rect(-4, -boxH - 1, 8, boxH + 1)
      .fill(0xfacc15);

    if (!isOpen) {
      // 閉じたドーム状のフタ＋お星さま鍵穴金具
      const lidH = h - boxH + 3;
      this.lidGraphic
        .roundRect(-halfW - 1, -h, w + 2, lidH, 7)
        .fill(0xd97706)
        .stroke({ color: 0xfacc15, width: 2.2 })
        .roundRect(-halfW + 4, -h + 3, w - 8, 4, 2)
        .fill({ color: 0xfef08a, alpha: 0.65 })
        .roundRect(-5.5, -boxH - 4, 11, 9, 3)
        .fill(0xfef08a)
        .stroke({ color: 0xb45309, width: 1.5 })
        .circle(0, -boxH + 0.5, 2.2)
        .fill(0xf43f5e);
    } else {
      // パカッと後ろへ開いたフタ＋宝箱内部のキラキラ光
      this.boxGraphic
        .roundRect(-halfW + 3, -boxH + 1, w - 6, 6, 3)
        .fill(0xfef08a);
      this.lidGraphic
        .roundRect(-halfW + 1, -h - 8, w - 2, 11, 5)
        .fill(0x92400e)
        .stroke({ color: 0xfacc15, width: 2 });
    }
  }

  private buildPromptBadge(centerX: number): void {
    this.promptContainer.position.set(centerX, -14);
    this.promptContainer.visible = false;

    const pill = new Graphics();
    pill
      .roundRect(-36, -22, 72, 22, 11)
      .fill({ color: 0x0f172a, alpha: 0.86 })
      .stroke({ color: 0xfef08a, width: 1.8 })
      .poly([-5, 0, 5, 0, 0, 6])
      .fill(0xfef08a);

    const txt = new Text({
      text: '▲ JUMP',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 11,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    txt.anchor.set(0.5);
    txt.position.set(0, -11);

    this.promptContainer.addChild(pill, txt);
  }

  private buildRevealShowcase(centerX: number): void {
    const meta = CHEST_REVEAL_META[this.contents];
    this.revealContainer.position.set(centerX, -18);
    this.revealContainer.visible = false;

    // 回転する光の後光レイ
    const rayColor = meta.rayColor;
    this.revealRays.circle(0, -14, 26).fill({ color: 0xfef08a, alpha: 0.34 });
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const perpX = -sin * 4.5;
      const perpY = cos * 4.5;
      this.revealRays
        .poly([
          perpX * 0.4,
          -14 + perpY * 0.4,
          cos * 34 + perpX,
          -14 + sin * 34 + perpY,
          cos * 34 - perpX,
          -14 + sin * 34 - perpY,
        ])
        .fill({ color: rayColor, alpha: 0.35 });
    }

    // 大きく見やすいアイテム本体アイコン (1.28倍)
    this.revealItemVisual.view.scale.set(1.28, 1.28);

    // 上部の「★ 〇〇 をゲット！ ★」リボンバナー
    const banner = new Container();
    banner.position.set(0, -52);

    const bannerBg = new Graphics();
    bannerBg
      .roundRect(-78, -14, 156, 26, 13)
      .fill({ color: 0x0f172a, alpha: 0.92 })
      .stroke({ color: meta.badgeBorder, width: 2.5 });

    const bannerText = new Text({
      text: meta.label,
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    bannerText.anchor.set(0.5);
    bannerText.position.set(0, -1);

    banner.addChild(bannerBg, bannerText);
    this.revealContainer.addChild(
      this.revealRays,
      this.revealItemVisual.view,
      banner,
    );
  }

  private updateRevealAnimation(dt: number): void {
    const duration = Math.max(0.1, GIMMICK_CONFIG.chest.revealDuration);
    const p = Math.min(1, this.revealTimer / duration);

    // 飛び出し上昇 (0 ~ 0.22) → ホバー展示 (0.22 ~ 0.78) → ふんわりフェードアウト (0.78 ~ 1.0)
    let riseRatio = 1;
    let scale = 1;
    let alpha = 1;

    if (p < 0.22) {
      const t = p / 0.22;
      riseRatio = 1 - Math.pow(1 - t, 3);
      scale = 0.4 + riseRatio * 0.72;
    } else if (p < 0.78) {
      const settle = Math.min(1, (p - 0.22) / 0.12);
      scale = 1.12 - settle * 0.12;
      riseRatio = 1 + Math.sin((p - 0.22) * 10) * 0.06;
    } else {
      const fadeT = (p - 0.78) / 0.22;
      riseRatio = 1 + fadeT * 0.35;
      scale = 1 + fadeT * 0.08;
      alpha = Math.max(0, 1 - fadeT);
    }

    this.revealContainer.position.y = -10 - riseRatio * 34;
    this.revealContainer.scale.set(scale, scale);
    this.revealContainer.alpha = alpha;

    this.revealRays.pivot.set(0, -14);
    this.revealRays.position.set(0, -14);
    this.revealRays.rotation += dt * 1.8;
    this.revealItemVisual.update(0, null, dt);
  }
}

/** 氷の壁（火炎融解ギミック）の配置データ */
export interface IceWallSpawnData {
  x: number;
  y: number;
  width: number;
  height: number;
  /** 溶かし切るまでに必要な火炎攻撃のヒット回数（省略時 1、分厚い氷壁は 4 等） */
  maxHits?: number;
}

/**
 * 5. 氷の壁（IceWall）— マップ3〜
 * - 通常はソリッド壁として進路を塞ぎ、火炎放射（FlameBreath）を規定回数当てると溶けて消滅する
 * - 同一の火炎放射インスタンスで多段ヒットしないよう hitFlameIds で管理する
 */
export class IceWall {
  public readonly id: string;
  public readonly container = new Container();
  public readonly bounds: Rect;
  public readonly maxHits: number;

  private remainingHits: number;
  private hitFlashTimer = 0;
  private shakeTimer = 0;
  private readonly hitFlameIds = new Set<string>();

  private readonly wallGraphics = new Graphics();
  private readonly crackGraphics = new Graphics();
  private readonly badgeGraphics = new Graphics();

  constructor(id: string, data: IceWallSpawnData) {
    this.id = id;
    this.bounds = {
      x: data.x,
      y: data.y,
      width: data.width,
      height: data.height,
    };
    this.maxHits = Math.max(1, data.maxHits ?? GIMMICK_CONFIG.iceWall.defaultMaxHits);
    this.remainingHits = this.maxHits;

    this.container.position.set(this.bounds.x, this.bounds.y);
    this.container.addChild(this.wallGraphics, this.crackGraphics, this.badgeGraphics);
    this.redraw();
  }

  /** まだ溶け切っておらず壁として有効か */
  public get isAlive(): boolean {
    return this.remainingHits > 0;
  }

  /** 溶かし切るまでの残り火炎ヒット回数 */
  public get hitsRemaining(): number {
    return this.remainingHits;
  }

  /** ソリッド衝突用コライダー（溶け切ったら null） */
  public get collider(): Rect | null {
    return this.isAlive ? this.bounds : null;
  }

  /**
   * 火炎放射ヒットを適用する。
   * 同一の flameInstanceId による重複ヒットや既に融解済みの場合は null を返す。
   */
  public applyFlameHit(
    flameInstanceId: string,
  ): { melted: boolean; remainingHits: number } | null {
    if (!this.isAlive || this.hitFlameIds.has(flameInstanceId)) {
      return null;
    }

    this.hitFlameIds.add(flameInstanceId);
    this.remainingHits = Math.max(0, this.remainingHits - 1);
    this.hitFlashTimer = GIMMICK_CONFIG.iceWall.hitFlashDuration;
    this.shakeTimer = 0.22;

    if (this.remainingHits <= 0) {
      this.container.visible = false;
      return { melted: true, remainingHits: 0 };
    }

    this.redraw();
    return { melted: false, remainingHits: this.remainingHits };
  }

  public fixedUpdate(dt: number): void {
    if (!this.isAlive) {
      this.container.visible = false;
      return;
    }

    let needRedraw = false;
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      needRedraw = true;
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const offsetX = this.shakeTimer > 0 ? Math.sin(this.shakeTimer * 85) * 3.5 : 0;
      this.container.position.set(this.bounds.x + offsetX, this.bounds.y);
    } else {
      this.container.position.set(this.bounds.x, this.bounds.y);
    }

    if (needRedraw) {
      this.redraw();
    }
  }

  public reset(): void {
    this.remainingHits = this.maxHits;
    this.hitFlashTimer = 0;
    this.shakeTimer = 0;
    this.hitFlameIds.clear();
    this.container.visible = true;
    this.container.position.set(this.bounds.x, this.bounds.y);
    this.redraw();
  }

  private redraw(): void {
    const { width, height } = this.bounds;
    const g = this.wallGraphics;
    const cracks = this.crackGraphics;
    const badge = this.badgeGraphics;
    g.clear();
    cracks.clear();
    badge.clear();

    const isThick = this.maxHits >= 3;
    const damageRatio = 1 - this.remainingHits / this.maxHits;
    const baseFill = this.hitFlashTimer > 0
      ? 0xfef08a
      : isThick
        ? 0x38bdf8
        : 0x7dd3fc;
    const innerFill = this.hitFlashTimer > 0
      ? 0xffffff
      : isThick
        ? 0x7dd3fc
        : 0xbae6fd;
    const borderCol = isThick ? 0x0c4a6e : 0x0284c7;

    // 氷ブロック本体
    g.roundRect(1, 1, Math.max(2, width - 2), Math.max(2, height - 2), 6)
      .fill({ color: baseFill, alpha: 0.92 })
      .stroke({ color: borderCol, width: isThick ? 3 : 2.2 });

    // 内側の透き通る氷層＋斜めハイライト
    g.roundRect(5, 5, Math.max(2, width - 10), Math.max(2, height - 10), 4).fill({
      color: innerFill,
      alpha: 0.72,
    });
    g.poly([
      6,
      8,
      Math.min(width - 6, 18),
      8,
      6,
      Math.min(height - 6, 26),
    ]).fill({ color: 0xffffff, alpha: 0.78 });

    // 炎マーク風ヒント（火炎で溶かせることを視覚的に伝える小さなオレンジ点）
    const cx = width * 0.5;
    const cy = height * 0.5;

    // ヒット数に応じたヒビ割れ表現
    if (damageRatio > 0) {
      const crackCount = Math.max(1, Math.ceil(damageRatio * 4));
      for (let i = 0; i < crackCount; i++) {
        const py = (height / (crackCount + 1)) * (i + 1);
        cracks
          .moveTo(4, py - 4)
          .lineTo(width * 0.38, py + 3)
          .lineTo(width * 0.68, py - 5)
          .lineTo(width - 4, py + 2)
          .stroke({ color: 0xe0f2fe, width: 2.2, alpha: 0.95 });
      }
    }

    // 複数回ヒットが必要な氷壁は、残りの炎ヒット数をドットインジケータで表示
    if (this.maxHits > 1) {
      const dotR = 4;
      const gap = 11;
      const totalW = (this.maxHits - 1) * gap;
      const startX = cx - totalW * 0.5;
      const dotY = Math.min(height - 12, cy);
      badge
        .roundRect(startX - 8, dotY - 8, totalW + 16, 16, 8)
        .fill({ color: 0x0f172a, alpha: 0.72 });
      for (let i = 0; i < this.maxHits; i++) {
        const active = i < this.remainingHits;
        badge
          .circle(startX + i * gap, dotY, dotR)
          .fill(active ? 0xf97316 : 0x475569)
          .stroke({ color: active ? 0xfef08a : 0x334155, width: 1.2 });
      }
    }
  }
}

/** 落ちる氷の足場の配置データ */
export interface FallingIcePlatformSpawnData {
  x: number;
  y: number;
  width?: number;
  height?: number;
  /** 乗ってから落下開始までの猶予時間 (秒) */
  shakeDuration?: number;
  /** 落下開始から元位置へ再出現するまでの時間 (秒) */
  respawnDelay?: number;
  /** すり抜け床として扱うか（省略時 true） */
  oneWay?: boolean;
}

export type FallingIceState = 'idle' | 'shaking' | 'falling' | 'respawning';

/**
 * 6. 落ちる氷の足場（FallingIcePlatform）— マップ3〜
 * - プレイヤーが上に乗るとヒビが入って震え（shaking）、一定時間後に下へ落下（falling）する
 * - 落下後、一定時間（respawnDelay）で元の位置へ再出現し、再挑戦時のソフトロックを防ぐ
 */
export class FallingIcePlatform {
  public readonly id: string;
  public readonly container = new Container();

  public readonly startX: number;
  public readonly startY: number;
  public readonly width: number;
  public readonly height: number;
  public readonly shakeDuration: number;
  public readonly respawnDelay: number;
  public readonly oneWay: boolean;

  public x: number;
  public y: number;
  public prevY: number;
  public deltaY = 0;

  private state: FallingIceState = 'idle';
  private stateTimer = 0;
  private vy = 0;
  private animTime = 0;

  private readonly deckGraphics = new Graphics();
  private readonly crackGraphics = new Graphics();

  constructor(id: string, data: FallingIcePlatformSpawnData) {
    this.id = id;
    this.startX = data.x;
    this.startY = data.y;
    this.width = data.width ?? GIMMICK_CONFIG.fallingIce.defaultWidth;
    this.height = data.height ?? GIMMICK_CONFIG.fallingIce.defaultHeight;
    this.shakeDuration =
      data.shakeDuration ?? GIMMICK_CONFIG.fallingIce.shakeDuration;
    this.respawnDelay =
      data.respawnDelay ?? GIMMICK_CONFIG.fallingIce.respawnDelay;
    this.oneWay = data.oneWay ?? true;

    this.x = this.startX;
    this.y = this.startY;
    this.prevY = this.startY;

    this.buildVisual();
    this.container.addChild(this.deckGraphics, this.crackGraphics);
    this.syncVisual();
  }

  /** 現在の状態（テスト・演出参照用） */
  public get currentState(): FallingIceState {
    return this.state;
  }

  /** 現在プレイヤーが乗れる（衝突判定が有効な）状態か（落下中も乗ってジャンプ可能） */
  public get isColliderActive(): boolean {
    return (
      this.state === 'idle' ||
      this.state === 'shaking' ||
      this.state === 'falling'
    );
  }

  /** 有効時のコライダー矩形（再出現待ち中のみ null） */
  public get collider(): OneWayPlatformRect | null {
    if (!this.isColliderActive) return null;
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
    if (!isGrounded || !this.isColliderActive) return false;
    const overlapsX =
      entityBounds.x + 2 < this.x + this.width &&
      entityBounds.x + entityBounds.width - 2 > this.x;
    if (!overlapsX) return false;

    const entityBottom = entityBounds.y + entityBounds.height;
    return Math.abs(entityBottom - this.prevY) <= 4;
  }

  /** プレイヤーがこの足場の上に乗っているか判定し、idle なら震えカウントを開始する */
  public triggerIfRiding(entityBounds: Rect, isGrounded: boolean): boolean {
    if (!isGrounded || !this.isColliderActive) return false;
    const overlapsX =
      entityBounds.x + 2 < this.x + this.width &&
      entityBounds.x + entityBounds.width - 2 > this.x;
    if (!overlapsX) return false;

    const entityBottom = entityBounds.y + entityBounds.height;
    if (Math.abs(entityBottom - this.y) <= 3.5) {
      if (this.state === 'idle') {
        this.state = 'shaking';
        this.stateTimer = this.shakeDuration;
        this.drawCracks();
        return true;
      }
    }
    return false;
  }

  public fixedUpdate(dt: number): void {
    this.prevY = this.y;
    this.deltaY = 0;
    this.animTime += dt;

    if (this.state === 'idle') {
      this.syncVisual();
      return;
    }

    if (this.state === 'shaking') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'falling';
        this.stateTimer = this.respawnDelay;
        this.vy = 60;
      }
      this.syncVisual();
      return;
    }

    if (this.state === 'falling') {
      this.stateTimer -= dt;
      this.vy = Math.min(
        GIMMICK_CONFIG.fallingIce.maxFallSpeed,
        this.vy + GIMMICK_CONFIG.fallingIce.fallGravity * dt,
      );
      this.y += this.vy * dt;
      this.deltaY = this.y - this.prevY;

      if (this.y - this.startY >= GIMMICK_CONFIG.fallingIce.fallDistanceLimit) {
        this.state = 'respawning';
        this.deltaY = 0;
        this.container.visible = false;
      }
      if (this.stateTimer <= 0) {
        this.respawn();
      } else {
        this.syncVisual();
      }
      return;
    }

    if (this.state === 'respawning') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.respawn();
      }
    }
  }

  public reset(): void {
    this.respawn();
  }

  private respawn(): void {
    this.state = 'idle';
    this.stateTimer = 0;
    this.vy = 0;
    this.x = this.startX;
    this.y = this.startY;
    this.prevY = this.startY;
    this.deltaY = 0;
    this.crackGraphics.clear();
    this.container.visible = true;
    this.container.alpha = 1;
    this.syncVisual();
  }

  private buildVisual(): void {
    const w = this.width;
    const h = this.height;

    // 氷の足場本体（透き通るシアン＆真っ白な積雪トップ＋下につらら）
    this.deckGraphics
      .roundRect(0, 0, w, h, 6)
      .fill(0x7dd3fc)
      .stroke({ color: 0x0284c7, width: 2 })
      .roundRect(3, 2, Math.max(2, w - 6), 5, 2.5)
      .fill(0xffffff);

    // 下縁の小さないくつかのつらら
    const icicleCount = Math.max(2, Math.floor(w / 24));
    for (let i = 0; i < icicleCount; i++) {
      const ix = (w / (icicleCount + 1)) * (i + 1);
      this.deckGraphics
        .poly([ix - 4, h - 1, ix + 4, h - 1, ix, h + 9])
        .fill(0xbae6fd)
        .stroke({ color: 0x0284c7, width: 1.3 });
    }
  }

  private drawCracks(): void {
    const w = this.width;
    const h = this.height;
    this.crackGraphics.clear();
    this.crackGraphics
      .moveTo(w * 0.25, 2)
      .lineTo(w * 0.34, h * 0.55)
      .lineTo(w * 0.28, h - 2)
      .moveTo(w * 0.68, 2)
      .lineTo(w * 0.6, h * 0.6)
      .lineTo(w * 0.72, h - 2)
      .stroke({ color: 0x0c4a6e, width: 2, alpha: 0.9 });
  }

  private syncVisual(): void {
    if (this.state === 'shaking') {
      const jitterX = Math.sin(this.animTime * 75) * 3;
      this.container.position.set(this.x + jitterX, this.y);
      this.container.alpha = 1;
    } else if (this.state === 'falling') {
      const distRatio = Math.min(
        1,
        (this.y - this.startY) / GIMMICK_CONFIG.fallingIce.fallDistanceLimit,
      );
      this.container.position.set(this.x, this.y);
      this.container.alpha = Math.max(0, 1 - distRatio * 0.85);
    } else {
      this.container.position.set(this.x, this.y);
      this.container.alpha = 1;
    }
  }
}
