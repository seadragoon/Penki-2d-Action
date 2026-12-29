import { Container, Text, TextStyle } from 'pixi.js';

export interface FloatingTextOptions {
  /** 表示テキスト（例: '1UP!'） */
  text: string;
  /** ワールド空間の初期X座標（中央基準） */
  x: number;
  /** ワールド空間の初期Y座標（中央基準） */
  y: number;
  /** 文字色（既定: 黄色） */
  fill?: number;
  /** 縁取り色（既定: 濃いブルー） */
  strokeColor?: number;
  /** フォントサイズ（既定: 26） */
  fontSize?: number;
  /** 上昇速度 (px/s, 既定: 58) */
  riseSpeed?: number;
  /** 表示持続時間 (秒, 既定: 1.05) */
  lifetime?: number;
}

interface FloatingTextEntry {
  readonly label: Text;
  readonly startY: number;
  readonly riseSpeed: number;
  readonly lifetime: number;
  age: number;
}

/**
 * ワールド空間でアイテム取得時などに「1UP!」等のポップアップテキストを
 * 頭上へふわっと浮かび上がらせてフェードアウトさせる軽量管理クラス。
 */
export class FloatingTextSystem {
  public readonly container = new Container();
  private readonly entries: FloatingTextEntry[] = [];

  /** 現在表示中のポップアップ数 */
  public get activeCount(): number {
    return this.entries.length;
  }

  /** 指定ワールド座標にポップアップテキストを生成する */
  public spawn(options: FloatingTextOptions): void {
    const label = new Text({
      text: options.text,
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: options.fontSize ?? 26,
        fontWeight: 'bold',
        fill: options.fill ?? 0xfacc15,
        stroke: {
          color: options.strokeColor ?? 0x1e3a8a,
          width: 5,
          join: 'round',
        },
        dropShadow: {
          color: 0x0f172a,
          alpha: 0.45,
          blur: 2,
          distance: 2,
          angle: Math.PI * 0.5,
        },
      }),
    });
    label.anchor.set(0.5);
    label.position.set(options.x, options.y);
    label.scale.set(0.5);

    this.container.addChild(label);
    this.entries.push({
      label,
      startY: options.y,
      riseSpeed: options.riseSpeed ?? 58,
      lifetime: Math.max(0.1, options.lifetime ?? 1.05),
      age: 0,
    });
  }

  /** 毎フレームのアニメーション更新（ポップ拡大 → 緩やかに上昇 → フェードアウト） */
  public update(dt: number): void {
    if (this.entries.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i]!;
      entry.age += dt;

      if (entry.age >= entry.lifetime) {
        this.container.removeChild(entry.label);
        entry.label.destroy();
        continue;
      }

      const p = entry.age / entry.lifetime;
      // 減速しながら浮かび上がるイージング
      const easeOut = 1 - Math.pow(1 - p, 2);
      entry.label.position.y = entry.startY - entry.riseSpeed * entry.lifetime * easeOut * 0.8;

      // 出現直後にぽよんっと拡大して標準サイズに収まる
      let scale = 1;
      if (p < 0.16) {
        scale = 0.55 + (p / 0.16) * 0.7;
      } else if (p < 0.3) {
        scale = 1.25 - ((p - 0.16) / 0.14) * 0.25;
      }
      entry.label.scale.set(scale, scale);

      // 後半（62%以降）で滑らかにフェードアウト
      entry.label.alpha = p < 0.62 ? 1 : Math.max(0, 1 - (p - 0.62) / 0.38);

      this.entries[writeIdx++] = entry;
    }

    this.entries.length = writeIdx;
  }

  /** 表示中のポップアップをすべて破棄する */
  public clear(): void {
    for (const entry of this.entries) {
      this.container.removeChild(entry.label);
      entry.label.destroy();
    }
    this.entries.length = 0;
  }
}
