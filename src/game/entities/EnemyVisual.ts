import { Container, Graphics } from 'pixi.js';

/** 敵ビジュアル更新に渡す状態スナップショット */
export interface EnemyVisualState {
  /** 向いている水平方向 (1: 右, -1: 左) */
  facing: 1 | -1;
  /** X軸速度 (px/s) */
  vx: number;
  /** Y軸速度 (px/s) */
  vy: number;
  /** 接地しているか（飛行型は常に false） */
  grounded: boolean;
  /** 被弾フラッシュ中か */
  isHurtFlashing: boolean;
  /** 撃破演出の進行度 (0.0 ~ 1.0, 生存中は null) */
  defeatProgress: number | null;
  /** タイプ固有の補助アニメーション値（ジャンプ予備動作 0~1 や羽ばたき位相など） */
  actionParam?: number;
}

/**
 * 敵キャラクターの見た目を抽象化するインターフェース。
 * 後からスプライト画像（AnimatedSprite 等）へ容易に差し替えられるよう、
 * 当たり判定・行動ロジックと描画要素を分離する。
 */
export interface IEnemyVisual {
  /** 足元中央 (0, 0) を基準とする描画コンテナ */
  readonly view: Container;
  /** 毎フレームのアニメーション・姿勢更新 */
  update(state: EnemyVisualState, dt: number): void;
}

/**
 * 1. 往復パトロール型の仮グラフィック（トコトコ歩くベリー色のまるっこいモンスター）
 */
export class PatrolEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly leftFoot = new Graphics();
  private readonly rightFoot = new Graphics();
  private readonly body = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private walkPhase = 0;

  constructor() {
    this.shadow.ellipse(0, -1, 15, 4).fill({ color: 0x0f172a, alpha: 0.22 });

    this.leftFoot.roundRect(-6, -3, 12, 6, 3).fill(0x9f1239);
    this.leftFoot.position.set(-7, -3);

    this.rightFoot.roundRect(-6, -3, 12, 6, 3).fill(0xbe123c);
    this.rightFoot.position.set(7, -3);

    // まるっこいボディ＋ちょこんとしたツノ＋怒り眉の目
    this.body
      .poly([-10, -27, -14, -35, -4, -30])
      .fill(0xfda4af)
      .poly([6, -30, 13, -35, 11, -26])
      .fill(0xfda4af)
      .roundRect(-17, -30, 34, 26, 13)
      .fill(0xf43f5e)
      .stroke({ color: 0x9f1239, width: 2 })
      .ellipse(1, -13, 10, 6)
      .fill({ color: 0xffe4e6, alpha: 0.85 })
      .circle(7, -21, 4.2)
      .fill(0xffffff)
      .circle(8.4, -20.8, 2.1)
      .fill(0x1e293b)
      .poly([3, -25.5, 12, -23.5, 12, -25.5])
      .fill(0x881337);

    this.hurtOverlay
      .roundRect(-17, -30, 34, 26, 13)
      .fill({ color: 0xffffff, alpha: 0.78 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.leftFoot, this.rightFoot, this.body, this.hurtOverlay);
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;

    const moving = Math.abs(state.vx) > 5;
    if (moving && state.grounded) {
      this.walkPhase += dt * 12;
    } else {
      this.walkPhase = 0;
    }

    const swing = Math.sin(this.walkPhase) * 4.5;
    const bob = -Math.abs(Math.sin(this.walkPhase)) * 2.5;

    this.leftFoot.position.set(-7 - swing, -3);
    this.rightFoot.position.set(7 + swing, -3);
    this.body.position.y = bob;
    this.hurtOverlay.position.y = bob;

    this.bodyRoot.scale.set(state.facing, 1);
    this.bodyRoot.rotation = Math.sin(this.walkPhase) * 0.05 * state.facing;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 2. ジャンプ型の仮グラフィック（バネ耳付きのミント＆オレンジ系ジャンパー）
 */
export class JumperEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly body = new Graphics();
  private readonly hurtOverlay = new Graphics();

  constructor() {
    this.shadow.ellipse(0, -1, 16, 4.5).fill({ color: 0x0f172a, alpha: 0.22 });

    // ぴょこんと伸びた耳＋弾力ボディ＋足バネ
    this.body
      .roundRect(-10, -43, 7, 15, 3.5)
      .fill(0x34d399)
      .stroke({ color: 0x047857, width: 2 })
      .roundRect(3, -43, 7, 15, 3.5)
      .fill(0x34d399)
      .stroke({ color: 0x047857, width: 2 })
      .roundRect(-13, -5, 26, 5, 2.5)
      .fill(0xf59e0b)
      .roundRect(-18, -33, 36, 29, 14)
      .fill(0x10b981)
      .stroke({ color: 0x065f46, width: 2 })
      .ellipse(2, -15, 11, 8)
      .fill({ color: 0xd1fae5, alpha: 0.9 })
      .circle(8, -23, 4.5)
      .fill(0xffffff)
      .circle(9.3, -23.3, 2.2)
      .fill(0x0f172a)
      .circle(3, -19, 2.5)
      .fill({ color: 0xf472b6, alpha: 0.55 });

    this.hurtOverlay
      .roundRect(-18, -33, 36, 29, 14)
      .fill({ color: 0xffffff, alpha: 0.78 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.body, this.hurtOverlay);
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, _dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;

    // actionParam (0.0 ~ 1.0): ジャンプ直前のしゃがみ溜め度合い
    const crouch = state.actionParam ?? 0;
    let scaleX = 1;
    let scaleY = 1;

    if (state.grounded && crouch > 0) {
      scaleX = 1 + crouch * 0.24;
      scaleY = 1 - crouch * 0.24;
    } else if (!state.grounded) {
      if (state.vy < -80) {
        // 上昇中は縦に伸びる
        scaleX = 0.86;
        scaleY = 1.16;
      } else if (state.vy > 100) {
        // 落下中
        scaleX = 0.95;
        scaleY = 1.05;
      }
    }

    this.bodyRoot.scale.set(state.facing * scaleX, scaleY);
    this.bodyRoot.rotation = !state.grounded ? -0.06 * state.facing : 0;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 3. 飛行（サイン波）型の仮グラフィック（パタパタ羽ばたくラベンダー色の空飛びモンスター）
 */
export class FlyerEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly bodyRoot = new Container();
  private readonly backWing = new Graphics();
  private readonly frontWing = new Graphics();
  private readonly body = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private flapPhase = 0;

  constructor() {
    this.drawWing(this.backWing, 0xc4b5fd);
    this.backWing.position.set(4, -22);

    this.drawWing(this.frontWing, 0xddd6fe);
    this.frontWing.position.set(-5, -21);

    this.body
      .circle(0, -16, 15)
      .fill(0x8b5cf6)
      .stroke({ color: 0x4c1d95, width: 2 })
      .ellipse(2, -12, 8, 5.5)
      .fill({ color: 0xede9fe, alpha: 0.85 })
      .circle(7, -18, 4.2)
      .fill(0xfef08a)
      .circle(8.2, -18, 2)
      .fill(0x1e1b4b);

    this.hurtOverlay.circle(0, -16, 15).fill({ color: 0xffffff, alpha: 0.78 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.backWing, this.body, this.frontWing, this.hurtOverlay);
    this.view.addChild(this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, null, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;
    this.flapPhase += dt * 18;

    const flapAngle = Math.sin(this.flapPhase) * 0.58;
    this.frontWing.rotation = flapAngle;
    this.backWing.rotation = -flapAngle * 0.8;

    this.bodyRoot.scale.set(state.facing, 1);
    const tilt = Math.max(-0.18, Math.min(0.18, (state.vy / 260) * 0.14));
    this.bodyRoot.rotation = tilt * state.facing;
  }

  private drawWing(g: Graphics, fillColor: number): void {
    g.poly([0, 0, -16, -11, -19, -2, -8, 4])
      .fill(fillColor)
      .stroke({ color: 0x5b21b6, width: 1.5 });
  }
}

/**
 * 4. トゲかぶり型の仮グラフィック（頭と背中に鋭い黄色トゲを並べた森のイガグリ亀モンスター）
 * - ひと目で「上から踏んではダメ！」と分かるシルエット
 */
export class SpikyEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly leftFoot = new Graphics();
  private readonly rightFoot = new Graphics();
  private readonly body = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private walkPhase = 0;

  constructor() {
    this.shadow.ellipse(0, -1, 16, 4.5).fill({ color: 0x0f172a, alpha: 0.24 });

    this.leftFoot.roundRect(-5, -3, 10, 6, 3).fill(0x78350f);
    this.leftFoot.position.set(-8, -3);

    this.rightFoot.roundRect(-5, -3, 10, 6, 3).fill(0x92400e);
    this.rightFoot.position.set(8, -3);

    // 鋭いトゲ（背中〜頭部に3本＋サイドトゲ）＋こげ茶＆オレンジの硬い甲羅＋赤い怒り目
    this.body
      // 左・中央・右の上向きトゲ
      .poly([-14, -22, -18, -35, -6, -26])
      .fill(0xfef08a)
      .stroke({ color: 0x92400e, width: 1.8 })
      .poly([-5, -27, 0, -40, 5, -27])
      .fill(0xfef08a)
      .stroke({ color: 0x92400e, width: 1.8 })
      .poly([6, -26, 17, -35, 14, -22])
      .fill(0xfef08a)
      .stroke({ color: 0x92400e, width: 1.8 })
      // 甲羅ボディ
      .roundRect(-18, -28, 36, 24, 11)
      .fill(0xb45309)
      .stroke({ color: 0x78350f, width: 2.2 })
      // 甲羅の横ライン装飾
      .roundRect(-15, -13, 30, 7, 3.5)
      .fill({ color: 0xfde68a, alpha: 0.75 })
      // 怒り目
      .circle(8, -19, 4.2)
      .fill(0xffffff)
      .circle(9.4, -19, 2.2)
      .fill(0xdc2626)
      .poly([3, -24, 13, -21.5, 13, -24])
      .fill(0x451a03);

    this.hurtOverlay
      .roundRect(-18, -28, 36, 24, 11)
      .fill({ color: 0xffffff, alpha: 0.8 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.leftFoot, this.rightFoot, this.body, this.hurtOverlay);
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;

    const moving = Math.abs(state.vx) > 5;
    if (moving && state.grounded) {
      this.walkPhase += dt * 9.5;
    } else {
      this.walkPhase = 0;
    }

    const swing = Math.sin(this.walkPhase) * 3.8;
    const bob = -Math.abs(Math.sin(this.walkPhase)) * 1.8;

    this.leftFoot.position.set(-8 - swing, -3);
    this.rightFoot.position.set(8 + swing, -3);
    this.body.position.y = bob;
    this.hurtOverlay.position.y = bob;

    this.bodyRoot.scale.set(state.facing, 1);
    this.bodyRoot.rotation = Math.sin(this.walkPhase) * 0.04 * state.facing;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 5. 遠距離ショット型の仮グラフィック（森のツボミ砲台モンスター）
 * - 発射直前の予備動作（actionParam: 0 ~ 1）で頭が膨らみ、砲口が明るく光る
 */
export class ShooterEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly baseLeaves = new Graphics();
  private readonly head = new Graphics();
  private readonly muzzleGlow = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private idlePhase = 0;

  constructor() {
    this.shadow.ellipse(0, -1, 17, 4.5).fill({ color: 0x0f172a, alpha: 0.24 });

    // 足元の葉っぱ台座
    this.baseLeaves
      .ellipse(-10, -6, 11, 5.5)
      .fill(0x15803d)
      .stroke({ color: 0x14532d, width: 1.6 })
      .ellipse(10, -6, 11, 5.5)
      .fill(0x16a34a)
      .stroke({ color: 0x14532d, width: 1.6 })
      .roundRect(-8, -17, 16, 14, 5)
      .fill(0x22c55e)
      .stroke({ color: 0x14532d, width: 1.8 });

    // 丸いツボミ頭部＋突き出た砲口＋つぶらな瞳
    this.head
      .circle(-2, -27, 14)
      .fill(0x0d9488)
      .stroke({ color: 0x115e59, width: 2 })
      // 前方の砲口ノズル
      .roundRect(7, -33, 13, 12, 4)
      .fill(0x14b8a6)
      .stroke({ color: 0x115e59, width: 2 })
      .ellipse(19, -27, 3.5, 5.5)
      .fill(0x4c0519)
      // 頭頂のピンク花びらアクセント
      .poly([-8, -39, -2, -46, 3, -39])
      .fill(0xf472b6)
      .stroke({ color: 0xbe185d, width: 1.5 })
      // 目
      .circle(2, -29, 3.8)
      .fill(0xffffff)
      .circle(3.3, -29, 1.9)
      .fill(0x0f172a);

    // 発射直前のチャージ発光オーラ
    this.muzzleGlow
      .circle(19, -27, 8)
      .fill({ color: 0xf43f5e, alpha: 0.55 })
      .circle(19, -27, 4.5)
      .fill({ color: 0xfef08a, alpha: 0.92 });
    this.muzzleGlow.visible = false;

    this.hurtOverlay
      .circle(-2, -27, 14)
      .fill({ color: 0xffffff, alpha: 0.8 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(
      this.baseLeaves,
      this.head,
      this.muzzleGlow,
      this.hurtOverlay,
    );
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      this.muzzleGlow.visible = false;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;
    this.idlePhase += dt * 4.5;

    const charge = Math.max(0, Math.min(1, state.actionParam ?? 0));
    const sway = Math.sin(this.idlePhase) * 1.4;
    const scaleX = 1 + charge * 0.16;
    const scaleY = 1 - charge * 0.1 + Math.sin(this.idlePhase) * 0.03;

    this.head.position.set(0, sway);
    this.hurtOverlay.position.set(0, sway);
    this.muzzleGlow.position.set(0, sway);
    this.muzzleGlow.visible = charge > 0.05;
    if (this.muzzleGlow.visible) {
      const glowScale = 0.55 + charge * 0.75 + Math.sin(this.idlePhase * 8) * 0.1;
      this.muzzleGlow.scale.set(glowScale);
      this.muzzleGlow.alpha = 0.45 + charge * 0.55;
    }

    this.bodyRoot.scale.set(state.facing * scaleX, scaleY);
    this.bodyRoot.rotation = 0;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 6. 群れ・ミニ系の仮グラフィック（葉っぱちょんまげの小さなぷるぷるスライム）
 */
export class MiniEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly body = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private hopPhase = 0;

  constructor() {
    this.shadow.ellipse(0, -1, 10, 3).fill({ color: 0x0f172a, alpha: 0.2 });

    // ちょこんと葉っぱ＋ぷっくり小柄なライムスライム＋くりくり目
    this.body
      .poly([0, -21, -5, -28, 3, -25])
      .fill(0x4ade80)
      .stroke({ color: 0x15803d, width: 1.4 })
      .roundRect(-12, -21, 24, 20, 10)
      .fill(0x84cc16)
      .stroke({ color: 0x3f6212, width: 1.8 })
      .ellipse(-2, -14, 5, 3)
      .fill({ color: 0xecfccb, alpha: 0.75 })
      .circle(4.5, -12, 3.1)
      .fill(0xffffff)
      .circle(5.5, -12, 1.6)
      .fill(0x1e293b);

    this.hurtOverlay
      .roundRect(-12, -21, 24, 20, 10)
      .fill({ color: 0xffffff, alpha: 0.82 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.body, this.hurtOverlay);
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;

    const moving = Math.abs(state.vx) > 5;
    if (moving && state.grounded) {
      this.hopPhase += dt * 16;
    } else {
      this.hopPhase += dt * 6;
    }

    const bounce = Math.abs(Math.sin(this.hopPhase));
    const liftY = moving && state.grounded ? -bounce * 4.5 : 0;
    const stretchY = 1 + (bounce - 0.5) * 0.22;
    const squashX = 1 - (bounce - 0.5) * 0.18;

    this.body.position.y = liftY;
    this.hurtOverlay.position.y = liftY;
    this.bodyRoot.scale.set(state.facing * squashX, stretchY);
    this.bodyRoot.rotation = 0;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 7. 氷結アーマー型（火炎攻撃のみ有効）の仮グラフィック
 * - 透き通る氷の結晶アーマー＋頭上の鋭い氷トゲ（踏みつけ無効の視覚ヒント）＋冷たい赤い瞳
 */
export class IceArmorEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly body = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private walkPhase = 0;

  constructor() {
    this.shadow.ellipse(0, -1, 18, 5).fill({ color: 0x0c4a6e, alpha: 0.28 });

    // 氷の鎧ボディ（多角形クリスタル感）
    this.body
      .roundRect(-19, -32, 38, 30, 8)
      .fill(0x38bdf8)
      .stroke({ color: 0x0369a1, width: 2.4 })
      // 胸の透き通るハイライト
      .poly([-12, -26, 2, -28, -4, -10, -14, -12])
      .fill({ color: 0xe0f2fe, alpha: 0.78 })
      // 頭上の氷トゲ3本（踏めない＆氷属性の強調）
      .poly([-14, -31, -10, -44, -4, -31])
      .fill(0xbae6fd)
      .stroke({ color: 0x0369a1, width: 1.8 })
      .poly([-5, -32, 0, -47, 5, -32])
      .fill(0xe0f2fe)
      .stroke({ color: 0x0369a1, width: 1.8 })
      .poly([4, -31, 10, -43, 14, -31])
      .fill(0xbae6fd)
      .stroke({ color: 0x0369a1, width: 1.8 })
      // バイザー奥の鋭い瞳（右向き基準）
      .roundRect(-2, -24, 17, 9, 4)
      .fill(0x0c4a6e)
      .circle(8, -19.5, 3)
      .fill(0xfef08a);

    this.hurtOverlay
      .roundRect(-19, -32, 38, 30, 8)
      .fill({ color: 0xfef08a, alpha: 0.8 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.body, this.hurtOverlay);
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;
    if (Math.abs(state.vx) > 5 && state.grounded) {
      this.walkPhase += dt * 7.5;
    }
    const tilt = Math.sin(this.walkPhase) * 0.05;
    const bob = Math.abs(Math.sin(this.walkPhase)) * 1.6;
    this.body.position.y = -bob;
    this.hurtOverlay.position.y = -bob;
    this.bodyRoot.scale.set(state.facing, 1);
    this.bodyRoot.rotation = tilt;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 8. 盾持ち・ガード型の仮グラフィック
 * - 騎士風の丸ボディ＋進行方向（正面）に大きく構えた鉄＆ゴールドの盾
 */
export class ShieldEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly body = new Graphics();
  private readonly shield = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private walkPhase = 0;

  constructor() {
    this.shadow.ellipse(0, -1, 18, 5).fill({ color: 0x0f172a, alpha: 0.25 });

    // 本体（ネイビーブルーの騎士モンスター＋羽飾り）
    this.body
      .roundRect(-17, -34, 32, 32, 11)
      .fill(0x3b82f6)
      .stroke({ color: 0x1e3a8a, width: 2.2 })
      .poly([-4, -34, -10, -43, 2, -39])
      .fill(0xf43f5e)
      .stroke({ color: 0x881337, width: 1.5 })
      // 兜のスリットと目
      .circle(4, -22, 4)
      .fill(0xffffff)
      .circle(5.5, -22, 2)
      .fill(0x0f172a);

    // 正面に構える大きな盾（右向き基準で +X 側）
    this.shield
      .roundRect(10, -33, 12, 30, 5)
      .fill(0x94a3b8)
      .stroke({ color: 0x334155, width: 2.4 })
      .roundRect(12, -29, 8, 22, 3)
      .fill(0xe2e8f0)
      .circle(16, -18, 3.2)
      .fill(0xfacc15)
      .stroke({ color: 0xb45309, width: 1.2 });

    this.hurtOverlay
      .roundRect(-17, -34, 32, 32, 11)
      .fill({ color: 0xffffff, alpha: 0.8 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.body, this.shield, this.hurtOverlay);
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;
    if (Math.abs(state.vx) > 5 && state.grounded) {
      this.walkPhase += dt * 8;
    }
    const bob = Math.abs(Math.sin(this.walkPhase)) * 1.8;
    this.body.position.y = -bob;
    this.shield.position.y = -bob * 0.7;
    this.hurtOverlay.position.y = -bob;
    this.bodyRoot.scale.set(state.facing, 1);
    this.bodyRoot.rotation = 0;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 9. 重装甲・タンク型の仮グラフィック
 * - どっしり大型ボディ（52×50）＋鉄兜＋どっしりした足踏み
 */
export class HeavyEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyRoot = new Container();
  private readonly body = new Graphics();
  private readonly hurtOverlay = new Graphics();

  private stompPhase = 0;

  constructor() {
    this.shadow.ellipse(0, -1, 25, 6.5).fill({ color: 0x0f172a, alpha: 0.3 });

    // 大型の重装甲ボディ（スレートパープル＆ゴールドリベット）
    this.body
      .roundRect(-25, -46, 50, 44, 13)
      .fill(0x475569)
      .stroke({ color: 0x0f172a, width: 2.8 })
      // 胸アーマープレート
      .roundRect(-19, -30, 38, 22, 6)
      .fill(0x64748b)
      .stroke({ color: 0x1e293b, width: 2 })
      .circle(-13, -24, 2.2)
      .fill(0xfacc15)
      .circle(13, -24, 2.2)
      .fill(0xfacc15)
      // 頑丈な鉄兜＋ツノ
      .poly([-20, -43, -26, -53, -12, -46])
      .fill(0xfacc15)
      .stroke({ color: 0x92400e, width: 1.8 })
      .poly([20, -43, 26, -53, 12, -46])
      .fill(0xfacc15)
      .stroke({ color: 0x92400e, width: 1.8 })
      // 鋭い目（右向き基準）
      .roundRect(-2, -39, 20, 9, 4)
      .fill(0x0f172a)
      .circle(10, -34.5, 3.2)
      .fill(0xf43f5e);

    this.hurtOverlay
      .roundRect(-25, -46, 50, 44, 13)
      .fill({ color: 0xffffff, alpha: 0.8 });
    this.hurtOverlay.visible = false;

    this.bodyRoot.addChild(this.body, this.hurtOverlay);
    this.view.addChild(this.shadow, this.bodyRoot);
  }

  public update(state: EnemyVisualState, dt: number): void {
    if (applyDefeatAnimation(this.view, this.bodyRoot, this.shadow, state.defeatProgress)) {
      this.hurtOverlay.visible = true;
      return;
    }

    this.hurtOverlay.visible = state.isHurtFlashing;
    if (Math.abs(state.vx) > 4 && state.grounded) {
      this.stompPhase += dt * 6;
    }
    const bob = Math.abs(Math.sin(this.stompPhase)) * 2.2;
    const squash = 1 + Math.sin(this.stompPhase * 2) * 0.03;
    this.body.position.y = -bob;
    this.hurtOverlay.position.y = -bob;
    this.bodyRoot.scale.set(state.facing * squash, 2 - squash);
    this.bodyRoot.rotation = Math.sin(this.stompPhase) * 0.03;
    this.shadow.visible = state.grounded;
  }
}

/**
 * 撃破時の共通ポップ＆フェードアウト演出を適用する。
 * 撃破演出中の場合は true を返す。
 */
function applyDefeatAnimation(
  rootView: Container,
  bodyRoot: Container,
  shadow: Graphics | null,
  defeatProgress: number | null,
): boolean {
  if (defeatProgress === null) {
    rootView.alpha = 1;
    bodyRoot.position.y = 0;
    return false;
  }

  const p = Math.min(1, Math.max(0, defeatProgress));
  if (shadow) {
    shadow.visible = false;
  }

  // ぽんっと少し跳ねて回転しながら縮小フェードアウト
  const popScale = p < 0.25 ? 1 + p * 1.1 : Math.max(0.1, 1.275 - (p - 0.25) * 1.5);
  const currentSign = bodyRoot.scale.x >= 0 ? 1 : -1;
  bodyRoot.scale.set(currentSign * popScale, popScale);
  bodyRoot.position.y = -Math.sin(p * Math.PI) * 18;
  bodyRoot.rotation = p * 0.9 * currentSign;
  rootView.alpha = Math.max(0, 1 - p * p);
  return true;
}
