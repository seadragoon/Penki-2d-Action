import { Container, Graphics } from 'pixi.js';
import { type Rect } from '../../engine/physics/AABB';
import { createHitbox, type Hitbox } from '../../engine/physics/Combat';
import { PLAYER_CONFIG } from '../config/constants';

export interface FlameBreathParams {
  id: string;
  direction: 1 | -1;
  originX: number;
  originY: number;
  duration?: number;
  maxRange?: number;
  height?: number;
  damage?: number;
}

/**
 * 特殊攻撃1：火炎放射（FlameBreath）。
 * - 唐辛子を食べて習得した後、MPを消費して X ボタン（キーボード C / K）で発動する
 * - プレイヤーの口元・前方へ炎のジェットが伸びて持続し、範囲内の敵に高火力ダメージを与える
 * - 口元マズルフラッシュ・前方へ流れる炎のうねり（Blob）・熱波リング・多層火炎コーンによるリッチな描画
 */
export class FlameBreath {
  public readonly id: string;
  public readonly container = new Container();
  public readonly direction: 1 | -1;
  public readonly hitbox: Hitbox;

  private readonly duration: number;
  private readonly maxRange: number;
  private readonly flameHeight: number;
  /** 斜め下向き放射角度 (rad, 約15°) */
  public static readonly TILT_ANGLE_RAD = 0.26;
  private originX: number;
  private originY: number;
  private elapsed = 0;
  private currentLength = 0;
  private active = true;

  private readonly flameGraphics = new Graphics();

  constructor(params: FlameBreathParams) {
    this.id = params.id;
    this.direction = params.direction;
    this.originX = params.originX;
    this.originY = params.originY;
    this.duration = params.duration ?? PLAYER_CONFIG.flameBreathDuration;
    this.maxRange = params.maxRange ?? PLAYER_CONFIG.flameBreathRange;
    this.flameHeight = params.height ?? PLAYER_CONFIG.flameBreathHeight;

    this.hitbox = createHitbox({
      instanceId: `flame-breath-${params.id}`,
      skillId: 'flame-breath',
      faction: 'player',
      rect: this.bounds,
      damage: params.damage ?? PLAYER_CONFIG.flameBreathDamage,
      knockbackDirX: this.direction,
      // 同一の敵には1回の火炎放射で1回ヒット（多段暴発防止）
      oncePerSwing: true,
    });

    this.container.addChild(this.flameGraphics);
    this.container.rotation = this.direction * FlameBreath.TILT_ANGLE_RAD;
    this.redrawFlame();
  }

  public get isAlive(): boolean {
    return this.active;
  }

  /** 現在の炎の長さ (px) — パーティクル放出位置の同期に使用 */
  public get flameLength(): number {
    return this.currentLength;
  }

  /** 現在の炎の半径（高さの半分, px） */
  public get flameHalfHeight(): number {
    return this.flameHeight * 0.5;
  }

  public get bounds(): Rect {
    const len = Math.max(12, this.currentLength);
    const dx = Math.cos(FlameBreath.TILT_ANGLE_RAD) * len;
    const dy = Math.sin(FlameBreath.TILT_ANGLE_RAD) * len;
    const x = this.direction === 1 ? this.originX : this.originX - dx;
    // 口元から斜め下先端までを自然にカバーする矩形
    const topY = this.originY - this.flameHeight * 0.28;
    const height = Math.max(this.flameHeight, dy + this.flameHeight * 0.6);
    return {
      x,
      y: topY,
      width: dx,
      height,
    };
  }

  /** プレイヤーの口元・向きに追従しつつ炎の伸縮・揺らぎを更新する */
  public fixedUpdate(
    dt: number,
    playerOriginX: number,
    playerOriginY: number,
  ): void {
    if (!this.active) {
      this.container.visible = false;
      return;
    }

    this.originX = playerOriginX;
    this.originY = playerOriginY;
    this.elapsed += dt;

    if (this.elapsed >= this.duration) {
      this.deactivate();
      return;
    }

    const p = this.elapsed / this.duration;
    // 0 ~ 0.20: 一気に吹き出す / 0.20 ~ 0.78: 最大射程で勢いよく放射 / 0.78 ~ 1.0: 収束フェード
    if (p < 0.2) {
      const t = p / 0.2;
      this.currentLength = this.maxRange * (1 - Math.pow(1 - t, 2.6));
    } else if (p < 0.78) {
      this.currentLength = this.maxRange;
    } else {
      const t = (p - 0.78) / 0.22;
      this.currentLength = this.maxRange * (1 - t * 0.35);
    }

    this.hitbox.rect = this.bounds;
    this.redrawFlame();
  }

  public deactivate(): void {
    this.active = false;
    this.container.visible = false;
  }

  private redrawFlame(): void {
    const g = this.flameGraphics;
    g.clear();

    const p = Math.min(1, this.elapsed / Math.max(0.01, this.duration));
    const alpha = p > 0.74 ? Math.max(0, 1 - (p - 0.74) / 0.26) : 1;
    const len = Math.max(18, this.currentLength);
    const dir = this.direction;
    const halfH = this.flameHeight * 0.5;
    const t = this.elapsed;

    this.container.position.set(this.originX, this.originY);

    // 1. 背後の柔らかな赤オレンジ熱気ハロー（広域グロー）
    g.ellipse(len * 0.52 * dir, 0, len * 0.56, halfH * 1.18).fill({
      color: 0xdc2626,
      alpha: alpha * 0.22,
    });
    g.ellipse(len * 0.42 * dir, 0, len * 0.42, halfH * 0.88).fill({
      color: 0xf97316,
      alpha: alpha * 0.24,
    });

    // 2. 口元から先端へ高速スクロールする炎の塊（Blobs）— レッド→オレンジ→イエローの3層
    const blobCount = 7;
    for (let i = 0; i < blobCount; i++) {
      const flow = (t * 4.2 + i / blobCount) % 1;
      const bx = flow * len * 0.94 * dir;
      const waveY = Math.sin(t * 28 + i * 1.9) * (3 + flow * 9);
      const baseR = (10 + flow * 18) * (1 - Math.pow(Math.max(0, flow - 0.72) / 0.28, 2) * 0.5);
      const squishX = 1.25 + (1 - flow) * 0.25;

      // 外殻：ディープレッドオレンジ
      g.ellipse(bx, waveY, baseR * squishX, baseR * 0.92).fill({
        color: 0xef4444,
        alpha: alpha * (0.72 - flow * 0.25),
      });
      // 中殻：鮮やかなオレンジ
      g.ellipse(bx - 3 * dir, waveY * 0.75, baseR * squishX * 0.76, baseR * 0.72).fill({
        color: 0xf97316,
        alpha: alpha * (0.86 - flow * 0.22),
      });
      // 内殻：輝くイエロー
      if (flow < 0.78) {
        g.ellipse(
          bx - 6 * dir,
          waveY * 0.45,
          baseR * squishX * 0.46,
          baseR * 0.44,
        ).fill({
          color: 0xfef08a,
          alpha: alpha * (0.9 - flow * 0.35),
        });
      }
    }

    // 3. ジェットの芯（うねる多層コーン）
    const flick1 = Math.sin(t * 44) * 5;
    const flick2 = Math.cos(t * 58) * 4.5;
    g.poly([
      0,
      -9,
      len * 0.25 * dir,
      -halfH * 0.55 + flick1,
      len * 0.68 * dir,
      -halfH * 0.78 - flick2,
      len * dir,
      flick1 * 0.7,
      len * 0.68 * dir,
      halfH * 0.78 + flick2,
      len * 0.25 * dir,
      halfH * 0.55 - flick1,
      0,
      9,
    ]).fill({ color: 0xf97316, alpha: alpha * 0.68 });

    // 高熱のホワイト＆イエローコア
    const coreLen = len * 0.56;
    g.poly([
      0,
      -5.5,
      coreLen * 0.42 * dir,
      -halfH * 0.28 + flick2 * 0.45,
      coreLen * dir,
      0,
      coreLen * 0.42 * dir,
      halfH * 0.28 - flick2 * 0.45,
      0,
      5.5,
    ]).fill({ color: 0xfef08a, alpha: alpha * 0.92 });

    g.poly([
      0,
      -3.5,
      coreLen * 0.32 * dir,
      -halfH * 0.14,
      coreLen * 0.65 * dir,
      0,
      coreLen * 0.32 * dir,
      halfH * 0.14,
      0,
      3.5,
    ]).fill({ color: 0xffffff, alpha: alpha * 0.95 });

    // 4. 前方へ流れる熱波リング（スピード感・空気の膨張表現）
    for (let r = 0; r < 2; r++) {
      const ringFlow = (t * 3.2 + r * 0.5) % 1;
      const rx = (20 + ringFlow * (len - 18)) * dir;
      const ry = 8 + ringFlow * halfH * 0.85;
      const rw = 4 + ringFlow * 6;
      g.ellipse(rx, 0, rw, ry).stroke({
        color: r === 0 ? 0xfef08a : 0xfb923c,
        width: 2.2,
        alpha: alpha * (1 - ringFlow) * 0.72,
      });
    }

    // 5. 口元マズルフラッシュ（白熱コア＋星型スパーク）
    const muzzlePulse = 1 + Math.sin(t * 52) * 0.18;
    g.circle(2 * dir, 0, 14 * muzzlePulse).fill({
      color: 0xfb923c,
      alpha: alpha * 0.75,
    });
    g.circle(2 * dir, 0, 9 * muzzlePulse).fill({
      color: 0xfef08a,
      alpha: alpha * 0.94,
    });
    g.circle(2 * dir, 0, 5.2 * muzzlePulse).fill({
      color: 0xffffff,
      alpha: alpha,
    });
  }
}
