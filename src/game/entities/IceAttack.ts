import { Container, Graphics } from 'pixi.js';
import { intersectsAABB, type Rect } from '../../engine/physics/AABB';
import { createHitbox, type Hitbox } from '../../engine/physics/Combat';
import { PLAYER_CONFIG } from '../config/constants';

export interface IceAttackParams {
  id: string;
  direction: 1 | -1;
  originX: number;
  originY: number;
  speed?: number;
  maxRange?: number;
  width?: number;
  height?: number;
  damage?: number;
}

/**
 * 特殊攻撃2：氷攻撃「フロストランス」（IceAttack）。
 * - 炎（近〜中距離・高火力）と差別化した「長距離・高速直進・敵貫通・凍結足止め」スキル
 * - 多層クリスタル槍・広域アイスブルー冷気ハロー・回転する六角雪の結晶・後方冷気トレイルによる
 *   FlameBreath と同等のリッチなビジュアル描画
 */
export class IceAttack {
  public readonly id: string;
  public readonly container = new Container();
  public readonly direction: 1 | -1;
  public readonly hitbox: Hitbox;

  private readonly speed: number;
  private readonly maxRange: number;
  private readonly lanceWidth: number;
  private readonly lanceHeight: number;

  private x: number;
  private y: number;
  private traveled = 0;
  private elapsed = 0;
  private active = true;
  private hitWall = false;

  private readonly graphics = new Graphics();

  constructor(params: IceAttackParams) {
    this.id = params.id;
    this.direction = params.direction;
    this.speed = params.speed ?? PLAYER_CONFIG.iceAttackSpeed;
    this.maxRange = params.maxRange ?? PLAYER_CONFIG.iceAttackRange;
    this.lanceWidth = params.width ?? PLAYER_CONFIG.iceAttackWidth;
    this.lanceHeight = params.height ?? PLAYER_CONFIG.iceAttackHeight;

    this.x = params.originX;
    this.y = params.originY;

    this.hitbox = createHitbox({
      instanceId: `ice-attack-${params.id}`,
      skillId: 'ice-attack',
      faction: 'player',
      rect: this.bounds,
      damage: params.damage ?? PLAYER_CONFIG.iceAttackDamage,
      knockbackDirX: this.direction,
      knockbackScaleX: 0.45,
      knockbackScaleY: 0.4,
      oncePerSwing: true,
    });

    this.container.addChild(this.graphics);
    this.redraw();
  }

  public get isAlive(): boolean {
    return this.active;
  }

  /** 壁に衝突して砕け散ったか（着弾バースト演出トリガー用） */
  public get didHitWall(): boolean {
    return this.hitWall;
  }

  public get centerX(): number {
    return this.x;
  }

  public get centerY(): number {
    return this.y;
  }

  public get bounds(): Rect {
    return {
      x: this.x - this.lanceWidth * 0.5,
      y: this.y - this.lanceHeight * 0.5,
      width: this.lanceWidth,
      height: this.lanceHeight,
    };
  }

  /** 前方へ高速飛行し、最大射程または壁衝突で消滅する（敵は貫通） */
  public fixedUpdate(dt: number, solids: readonly Rect[]): void {
    if (!this.active) {
      this.container.visible = false;
      return;
    }

    const move = this.speed * dt;
    this.x += this.direction * move;
    this.traveled += move;
    this.elapsed += dt;

    this.hitbox.rect = this.bounds;

    // 地形ソリッド壁との衝突判定（壁に当たったら氷晶が砕け散って終了）
    for (const solid of solids) {
      if (intersectsAABB(this.bounds, solid)) {
        this.hitWall = true;
        this.deactivate();
        return;
      }
    }

    if (this.traveled >= this.maxRange) {
      this.deactivate();
      return;
    }

    this.redraw();
  }

  public deactivate(): void {
    this.active = false;
    this.container.visible = false;
  }

  private redraw(): void {
    const g = this.graphics;
    g.clear();

    const dir = this.direction;
    const t = this.elapsed;
    const remainRatio = Math.max(0, 1 - this.traveled / Math.max(1, this.maxRange));
    const alpha = remainRatio < 0.18 ? remainRatio / 0.18 : 1;
    const halfW = this.lanceWidth * 0.5;
    const halfH = this.lanceHeight * 0.5;

    this.container.position.set(this.x, this.y);

    // 1. 上下にも大きく広がる広域冷気ハロー（凍てつくオーラ帯）
    g.ellipse(-10 * dir, 0, halfW * 1.55, halfH * 1.55).fill({
      color: 0x0284c7,
      alpha: alpha * 0.2,
    });
    g.ellipse(-4 * dir, 0, halfW * 1.22, halfH * 1.22).fill({
      color: 0x38bdf8,
      alpha: alpha * 0.26,
    });

    // 2. 上下へうねりながら吹き出す冷気クラウド（ブリザードの霧ブロブ群）
    const mistCount = 6;
    for (let i = 0; i < mistCount; i++) {
      const flow = (t * 4.8 + i / mistCount) % 1;
      const side = i % 2 === 0 ? -1 : 1;
      const mx = (12 - flow * 62) * dir;
      // 進行につれて上下方向へぐっと広がる冷気の帯
      const spreadY = side * (8 + flow * (halfH * 1.05)) + Math.sin(t * 22 + i * 2.1) * 3.5;
      const r = (9 + flow * 12) * (1 - flow * 0.35);

      g.ellipse(mx, spreadY, r * 1.35, r * 0.95).fill({
        color: 0x7dd3fc,
        alpha: alpha * (0.48 - flow * 0.34),
      });
      g.ellipse(mx + 2 * dir, spreadY * 0.85, r * 0.82, r * 0.62).fill({
        color: 0xe0f2fe,
        alpha: alpha * (0.58 - flow * 0.42),
      });
    }

    // 3. 上下にうねる2本の冷気ストリーム（フロストリボン）
    const wave1 = Math.sin(t * 32) * 5;
    const wave2 = Math.cos(t * 28) * 5;
    for (const side of [-1, 1] as const) {
      const baseY = side * halfH * 0.72;
      g.moveTo(halfW * 0.6 * dir, side * 5)
        .lineTo(-4 * dir, baseY + wave1 * side)
        .lineTo(-halfW * 0.95 * dir, baseY * 1.25 - wave2 * side)
        .lineTo(-halfW * 1.65 * dir, baseY * 1.15 + wave1 * side)
        .stroke({
          color: 0xbae6fd,
          width: 4.5,
          alpha: alpha * 0.62,
          cap: 'round',
          join: 'round',
        });
      g.moveTo(halfW * 0.55 * dir, side * 4)
        .lineTo(-6 * dir, baseY * 0.88 + wave1 * side)
        .lineTo(-halfW * 1.35 * dir, baseY * 1.05 - wave2 * side)
        .stroke({
          color: 0xffffff,
          width: 1.8,
          alpha: alpha * 0.75,
          cap: 'round',
          join: 'round',
        });
    }

    // 4. 後方へ広がる縦長冷気波紋リング（上下の冷気拡散を強調）
    for (let r = 0; r < 2; r++) {
      const flow = (t * 5.2 + r * 0.5) % 1;
      const rx = (-4 - flow * 44) * dir;
      const ry = 12 + flow * (halfH * 1.15);
      const rw = 4 + flow * 5;
      g.ellipse(rx, 0, rw, ry).stroke({
        color: r === 0 ? 0xe0f2fe : 0x7dd3fc,
        width: 2.4,
        alpha: alpha * (1 - flow) * 0.78,
      });
    }

    // 5. 3層クリスタル槍コア（外殻ディープブルー → 中殻シアン → 純白ハイライトコア）
    const tipX = halfW * 1.08 * dir;
    const tailX = -halfW * 0.95 * dir;
    const wingX = -halfW * 0.2 * dir;
    const coreH = halfH * 0.58;

    g.poly([
      tipX,
      0,
      wingX,
      -coreH,
      tailX,
      -coreH * 0.34,
      tailX - 10 * dir,
      0,
      tailX,
      coreH * 0.34,
      wingX,
      coreH,
    ])
      .fill({ color: 0x0ea5e9, alpha: alpha * 0.86 })
      .stroke({ color: 0xe0f2fe, width: 2, alpha: alpha * 0.94 });

    g.poly([
      tipX * 0.88,
      0,
      wingX * 0.7,
      -coreH * 0.62,
      tailX * 0.78,
      0,
      wingX * 0.7,
      coreH * 0.62,
    ]).fill({ color: 0x7dd3fc, alpha: alpha * 0.92 });

    g.poly([
      tipX * 0.7,
      0,
      wingX * 0.4,
      -coreH * 0.3,
      tailX * 0.55,
      0,
      wingX * 0.4,
      coreH * 0.3,
    ]).fill({ color: 0xffffff, alpha: alpha * 0.96 });

    // 6. 上下＋中心に舞う回転六角雪の結晶（冷気で凍らせるビジュアル象徴）
    const snowflakes: Array<[number, number, number, number]> = [
      [-halfW * 0.28 * dir, 0, 11, 1],
      [-halfW * 0.45 * dir, -halfH * 0.85, 8.5, -1.2],
      [-halfW * 0.45 * dir, halfH * 0.85, 8.5, 1.2],
    ];
    for (const [cx, cy, radius, spin] of snowflakes) {
      const rot = t * 8 * spin * dir;
      for (let i = 0; i < 3; i++) {
        const a = rot + (i * Math.PI) / 3;
        const dx = Math.cos(a) * radius;
        const dy = Math.sin(a) * radius;
        g.moveTo(cx - dx, cy - dy)
          .lineTo(cx + dx, cy + dy)
          .stroke({ color: 0xffffff, width: 1.9, alpha: alpha * 0.88 });
      }
      g.circle(cx, cy, radius * 0.3).fill({ color: 0xe0f2fe, alpha: alpha * 0.95 });
    }

    // 7. 先端きらめきフラッシュ
    const pulse = 1 + Math.sin(t * 40) * 0.2;
    g.circle(tipX * 0.92, 0, 7 * pulse).fill({ color: 0xffffff, alpha: alpha * 0.92 });
  }
}
