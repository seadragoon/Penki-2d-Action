import { Container, Graphics } from 'pixi.js';
import { SCREEN_HEIGHT, SCREEN_WIDTH } from '../config/constants';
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
  farMountain: number;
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

interface ParallaxLayerEntry {
  readonly container: Container;
  /** 1.0 で地形等速、0.0 で画面完全固定 */
  readonly factorX: number;
  readonly factorY: number;
}

const THEME_PALETTES: Record<StageThemeId, ThemePalette> = {
  'pastel-sky': {
    skyTop: 0x7dd3fc,
    skyHorizon: 0xe0f2fe,
    cloudColor: 0xffffff,
    cloudAlpha: 0.86,
    farMountain: 0xc4b5fd,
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
    farMountain: 0x4338ca,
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
 * 4層多重スクロール（パララックス）背景・地形ブロック・星付きゴールフラッグを生成するクラス。
 */
export class StageView {
  public readonly container = new Container();

  private readonly parallaxLayers: ParallaxLayerEntry[] = [];

  constructor(stage: StageData) {
    const palette = THEME_PALETTES[stage.theme ?? 'pastel-sky'];
    const tileSize = stage.tileSize ?? 40;

    this.buildParallaxBackground(stage, palette);
    this.buildPlatforms(stage.platforms, palette, tileSize);
    this.buildGoal(stage, palette);
  }

  /**
   * カメラの論理スクロール座標 (cameraX, cameraY) に応じて各背景レイヤーを視差オフセットさせる。
   * worldContainer 側で `-cameraX` される分を `(1 - factor)` だけ打ち消すことで、
   * 画面空間でのスクロール速度を `factor` 倍（遠景ほどゆっくり）にする。
   */
  public updateParallax(cameraX: number, cameraY: number): void {
    for (const layer of this.parallaxLayers) {
      layer.container.position.set(
        cameraX * (1 - layer.factorX),
        cameraY * (1 - layer.factorY),
      );
    }
  }

  /** パララックス層数（テスト・検証用） */
  public get parallaxLayerCount(): number {
    return this.parallaxLayers.length;
  }

  /**
   * 4層の多重スクロール背景を構築する:
   * - Layer 0 (factor 0.06): 空グラデーション・三日月・遠方のきらきら星
   * - Layer 1 (factor 0.22): 遠くの大きな綿雲・遠景シルエット山並み
   * - Layer 2 (factor 0.48): 中景のパッチワーク丸丘陵（ステッチ飾り付き）
   * - Layer 3 (factor 0.72): 手前寄りを流れるふわふわ小雲＆パステル丘
   */
  private buildParallaxBackground(stage: StageData, palette: ThemePalette): void {
    const bgRoot = new Container();
    const margin = 96;
    const maxCamX = Math.max(0, stage.width - SCREEN_WIDTH);
    const maxCamY = Math.max(0, stage.height - SCREEN_HEIGHT);

    // ===== Layer 0: 空グラデーション・月・遠景星々 (factorX = 0.06, factorY = 0.05) =====
    const skyFactorX = 0.06;
    const skyFactorY = 0.05;
    const skySpanW = SCREEN_WIDTH + maxCamX * skyFactorX + margin * 2;
    const skySpanH = SCREEN_HEIGHT + maxCamY * skyFactorY + margin * 2;

    const skyLayer = new Container();
    const skyG = new Graphics();
    const baseSky = stage.skyColor || palette.skyTop;

    skyG.rect(-margin, -margin, skySpanW, skySpanH).fill(baseSky);
    skyG
      .rect(-margin, skySpanH * 0.48 - margin, skySpanW, skySpanH * 0.52)
      .fill({ color: palette.skyHorizon, alpha: 0.34 });
    skyG
      .rect(-margin, skySpanH * 0.7 - margin, skySpanW, skySpanH * 0.3)
      .fill({ color: palette.skyHorizon, alpha: 0.44 });

    if (palette.showMoon) {
      skyG.circle(940, 118, 44).fill({ color: 0xfef08a, alpha: 0.92 });
      skyG.circle(956, 107, 37).fill(baseSky);
    } else {
      // 昼パステル空には淡い光の輪（太陽ハロー）
      skyG.circle(980, 112, 54).fill({ color: 0xfef9c3, alpha: 0.42 });
      skyG.circle(980, 112, 34).fill({ color: 0xfef08a, alpha: 0.65 });
    }

    for (let sx = 70; sx < skySpanW - margin; sx += 135) {
      const sy = 56 + ((sx * 41) % 210);
      const r = sx % 270 === 70 ? 7.5 : 4.5;
      this.drawDiamondStar(skyG, sx, sy, r, palette.starColor, 0.85);
    }

    skyLayer.addChild(skyG);
    bgRoot.addChild(skyLayer);
    this.parallaxLayers.push({
      container: skyLayer,
      factorX: skyFactorX,
      factorY: skyFactorY,
    });

    // ===== Layer 1: 遠景の山並みと大きな遠方綿雲 (factorX = 0.22, factorY = 0.15) =====
    const farFactorX = 0.22;
    const farFactorY = 0.15;
    const farSpanW = SCREEN_WIDTH + maxCamX * farFactorX + 320;
    const farBaseY = SCREEN_HEIGHT + maxCamY * farFactorY;

    const farLayer = new Container();
    const farG = new Graphics();

    for (let cx = 100; cx < farSpanW; cx += 360) {
      const cy = 108 + ((cx * 17) % 95);
      this.drawPuffyCloud(farG, cx, cy, palette.cloudColor, palette.cloudAlpha * 0.65, 1.2);
    }

    for (let mx = 120; mx < farSpanW; mx += 440) {
      farG
        .ellipse(mx, farBaseY - 40, 290, 250)
        .fill({ color: palette.farMountain, alpha: 0.24 });
    }

    farLayer.addChild(farG);
    bgRoot.addChild(farLayer);
    this.parallaxLayers.push({
      container: farLayer,
      factorX: farFactorX,
      factorY: farFactorY,
    });

    // ===== Layer 2: 中景パッチワーク丸丘陵 (factorX = 0.48, factorY = 0.35) =====
    const midFactorX = 0.48;
    const midFactorY = 0.35;
    const midSpanW = SCREEN_WIDTH + maxCamX * midFactorX + 340;
    const midBaseY = SCREEN_HEIGHT + maxCamY * midFactorY;

    const midLayer = new Container();
    const midG = new Graphics();

    for (let hx = 140; hx < midSpanW; hx += 420) {
      midG
        .ellipse(hx, midBaseY - 24, 250, 215)
        .fill({ color: palette.hillBack, alpha: 0.34 })
        .ellipse(hx, midBaseY - 24, 232, 198)
        .stroke({ color: 0xffffff, width: 2, alpha: 0.22 });
    }

    midLayer.addChild(midG);
    bgRoot.addChild(midLayer);
    this.parallaxLayers.push({
      container: midLayer,
      factorX: midFactorX,
      factorY: midFactorY,
    });

    // ===== Layer 3: 近景寄りの手前丘＆ふわふわ雲 (factorX = 0.72, factorY = 0.55) =====
    const nearFactorX = 0.72;
    const nearFactorY = 0.55;
    const nearSpanW = SCREEN_WIDTH + maxCamX * nearFactorX + 340;
    const nearBaseY = SCREEN_HEIGHT + maxCamY * nearFactorY;

    const nearLayer = new Container();
    const nearG = new Graphics();

    for (let cx = 220; cx < nearSpanW; cx += 430) {
      const cy = 165 + ((cx * 23) % 115);
      this.drawPuffyCloud(nearG, cx, cy, palette.cloudColor, palette.cloudAlpha * 0.9, 0.88);
    }

    for (let hx = 320; hx < nearSpanW; hx += 420) {
      nearG
        .ellipse(hx, nearBaseY - 6, 230, 170)
        .fill({ color: palette.hillFront, alpha: 0.38 });
    }

    nearLayer.addChild(nearG);
    bgRoot.addChild(nearLayer);
    this.parallaxLayers.push({
      container: nearLayer,
      factorX: nearFactorX,
      factorY: nearFactorY,
    });

    this.container.addChild(bgRoot);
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
        const deckHeight = Math.min(11, p.height);
        g.roundRect(p.x + 3, p.y + 5, Math.max(0, p.width - 6), deckHeight, 4).fill(
          palette.bridgeShadow,
        );
        g.roundRect(p.x, p.y, p.width, deckHeight, 5).fill(palette.bridgeBase);
        g.roundRect(p.x + 3, p.y + 1.5, Math.max(0, p.width - 6), 3.5, 2).fill(
          palette.bridgeCream,
        );

        for (let px = p.x + 20; px < p.x + p.width - 12; px += 28) {
          g.circle(px, p.y + deckHeight * 0.62, 2.2).fill(palette.bridgeShadow);
        }
      } else if (kind === 'ground') {
        g.roundRect(p.x, p.y, p.width, p.height, 8).fill(palette.groundBase);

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

        const capHeight = Math.min(16, p.height);
        g.roundRect(p.x, p.y, p.width, capHeight, 6).fill(palette.groundFrosting);
        for (let sx = p.x + 14; sx < p.x + p.width - 8; sx += 24) {
          g.circle(sx, p.y + capHeight - 1, 7).fill(palette.groundFrosting);
        }
        g.roundRect(p.x + 4, p.y + 2, Math.max(0, p.width - 8), 4, 2).fill(
          palette.groundHighlight,
        );
      } else if (kind === 'ice') {
        g.roundRect(p.x, p.y, p.width, p.height, 10).fill(palette.candyBase);
        const creamH = Math.min(10, p.height * 0.42);
        g.roundRect(p.x + 2, p.y + 2, Math.max(0, p.width - 4), creamH, 6).fill(
          palette.candyTop,
        );
        for (let dx = p.x + 18; dx < p.x + p.width - 12; dx += 32) {
          g.circle(dx, p.y + p.height - 8, 3).fill({ color: 0xffffff, alpha: 0.45 });
        }
      } else {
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

    goalGraphics.roundRect(x + 4, y + height - 12, width - 8, 12, 6).fill(palette.flagPrimary);
    goalGraphics
      .roundRect(x + 8, y + height - 10, Math.max(0, width - 16), 4, 2)
      .fill({ color: 0xffffff, alpha: 0.6 });

    goalGraphics.roundRect(poleX - 3.5, y + 10, 7, height - 20, 3).fill(0xffffff);

    goalGraphics
      .poly([poleX + 3, y + 14, x + width + 16, y + 29, poleX + 3, y + 44])
      .fill(palette.flagPrimary);
    goalGraphics
      .poly([poleX + 5, y + 20, x + width + 6, y + 29, poleX + 5, y + 38])
      .fill(palette.flagAccent);

    this.drawFivePointStar(goalGraphics, poleX, y + 8, 10, 4.8, palette.flagAccent);

    this.container.addChild(goalGraphics);
  }

  private drawPuffyCloud(
    g: Graphics,
    cx: number,
    cy: number,
    color: number,
    alpha: number,
    scale = 1,
  ): void {
    g.roundRect(cx - 46 * scale, cy - 4 * scale, 92 * scale, 26 * scale, 13 * scale).fill({
      color,
      alpha,
    });
    g.circle(cx - 22 * scale, cy - 4 * scale, 20 * scale).fill({ color, alpha });
    g.circle(cx + 4 * scale, cy - 12 * scale, 26 * scale).fill({ color, alpha });
    g.circle(cx + 28 * scale, cy - 2 * scale, 18 * scale).fill({ color, alpha });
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
