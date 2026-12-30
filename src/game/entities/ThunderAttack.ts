import { Container, Graphics } from 'pixi.js';
import { PLAYER_CONFIG } from '../config/constants';

export interface ThunderPoint {
  readonly x: number;
  readonly y: number;
}

export interface ThunderAttackParams {
  id: string;
  /** 発動時のプレイヤー中心座標 */
  originX: number;
  originY: number;
  /** プレイヤーの向き（敵不在時の前方落雷位置決定用） */
  direction: 1 | -1;
  /** 落雷・連鎖が命中した対象座標リスト（空の場合は前方へ単発落雷） */
  targets: readonly ThunderPoint[];
  duration?: number;
}

/**
 * 特殊攻撃3：雷攻撃「サンダーチェイン」（ThunderAttack）。
 * - 炎（前方近中距離・高火力）、氷（前方長距離・凍結）と差別化した
 *   「周囲＆上空カバー・即着弾・敵間連鎖（チェインライトニング）＋感電しびれ」スキル
 * - 上空雷雲フラッシュ・毎フレーム震える3層ジグザグ稲妻ボルト・枝分かれアーク・
 *   連鎖ライトニング・着弾エレクトリックリングによるリッチな描画
 */
export class ThunderAttack {
  public readonly id: string;
  public readonly container = new Container();

  private readonly originX: number;
  private readonly originY: number;
  private readonly strikes: readonly ThunderPoint[];
  private readonly duration: number;

  private elapsed = 0;
  private active = true;
  private seed = 1;

  private readonly graphics = new Graphics();

  constructor(params: ThunderAttackParams) {
    this.id = params.id;
    this.originX = params.originX;
    this.originY = params.originY;
    this.duration = params.duration ?? PLAYER_CONFIG.thunderVisualDuration;

    if (params.targets.length > 0) {
      this.strikes = params.targets;
    } else {
      // 範囲内に敵がいなくても前方へ落雷して演出する
      this.strikes = [
        {
          x: params.originX + params.direction * 124,
          y: params.originY + 8,
        },
      ];
    }

    this.container.addChild(this.graphics);
    this.redraw();
  }

  public get isAlive(): boolean {
    return this.active;
  }

  /** 落雷・連鎖した着弾点リスト */
  public get strikePoints(): readonly ThunderPoint[] {
    return this.strikes;
  }

  public fixedUpdate(dt: number): void {
    if (!this.active) {
      this.container.visible = false;
      return;
    }

    this.elapsed += dt;
    if (this.elapsed >= this.duration) {
      this.deactivate();
      return;
    }

    // 約30fps相当で稲妻のジグザグ形状を更新し、バチバチ震える電撃感を出す
    this.seed = Math.floor(this.elapsed * 32) + 1;
    this.redraw();
  }

  public deactivate(): void {
    this.active = false;
    this.container.visible = false;
  }

  private redraw(): void {
    const g = this.graphics;
    g.clear();

    const p = Math.min(1, this.elapsed / Math.max(0.01, this.duration));
    // 0 ~ 0.16: 瞬間最大フラッシュ / 0.16 ~ 1.0: バチバチ明滅しながら収束
    const flicker = p > 0.25 && Math.floor(this.elapsed * 45) % 3 === 0 ? 0.65 : 1;
    const alpha = (p < 0.2 ? 1 : Math.max(0, 1 - (p - 0.2) / 0.8)) * flicker;

    // 1. 発動者周囲の帯電オーラリング
    const castR = 26 + p * 44;
    g.circle(this.originX, this.originY, castR).stroke({
      color: 0xa855f7,
      width: 3,
      alpha: alpha * 0.55,
    });
    g.circle(this.originX, this.originY, castR * 0.78).stroke({
      color: 0xfef08a,
      width: 2,
      alpha: alpha * 0.7,
    });

    const first = this.strikes[0]!;
    const skyY = first.y - 310;

    // 2. 上空の雷雲フラッシュ（紫＆黄の2層グロー）
    g.ellipse(first.x, skyY + 18, 66, 22).fill({
      color: 0x7e22ce,
      alpha: alpha * 0.42,
    });
    g.ellipse(first.x, skyY + 18, 42, 14).fill({
      color: 0xfef08a,
      alpha: alpha * 0.58,
    });

    // 3. 上空 → 第1ターゲットへのメイン落雷ボルト（太め3層ジグザグ＋枝分かれ）
    this.drawLightningBolt(g, first.x, skyY, first.x, first.y, 10, 24, 1.0, alpha, 11);
    // メインボルトの枝分かれアーク
    const branchStartY = skyY + (first.y - skyY) * 0.46;
    this.drawLightningBolt(
      g,
      first.x,
      branchStartY,
      first.x + 48,
      branchStartY + 72,
      5,
      14,
      0.55,
      alpha * 0.85,
      29,
    );
    this.drawLightningBolt(
      g,
      first.x,
      branchStartY + 24,
      first.x - 42,
      branchStartY + 86,
      5,
      14,
      0.52,
      alpha * 0.8,
      47,
    );

    // 4. プレイヤー → 第1ターゲットへの細い誘導アーク
    this.drawLightningBolt(
      g,
      this.originX,
      this.originY - 8,
      first.x,
      first.y,
      6,
      14,
      0.5,
      alpha * 0.65,
      61,
    );

    // 5. 敵から敵へのチェインライトニング（2体目・3体目へ連鎖）
    for (let i = 1; i < this.strikes.length; i++) {
      const prev = this.strikes[i - 1]!;
      const curr = this.strikes[i]!;
      this.drawLightningBolt(
        g,
        prev.x,
        prev.y,
        curr.x,
        curr.y,
        7,
        20,
        0.85,
        alpha,
        73 + i * 19,
      );
      // 連鎖先にも細い補助落雷を重ねてインパクト強化
      this.drawLightningBolt(
        g,
        curr.x,
        curr.y - 160,
        curr.x,
        curr.y,
        6,
        14,
        0.6,
        alpha * 0.72,
        101 + i * 23,
      );
    }

    // 6. 各着弾点の二重エレクトリック衝撃波リング＆白熱フラッシュコア
    for (let i = 0; i < this.strikes.length; i++) {
      const pt = this.strikes[i]!;
      const ringR = 14 + p * (i === 0 ? 48 : 38);
      g.circle(pt.x, pt.y, ringR).stroke({
        color: 0xa855f7,
        width: 3.4,
        alpha: alpha * 0.65,
      });
      g.circle(pt.x, pt.y, ringR * 0.72).stroke({
        color: 0xfacc15,
        width: 2.6,
        alpha: alpha * 0.9,
      });
      const coreR = (i === 0 ? 18 : 14) * (1 - p * 0.55);
      g.circle(pt.x, pt.y, coreR).fill({ color: 0xfef08a, alpha: alpha * 0.75 });
      g.circle(pt.x, pt.y, coreR * 0.55).fill({ color: 0xffffff, alpha: alpha * 0.96 });
    }
  }

  /** 3層グロー（パープル外殻 → イエロー中殻 → 純白コア）のジグザグ稲妻を描画する */
  private drawLightningBolt(
    g: Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    segments: number,
    jitter: number,
    widthScale: number,
    alpha: number,
    salt: number,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    // 進行方向に対する法線ベクトル
    const nx = -dy / len;
    const ny = dx / len;

    const pts: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const hash = Math.sin((this.seed * 17.3 + i * 31.7 + salt * 13.1) * 1.13);
      const offset = hash * jitter;
      pts.push({
        x: x1 + dx * t + nx * offset,
        y: y1 + dy * t + ny * offset,
      });
    }
    pts.push({ x: x2, y: y2 });

    // 外殻：パープル・ブルーの広い発光グロー
    this.strokePolyline(g, pts, 0x9333ea, 12 * widthScale, alpha * 0.36);
    // 中殻：鮮やかなエレクトリックイエロー
    this.strokePolyline(g, pts, 0xfacc15, 6 * widthScale, alpha * 0.9);
    // 芯：純白のプラズマコア
    this.strokePolyline(g, pts, 0xffffff, 2.6 * widthScale, alpha * 0.98);
  }

  private strokePolyline(
    g: Graphics,
    pts: readonly { x: number; y: number }[],
    color: number,
    width: number,
    alpha: number,
  ): void {
    if (pts.length < 2) return;
    g.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i]!.x, pts[i]!.y);
    }
    g.stroke({ color, width, alpha, cap: 'round', join: 'round' });
  }
}
