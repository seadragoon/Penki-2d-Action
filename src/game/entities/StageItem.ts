import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import {
  intersectsAABB,
  moveAndSlideAABB,
  type OneWayPlatformRect,
  type Rect,
} from '../../engine/physics/AABB';
import { getItemTextures } from '../assets/itemAssets';
import { GIMMICK_CONFIG } from '../config/constants';

/** サポートするステージアイテム種別（'cake': 回復ケーキ, 'mikan': みかん, 'sword': 剣, 'doctor-yellow': 1UPドクターイエロー, 'chili': 唐辛子） */
export type StageItemKind = 'cake' | 'mikan' | 'sword' | 'doctor-yellow' | 'chili';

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
  readonly hasSword?: boolean;
  heal(amount: number): number;
  activateMikanPower?(durationSec: number): void;
  equipSword?(): void;
  addExtraLife?(count: number): void;
  unlockSpecial1?(): void;
  readonly isSpecial1Unlocked?: boolean;
}

/** アイテム見た目の抽象インターフェース（後からスプライトへ差し替え可能） */
export interface IStageItemVisual {
  readonly view: Container;
  update(bobOffsetY: number, collectProgress: number | null, dt: number): void;
}

/**
 * 共通のファンタジー騎士剣アイコンを `Graphics` に描画するヘルパー。
 * 切っ先が上向き (0, -length)、柄の下端が原点付近になるよう中心基準で描画する。
 * アイテム・ドロップ剣・プレイヤー手持ち剣・HUDステータスアイコンで共通利用する。
 */
export function drawKnightSwordGraphic(g: Graphics, scale = 1): void {
  const s = scale;

  // 刀身（シルバーホワイト＋スカイブルーの輝きエッジ）
  g.poly([
    0,
    -26 * s,
    4.5 * s,
    -19 * s,
    4.2 * s,
    -4 * s,
    -4.2 * s,
    -4 * s,
    -4.5 * s,
    -19 * s,
  ])
    .fill(0xe0f2fe)
    .stroke({ color: 0x0284c7, width: 1.5 * s });

  // 刀身中央の光沢ハイライト筋
  g.poly([0, -24 * s, 1.8 * s, -18 * s, 1.5 * s, -5 * s, 0, -5 * s]).fill(0xffffff);

  // 鍔（ゴールドの翼型クロスガード）
  g.roundRect(-8.5 * s, -5 * s, 17 * s, 4.2 * s, 2 * s)
    .fill(0xfacc15)
    .stroke({ color: 0xb45309, width: 1.2 * s });

  // 鍔中央のピンク宝石
  g.circle(0, -2.9 * s, 2 * s).fill(0xf43f5e);

  // グリップ（持ち手）と柄頭（ポメル）
  g.roundRect(-2.2 * s, -0.8 * s, 4.4 * s, 6.5 * s, 1.5 * s).fill(0x1e3a8a);
  g.circle(0, 6.8 * s, 2.8 * s)
    .fill(0xfacc15)
    .stroke({ color: 0xb45309, width: 1.1 * s });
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

/**
 * 剣アイテムのビジュアル（斜めに輝くファンタジー剣＋スカイブルー＆ゴールド光輪）
 */
export class SwordItemVisual implements IStageItemVisual {
  public readonly view = new Container();

  private readonly halo = new Graphics();
  private readonly itemRoot = new Container();
  private readonly swordGraphic = new Graphics();
  private readonly sparkleGraphics = new Graphics();

  constructor() {
    this.halo
      .circle(0, -16, 20)
      .fill({ color: 0x38bdf8, alpha: 0.24 })
      .circle(0, -16, 13)
      .fill({ color: 0xfef08a, alpha: 0.26 });

    drawKnightSwordGraphic(this.swordGraphic, 1.02);
    this.swordGraphic.position.set(0, -11);
    this.swordGraphic.rotation = 0.38;

    this.itemRoot.addChild(this.swordGraphic);
    this.view.addChild(this.halo, this.itemRoot, this.sparkleGraphics);
  }

  public update(bobOffsetY: number, collectProgress: number | null, _dt: number): void {
    updateFloatingItemVisual(
      this.view,
      this.halo,
      this.itemRoot,
      this.sparkleGraphics,
      bobOffsetY,
      collectProgress,
      0x38bdf8,
      0xfacc15,
    );
  }
}

/**
 * ドクターイエロー（1UP）アイテムのビジュアル。
 * 新幹線923形をモチーフにした鮮やかな黄色の流線型ノーズ車体＋青帯＋運転席窓＋ヘッドライト＋ゴールド光輪。
 */
export class DoctorYellowItemVisual implements IStageItemVisual {
  public readonly view = new Container();

  private readonly halo = new Graphics();
  private readonly itemRoot = new Container();
  private readonly trainGraphic = new Graphics();
  private readonly sparkleGraphics = new Graphics();
  private animTimer = 0;

  constructor() {
    this.halo
      .circle(0, -12, 22)
      .fill({ color: 0xfacc15, alpha: 0.25 })
      .circle(0, -12, 15)
      .fill({ color: 0x60a5fa, alpha: 0.22 });

    const g = this.trainGraphic;

    // 台車・車輪（ダークスレート）
    g.roundRect(-16, -6, 30, 4, 2).fill(0x334155);
    g.circle(-11, -3, 2.3).fill(0x1e293b).circle(-5, -3, 2.3).fill(0x1e293b);
    g.circle(4, -3, 2.3).fill(0x1e293b).circle(9, -3, 2.3).fill(0x1e293b);

    // 鮮やかな黄色の流線型ボディ（左後端〜右ノーズ先頭）
    g.poly([
      -17, -6,
      -17, -18,
      -15, -20,
      3, -20,
      10, -16,
      18, -10.5,
      19, -8,
      17, -6,
    ])
      .fill(0xfacc15)
      .stroke({ color: 0xa16207, width: 1.5 });

    // 上部の光沢ハイライト
    g.roundRect(-15, -18.8, 17, 2.6, 1.3).fill({ color: 0xfef9c3, alpha: 0.9 });

    // シンボルの青帯（2段ストライプ）
    g.poly([
      -16.5, -11.5,
      12.5, -11.5,
      15.5, -9.8,
      -16.5, -9.8,
    ]).fill(0x1d4ed8);
    g.poly([
      -16.5, -8.8,
      16.2, -8.8,
      17.2, -7.8,
      -16.5, -7.8,
    ]).fill(0x2563eb);

    // 運転席キャノピー窓（流線型の濃いブルー）
    g.poly([
      2.5, -18.6,
      8.5, -15.6,
      10.8, -13.4,
      3.0, -13.4,
    ]).fill(0x0f172a);
    g.poly([4.2, -17.6, 7.6, -15.6, 6.2, -14.2, 4.0, -14.2]).fill({
      color: 0xbae6fd,
      alpha: 0.75,
    });

    // 客室・検測用の小窓
    g.roundRect(-13.5, -16.8, 4.2, 3.6, 1).fill(0x1e3a8a);
    g.roundRect(-7.5, -16.8, 4.2, 3.6, 1).fill(0x1e3a8a);
    g.roundRect(-1.8, -16.8, 3.6, 3.6, 1).fill(0x1e3a8a);

    // 先頭ヘッドライト（白＋黄のきらめき）
    g.circle(15.2, -11.2, 1.9).fill(0xffffff);
    g.circle(16.2, -11.2, 1.2).fill(0xfef08a);

    this.itemRoot.addChild(this.trainGraphic);
    this.view.addChild(this.halo, this.itemRoot, this.sparkleGraphics);
  }

  public update(bobOffsetY: number, collectProgress: number | null, dt: number): void {
    this.animTimer += dt;
    const pulse = 1 + Math.sin(this.animTimer * 5.8) * 0.09;
    this.halo.scale.set(pulse, pulse);

    updateFloatingItemVisual(
      this.view,
      this.halo,
      this.itemRoot,
      this.sparkleGraphics,
      bobOffsetY,
      collectProgress,
      0xfacc15,
      0x2563eb,
    );
  }
}

/**
 * 唐辛子（特殊攻撃1：火炎放射習得）アイテムのビジュアル。
 * 真っ赤な湾曲したとうがらし＋グリーンのヘタ＋メラメラしたオレンジ＆イエローの光輪。
 */
export class ChiliItemVisual implements IStageItemVisual {
  public readonly view = new Container();

  private readonly halo = new Graphics();
  private readonly itemRoot = new Container();
  private readonly chiliGraphic = new Graphics();
  private readonly sparkleGraphics = new Graphics();
  private animTimer = 0;

  constructor() {
    this.halo
      .circle(0, -15, 20)
      .fill({ color: 0xef4444, alpha: 0.24 })
      .circle(0, -15, 13)
      .fill({ color: 0xfacc15, alpha: 0.28 });

    const g = this.chiliGraphic;
    // 真っ赤で少し曲がったとうがらし本体
    g.poly([
      -3, -24,
      5, -22,
      8, -14,
      6, -6,
      -1, -1,
      -8, -3,
      -3, -9,
      -2, -16,
      -6, -21,
    ])
      .fill(0xef4444)
      .stroke({ color: 0x991b1b, width: 1.5 });

    // ツヤっとしたハイライト
    g.poly([1.5, -20, 4.5, -14, 3.2, -7.5, 1.2, -8, 2.2, -14, 0, -19]).fill({
      color: 0xfecaca,
      alpha: 0.8,
    });

    // グリーンのヘタと茎
    g.roundRect(-5, -26.5, 10, 4.5, 2)
      .fill(0x22c55e)
      .stroke({ color: 0x166534, width: 1.2 });
    g.poly([-1, -26, 2, -31, 4.5, -29.5, 1.5, -25.5]).fill(0x16a34a);

    this.itemRoot.addChild(this.chiliGraphic);
    this.view.addChild(this.halo, this.itemRoot, this.sparkleGraphics);
  }

  public update(bobOffsetY: number, collectProgress: number | null, dt: number): void {
    this.animTimer += dt;
    const pulse = 1 + Math.sin(this.animTimer * 6.5) * 0.1;
    this.halo.scale.set(pulse, pulse);

    updateFloatingItemVisual(
      this.view,
      this.halo,
      this.itemRoot,
      this.sparkleGraphics,
      bobOffsetY,
      collectProgress,
      0xef4444,
      0xfacc15,
    );
  }
}

/** アイテム種別に応じた見た目インスタンスを生成するヘルパー（宝箱開封ショーケースでも利用） */
export function createStageItemVisual(kind: StageItemKind): IStageItemVisual {
  switch (kind) {
    case 'sword':
      return new SwordItemVisual();
    case 'mikan':
      return new MikanItemVisual();
    case 'doctor-yellow':
      return new DoctorYellowItemVisual();
    case 'chili':
      return new ChiliItemVisual();
    case 'cake':
      return new CakeItemVisual();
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

/**
 * 3. 装備アイテム：剣（SwordItem）
 * - 未装備時に触れると剣を装備し、通常攻撃がリーチ2倍の剣攻撃へ強化される（既に装備中は温存）
 */
export class SwordItem extends BaseStageItem {
  public readonly kind = 'sword' as const;

  constructor(id: string, data: StageItemSpawnData, visual?: IStageItemVisual) {
    super({
      id,
      x: data.x,
      y: data.y,
      width: GIMMICK_CONFIG.sword.width,
      height: GIMMICK_CONFIG.sword.height,
      bobAmplitude: GIMMICK_CONFIG.sword.bobAmplitude,
      bobAngularSpeed: GIMMICK_CONFIG.sword.bobAngularSpeed,
      collectDuration: GIMMICK_CONFIG.sword.collectDuration,
      visual: visual ?? new SwordItemVisual(),
    });
  }

  public tryCollectBy(target: StageItemTarget): boolean {
    if (!this.isActive || target.hp <= 0) return false;
    if (target.hasSword) return false;
    if (!intersectsAABB(target.bounds, this.bounds)) return false;

    if (!this.collect()) return false;
    target.equipSword?.();
    return true;
  }
}

/**
 * 4. 1UPアイテム：ドクターイエロー（DoctorYellowItem）
 * - 取得すると自機（残機）が +1 される
 */
export class DoctorYellowItem extends BaseStageItem {
  public readonly kind = 'doctor-yellow' as const;
  public readonly extraLives: number;

  constructor(id: string, data: StageItemSpawnData, visual?: IStageItemVisual) {
    super({
      id,
      x: data.x,
      y: data.y,
      width: GIMMICK_CONFIG.doctorYellow.width,
      height: GIMMICK_CONFIG.doctorYellow.height,
      bobAmplitude: GIMMICK_CONFIG.doctorYellow.bobAmplitude,
      bobAngularSpeed: GIMMICK_CONFIG.doctorYellow.bobAngularSpeed,
      collectDuration: GIMMICK_CONFIG.doctorYellow.collectDuration,
      visual: visual ?? new DoctorYellowItemVisual(),
    });
    this.extraLives = GIMMICK_CONFIG.doctorYellow.extraLives;
  }

  public tryCollectBy(target: StageItemTarget): boolean {
    if (!this.isActive || target.hp <= 0) return false;
    if (!intersectsAABB(target.bounds, this.bounds)) return false;

    if (!this.collect()) return false;
    target.addExtraLife?.(this.extraLives);
    return true;
  }
}

/**
 * 5. 技習得アイテム：唐辛子（ChiliItem）
 * - 食べると特殊攻撃1「火炎放射」を永続習得し、MPゲージが解放される
 */
export class ChiliItem extends BaseStageItem {
  public readonly kind = 'chili' as const;

  constructor(id: string, data: StageItemSpawnData, visual?: IStageItemVisual) {
    super({
      id,
      x: data.x,
      y: data.y,
      width: GIMMICK_CONFIG.chili.width,
      height: GIMMICK_CONFIG.chili.height,
      bobAmplitude: GIMMICK_CONFIG.chili.bobAmplitude,
      bobAngularSpeed: GIMMICK_CONFIG.chili.bobAngularSpeed,
      collectDuration: GIMMICK_CONFIG.chili.collectDuration,
      visual: visual ?? new ChiliItemVisual(),
    });
  }

  public tryCollectBy(target: StageItemTarget): boolean {
    if (!this.isActive || target.hp <= 0) return false;
    if (target.isSpecial1Unlocked) return false;
    if (!intersectsAABB(target.bounds, this.bounds)) return false;

    if (!this.collect()) return false;
    target.unlockSpecial1?.();
    return true;
  }
}

/** スポーン設定から対応するアイテムインスタンスを生成するファクトリ */
export function createStageItem(
  id: string,
  data: StageItemSpawnData,
  visual?: IStageItemVisual,
): BaseStageItem {
  switch (data.kind) {
    case 'mikan':
      return new MikanItem(id, data, visual);
    case 'sword':
      return new SwordItem(id, data, visual);
    case 'doctor-yellow':
      return new DoctorYellowItem(id, data, visual);
    case 'chili':
      return new ChiliItem(id, data, visual);
    case 'cake':
      return new CakeItem(id, data, visual);
  }
}

/**
 * 被弾時にプレイヤーの手から前方または後方へ「ぴょーん」と弾き飛ばされるドロップ剣。
 * - 放物線を描いて回転しながら飛び、壁や床で軽くバウンドする
 * - 飛び出し猶予（0.28秒）経過後、約3秒以内にプレイヤーが触れれば再装備できる
 * - 時間経過とともに点滅が段階的に速くなり、制限時間を過ぎると消滅する
 */
export class DroppedSword {
  public readonly container = new Container();

  public x: number;
  public y: number;
  public readonly width = GIMMICK_CONFIG.droppedSword.width;
  public readonly height = GIMMICK_CONFIG.droppedSword.height;
  public vx: number;
  public vy: number;
  public grounded = false;

  private readonly pickupGraceDuration: number;
  private readonly collectibleDuration: number;
  private readonly launchDir: -1 | 1;

  private age = 0;
  private expired = false;
  private reequipped = false;

  private readonly haloGraphic = new Graphics();
  private readonly swordPivot = new Container();
  private readonly swordGraphic = new Graphics();

  constructor(params: {
    x: number;
    y: number;
    launchDir: -1 | 1;
    pickupGraceDuration?: number;
    collectibleDuration?: number;
  }) {
    this.x = params.x;
    this.y = params.y;
    this.launchDir = params.launchDir;
    this.vx = params.launchDir * GIMMICK_CONFIG.droppedSword.launchSpeedX;
    this.vy = GIMMICK_CONFIG.droppedSword.launchSpeedY;

    this.pickupGraceDuration =
      params.pickupGraceDuration ?? GIMMICK_CONFIG.droppedSword.pickupGraceDuration;
    this.collectibleDuration =
      params.collectibleDuration ?? GIMMICK_CONFIG.droppedSword.collectibleDuration;

    this.haloGraphic
      .circle(0, 0, 17)
      .fill({ color: 0x38bdf8, alpha: 0.2 })
      .stroke({ color: 0xfacc15, width: 1.5, alpha: 0.65 });

    drawKnightSwordGraphic(this.swordGraphic, 1.0);
    // 回転中心を剣の重心付近に合わせる
    this.swordGraphic.position.set(0, 8);
    this.swordPivot.addChild(this.swordGraphic);

    this.container.addChild(this.haloGraphic, this.swordPivot);
    this.syncContainerPosition();
  }

  /** 総寿命（猶予時間＋回収可能時間） */
  public get totalLifetime(): number {
    return this.pickupGraceDuration + this.collectibleDuration;
  }

  /** まだフィールド上に存在しているか（未回収かつ制限時間内） */
  public get isAlive(): boolean {
    return !this.expired && !this.reequipped;
  }

  /** 消滅または回収済みで破棄対象か */
  public get isFinished(): boolean {
    return this.expired || this.reequipped;
  }

  /** 飛び出し直後の猶予を過ぎてプレイヤーが再装備可能な状態か */
  public get canBePickedUp(): boolean {
    return this.isAlive && this.age >= this.pickupGraceDuration;
  }

  /** 当たり判定 AABB */
  public get bounds(): Rect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }

  /** プレイヤーとの接触を判定し、時間内であれば再装備させる */
  public tryReequipBy(target: StageItemTarget): boolean {
    if (!this.canBePickedUp) return false;
    if (target.hp <= 0 || target.hasSword) return false;
    if (!intersectsAABB(target.bounds, this.bounds)) return false;

    this.reequipped = true;
    this.container.visible = false;
    target.equipSword?.();
    return true;
  }

  /** 放物線移動・地形バウンド・段階的点滅の更新 */
  public fixedUpdate(
    dt: number,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[] = [],
    stageWidth?: number,
  ): void {
    if (!this.isAlive) {
      this.container.visible = false;
      return;
    }

    this.age += dt;
    if (this.age >= this.totalLifetime) {
      this.expired = true;
      this.container.visible = false;
      return;
    }

    // 1. 物理移動と壁・床バウンド
    const prevVx = this.vx;
    this.vy = Math.min(this.vy + GIMMICK_CONFIG.droppedSword.gravity * dt, 860);
    const prevVy = this.vy;

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;

    // 壁に当たったら反対側へ跳ね返る
    if (result.hitWallLeft || result.hitWallRight) {
      this.vx = -prevVx * 0.65;
    }

    // ステージ左右端からは飛び出さないように跳ね返す
    if (this.x < 0) {
      this.x = 0;
      this.vx = Math.abs(prevVx) * 0.65;
    } else if (stageWidth !== undefined && this.x + this.width > stageWidth) {
      this.x = Math.max(0, stageWidth - this.width);
      this.vx = -Math.abs(prevVx) * 0.65;
    }

    // 床に落ちた瞬間は軽く1〜2回弾んでから静止する
    if (result.grounded) {
      if (prevVy > 90) {
        this.vy = -prevVy * 0.38;
        this.vx *= 0.68;
        this.grounded = false;
      } else {
        this.vx *= Math.exp(-12 * dt);
        if (Math.abs(this.vx) < 4) this.vx = 0;
      }
    }

    // 2. くるくる回転（空中）→ 地面に刺さる/斜め静止ポーズ
    if (!this.grounded) {
      this.swordPivot.rotation += this.launchDir * 14 * dt;
    } else {
      const targetRot = this.launchDir * 0.42;
      this.swordPivot.rotation += (targetRot - this.swordPivot.rotation) * Math.min(1, 16 * dt);
    }

    // 3. 残り時間に応じた段階的点滅演出（序盤: 常時点灯 → 中盤: ゆっくり点滅 → 終盤: 高速点滅）
    this.updateProgressiveBlink();
    this.syncContainerPosition();
  }

  private updateProgressiveBlink(): void {
    if (this.age < this.pickupGraceDuration) {
      this.container.alpha = 0.92;
      return;
    }

    const elapsedCollect = this.age - this.pickupGraceDuration;
    const ratio = elapsedCollect / Math.max(0.01, this.collectibleDuration);

    if (ratio < 0.36) {
      // 前半（約1秒強）：くっきり表示
      this.container.alpha = 1;
    } else if (ratio < 0.72) {
      // 中盤（残り約1〜2秒）：ゆっくり点滅
      const blink = Math.floor(elapsedCollect * 8) % 2 === 0;
      this.container.alpha = blink ? 1 : 0.28;
    } else {
      // 終盤（残り約0.8秒以下）：消滅間際の高速点滅
      const fastBlink = Math.floor(elapsedCollect * 20) % 2 === 0;
      this.container.alpha = fastBlink ? 0.95 : 0.12;
    }
  }

  private syncContainerPosition(): void {
    this.container.position.set(this.x + this.width * 0.5, this.y + this.height * 0.5);
  }
}
