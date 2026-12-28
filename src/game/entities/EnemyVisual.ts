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
