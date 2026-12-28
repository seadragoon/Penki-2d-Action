import { Container, Graphics } from 'pixi.js';
import { isOneWayPlatform, type PlatformData, type StageData } from './StageTypes';

/**
 * StageData からステージ背景装飾・地形ブロック・ゴール地点の仮グラフィックを生成するクラス。
 */
export class StageView {
  public readonly container = new Container();

  constructor(stage: StageData) {
    this.buildBackground(stage);
    this.buildPlatforms(stage.platforms);
    this.buildGoal(stage);
  }

  /** 背景の空と遠景の氷山シルエットを描画 */
  private buildBackground(stage: StageData): void {
    const bg = new Graphics();
    bg.rect(0, 0, stage.width, stage.height).fill(stage.skyColor);

    // スクロール感が分かりやすいよう一定間隔で遠景の氷山とグリッド目印を配置
    for (let x = 160; x < stage.width; x += 420) {
      bg.poly([x - 160, stage.height, x, stage.height - 340, x + 160, stage.height]).fill({
        color: 0x3b82f6,
        alpha: 0.12,
      });
      bg.poly([
        x + 80,
        stage.height,
        x + 210,
        stage.height - 250,
        x + 340,
        stage.height,
      ]).fill({
        color: 0x93c5fd,
        alpha: 0.08,
      });
    }

    this.container.addChild(bg);
  }

  /** 地形ブロックを描画 */
  private buildPlatforms(platforms: readonly PlatformData[]): void {
    const g = new Graphics();

    for (const p of platforms) {
      const kind = p.kind ?? (p.oneWay ? 'bridge' : 'ground');

      if (kind === 'bridge' || isOneWayPlatform(p)) {
        // すり抜け床（木製の桟橋足場：ソリッド床と一目で区別できる薄型デザイン）
        const deckHeight = Math.min(10, p.height);
        g.roundRect(p.x + 3, p.y + 5, Math.max(0, p.width - 6), deckHeight, 3).fill(0x78350f);
        g.roundRect(p.x, p.y, p.width, deckHeight, 4).fill(0xd97706);
        g.roundRect(p.x + 2, p.y + 1, Math.max(0, p.width - 4), 3, 1.5).fill(0xfef3c7);

        // 板の継ぎ目ライン
        for (let px = p.x + 32; px < p.x + p.width - 8; px += 32) {
          g.rect(px, p.y + 2, 2, deckHeight - 3).fill({ color: 0x78350f, alpha: 0.72 });
        }
      } else if (kind === 'ground') {
        // 土台＋上部の雪・氷レイヤー
        g.rect(p.x, p.y, p.width, p.height).fill(0x334155);
        const capHeight = Math.min(14, p.height);
        g.rect(p.x, p.y, p.width, capHeight).fill(0xe0f2fe);
      } else if (kind === 'ice') {
        // 氷の浮き足場
        g.roundRect(p.x, p.y, p.width, p.height, 6).fill(0x7dd3fc);
        g.roundRect(p.x + 3, p.y + 3, Math.max(0, p.width - 6), 6, 3).fill(0xe0f2fe);
      } else {
        // 岩・壁ブロック
        g.rect(p.x, p.y, p.width, p.height).fill(0x475569);
      }
    }

    this.container.addChild(g);
  }

  /** ゴールフラッグ（イグルー／旗の仮マーカー）を描画 */
  private buildGoal(stage: StageData): void {
    const { x, y, width, height } = stage.goal;
    const goalGraphics = new Graphics();

    // ポール台座
    goalGraphics.roundRect(x + 6, y + height - 10, width - 12, 10, 4).fill(0x94a3b8);
    // ポール
    goalGraphics.rect(x + width * 0.5 - 3, y + 6, 6, height - 14).fill(0xf8fafc);
    // 旗（魚・ゴールカラーの黄色〜オレンジ）
    goalGraphics
      .poly([
        x + width * 0.5 + 3,
        y + 8,
        x + width + 10,
        y + 22,
        x + width * 0.5 + 3,
        y + 36,
      ])
      .fill(0xfacc15);
    // ポール先端の丸
    goalGraphics.circle(x + width * 0.5, y + 6, 5).fill(0xfde047);

    this.container.addChild(goalGraphics);
  }
}
