import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { intersectsAABB, type Rect } from '../../engine/physics/AABB';
import { getItemTextures } from '../assets/itemAssets';
import { GIMMICK_CONFIG } from '../config/constants';

/** サポートするステージアイテム種別（'cake': HP回復ケーキ, 'mikan': 無敵＆空中無限ジャンプみかん） */
export type StageItemKind = 'cake' | 'mikan';

/** アイテムのスポーン配置定義 */
export interface StageItemSpawnData {
  kind: StageItemKind;
  x: number;
  y: number;
  /** 回復量の上書き（cake 用） */
  healAmount?: number;
  /** パワーアップ持続秒数の上書き（mikan 用） */
  powerDuration?: number;
}

/** 取得判定対象となるプレイヤーインターフェース */
export interface StageItemTarget {
  readonly bounds: Rect;
  readonly hp: number;
  readonly maxHp: number;
  heal(amount: number): number;
  activateMikanPower?(durationSec: number): void;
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
    this.halo.circle(0, -15, 19).fill({ color: 0xfef08a, alpha: 0.28 });

    this.cakeGraphics
      .ellipse(0, -3, 15, 4)
      .fill(0xf8fafc)
      .stroke({ color: 0xcbd5e1, width: 1.5 });

    this.cakeGraphics
      .roundRect(-12, -19, 24, 15, 3)
      .fill(0xfde68a)
      .stroke({ color: 0xd97706, width: 1.5 })
      .rect(-11, -12, 22, 3)
      .fill(0xfb7185);

    this.cakeGraphics
      .roundRect(-13, -22, 26, 6, 3)
      .fill(0xffffff)
      .circle(-8, -16, 3.2)
      .fill(0xffffff)
      .circle(0, -15.5, 3.5)
      .fill(0xffffff)
      .circle(8, -16, 3.2)
      .fill(0xffffff);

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
    updateFloatingItemVisual(
      this.view,
      this.halo,
      this.cakeRoot,
      this.sparkleGraphics,
      bobOffsetY,
      collectProgress,
      0xf472b6,
      0xfef08a,
    );
  }
}

/**
 * みかんアイテムのビジュアル（切り抜き済み実写みかんスプライト＋きらきらオレンジ光輪、未ロード時は仮図形フォールバック）
 */
export class MikanItemVisual implements IStageItemVisual {
  public readonly view = new Container();

  private readonly halo = new Graphics();
  private readonly itemRoot = new Container();
  private readonly sparkleGraphics = new Graphics();
  private animTimer = 0;

  constructor(texture?: Texture | null) {
    const targetW = GIMMICK_CONFIG.mikan.width;
    const targetH = GIMMICK_CONFIG.mikan.height;

    // 背後の温かなシトラスオレンジ光輪
    this.halo
      .circle(0, -targetH * 0.52, 20)
      .fill({ color: 0xfb923c, alpha: 0.28 })
      .circle(0, -targetH * 0.52, 14)
      .fill({ color: 0xfef08a, alpha: 0.24 });

    const resolvedTex = texture ?? getItemTextures()?.mikan ?? null;
    if (resolvedTex) {
      const sprite = new Sprite(resolvedTex);
      sprite.anchor.set(0.5, 1.0);
      const scale = targetW / Math.max(1, resolvedTex.width);
      sprite.scale.set(scale);
      this.itemRoot.addChild(sprite);
    } else {
      // 単体テスト等テクスチャ未ロード時のフォールバック仮図形
      const fallback = new Graphics();
      fallback
        .ellipse(0, -targetH * 0.48, targetW * 0.5, targetH * 0.46)
        .fill(0xf97316)
        .stroke({ color: 0xc2410c, width: 1.5 })
        .ellipse(-4, -targetH * 0.6, 4, 2.5)
        .fill({ color: 0xfef08a, alpha: 0.65 })
        .circle(0, -targetH * 0.88, 2.8)
        .fill(0x65a30d);
      this.itemRoot.addChild(fallback);
    }

    this.view.addChild(this.halo, this.itemRoot, this.sparkleGraphics);
  }

  public update(bobOffsetY: number, collectProgress: number | null, dt: number): void {
    this.animTimer += dt;
    const haloPulse = 1 + Math.sin(this.animTimer * 5) * 0.08;
    this.halo.scale.set(haloPulse, haloPulse);

    updateFloatingItemVisual(
      this.view,
      this.halo,
      this.itemRoot,
      this.sparkleGraphics,
      bobOffsetY,
      collectProgress,
      0xf97316,
      0xfef08a,
    );
  }
}

function updateFloatingItemVisual(
  rootView: Container,
  halo: Graphics,
  bodyRoot: Container,
  sparkleGraphics: Graphics,
  bobOffsetY: number,
  collectProgress: number | null,
  sparkleColorA: number,
  sparkleColorB: number,
): void {
  sparkleGraphics.clear();

  if (collectProgress === null) {
    rootView.alpha = 1;
    halo.visible = true;
    halo.position.y = bobOffsetY;
    bodyRoot.position.y = bobOffsetY;
    bodyRoot.scale.set(1, 1);
    return;
  }

  const p = Math.min(1, Math.max(0, collectProgress));
  halo.visible = false;
  const scale = p < 0.3 ? 1 + p * 0.9 : Math.max(0.2, 1.27 - (p - 0.3) * 1.3);
  bodyRoot.scale.set(scale, scale);
  bodyRoot.position.y = -p * 22;
  rootView.alpha = Math.max(0, 1 - p * p);

  const r = 10 + p * 18;
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + p * 0.8;
    const sx = Math.cos(angle) * r;
    const sy = -15 - p * 14 + Math.sin(angle) * r * 0.7;
    sparkleGraphics
      .circle(sx, sy, 3 * (1 - p) + 1)
      .fill({ color: i % 2 === 0 ? sparkleColorA : sparkleColorB, alpha: 1 - p });
  }
}

/**
 * ステージ配置アイテムの共通基底クラス。
 */
export abstract class BaseStageItem {
  public readonly id: string;
  public abstract readonly kind: StageItemKind;
  public readonly container = new Container();

  public readonly x: number;
  public readonly y: number;
  public readonly width: number;
  public readonly height: number;

  private readonly bobAmplitude: number;
  private readonly bobAngularSpeed: number;
  private readonly collectDuration: number;

  private bobTimer = 0;
  private collected = false;
  private collectTimer = 0;
  private readonly visual: IStageItemVisual;

  constructor(params: {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    bobAmplitude: number;
    bobAngularSpeed: number;
    collectDuration: number;
    visual: IStageItemVisual;
  }) {
    this.id = params.id;
    this.x = params.x;
    this.y = params.y;
    this.width = params.width;
    this.height = params.height;
    this.bobAmplitude = params.bobAmplitude;
    this.bobAngularSpeed = params.bobAngularSpeed;
    this.collectDuration = params.collectDuration;
    this.visual = params.visual;

    this.container.addChild(this.visual.view);
    this.syncContainerPosition();
  }

  /** 未取得で当たり判定が有効か */
  public get isActive(): boolean {
    return !this.collected;
  }

  /** 取得演出も完了して完全に消滅したか */
  public get isRemoved(): boolean {
    return this.collected && this.collectTimer >= this.collectDuration;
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

  /** プレイヤーとの接触条件・効果を適用する（取得成立時 true） */
  public abstract tryCollectBy(target: StageItemTarget): boolean;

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
      if (this.collectTimer >= this.collectDuration) {
        this.container.visible = false;
        return;
      }
      const progress = this.collectTimer / Math.max(0.001, this.collectDuration);
      this.visual.update(0, progress, dt);
      return;
    }

    this.bobTimer += dt * this.bobAngularSpeed;
    const bobOffsetY = Math.sin(this.bobTimer) * this.bobAmplitude;
    this.visual.update(bobOffsetY, null, dt);
  }

  private syncContainerPosition(): void {
    this.container.position.set(this.x + this.width * 0.5, this.y + this.height);
  }
}

/**
 * 1. 回復アイテム：ケーキ（CakeItem）
 * - HPが減っているときのみ取得でき、HPを回復する（HP満タン時は温存）
 */
export class CakeItem extends BaseStageItem {
  public readonly kind = 'cake' as const;
  public readonly healAmount: number;

  constructor(id: string, data: StageItemSpawnData, visual?: IStageItemVisual) {
    super({
      id,
      x: data.x,
      y: data.y,
      width: GIMMICK_CONFIG.cake.width,
      height: GIMMICK_CONFIG.cake.height,
      bobAmplitude: GIMMICK_CONFIG.cake.bobAmplitude,
      bobAngularSpeed: GIMMICK_CONFIG.cake.bobAngularSpeed,
      collectDuration: GIMMICK_CONFIG.cake.collectDuration,
      visual: visual ?? new CakeItemVisual(),
    });
    this.healAmount = data.healAmount ?? GIMMICK_CONFIG.cake.healAmount;
  }

  public tryCollectBy(target: StageItemTarget): boolean {
    if (!this.isActive) return false;
    if (target.hp <= 0 || target.hp >= target.maxHp) return false;
    if (!intersectsAABB(target.bounds, this.bounds)) return false;

    if (!this.collect()) return false;
    target.heal(this.healAmount);
    return true;
  }
}

/**
 * 2. パワーアップアイテム：みかん（MikanItem）
 * - 体力に関わらずいつでも取得でき、一定時間「無敵＋空中で何回でもジャンプ可能」状態にする
 */
export class MikanItem extends BaseStageItem {
  public readonly kind = 'mikan' as const;
  public readonly powerDuration: number;

  constructor(id: string, data: StageItemSpawnData, visual?: IStageItemVisual) {
    super({
      id,
      x: data.x,
      y: data.y,
      width: GIMMICK_CONFIG.mikan.width,
      height: GIMMICK_CONFIG.mikan.height,
      bobAmplitude: GIMMICK_CONFIG.mikan.bobAmplitude,
      bobAngularSpeed: GIMMICK_CONFIG.mikan.bobAngularSpeed,
      collectDuration: GIMMICK_CONFIG.mikan.collectDuration,
      visual: visual ?? new MikanItemVisual(),
    });
    this.powerDuration = data.powerDuration ?? GIMMICK_CONFIG.mikan.powerDuration;
  }

  public tryCollectBy(target: StageItemTarget): boolean {
    if (!this.isActive || target.hp <= 0) return false;
    if (!intersectsAABB(target.bounds, this.bounds)) return false;

    if (!this.collect()) return false;
    target.activateMikanPower?.(this.powerDuration);
    return true;
  }
}

/** スポーン設定から対応するアイテムインスタンスを生成するファクトリ */
export function createStageItem(
  id: string,
  data: StageItemSpawnData,
  visual?: IStageItemVisual,
): BaseStageItem {
  if (data.kind === 'mikan') {
    return new MikanItem(id, data, visual);
  }
  return new CakeItem(id, data, visual);
}
