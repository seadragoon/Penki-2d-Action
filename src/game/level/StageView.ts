import { Container, Graphics } from 'pixi.js';
import {
  isOneWayPlatform,
  type PlatformData,
  type StageData,
  type StageThemeId,
} from './StageTypes';

interface ThemePalette {
  skyTop: number;
  skyHorizon: number;
  cloudColor: number;
  cloudAlpha: number;
  hillBack: number;
  hillFront: number;
  starColor: number;
  showMoon: boolean;
  groundBase: number;
  groundQuiltLine: number;
  groundFrosting: number;
  groundHighlight: number;
  candyBase: number;
  candyTop: number;
  toyBlockBase: number;
  toyBlockBorder: number;
  toyBlockHighlight: number;
  bridgeBase: number;
  bridgeShadow: number;
  bridgeCream: number;
  flagPrimary: number;
  flagAccent: number;
}

const THEME_PALETTES: Record<StageThemeId, ThemePalette> = {
  'pastel-sky': {
    skyTop: 0x7dd3fc,
    skyHorizon: 0xe0f2fe,
    cloudColor: 0xffffff,
    cloudAlpha: 0.86,
    hillBack: 0xf9a8d4,
    hillFront: 0x86efac,
    starColor: 0xfef08a,
    showMoon: false,
    groundBase: 0xb97a56,
    groundQuiltLine: 0x9c5f3e,
    groundFrosting: 0x5eead4,
    groundHighlight: 0xccfbf1,
    candyBase: 0xf472b6,
    candyTop: 0xfce7f3,
    toyBlockBase: 0x818cf8,
    toyBlockBorder: 0x6366f1,
    toyBlockHighlight: 0xc7d2fe,
    bridgeBase: 0xf59e0b,
    bridgeShadow: 0xb45309,
    bridgeCream: 0xfef3c7,
    flagPrimary: 0xfb7185,
    flagAccent: 0xfacc15,
  },
  'dream-twilight': {
    skyTop: 0x5b5bd6,
    skyHorizon: 0xa78bfa,
    cloudColor: 0xf5d0fe,
    cloudAlpha: 0.42,
    hillBack: 0x818cf8,
    hillFront: 0xc084fc,
    starColor: 0xfef08a,
    showMoon: true,
    groundBase: 0x6d4c7d,
    groundQuiltLine: 0x583b66,
    groundFrosting: 0xf9a8d4,
    groundHighlight: 0xfce7f3,
    candyBase: 0x38bdf8,
    candyTop: 0xe0f2fe,
    toyBlockBase: 0x7c83ff,
    toyBlockBorder: 0x4f46e5,
    toyBlockHighlight: 0xe0e7ff,
    bridgeBase: 0xf59e0b,
    bridgeShadow: 0x92400e,
    bridgeCream: 0xfef3c7,
    flagPrimary: 0xf472b6,
    flagAccent: 0xfde047,
  },
};

/**
 * StageData から「ぬいぐるみの世界」に合ったポップ＆ファンタジックな
 * 背景ジオラマ・地形ブロック・星付きゴールフラッグを生成するクラス。
 */
export class StageView {
  public readonly container = new Container();

  constructor(stage: StageData) {
    const palette = THEME_PALETTES[stage.theme ?? 'pastel-sky'];
    const tileSize = stage.tileSize ?? 40;

    this.buildBackground(stage, palette);
    this.buildPlatforms(stage.platforms, palette, tileSize);
    this.buildGoal(stage, palette);
  }

  /** パステル空・きらめく星・ぷっくり雲・パッチワーク風の丸い丘を描画 */
  private buildBackground(stage: StageData, palette: ThemePalette): void {
    const bg = new Graphics();

    // ベース空と下部の柔らかいパステルグラデーション帯
    bg.rect(0, 0, stage.width, stage.height).fill(stage.skyColor || palette.skyTop);
    bg.rect(0, stage.height * 0.52, stage.width, stage.height * 0.48).fill({
      color: palette.skyHorizon,
      alpha: 0.34,
    });
    bg.rect(0, stage.height * 0.72, stage.width, stage.height * 0.28).fill({
      color: palette.skyHorizon,
      alpha: 0.42,
    });

    // トワイライトテーマでは優しい三日月を浮かべる
    if (palette.showMoon) {
      for (let mx = 360; mx < stage.width; mx += 1280) {
        bg.circle(mx, 128, 40).fill({ color: 0xfef08a, alpha: 0.9 });
        bg.circle(mx + 14, 118, 34).fill(stage.skyColor || palette.skyTop);
      }
    }

    // 空に散りばめたきらきらダイヤ星
    for (let sx = 110; sx < stage.width; sx += 190) {
      const sy = 74 + ((sx * 37) % 190);
      const r = sx % 380 === 110 ? 7 : 4.5;
      this.drawDiamondStar(bg, sx, sy, r, palette.starColor, 0.82);
    }

    // ぷっくりした綿雲
    for (let cx = 140; cx < stage.width; cx += 340) {
      const cy = 115 + ((cx * 19) % 120);
      this.drawPuffyCloud(bg, cx, cy, palette.cloudColor, palette.cloudAlpha);
    }

    // 遠景＆中景の丸いパッチワーク丘陵（ぬいぐるみジオラマ風）
    for (let hx = 180; hx < stage.width + 200; hx += 420) {
      bg.ellipse(hx, stage.height - 30, 250, 220).fill({
        color: palette.hillBack,
        alpha: 0.32,
      });
      bg.ellipse(hx + 210, stage.height - 10, 230, 175).fill({
        color: palette.hillFront,
        alpha: 0.36,
      });
    }

    this.container.addChild(bg);
  }

  /** 地形ブロック（キルト風大地・マカロン浮き床・積み木ブロック・ビスケット桟橋）を描画 */
  private buildPlatforms(
    platforms: readonly PlatformData[],
    palette: ThemePalette,
    tileSize: number,
  ): void {
    const g = new Graphics();

    for (const p of platforms) {
      const kind = p.kind ?? (p.oneWay ? 'bridge' : 'ground');

      if (kind === 'bridge' || isOneWayPlatform(p)) {
        // すり抜け床：ビスケット＆クリーム風の薄型ブリッジ
        const deckHeight = Math.min(11, p.height);
        g.roundRect(p.x + 3, p.y + 5, Math.max(0, p.width - 6), deckHeight, 4).fill(
          palette.bridgeShadow,
        );
        g.roundRect(p.x, p.y, p.width, deckHeight, 5).fill(palette.bridgeBase);
        g.roundRect(p.x + 3, p.y + 1.5, Math.max(0, p.width - 6), 3.5, 2).fill(
          palette.bridgeCream,
        );

        // かわいいステッチ／ボタン風の区切り目印
        for (let px = p.x + 20; px < p.x + p.width - 12; px += 28) {
          g.circle(px, p.y + deckHeight * 0.62, 2.2).fill(palette.bridgeShadow);
        }
      } else if (kind === 'ground') {
        // 大地：ぬいぐるみキルト風の土台 ＋ もこもこフロスティング芝トップ
        g.roundRect(p.x, p.y, p.width, p.height, 8).fill(palette.groundBase);

        // 土台のステッチ格子模様（ポップな布地感）
        for (let gx = p.x + tileSize; gx < p.x + p.width; gx += tileSize) {
          g.rect(gx - 1, p.y + 16, 2, Math.max(0, p.height - 16)).fill({
            color: palette.groundQuiltLine,
            alpha: 0.28,
          });
        }
        for (let gy = p.y + tileSize; gy < p.y + p.height; gy += tileSize) {
          g.rect(p.x, gy - 1, p.width, 2).fill({
            color: palette.groundQuiltLine,
            alpha: 0.24,
          });
        }

        // 上部のパステルフロスティング層ともこもこスカラップ装飾
        const capHeight = Math.min(16, p.height);
        g.roundRect(p.x, p.y, p.width, capHeight, 6).fill(palette.groundFrosting);
        for (let sx = p.x + 14; sx < p.x + p.width - 8; sx += 24) {
          g.circle(sx, p.y + capHeight - 1, 7).fill(palette.groundFrosting);
        }
        g.roundRect(p.x + 4, p.y + 2, Math.max(0, p.width - 8), 4, 2).fill(
          palette.groundHighlight,
        );
      } else if (kind === 'ice') {
        // マカロン／キャンディ風のポップな浮きブロック
        g.roundRect(p.x, p.y, p.width, p.height, 10).fill(palette.candyBase);
        const creamH = Math.min(10, p.height * 0.42);
        g.roundRect(p.x + 2, p.y + 2, Math.max(0, p.width - 4), creamH, 6).fill(
          palette.candyTop,
        );
        // キャンディの水玉ドット装飾
        for (let dx = p.x + 18; dx < p.x + p.width - 12; dx += 32) {
          g.circle(dx, p.y + p.height - 8, 3).fill({ color: 0xffffff, alpha: 0.45 });
        }
      } else {
        // パステル積み木ブロック（タイル単位で立体ベベルを描画）
        g.rect(p.x, p.y, p.width, p.height).fill(palette.toyBlockBorder);
        const cols = Math.max(1, Math.round(p.width / tileSize));
        const rows = Math.max(1, Math.round(p.height / tileSize));
        const cellW = p.width / cols;
        const cellH = p.height / rows;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const bx = p.x + c * cellW;
            const by = p.y + r * cellH;
            g.roundRect(bx + 2, by + 2, Math.max(0, cellW - 4), Math.max(0, cellH - 4), 5).fill(
              palette.toyBlockBase,
            );
            g.roundRect(bx + 5, by + 4, Math.max(0, cellW - 10), 4, 2).fill({
              color: palette.toyBlockHighlight,
              alpha: 0.65,
            });
          }
        }
      }
    }

    this.container.addChild(g);
  }

  /** おもちゃの星飾り付きゴールフラッグを描画 */
  private buildGoal(stage: StageData, palette: ThemePalette): void {
    const { x, y, width, height } = stage.goal;
    const goalGraphics = new Graphics();
    const poleX = x + width * 0.5;

    // クッション風台座
    goalGraphics.roundRect(x + 4, y + height - 12, width - 8, 12, 6).fill(palette.flagPrimary);
    goalGraphics
      .roundRect(x + 8, y + height - 10, Math.max(0, width - 16), 4, 2)
      .fill({ color: 0xffffff, alpha: 0.6 });

    // 白いポール
    goalGraphics.roundRect(poleX - 3.5, y + 10, 7, height - 20, 3).fill(0xffffff);

    // ポップな2重ペナント旗
    goalGraphics
      .poly([poleX + 3, y + 14, x + width + 16, y + 29, poleX + 3, y + 44])
      .fill(palette.flagPrimary);
    goalGraphics
      .poly([poleX + 5, y + 20, x + width + 6, y + 29, poleX + 5, y + 38])
      .fill(palette.flagAccent);

    // ポール先端のお星さま飾り
    this.drawFivePointStar(goalGraphics, poleX, y + 8, 10, 4.8, palette.flagAccent);

    this.container.addChild(goalGraphics);
  }

  private drawPuffyCloud(
    g: Graphics,
    cx: number,
    cy: number,
    color: number,
    alpha: number,
  ): void {
    g.roundRect(cx - 46, cy - 4, 92, 26, 13).fill({ color, alpha });
    g.circle(cx - 22, cy - 4, 20).fill({ color, alpha });
    g.circle(cx + 4, cy - 12, 26).fill({ color, alpha });
    g.circle(cx + 28, cy - 2, 18).fill({ color, alpha });
  }

  private drawDiamondStar(
    g: Graphics,
    cx: number,
    cy: number,
    r: number,
    color: number,
    alpha: number,
  ): void {
    const inner = r * 0.32;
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

  private drawFivePointStar(
    g: Graphics,
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    color: number,
  ): void {
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? outerR : innerR;
      const angle = -Math.PI * 0.5 + (i * Math.PI) / 5;
      pts.push(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    }
    g.poly(pts).fill(color);
  }
}
