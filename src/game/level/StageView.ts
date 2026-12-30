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
  /** 背景モチーフ種別（既定 'hills'、森テーマでは木立や古代遺跡柱を追加描画） */
  bgStyle?: 'hills' | 'forest-trees' | 'forest-deep' | 'forest-ruins';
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
  // マップ2（2-1 / 2-4）: 朝の明るい木漏れ日＆青空が覗く森の中
  'forest-morning': {
    skyTop: 0x60a5fa,
    skyHorizon: 0xbfdbfe,
    cloudColor: 0xffffff,
    cloudAlpha: 0.94,
    farMountain: 0x15803d,
    hillBack: 0x22c55e,
    hillFront: 0x4ade80,
    starColor: 0xfef08a,
    showMoon: false,
    groundBase: 0x854d0e,
    groundQuiltLine: 0x713f12,
    groundFrosting: 0x4ade80,
    groundHighlight: 0xbbf7d0,
    candyBase: 0x22c55e,
    candyTop: 0xdcfce7,
    toyBlockBase: 0x92400e,
    toyBlockBorder: 0x78350f,
    toyBlockHighlight: 0xd97706,
    bridgeBase: 0xb45309,
    bridgeShadow: 0x78350f,
    bridgeCream: 0xfde68a,
    flagPrimary: 0xf97316,
    flagAccent: 0xfef08a,
    bgStyle: 'forest-trees',
  },
  // マップ2（2-2 / 2-3）: 鬱蒼とした深緑の奥森＆巨木エリア
  'forest-deep': {
    skyTop: 0x3b82f6,
    skyHorizon: 0x93c5fd,
    cloudColor: 0xffffff,
    cloudAlpha: 0.9,
    farMountain: 0x064e3b,
    hillBack: 0x14532d,
    hillFront: 0x166534,
    starColor: 0xd9f99d,
    showMoon: false,
    groundBase: 0x5c3a21,
    groundQuiltLine: 0x452915,
    groundFrosting: 0x16a34a,
    groundHighlight: 0x86efac,
    candyBase: 0x0d9488,
    candyTop: 0x99f6e4,
    toyBlockBase: 0x713f12,
    toyBlockBorder: 0x422006,
    toyBlockHighlight: 0xa16207,
    bridgeBase: 0x92400e,
    bridgeShadow: 0x451a03,
    bridgeCream: 0xfcd34d,
    flagPrimary: 0xeab308,
    flagAccent: 0xfef08a,
    bgStyle: 'forest-deep',
  },
  // マップ2（2-5）: 夜の深い森と苔・ツタに包まれた古代城
  'forest-castle': {
    skyTop: 0x0f1f2e,
    skyHorizon: 0x1d3b42,
    cloudColor: 0x94a3b8,
    cloudAlpha: 0.22,
    farMountain: 0x062c1c,
    hillBack: 0x0c3d26,
    hillFront: 0x14532d,
    starColor: 0xfef08a,
    showMoon: true,
    groundBase: 0x4b5563,
    groundQuiltLine: 0x374151,
    groundFrosting: 0x16a34a,
    groundHighlight: 0x86efac,
    candyBase: 0x0f766e,
    candyTop: 0x99f6e4,
    toyBlockBase: 0x52606d,
    toyBlockBorder: 0x2d3748,
    toyBlockHighlight: 0x94a3b8,
    bridgeBase: 0x785a3a,
    bridgeShadow: 0x44311e,
    bridgeCream: 0xd6c7b2,
    flagPrimary: 0xf43f5e,
    flagAccent: 0xfde047,
    bgStyle: 'forest-ruins',
  },
  // マップ3（3-1）: 晴れ渡る青空と明るい白銀ゲレンデ
  'snow-gelande': {
    skyTop: 0x38bdf8,
    skyHorizon: 0xe0f2fe,
    cloudColor: 0xffffff,
    cloudAlpha: 0.92,
    farMountain: 0x93c5fd,
    hillBack: 0xbae6fd,
    hillFront: 0xf0f9ff,
    starColor: 0xffffff,
    showMoon: false,
    groundBase: 0x7dd3fc,
    groundQuiltLine: 0x38bdf8,
    groundFrosting: 0xffffff,
    groundHighlight: 0xe0f2fe,
    candyBase: 0x38bdf8,
    candyTop: 0xe0f2fe,
    toyBlockBase: 0x0284c7,
    toyBlockBorder: 0x0369a1,
    toyBlockHighlight: 0xbae6fd,
    bridgeBase: 0x0ea5e9,
    bridgeShadow: 0x0369a1,
    bridgeCream: 0xf0f9ff,
    flagPrimary: 0xf43f5e,
    flagAccent: 0xfacc15,
  },
  // マップ3（3-2）: つららと氷晶が青白く輝く氷の洞窟
  'ice-cave': {
    skyTop: 0x082f49,
    skyHorizon: 0x0c4a6e,
    cloudColor: 0x38bdf8,
    cloudAlpha: 0.18,
    farMountain: 0x075985,
    hillBack: 0x0369a1,
    hillFront: 0x0284c7,
    starColor: 0x7dd3fc,
    showMoon: false,
    groundBase: 0x075985,
    groundQuiltLine: 0x0c4a6e,
    groundFrosting: 0x7dd3fc,
    groundHighlight: 0xe0f2fe,
    candyBase: 0x0ea5e9,
    candyTop: 0xbae6fd,
    toyBlockBase: 0x0369a1,
    toyBlockBorder: 0x082f49,
    toyBlockHighlight: 0x7dd3fc,
    bridgeBase: 0x0284c7,
    bridgeShadow: 0x082f49,
    bridgeCream: 0xbae6fd,
    flagPrimary: 0x38bdf8,
    flagAccent: 0xfef08a,
  },
  // マップ3（3-3 / 3-4）: そびえ立つ氷の山・高高度の雪空
  'ice-mountain': {
    skyTop: 0x0284c7,
    skyHorizon: 0xbae6fd,
    cloudColor: 0xffffff,
    cloudAlpha: 0.86,
    farMountain: 0x38bdf8,
    hillBack: 0x7dd3fc,
    hillFront: 0xe0f2fe,
    starColor: 0xffffff,
    showMoon: false,
    groundBase: 0x38bdf8,
    groundQuiltLine: 0x0284c7,
    groundFrosting: 0xf8fafc,
    groundHighlight: 0xffffff,
    candyBase: 0x0284c7,
    candyTop: 0xbae6fd,
    toyBlockBase: 0x0369a1,
    toyBlockBorder: 0x0c4a6e,
    toyBlockHighlight: 0x7dd3fc,
    bridgeBase: 0x0284c7,
    bridgeShadow: 0x0c4a6e,
    bridgeCream: 0xe0f2fe,
    flagPrimary: 0xf97316,
    flagAccent: 0xfef08a,
  },
  // マップ3（3-5）: 山頂のクリスタル氷のお城（星空＆オーロラ風）
  'ice-castle': {
    skyTop: 0x0f172a,
    skyHorizon: 0x1e3a5f,
    cloudColor: 0x38bdf8,
    cloudAlpha: 0.24,
    farMountain: 0x0c4a6e,
    hillBack: 0x075985,
    hillFront: 0x0369a1,
    starColor: 0xe0f2fe,
    showMoon: true,
    groundBase: 0x1e3a8a,
    groundQuiltLine: 0x172554,
    groundFrosting: 0xbae6fd,
    groundHighlight: 0xffffff,
    candyBase: 0x38bdf8,
    candyTop: 0xe0f2fe,
    toyBlockBase: 0x0284c7,
    toyBlockBorder: 0x0c4a6e,
    toyBlockHighlight: 0xbae6fd,
    bridgeBase: 0x0369a1,
    bridgeShadow: 0x082f49,
    bridgeCream: 0xe0f2fe,
    flagPrimary: 0xf43f5e,
    flagAccent: 0xfacc15,
  },
};

export interface ExposedHorizontalSegment {
  readonly startX: number;
  readonly endX: number;
}

/**
 * ある地面矩形の上辺 [p.x, p.x + p.width] のうち、
 * 真上に接する他の地面矩形（ground）に覆われていない露出区間のみを返す。
 * これにより、段差や地下通路で上下に接した ground 矩形の境界に芝生キャップが二重描画されるのを防ぐ。
 */
export function computeExposedGroundTopSegments(
  target: PlatformData,
  groundPlatforms: readonly PlatformData[],
): ExposedHorizontalSegment[] {
  let segments: ExposedHorizontalSegment[] = [
    { startX: target.x, endX: target.x + target.width },
  ];

  for (const other of groundPlatforms) {
    if (other === target) continue;
    // 真上にぴったり接している（または上辺をまたいで覆っている）ground のみを対象にする
    const touchesTopEdge =
      other.y < target.y && other.y + other.height >= target.y - 0.5;
    if (!touchesTopEdge) continue;

    const covStart = other.x;
    const covEnd = other.x + other.width;
    if (covEnd <= target.x || covStart >= target.x + target.width) continue;

    const next: ExposedHorizontalSegment[] = [];
    for (const seg of segments) {
      if (covEnd <= seg.startX || covStart >= seg.endX) {
        next.push(seg);
      } else {
        if (covStart > seg.startX) {
          next.push({ startX: seg.startX, endX: covStart });
        }
        if (covEnd < seg.endX) {
          next.push({ startX: covEnd, endX: seg.endX });
        }
      }
    }
    segments = next;
    if (segments.length === 0) break;
  }

  return segments;
}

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
    this.buildTreeTrunkDecorations(stage, palette, tileSize);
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
    // 通常高さの横スクロール森ステージ（2-1 / 2-2 / 2-3 等）は、
    // 鬱蒼とした樹冠・暗い森と太い幹・隙間から覗く青空と雲・足元の茂みを備えた「森の中」専用背景を使う。
    // 縦スクロール大樹タワー（2-4: height > 1000）は上空の開放感を保つため従来構成を維持する。
    const isForestInterior =
      (palette.bgStyle === 'forest-trees' || palette.bgStyle === 'forest-deep') &&
      stage.height <= 1000;
    if (isForestInterior) {
      this.buildForestInteriorBackground(stage, palette, palette.bgStyle === 'forest-deep');
      return;
    }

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

    // 森テーマ固有の中景モチーフ（並木シルエット / 巨木の縦幹＆木漏れ日 / 古代遺跡の石柱）
    if (palette.bgStyle === 'forest-trees') {
      for (let tx = 80; tx < midSpanW; tx += 220) {
        const treeH = 210 + ((tx * 13) % 90);
        midG
          .rect(tx - 16, midBaseY - treeH, 32, treeH)
          .fill({ color: 0x78350f, alpha: 0.24 });
        midG
          .circle(tx, midBaseY - treeH, 68)
          .fill({ color: 0x16a34a, alpha: 0.28 })
          .circle(tx - 42, midBaseY - treeH + 26, 46)
          .fill({ color: 0x22c55e, alpha: 0.25 })
          .circle(tx + 42, midBaseY - treeH + 26, 46)
          .fill({ color: 0x15803d, alpha: 0.25 });
      }
      // やわらかい斜めの木漏れ日シャフト
      for (let rx = 180; rx < midSpanW; rx += 460) {
        midG
          .poly([rx, -40, rx + 75, -40, rx - 90, midBaseY, rx - 165, midBaseY])
          .fill({ color: 0xfef9c3, alpha: 0.14 });
      }
    } else if (palette.bgStyle === 'forest-deep') {
      // 奥森・巨木エリア：画面上下を貫く太い巨木の幹シルエット＋淡い木漏れ日
      for (let tx = 90; tx < midSpanW; tx += 280) {
        const trunkW = 54 + ((tx * 7) % 34);
        midG
          .rect(tx - trunkW * 0.5, -40, trunkW, midBaseY + 60)
          .fill({ color: 0x052e16, alpha: 0.34 });
        midG
          .rect(tx - trunkW * 0.22, -40, trunkW * 0.18, midBaseY + 60)
          .fill({ color: 0x166534, alpha: 0.22 });
      }
      for (let rx = 210; rx < midSpanW; rx += 520) {
        midG
          .poly([rx, -40, rx + 55, -40, rx - 80, midBaseY, rx - 135, midBaseY])
          .fill({ color: 0xd9f99d, alpha: 0.09 });
      }
    } else if (palette.bgStyle === 'forest-ruins') {
      // 夜の森の古代城：深い森の木立シルエット＋苔とツタの絡む古代石柱＋森ホタルの光
      for (let tx = 50; tx < midSpanW; tx += 220) {
        const treeH = 260 + ((tx * 17) % 130);
        const trunkW = 36 + ((tx * 7) % 24);
        midG
          .rect(tx - trunkW * 0.5, midBaseY - treeH, trunkW, treeH + 40)
          .fill({ color: 0x052014, alpha: 0.52 });
        midG
          .circle(tx, midBaseY - treeH, 74)
          .fill({ color: 0x0a3822, alpha: 0.54 })
          .circle(tx - 44, midBaseY - treeH + 26, 52)
          .fill({ color: 0x0f4c2e, alpha: 0.48 })
          .circle(tx + 44, midBaseY - treeH + 26, 52)
          .fill({ color: 0x072b1a, alpha: 0.48 });
      }
      for (let px = 140; px < midSpanW; px += 380) {
        midG
          .rect(px - 22, midBaseY - 460, 44, 520)
          .fill({ color: 0x1e293b, alpha: 0.42 });
        midG
          .rect(px - 30, midBaseY - 468, 60, 18)
          .fill({ color: 0x334155, alpha: 0.46 });
        // 柱に絡むツタと葉
        midG
          .roundRect(px + 10, midBaseY - 450, 6, 130 + ((px * 11) % 85), 3)
          .fill({ color: 0x16a34a, alpha: 0.45 });
        midG
          .circle(px + 13, midBaseY - 350, 10)
          .fill({ color: 0x22c55e, alpha: 0.35 })
          .circle(px - 14, midBaseY - 405, 8)
          .fill({ color: 0x15803d, alpha: 0.38 });
      }
      // 夜の森に漂うホタル風の淡い光の粒
      for (let fx = 95; fx < midSpanW; fx += 185) {
        const fy = midBaseY - 120 - ((fx * 29) % 340);
        midG
          .circle(fx, fy, 7)
          .fill({ color: 0xd9f99d, alpha: 0.18 })
          .circle(fx, fy, 2.8)
          .fill({ color: 0xfef08a, alpha: 0.65 });
      }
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

  /**
   * 鬱蒼とした「森の中」専用の4層パララックス背景を構築する（2-1 / 2-2 / 2-3 用）。
   * - Layer 0 (factor 0.06): 木の幹の隙間から覗く澄んだ青空と白いモクモク雲
   * - Layer 1 (factor 0.22): 森の奥の暗い影・遠景の太い幹シルエット・青空下端の草シルエット
   * - Layer 2 (factor 0.48): 中景の太い木の幹・中層の濃い緑の樹冠・淡い木漏れ日
   * - Layer 3 (factor 0.72): 上部手前の鮮やかな緑の樹冠（木漏れ日ドット付き）＆ 足元背後のびっしり茂み帯
   */
  private buildForestInteriorBackground(
    stage: StageData,
    palette: ThemePalette,
    isDeep: boolean,
  ): void {
    const bgRoot = new Container();
    const margin = 96;
    const maxCamX = Math.max(0, stage.width - SCREEN_WIDTH);
    const maxCamY = Math.max(0, stage.height - SCREEN_HEIGHT);

    // ===== Layer 0: 幹の隙間から覗く青空と白い雲 (factorX = 0.06, factorY = 0.05) =====
    const skyFactorX = 0.06;
    const skyFactorY = 0.05;
    const skySpanW = SCREEN_WIDTH + maxCamX * skyFactorX + margin * 2;
    const skySpanH = SCREEN_HEIGHT + maxCamY * skyFactorY + margin * 2;

    const skyLayer = new Container();
    const skyG = new Graphics();
    const baseSky = stage.skyColor || palette.skyTop;

    skyG.rect(-margin, -margin, skySpanW, skySpanH).fill(baseSky);
    skyG
      .rect(-margin, skySpanH * 0.42 - margin, skySpanW, skySpanH * 0.58)
      .fill({ color: palette.skyHorizon, alpha: 0.35 });

    // 木の幹の間（中段 y=290〜430 あたり）からくっきり覗く白いモクモク雲の山並み
    for (let cx = -40; cx < skySpanW + 120; cx += 190) {
      const cy = 355 + ((cx * 19) % 48);
      const rMain = 66 + ((cx * 7) % 24);
      // 雲の立体感用の淡い水色影
      skyG
        .circle(cx, cy + 12, rMain)
        .fill({ color: 0xdbeafe, alpha: 0.92 })
        .circle(cx - rMain * 0.72, cy + 20, rMain * 0.72)
        .fill({ color: 0xdbeafe, alpha: 0.9 })
        .circle(cx + rMain * 0.72, cy + 18, rMain * 0.76)
        .fill({ color: 0xdbeafe, alpha: 0.9 });
      // 白い雲本体
      skyG
        .circle(cx, cy, rMain * 0.94)
        .fill({ color: palette.cloudColor, alpha: palette.cloudAlpha })
        .circle(cx - rMain * 0.68, cy + 10, rMain * 0.68)
        .fill({ color: palette.cloudColor, alpha: palette.cloudAlpha })
        .circle(cx + rMain * 0.68, cy + 8, rMain * 0.72)
        .fill({ color: palette.cloudColor, alpha: palette.cloudAlpha });
    }

    skyLayer.addChild(skyG);
    bgRoot.addChild(skyLayer);
    this.parallaxLayers.push({
      container: skyLayer,
      factorX: skyFactorX,
      factorY: skyFactorY,
    });

    // ===== Layer 1: 森の奥の暗い影・遠景の太い幹・下草の縁 (factorX = 0.22, factorY = 0.15) =====
    const farFactorX = 0.22;
    const farFactorY = 0.15;
    const farSpanW = SCREEN_WIDTH + maxCamX * farFactorX + 360;
    const farBaseY = SCREEN_HEIGHT + maxCamY * farFactorY;

    const farLayer = new Container();
    const farG = new Graphics();
    const shadowColor = isDeep ? 0x02140a : 0x062313;

    // 画面上部を覆う暗い森の天井影（この下から幹の隙間越しに青空と雲が覗く）
    const farCanopyBottomY = isDeep ? 295 : 265;
    farG.rect(-margin, -margin, farSpanW + margin * 2, farCanopyBottomY + margin).fill(shadowColor);
    for (let cx = -40; cx < farSpanW + 120; cx += 115) {
      const r = 68 + ((cx * 11) % 28);
      const yOffset = ((cx * 17) % 34) - 10;
      farG.circle(cx, farCanopyBottomY + yOffset, r).fill(shadowColor);
    }

    // 遠景の太い木の幹シルエット（幹と幹の間に青空・雲の窓ができる）
    const farTrunkStep = isDeep ? 235 : 275;
    for (let tx = 40; tx < farSpanW + 100; tx += farTrunkStep) {
      const trunkW = (isDeep ? 78 : 64) + ((tx * 13) % 36);
      // 幹本体
      farG
        .rect(tx - trunkW * 0.5, farCanopyBottomY - 30, trunkW, farBaseY - farCanopyBottomY + 120)
        .fill(shadowColor);
      // 上部の枝分かれシルエット（樹冠へ滑らかにつなぐ）
      farG
        .poly([
          tx - trunkW * 0.9,
          farCanopyBottomY - 10,
          tx + trunkW * 0.9,
          farCanopyBottomY - 10,
          tx + trunkW * 0.5,
          farCanopyBottomY + 55,
          tx - trunkW * 0.5,
          farCanopyBottomY + 55,
        ])
        .fill(shadowColor);
    }

    // 青空の下端を縁取る暗い森の下草シルエット
    const farGrassTopY = farBaseY - 205;
    farG
      .rect(-margin, farGrassTopY, farSpanW + margin * 2, 280)
      .fill(shadowColor);
    for (let gx = -20; gx < farSpanW + 60; gx += 26) {
      const spikeH = 14 + ((gx * 7) % 14);
      farG
        .poly([gx, farGrassTopY + 4, gx + 12, farGrassTopY - spikeH, gx + 24, farGrassTopY + 4])
        .fill(shadowColor);
    }

    farLayer.addChild(farG);
    bgRoot.addChild(farLayer);
    this.parallaxLayers.push({
      container: farLayer,
      factorX: farFactorX,
      factorY: farFactorY,
    });

    // ===== Layer 2: 中景の太い幹・中層の濃い緑の樹冠・木漏れ日 (factorX = 0.48, factorY = 0.35) =====
    const midFactorX = 0.48;
    const midFactorY = 0.35;
    const midSpanW = SCREEN_WIDTH + maxCamX * midFactorX + 380;
    const midBaseY = SCREEN_HEIGHT + maxCamY * midFactorY;

    const midLayer = new Container();
    const midG = new Graphics();

    const midTrunkColor = isDeep ? 0x051c10 : 0x092b18;
    const midTrunkHighlight = isDeep ? 0x114228 : 0x165934;
    const midCanopyDark = isDeep ? 0x0c3b20 : 0x114b29;
    const midCanopyMain = isDeep ? 0x14532d : 0x166534;
    const midCanopyEdge = isDeep ? 0x1e7a43 : 0x228b4c;

    // 中景の太い木の幹（遠景とずらして奥行きを強調）
    const midTrunkStep = isDeep ? 345 : 395;
    for (let tx = 145; tx < midSpanW + 120; tx += midTrunkStep) {
      const trunkW = (isDeep ? 76 : 62) + ((tx * 9) % 34);
      midG.rect(tx - trunkW * 0.5, 90, trunkW, midBaseY).fill(midTrunkColor);
      // 控えめな縦の樹皮ハイライト筋
      midG
        .rect(tx - trunkW * 0.24, 110, Math.max(8, trunkW * 0.14), midBaseY)
        .fill({ color: midTrunkHighlight, alpha: 0.42 });
    }

    // 斜めの淡い木漏れ日シャフト
    for (let rx = 200; rx < midSpanW; rx += 460) {
      midG
        .poly([rx, 80, rx + 58, 80, rx - 95, midBaseY, rx - 153, midBaseY])
        .fill({ color: isDeep ? 0xd9f99d : 0xfef9c3, alpha: isDeep ? 0.06 : 0.1 });
    }

    // 上部を覆う中層の濃い緑のもこもこ樹冠
    const midCanopyY = isDeep ? 215 : 192;
    midG.rect(-margin, -margin, midSpanW + margin * 2, midCanopyY + margin).fill(midCanopyDark);
    for (let cx = -30; cx < midSpanW + 140; cx += 118) {
      const r = 74 + ((cx * 13) % 32);
      const yVar = ((cx * 11) % 38) - 16;
      // 下縁の明るいエッジ（もこもこ輪郭をくっきり見せる）
      midG.circle(cx, midCanopyY + yVar + 6, r).fill(midCanopyEdge);
      midG.circle(cx, midCanopyY + yVar, r * 0.96).fill(midCanopyMain);
    }

    midLayer.addChild(midG);
    bgRoot.addChild(midLayer);
    this.parallaxLayers.push({
      container: midLayer,
      factorX: midFactorX,
      factorY: midFactorY,
    });

    // ===== Layer 3: 上部手前の鮮やかな樹冠＋木漏れ日ドット ＆ 足元のびっしり茂み帯 (factorX = 0.72, factorY = 0.55) =====
    const nearFactorX = 0.72;
    const nearFactorY = 0.55;
    const nearSpanW = SCREEN_WIDTH + maxCamX * nearFactorX + 400;
    const nearBaseY = SCREEN_HEIGHT + maxCamY * nearFactorY;

    const nearLayer = new Container();
    const nearG = new Graphics();

    const topLeafBase = isDeep ? 0x15803d : 0x16a34a;
    const topLeafLight = isDeep ? 0x22c55e : 0x4ade80;
    const topLeafSparkle = isDeep ? 0x86efac : 0xbbf7d0;

    // 1. 画面最上部の手前樹冠（鮮やかな緑のもこもこ塊）
    const nearCanopyY = isDeep ? 132 : 114;
    nearG.rect(-margin, -margin, nearSpanW + margin * 2, nearCanopyY + margin).fill(topLeafBase);
    for (let cx = -20; cx < nearSpanW + 140; cx += 108) {
      const r = 64 + ((cx * 17) % 28);
      const yVar = ((cx * 23) % 34) - 14;
      // 葉の下縁ハイライト
      nearG.circle(cx, nearCanopyY + yVar + 5, r).fill(topLeafLight);
      nearG.circle(cx, nearCanopyY + yVar - 1, r * 0.94).fill(topLeafBase);
    }

    // 樹冠内の木漏れ日ドット（画像上部にある明るい光の粒パターン）
    for (let dx = 45; dx < nearSpanW; dx += 145) {
      const baseY = 26 + ((dx * 19) % 72);
      nearG
        .circle(dx, baseY, 8)
        .fill({ color: topLeafLight, alpha: 0.75 })
        .circle(dx, baseY, 3.8)
        .fill({ color: topLeafSparkle, alpha: 0.9 })
        .circle(dx + 18, baseY + 14, 5.5)
        .fill({ color: topLeafLight, alpha: 0.7 })
        .circle(dx + 18, baseY + 14, 2.5)
        .fill({ color: topLeafSparkle, alpha: 0.85 })
        .circle(dx - 14, baseY + 20, 4.5)
        .fill({ color: topLeafLight, alpha: 0.65 });
    }

    // 2. 地面背後にびっしり連なる茂み・下草帯（画像の足元の濃い緑の茂み）
    const bushTopY = nearBaseY - 168;
    const bushDark = isDeep ? 0x052e16 : 0x0a3d1f;
    const bushMid = isDeep ? 0x14532d : 0x15803d;
    const bushBright = isDeep ? 0x16a34a : 0x22c55e;
    const bushHighlight = isDeep ? 0x4ade80 : 0x86efac;

    nearG.rect(-margin, bushTopY + 18, nearSpanW + margin * 2, 260).fill(bushDark);

    // もこもこ茂みの上縁シルエット
    for (let bx = -20; bx < nearSpanW + 80; bx += 46) {
      const r = 28 + ((bx * 11) % 14);
      const yVar = ((bx * 7) % 12) - 4;
      nearG.circle(bx, bushTopY + 14 + yVar, r).fill(bushDark);
      nearG.circle(bx, bushTopY + 22 + yVar, r * 0.84).fill(bushMid);
    }

    // 茂み全体にびっしり敷き詰めた葉っぱクラスター（奥行きと密度を演出）
    for (let row = 0; row < 4; row++) {
      const rowY = bushTopY + 26 + row * 34;
      const offsetX = (row % 2) * 26;
      for (let bx = -20 + offsetX; bx < nearSpanW + 60; bx += 52) {
        const jx = ((bx * 13 + row * 17) % 12) - 6;
        const jy = ((bx * 7 + row * 23) % 10) - 5;
        nearG
          .circle(bx + jx, rowY + jy, 15)
          .fill({ color: bushMid, alpha: 0.92 })
          .circle(bx + jx - 5, rowY + jy - 4, 8.5)
          .fill({ color: bushBright, alpha: 0.78 })
          .circle(bx + jx + 6, rowY + jy - 2, 6)
          .fill({ color: bushBright, alpha: 0.65 })
          .circle(bx + jx - 6, rowY + jy - 6, 3.2)
          .fill({ color: bushHighlight, alpha: 0.62 });
      }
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

  /**
   * 通り抜け可能な大木の幹装飾（タイル記号 '|' の横連続グループ、基本4マス幅）を描画する。
   * 連続する列を1本の太い大木としてまとめ、画面上端から地面の奥（ステージ下端）まで貫く幹を描く。
   * 当たり判定を持たないため、プレイヤーは幹の前を歩いて通過でき、枝足場やアイテムとも重ねられる。
   */
  private buildTreeTrunkDecorations(
    stage: StageData,
    palette: ThemePalette,
    tileSize: number,
  ): void {
    const trunkMarkers = stage.markers?.filter((m) => m.symbol === '|') ?? [];
    if (trunkMarkers.length === 0) return;

    // 出現した列番号を重複排除して昇順ソートし、横連続区間を1本の大木としてまとめる
    const cols = Array.from(new Set(trunkMarkers.map((m) => m.col))).sort((a, b) => a - b);
    const segments: Array<{ startCol: number; endCol: number }> = [];
    let segStart = cols[0]!;
    let segPrev = segStart;
    for (let i = 1; i < cols.length; i++) {
      const c = cols[i]!;
      if (c === segPrev + 1) {
        segPrev = c;
      } else {
        segments.push({ startCol: segStart, endCol: segPrev });
        segStart = c;
        segPrev = c;
      }
    }
    segments.push({ startCol: segStart, endCol: segPrev });

    const isDeep = palette.bgStyle === 'forest-deep';
    const isNightRuins = palette.bgStyle === 'forest-ruins';
    const barkBase = isNightRuins ? 0x3f2a1d : isDeep ? 0x54341e : 0x734420;
    const barkLight = isNightRuins ? 0x593d2b : isDeep ? 0x7c4e2d : 0x9e6334;
    const barkHighlight = isNightRuins ? 0x73523d : isDeep ? 0xa36e43 : 0xc4864f;
    const barkShadow = isNightRuins ? 0x261810 : isDeep ? 0x321d10 : 0x472812;
    const barkDeepShadow = isNightRuins ? 0x170e09 : isDeep ? 0x201209 : 0x2f1a0b;
    const barkGroove = isNightRuins ? 0x1f130c : isDeep ? 0x2a180d : 0x3f2310;

    const g = new Graphics();
    const topY = -48;
    const bottomY = stage.height + 24;
    const trunkH = bottomY - topY;

    for (const seg of segments) {
      const x = seg.startCol * tileSize;
      const w = (seg.endCol - seg.startCol + 1) * tileSize;

      // 1. 幹本体（画面上端から地面の奥まで伸びる太い幹）
      g.rect(x, topY, w, trunkH).fill({ color: barkBase, alpha: 0.88 });

      // 2. 左側の光が当たる帯とハイライト筋
      const lightW = Math.max(10, w * 0.24);
      g.rect(x + 4, topY, lightW, trunkH).fill({ color: barkLight, alpha: 0.52 });
      g.rect(x + 10, topY, Math.max(5, w * 0.07), trunkH).fill({
        color: barkHighlight,
        alpha: 0.34,
      });

      // 3. 右側の立体的な陰影帯
      const shadowW = Math.max(14, w * 0.28);
      g.rect(x + w - shadowW, topY, shadowW, trunkH).fill({ color: barkShadow, alpha: 0.58 });
      g.rect(x + w - shadowW * 0.42, topY, shadowW * 0.42, trunkH).fill({
        color: barkDeepShadow,
        alpha: 0.5,
      });

      // 4. 樹皮の縦筋・木目ディテール（決定論的な配置で自然な表情を出す）
      const seed = seg.startCol * 31 + 17;
      const grooveRatios = [0.18, 0.37, 0.55, 0.72, 0.86];
      for (let i = 0; i < grooveRatios.length; i++) {
        const gx = x + w * grooveRatios[i]!;
        const grooveW = i % 2 === 0 ? 4 : 2.5;
        let gy = topY + ((seed * (i + 3)) % 95);
        while (gy < bottomY - 40) {
          const segH = 68 + ((seed + Math.floor(gy) + i * 29) % 88);
          g.roundRect(gx, gy, grooveW, segH, 2).fill({
            color: barkGroove,
            alpha: i >= 3 ? 0.48 : 0.36,
          });
          // 溝の左隣にわずかなハイライトエッジ
          g.roundRect(gx - 2, gy + 4, 2, Math.max(12, segH - 8), 1).fill({
            color: barkHighlight,
            alpha: 0.16,
          });
          gy += segH + 28 + ((seed + i * 19) % 44);
        }
      }

      // 5. 幹の節（うろ風の楕円アクセントを1〜2箇所）
      if (w >= tileSize * 3) {
        const knotX = x + w * (0.38 + ((seed % 3) * 0.1));
        const knotY = 260 + ((seed * 13) % 180);
        g.ellipse(knotX, knotY, 10, 16).fill({ color: barkDeepShadow, alpha: 0.42 });
        g.ellipse(knotX, knotY, 6, 11).fill({ color: barkShadow, alpha: 0.5 });
      }

      // 6. 上部の樹冠の落ち影（画面上端の葉の塊と自然になじませる）
      g.rect(x, topY, w, 175).fill({ color: 0x052e16, alpha: isDeep ? 0.34 : 0.24 });
      g.rect(x, topY, w, 115).fill({ color: 0x02140a, alpha: isDeep ? 0.28 : 0.18 });

      // 7. 左右のくっきりした輪郭線
      g.rect(x, topY, 3, trunkH).fill({ color: barkDeepShadow, alpha: 0.72 });
      g.rect(x + w - 3, topY, 3, trunkH).fill({ color: barkDeepShadow, alpha: 0.78 });
    }

    this.container.addChild(g);
  }

  /** 地形ブロック（キルト風大地・マカロン浮き床・積み木ブロック・ビスケット桟橋）を描画 */
  private buildPlatforms(
    platforms: readonly PlatformData[],
    palette: ThemePalette,
    tileSize: number,
  ): void {
    const g = new Graphics();

    const groundPlatforms = platforms.filter(
      (p) => !isOneWayPlatform(p) && (p.kind ?? 'ground') === 'ground',
    );

    // 1. まず地面(ground)の土台＆キルト線を描画（上下に接する矩形間に隙間が出ないよう rect で敷き詰める）
    for (const p of groundPlatforms) {
      g.rect(p.x, p.y, p.width, p.height).fill(palette.groundBase);

      for (let gx = p.x + tileSize; gx < p.x + p.width; gx += tileSize) {
        g.rect(gx - 1, p.y, 2, p.height).fill({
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
    }

    // 2. 地面(ground)のうち、真上に別の ground が乗っていない露出上面にのみ芝生キャップを描画
    for (const p of groundPlatforms) {
      const exposedSegments = computeExposedGroundTopSegments(p, groundPlatforms);
      const capHeight = Math.min(16, p.height);
      for (const seg of exposedSegments) {
        const segW = seg.endX - seg.startX;
        if (segW <= 0) continue;
        g.roundRect(seg.startX, p.y, segW, capHeight, 6).fill(palette.groundFrosting);
        for (let sx = seg.startX + 14; sx < seg.endX - 8; sx += 24) {
          g.circle(sx, p.y + capHeight - 1, 7).fill(palette.groundFrosting);
        }
        g.roundRect(seg.startX + 4, p.y + 2, Math.max(0, segW - 8), 4, 2).fill(
          palette.groundHighlight,
        );
      }
    }

    // 3. 地面以外の地形（すり抜け床・氷/キャンディ床・積み木ブロック）を描画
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
        // 既に上で描画済み
        continue;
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
