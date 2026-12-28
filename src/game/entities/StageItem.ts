import { Container, Graphics } from 'pixi.js';
import { intersectsAABB, type Rect } from '../../engine/physics/AABB';
import { GIMMICK_CONFIG } from '../config/constants';

/** 現在サポートするステージアイテム種別（回復ケーキ。将来の追加アイテム用に拡張可能なユニオン型） */
export type StageItemKind = 'cake';

/** アイテムのスポーン配置定義 */
export interface StageItemSpawnData {
  kind: StageItemKind;
  x: number;
  y: number;
  /** 回復量の上書き（省略時は GIMMICK_CONFIG.cake.healAmount） */
  healAmount?: number;
}

/** アイテム見た目の抽象インターフェース（後からスプライトへ差し替え可能） */
export interface IStageItemVisual {
  readonly view: Container;
  update(bobOffsetY: number, collectProgress: number | null, dt: number): void;
}

/**
 * ショートケーキの仮グラフィック（いちご＋ホイップクリーム＋スポンジ2層）
 */
export class CakeItemVisual implements IStageItemVisual {
  public readonly view = new Container();

  private readonly halo = new Graphics();
  private readonly cakeRoot = new Container();
  private readonly cakeGraphics = new Graphics();
  private readonly sparkleGraphics = new Graphics();

  constructor() {
    // 背後のふんわりパステル光輪
    this.halo.circle(0, -15, 19).fill({ color: 0xfef08a, alpha: 0.28 });

    // お皿
    this.cakeGraphics
      .ellipse(0, -3, 15, 4)
      .fill(0xf8fafc)
      .stroke({ color: 0xcbd5e1, width: 1.5 });

    // スポンジ生地＆いちごジャム層
    this.cakeGraphics
      .roundRect(-12, -19, 24, 15, 3)
      .fill(0xfde68a)
      .stroke({ color: 0xd97706, width: 1.5 })
      .rect(-11, -12, 22, 3)
      .fill(0xfb7185);

    // もこもこホイップクリーム上面
    this.cakeGraphics
      .roundRect(-13, -22, 26, 6, 3)
      .fill(0xffffff)
      .circle(-8, -16, 3.2)
      .fill(0xffffff)
      .circle(0, -15.5, 3.5)
      .fill(0xffffff)
      .circle(8, -16, 3.2)
      .fill(0xffffff);

    // てっぺんの真っ赤ないちご＋ヘタ
    this.cakeGraphics
      .poly([-5, -22, 0, -30, 5, -22])
      .fill(0xf43f5e)
      .circle(0, -23, 4.5)
      .fill(0xf43f5e)
      .circle(-1.2, -24.5, 1)
      .fill({ color: 0xffffff, alpha: 0.75 })
      .ellipse(0, -29.5, 3.5, 1.5)
      .fill(0x22c55e);

    this.cakeRoot.addChild(this.cakeGraphics);
    this.view.addChild(this.halo, this.cakeRoot, this.sparkleGraphics);
  }

  public update(bobOffsetY: number, collectProgress: number | null, _dt: number): void {
    this.sparkleGraphics.clear();

    if (collectProgress === null) {
      this.view.alpha = 1;
      this.halo.visible = true;
      this.halo.position.y = bobOffsetY;
      this.cakeRoot.position.y = bobOffsetY;
      this.cakeRoot.scale.set(1, 1);
      return;
    }

    const p = Math.min(1, Math.max(0, collectProgress));
    this.halo.visible = false;
    const scale = p < 0.3 ? 1 + p * 0.9 : Math.max(0.2, 1.27 - (p - 0.3) * 1.3);
    this.cakeRoot.scale.set(scale, scale);
    this.cakeRoot.position.y = -p * 22;
    this.view.alpha = Math.max(0, 1 - p * p);

    // 取得時に弾けるハート／きらきら粒
    const r = 10 + p * 18;
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + p * 0.8;
      const sx = Math.cos(angle) * r;
      const sy = -16 - p * 14 + Math.sin(angle) * r * 0.7;
      this.sparkleGraphics
        .circle(sx, sy, 3 * (1 - p) + 1)
        .fill({ color: i % 2 === 0 ? 0xf472b6 : 0xfef08a, alpha: 1 - p });
    }
  }
}

/**
 * 回復アイテム：ケーキ（CakeItem）
 * - 空中でふわふわ上下に揺れ、プレイヤーが触れると HP を回復してポップ演出とともに消える
 */
export class CakeItem {
  public readonly id: string;
  public readonly kind = 'cake' as const;
  public readonly container = new Container();

  public readonly x: number;
  public readonly y: number;
  public readonly width = GIMMICK_CONFIG.cake.width;
  public readonly height = GIMMICK_CONFIG.cake.height;
  public readonly healAmount: number;

  private bobTimer = 0;
  private collected = false;
  private collectTimer = 0;
  private readonly visual: IStageItemVisual;

  constructor(id: string, data: StageItemSpawnData, visual?: IStageItemVisual) {
    this.id = id;
    this.x = data.x;
    this.y = data.y;
    this.healAmount = data.healAmount ?? GIMMICK_CONFIG.cake.healAmount;
    this.visual = visual ?? new CakeItemVisual();

    this.container.addChild(this.visual.view);
    this.syncContainerPosition();
  }

  /** 未取得で当たり判定が有効か */
  public get isActive(): boolean {
    return !this.collected;
  }

  /** 取得演出も完了して完全に消滅したか */
  public get isRemoved(): boolean {
    return this.collected && this.collectTimer >= GIMMICK_CONFIG.cake.collectDuration;
  }

  /** 取得判定用の AABB 矩形 */
  public get bounds(): Rect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }

  /** アイテムを取得状態へ遷移させる（初回取得時のみ true を返す） */
  public collect(): boolean {
    if (this.collected) return false;
    this.collected = true;
    this.collectTimer = 0;
    return true;
  }

  /**
   * プレイヤーとの接触・体力条件を判定し、体力が減っている場合のみ取得＆HP回復を行う。
   * 体力が最大（満タン）のときは取得せず温存（false）する。
   */
  public tryCollectBy(target: {
    readonly bounds: Rect;
    readonly hp: number;
    readonly maxHp: number;
    heal(amount: number): number;
  }): boolean {
    if (!this.isActive) return false;
    if (target.hp <= 0 || target.hp >= target.maxHp) return false;
    if (!intersectsAABB(target.bounds, this.bounds)) return false;

    if (!this.collect()) return false;
    target.heal(this.healAmount);
    return true;
  }

  /** リトライ時に未取得状態へ戻す */
  public reset(): void {
    this.collected = false;
    this.collectTimer = 0;
    this.bobTimer = 0;
    this.container.visible = true;
    this.visual.update(0, null, 0);
  }

  public fixedUpdate(dt: number): void {
    if (this.isRemoved) {
      this.container.visible = false;
      return;
    }

    if (this.collected) {
      this.collectTimer += dt;
      if (this.collectTimer >= GIMMICK_CONFIG.cake.collectDuration) {
        this.container.visible = false;
        return;
      }
      const progress = this.collectTimer / Math.max(0.001, GIMMICK_CONFIG.cake.collectDuration);
      this.visual.update(0, progress, dt);
      return;
    }

    this.bobTimer += dt * GIMMICK_CONFIG.cake.bobAngularSpeed;
    const bobOffsetY = Math.sin(this.bobTimer) * GIMMICK_CONFIG.cake.bobAmplitude;
    this.visual.update(bobOffsetY, null, dt);
  }

  private syncContainerPosition(): void {
    this.container.position.set(this.x + this.width * 0.5, this.y + this.height);
  }
}
