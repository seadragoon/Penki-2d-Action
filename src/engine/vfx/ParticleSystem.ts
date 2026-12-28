import { Container, Graphics } from 'pixi.js';

export type ParticleShape = 'circle' | 'star' | 'ring';

export interface ParticleSpawnOptions {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  gravity?: number;
  /** 1秒あたりの速度減衰係数（例: 4 で緩やかに空気減速） */
  drag?: number;
  sizeStart: number;
  sizeEnd?: number;
  alphaStart?: number;
  alphaEnd?: number;
  color: number;
  lifetime: number;
  shape?: ParticleShape;
  rotation?: number;
  rotationSpeed?: number;
  /** ring 形状の線幅 (px) */
  ringWidth?: number;
}

interface ParticleInstance {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  sizeStart: number;
  sizeEnd: number;
  alphaStart: number;
  alphaEnd: number;
  color: number;
  age: number;
  lifetime: number;
  shape: ParticleShape;
  rotation: number;
  rotationSpeed: number;
  ringWidth: number;
}

/**
 * PixiJS v8 単一 `Graphics` バッチ描画による軽量2Dパーティクルシステム。
 * 個別の DisplayObject を毎フレーム生成・破棄しないため GC 負荷が低く、
 * 砂埃・ヒット火花・お星さま・衝撃波リングを高速に一括描画する。
 */
export class ParticleSystem {
  public readonly container = new Container();

  private readonly canvas = new Graphics();
  private readonly particles: ParticleInstance[] = [];
  private readonly maxParticles: number;

  constructor(maxParticles = 240) {
    this.maxParticles = maxParticles;
    this.container.addChild(this.canvas);
  }

  /** 現在生存しているパーティクル数 */
  public get activeCount(): number {
    return this.particles.length;
  }

  /** 1個のパーティクルを生成する */
  public spawn(opts: ParticleSpawnOptions): void {
    if (opts.lifetime <= 0) return;

    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }

    this.particles.push({
      x: opts.x,
      y: opts.y,
      vx: opts.vx ?? 0,
      vy: opts.vy ?? 0,
      gravity: opts.gravity ?? 0,
      drag: opts.drag ?? 0,
      sizeStart: opts.sizeStart,
      sizeEnd: opts.sizeEnd ?? opts.sizeStart * 0.25,
      alphaStart: opts.alphaStart ?? 0.92,
      alphaEnd: opts.alphaEnd ?? 0,
      color: opts.color,
      age: 0,
      lifetime: opts.lifetime,
      shape: opts.shape ?? 'circle',
      rotation: opts.rotation ?? 0,
      rotationSpeed: opts.rotationSpeed ?? 0,
      ringWidth: opts.ringWidth ?? 2.5,
    });
  }

  /** 全パーティクルを消去する */
  public clear(): void {
    this.particles.length = 0;
    this.canvas.clear();
  }

  /** パーティクルの物理更新とバッチ再描画を行う */
  public update(dt: number): void {
    this.canvas.clear();
    if (this.particles.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      p.age += dt;
      if (p.age >= p.lifetime) {
        continue;
      }

      if (p.drag > 0) {
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
      }

      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotationSpeed * dt;

      const t = p.age / p.lifetime;
      const size = Math.max(0.5, p.sizeStart + (p.sizeEnd - p.sizeStart) * t);
      const alpha = Math.max(0, p.alphaStart + (p.alphaEnd - p.alphaStart) * t);

      if (alpha > 0.01) {
        this.drawParticle(p, size, alpha);
      }

      this.particles[writeIdx++] = p;
    }

    this.particles.length = writeIdx;
  }

  private drawParticle(p: ParticleInstance, size: number, alpha: number): void {
    if (p.shape === 'circle') {
      this.canvas.circle(p.x, p.y, size).fill({ color: p.color, alpha });
      return;
    }

    if (p.shape === 'ring') {
      this.canvas
        .circle(p.x, p.y, size)
        .stroke({ color: p.color, width: p.ringWidth, alpha });
      return;
    }

    // 4芒星（ダイヤスター）回転描画
    const inner = size * 0.36;
    const pts: number[] = [];
    for (let k = 0; k < 8; k++) {
      const r = k % 2 === 0 ? size : inner;
      const ang = p.rotation + (k * Math.PI) / 4;
      pts.push(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r);
    }
    this.canvas.poly(pts).fill({ color: p.color, alpha });
  }
}
