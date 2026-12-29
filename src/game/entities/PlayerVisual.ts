import { Container, Graphics, Sprite } from 'pixi.js';
import type { PlayerTextures } from '../assets/playerAssets';
import { GIMMICK_CONFIG, PLAYER_CONFIG } from '../config/constants';
import type { PlayerStateId } from './PlayerStates';

/** キャラクター描画更新に渡す状態情報 */
export interface CharacterVisualState {
  /** 向いている方向 (1: 右, -1: 左) */
  facing: 1 | -1;
  /** X軸速度 (px/s) */
  vx: number;
  /** Y軸速度 (px/s) */
  vy: number;
  /** 接地しているか */
  grounded: boolean;
  /** ステートマシン上の現在状態 */
  state: PlayerStateId;
  /** 羽スイング攻撃エフェクトの進行度 (0.0 ~ 1.0、非攻撃時は null) */
  attackProgress?: number | null;
  /** 攻撃開始時の向き */
  attackFacing?: 1 | -1;
  /** 被弾後の無敵時間中か（点滅表示用） */
  invincible?: boolean;
  /** 無敵時間の残り秒数 */
  invincibleTimer?: number;
  /** みかんパワーアップ（無敵＆空中無限ジャンプ）の残り秒数 */
  powerUpRemaining?: number;
}

/**
 * プレイヤーの見た目（スプライトや仮図形）を抽象化するインターフェース。
 */
export interface ICharacterVisual {
  /** 足元中央 (0, 0) を基準とする描画コンテナ */
  readonly view: Container;
  /** 毎フレームのアニメーション・向き更新 */
  update(state: CharacterVisualState, dt: number): void;
}

/**
 * 実写ぬいぐるみスプライト（右向き2枚＋左向き2枚）を用いたコマ撮り風アニメーションクラス。
 * - 待機・歩行・ジャンプ・落下・着地スクワッシュ
 * - 羽スイング攻撃エフェクト（パステル三日月スラッシュ＋きらきら星）
 * - 被弾ノックバック姿勢と無敵時間の点滅表示
 */
export class PenguinSpriteVisual implements ICharacterVisual {
  public readonly view = new Container();

  private readonly shadow = new Graphics();
  private readonly powerAura = new Graphics();
  private readonly bodyMotion = new Container();
  private readonly slashEffect = new Graphics();
  private readonly sprite: Sprite;
  private readonly textures: PlayerTextures;

  /** ゲーム内での目標表示高さ (px) */
  private readonly targetHeight: number;

  private walkPhase = 0;
  private idleTimer = 0;
  private airFlapTimer = 0;
  private auraPhase = 0;

  /** スクワッシュ＆ストレッチ変形量（1.0 が基準） */
  private deformX = 1;
  private deformY = 1;
  private wasGrounded = false;
  private prevVy = 0;
  private wasAttacking = false;

  constructor(textures: PlayerTextures, targetHeight: number = PLAYER_CONFIG.visualHeight) {
    this.textures = textures;
    this.targetHeight = targetHeight;

    // 足元の接地影（地面の上面に自然に乗る高さへ配置）
    this.shadow.ellipse(0, 0, 18, 4.5).fill({ color: 0x0f172a, alpha: 0.24 });
    this.shadow.position.y = PLAYER_CONFIG.visualFootOffsetY - 1.5;

    this.sprite = new Sprite(textures.wingDown);
    // 足元中央を原点 (0, 0) に設定
    this.sprite.anchor.set(0.5, 1.0);

    const texHeight = Math.max(1, textures.wingDown.height);
    this.sprite.scale.set(this.targetHeight / texHeight);

    this.bodyMotion.addChild(this.sprite);
    this.view.addChild(this.shadow, this.bodyMotion, this.powerAura, this.slashEffect);
  }

  public update(state: CharacterVisualState, dt: number): void {
    const isAttacking =
      state.attackProgress !== null && state.attackProgress !== undefined;

    // 1. 離陸・着地・攻撃開始瞬間のスクワッシュ＆ストレッチ検出
    if (isAttacking && !this.wasAttacking) {
      this.deformX = 1.08;
      this.deformY = 0.94;
    } else if (
      (this.wasGrounded && !state.grounded && state.vy < -100) ||
      (!this.wasGrounded && !state.grounded && this.prevVy - state.vy > 240 && state.vy < -300)
    ) {
      // ジャンプ離陸または空中再ジャンプ：縦にシュッと伸びる
      this.deformX = 0.86;
      this.deformY = 1.15;
      this.airFlapTimer = 0;
    } else if (!this.wasGrounded && state.grounded) {
      // 着地：落下速度に応じてぷにっと横に潰れる
      const impact = Math.min(Math.abs(this.prevVy) / 700, 1);
      this.deformX = 1 + 0.2 * impact;
      this.deformY = 1 - 0.17 * impact;
    }

    // 変形を 1.0 へ滑らかに減衰復帰
    const recover = 1 - Math.exp(-14 * dt);
    this.deformX += (1 - this.deformX) * recover;
    this.deformY += (1 - this.deformY) * recover;

    const speedRatio = Math.min(Math.abs(state.vx) / PLAYER_CONFIG.moveSpeed, 1);
    let hopY = 0;
    let tilt = 0;
    let breathX = 1;
    let breathY = 1;
    let useWingUp = false;

    if (state.state === 'hurt') {
      // 被弾ノックバック中：羽を上げて後ろへ仰け反るリアクション
      useWingUp = true;
      tilt = -0.18;
    } else if (state.grounded) {
      this.airFlapTimer = 0;

      if (speedRatio > 0.06) {
        // 地上歩行：よちよちホップ＆前後スイング＆パタパタ切り替え
        this.idleTimer = 0;
        this.walkPhase += dt * (8 + speedRatio * 9);

        const sinWave = Math.sin(this.walkPhase);
        hopY = -Math.abs(sinWave) * 5.5 * speedRatio;
        tilt = sinWave * 0.085 * speedRatio;
        useWingUp = Math.abs(sinWave) > 0.52;
      } else {
        // 地上待機：柔らかい呼吸と、約3.4秒ごとの小さな羽パタッ演出
        this.walkPhase = 0;
        this.idleTimer += dt;

        const breath = Math.sin(this.idleTimer * 2.6) * 0.018;
        breathX = 1 - breath;
        breathY = 1 + breath;

        const cycle = this.idleTimer % 3.4;
        useWingUp = cycle > 3.18 && cycle < 3.34;
      }
    } else {
      // 空中（ジャンプ上昇〜落下）
      this.walkPhase = 0;
      this.idleTimer = 0;

      if (state.vy < -90) {
        useWingUp = true;
        tilt = -0.06;
      } else if (state.vy > 110) {
        this.airFlapTimer += dt * 15;
        useWingUp = Math.sin(this.airFlapTimer) > 0;
        tilt = 0.05;
      } else {
        useWingUp = false;
        tilt = 0;
      }
    }

    // 羽スイング攻撃中は元気よく羽を振り上げ→振り下ろすポーズで上書き
    const effectiveFacing = isAttacking ? (state.attackFacing ?? state.facing) : state.facing;
    if (isAttacking) {
      const p = state.attackProgress!;
      useWingUp = p < 0.72;
      tilt = p < 0.25 ? -0.08 : 0.13;
    }

    // 2. 向きと羽の状態に応じたテクスチャ選択＆スケール正規化
    const hasDedicatedLeft =
      effectiveFacing === -1 &&
      this.textures.leftWingDown !== undefined &&
      this.textures.leftWingUp !== undefined;

    const nextTexture = hasDedicatedLeft
      ? useWingUp
        ? this.textures.leftWingUp!
        : this.textures.leftWingDown!
      : useWingUp
        ? this.textures.wingUp
        : this.textures.wingDown;

    this.sprite.texture = nextTexture;
    this.sprite.scale.set(this.targetHeight / Math.max(1, nextTexture.height));

    const mirrorX = hasDedicatedLeft ? 1 : effectiveFacing;
    this.bodyMotion.position.y = PLAYER_CONFIG.visualFootOffsetY + hopY;
    this.bodyMotion.rotation = tilt * effectiveFacing;
    this.bodyMotion.scale.set(
      mirrorX * this.deformX * breathX,
      this.deformY * breathY,
    );

    // 3. 無敵時間中の点滅表現
    if (state.invincible) {
      const timer = state.invincibleTimer ?? 0;
      this.bodyMotion.alpha = Math.floor(timer * 22) % 2 === 0 ? 0.32 : 0.96;
    } else {
      this.bodyMotion.alpha = 1;
    }

    // 4. みかんパワーアップ時のきらきらシトラスオーラ描画
    this.updatePowerUpAura(state.powerUpRemaining ?? 0, dt);

    // 5. 羽スイング攻撃のパステル三日月＆お星さまエフェクト描画
    this.updateWingSlashEffect(isAttacking ? state.attackProgress! : null, effectiveFacing);

    // 5. 影の表示
    if (state.grounded) {
      const hopRatio = Math.min(Math.abs(hopY) / 6, 1);
      this.shadow.visible = true;
      this.shadow.scale.set(1 - hopRatio * 0.15, 1);
      this.shadow.alpha = 1 - hopRatio * 0.25;
    } else {
      this.shadow.visible = false;
    }

    this.wasGrounded = state.grounded;
    this.prevVy = state.vy;
    this.wasAttacking = isAttacking;
  }

  /** みかんパワーアップ中の無敵オーラ＆周回するお星さまを描画（終了間際は点滅予告） */
  private updatePowerUpAura(remainingSec: number, dt: number): void {
    this.powerAura.clear();
    if (remainingSec <= 0) {
      this.powerAura.visible = false;
      return;
    }

    this.auraPhase += dt * 7;

    // 終了間際（warningThreshold 以下）は高速点滅で終了を予告する
    if (
      remainingSec <= GIMMICK_CONFIG.mikan.warningThreshold &&
      Math.floor(remainingSec * 12) % 2 === 0
    ) {
      this.powerAura.visible = false;
      return;
    }

    this.powerAura.visible = true;
    const cy = -this.targetHeight * 0.46;
    const pulse = 1 + Math.sin(this.auraPhase * 1.4) * 0.08;

    this.powerAura
      .circle(0, cy, 32 * pulse)
      .stroke({ color: 0xfb923c, width: 3, alpha: 0.48 })
      .circle(0, cy, 27 * pulse)
      .stroke({ color: 0xfef08a, width: 2.2, alpha: 0.85 });

    // 周囲をくるくる回る3つのお星さま
    for (let i = 0; i < 3; i++) {
      const ang = this.auraPhase + (i * Math.PI * 2) / 3;
      const sx = Math.cos(ang) * 31;
      const sy = cy + Math.sin(ang) * 24;
      this.drawDiamondStar(
        this.powerAura,
        sx,
        sy,
        i === 0 ? 6.5 : 5,
        i % 2 === 0 ? 0xfef08a : 0xf97316,
        0.92,
      );
    }
  }

  /** 前方にポップな三日月スラッシュ軌跡ときらきら星を描画する */
  private updateWingSlashEffect(progress: number | null, dir: 1 | -1): void {
    this.slashEffect.clear();
    if (progress === null) {
      this.slashEffect.visible = false;
      return;
    }

    this.slashEffect.visible = true;
    const alpha = progress < 0.65 ? 0.95 : Math.max(0, ((1 - progress) / 0.35) * 0.95);
    const reachX = (22 + progress * 16) * dir;
    const centerY = -30 + progress * 6;

    // 外側のパステルピンク＆イエローの三日月スイング弧
    const outerX = reachX + 18 * dir;
    const innerX = reachX + 6 * dir;
    this.slashEffect
      .poly([
        reachX - 4 * dir,
        centerY - 22,
        outerX,
        centerY - 8,
        outerX + 4 * dir,
        centerY + 4,
        outerX - 2 * dir,
        centerY + 18,
        reachX - 4 * dir,
        centerY + 24,
        innerX + 2 * dir,
        centerY + 10,
        innerX + 4 * dir,
        centerY,
        innerX,
        centerY - 11,
      ])
      .fill({ color: 0xfde047, alpha: alpha * 0.88 })
      .stroke({ color: 0xf472b6, width: 2.5, alpha: alpha * 0.9 });

    // スイング先端に弾けるお星さま2つ
    const star1X = outerX + 5 * dir;
    const star1Y = centerY - 10 + progress * 16;
    this.drawDiamondStar(this.slashEffect, star1X, star1Y, 7.5, 0xffffff, alpha);
    this.drawDiamondStar(this.slashEffect, star1X, star1Y, 5, 0xfacc15, alpha);

    const star2X = reachX + 10 * dir;
    const star2Y = centerY + 16 - progress * 8;
    this.drawDiamondStar(this.slashEffect, star2X, star2Y, 5, 0xf9a8d4, alpha * 0.9);
  }

  private drawDiamondStar(
    g: Graphics,
    cx: number,
    cy: number,
    r: number,
    color: number,
    alpha: number,
  ): void {
    const inner = r * 0.34;
    g.poly([
      cx,
      cy - r,
      cx + inner,
      cy - inner,
      cx + r,
      cy,
      cx + inner,
      cy + inner,
      cx,
      cy + r,
      cx - inner,
      cy + inner,
      cx - r,
      cy,
      cx - inner,
      cy - inner,
    ]).fill({ color, alpha });
  }
}

/**
 * フォールバック用の仮図形キャラクター（テクスチャ未ロード時・単体テスト時用）。
 */
export class PlaceholderPenguinVisual implements ICharacterVisual {
  public readonly view = new Container();

  private readonly bodyContainer = new Container();
  private readonly leftFoot = new Graphics();
  private readonly rightFoot = new Graphics();
  private readonly wing = new Graphics();
  private readonly slash = new Graphics();

  private walkPhase = 0;

  constructor() {
    this.drawFoot(this.leftFoot, 0xd97706);
    this.leftFoot.position.set(-6, -4);

    const body = new Graphics();
    body.roundRect(-16, -50, 32, 46, 15).fill(0x1e293b);
    body.roundRect(-4, -38, 18, 31, 9).fill(0xf8fafc);
    body.circle(7, -40, 4.5).fill(0xffffff);
    body.circle(8.5, -40, 2.2).fill(0x0f172a);
    body.poly([15, -39, 24, -35, 15, -32]).fill(0xf59e0b);

    this.wing.roundRect(-5, -2, 10, 22, 5).fill(0x334155);
    this.wing.position.set(-3, -33);

    this.drawFoot(this.rightFoot, 0xf59e0b);
    this.rightFoot.position.set(5, -4);

    this.bodyContainer.addChild(body, this.wing);
    this.view.addChild(this.leftFoot, this.bodyContainer, this.rightFoot, this.slash);
  }

  public update(state: CharacterVisualState, dt: number): void {
    this.view.scale.x = state.facing;
    this.view.alpha = state.invincible
      ? Math.floor((state.invincibleTimer ?? 0) * 22) % 2 === 0
        ? 0.35
        : 1
      : 1;

    const speedRatio = Math.min(Math.abs(state.vx) / 300, 1);

    if (state.grounded && speedRatio > 0.05) {
      this.walkPhase += dt * (10 + speedRatio * 8);
      const swing = Math.sin(this.walkPhase) * 6 * speedRatio;

      this.leftFoot.position.set(-5 - swing, -4);
      this.rightFoot.position.set(4 + swing, -4);
      this.bodyContainer.position.y = -Math.abs(Math.sin(this.walkPhase)) * 2.5;
      this.wing.rotation = Math.sin(this.walkPhase) * 0.25;
    } else if (!state.grounded) {
      this.walkPhase = 0;
      this.leftFoot.position.set(-6, -6);
      this.rightFoot.position.set(4, -5);
      this.bodyContainer.position.y = 0;
      this.wing.rotation = state.vy < 0 ? -0.45 : -0.7;
    } else {
      this.walkPhase = 0;
      this.leftFoot.position.set(-5, -4);
      this.rightFoot.position.set(5, -4);
      this.bodyContainer.position.y = 0;
      this.wing.rotation = 0.08;
    }

    this.slash.clear();
    if (state.attackProgress !== null && state.attackProgress !== undefined) {
      this.wing.rotation = -1.1 + state.attackProgress * 1.4;
      this.slash.circle(28, -28, 12).fill({ color: 0xfde047, alpha: 0.7 });
    }
  }

  private drawFoot(g: Graphics, color: number): void {
    g.roundRect(-7, -3, 15, 7, 3.5).fill(color);
  }
}
