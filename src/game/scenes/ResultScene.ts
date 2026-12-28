import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Game } from '../../engine/core/Game';
import { Scene } from '../../engine/core/Scene';
import { getPlayerTextures } from '../assets/playerAssets';
import {
  PenguinSpriteVisual,
  PlaceholderPenguinVisual,
  type ICharacterVisual,
} from '../entities/PlayerVisual';
import { formatScore } from '../ui/GameHud';
import { PopButton } from '../ui/PopButton';
import { formatPlayTime, GameScene } from './GameScene';
import { TitleScene } from './TitleScene';

/** 全ステージクリア時にリザルト画面へ引き渡すプレイ集計データ */
export interface GameRunSummary {
  totalTimeSec: number;
  totalRetries: number;
  clearedStages: number;
  totalScore?: number;
}

/**
 * 全ステージクリア後に表示されるポップ＆ファンタジックなオールクリア・リザルトシーン。
 */
export class ResultScene extends Scene {
  private readonly game: Game;
  private readonly summary: GameRunSummary;

  private mascotVisual!: ICharacterVisual;
  private readonly mascotContainer = new Container();
  private replayBtn!: PopButton;
  private titleBtn!: PopButton;

  private selectedIndex: 0 | 1 = 0;
  private animTime = 0;

  constructor(game: Game, summary: GameRunSummary) {
    super();
    this.game = game;
    this.summary = summary;
  }

  public onEnter(): void {
    this.game.touch.setGameplayControlsVisible(false);
    this.game.input.clearAll();
    this.game.sound?.setBgmDucked(false);
    this.game.sound?.playBgm('bgm-result');

    this.buildStarlightBackground();
    this.buildResultCard();
    this.updateSelectionVisual();
  }

  public fixedUpdate(dt: number): void {
    const { input } = this.game;
    this.animTime += dt;

    // 喜びの連続ジャンプアニメーション
    const bounce = Math.abs(Math.sin(this.animTime * 5.2));
    const offsetY = -bounce * 28;
    const fakeVy = Math.cos(this.animTime * 5.2) < 0 ? 180 : -220;

    this.mascotContainer.position.set(this.game.width * 0.5, 290 + offsetY);
    this.mascotVisual.update(
      {
        facing: Math.sin(this.animTime * 1.3) >= 0 ? 1 : -1,
        vx: 0,
        vy: bounce > 0.15 ? fakeVy : 0,
        grounded: bounce <= 0.15,
        state: bounce > 0.15 ? 'jump' : 'idle',
      },
      dt,
    );

    if (input.isJustPressed('toggleMute')) {
      this.game.sound?.toggleMute();
    }

    if (input.isJustPressed('left')) {
      if (this.selectedIndex !== 0) {
        this.selectedIndex = 0;
        this.updateSelectionVisual();
        this.game.sound?.playSe('ui-select');
      }
    } else if (input.isJustPressed('right')) {
      if (this.selectedIndex !== 1) {
        this.selectedIndex = 1;
        this.updateSelectionVisual();
        this.game.sound?.playSe('ui-select');
      }
    }

    if (input.isJustPressed('confirm') || input.isJustPressed('jump')) {
      this.game.sound?.playSe('ui-confirm');
      if (this.selectedIndex === 0) {
        this.replayFromStart();
      } else {
        this.backToTitle();
      }
      return;
    }

    if (input.isJustPressed('back')) {
      this.game.sound?.playSe('ui-confirm');
      this.backToTitle();
    }
  }

  private updateSelectionVisual(): void {
    this.replayBtn.setSelected(this.selectedIndex === 0);
    this.titleBtn.setSelected(this.selectedIndex === 1);
  }

  private replayFromStart(): void {
    this.game.scenes.changeScene(new GameScene(this.game, 0));
  }

  private backToTitle(): void {
    this.game.scenes.changeScene(new TitleScene(this.game, 0));
  }

  private buildStarlightBackground(): void {
    const w = this.game.width;
    const h = this.game.height;
    const bg = new Graphics();

    // ゆめいろパステルトワイライト背景
    bg.rect(0, 0, w, h).fill(0x5b5bd6);
    bg.rect(0, h * 0.45, w, h * 0.55).fill({ color: 0xa78bfa, alpha: 0.36 });
    bg.rect(0, h * 0.72, w, h * 0.28).fill({ color: 0xf9a8d4, alpha: 0.35 });

    // 三日月ときらめく星々
    bg.circle(190, 130, 44).fill({ color: 0xfef08a, alpha: 0.92 });
    bg.circle(206, 118, 37).fill(0x5b5bd6);

    for (let sx = 90; sx < w; sx += 145) {
      const sy = 64 + ((sx * 43) % 210);
      const r = sx % 290 === 90 ? 8 : 5;
      const inner = r * 0.34;
      bg.poly([
        sx,
        sy - r,
        sx + inner,
        sy - inner,
        sx + r,
        sy,
        sx + inner,
        sy + inner,
        sx,
        sy + r,
        sx - inner,
        sy + inner,
        sx - r,
        sy,
        sx - inner,
        sy - inner,
      ]).fill({ color: 0xfef08a, alpha: 0.88 });
    }

    // パステル丘陵
    bg.ellipse(260, h - 10, 360, 190).fill({ color: 0x818cf8, alpha: 0.45 });
    bg.ellipse(1020, h - 10, 360, 190).fill({ color: 0xc084fc, alpha: 0.45 });

    this.root.addChild(bg);
  }

  private buildResultCard(): void {
    const cx = this.game.width * 0.5;

    const card = new Graphics();
    card.roundRect(cx - 360, 74, 720, 574, 30).fill({ color: 0x0f172a, alpha: 0.28 });
    card
      .roundRect(cx - 360, 66, 720, 574, 30)
      .fill({ color: 0xffffff, alpha: 0.94 })
      .stroke({ color: 0xfde047, width: 5 });

    const headerText = new Text({
      text: '★  ALL STAGES CLEAR!  ★',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 40,
        fontWeight: 'bold',
        fill: 0xdb2777,
      }),
    });
    headerText.anchor.set(0.5);
    headerText.position.set(cx, 124);

    const subText = new Text({
      text: 'おめでとう！すべてのステージのお星さまゴールにたどり着いたよ！',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 16,
        fontWeight: 'bold',
        fill: 0x475569,
      }),
    });
    subText.anchor.set(0.5);
    subText.position.set(cx, 168);

    // マスコット表彰台
    const podium = new Graphics();
    podium.roundRect(cx - 78, 290, 156, 22, 10).fill(0xfacc15);
    podium.roundRect(cx - 72, 292, 144, 7, 4).fill(0xfef9c3);

    const textures = getPlayerTextures();
    this.mascotVisual = textures
      ? new PenguinSpriteVisual(textures, 88)
      : new PlaceholderPenguinVisual();
    this.mascotContainer.addChild(this.mascotVisual.view);
    this.mascotContainer.position.set(cx, 290);

    // スコア・タイム集計ボックス
    const statsBox = new Graphics();
    statsBox
      .roundRect(cx - 250, 330, 500, 146, 18)
      .fill(0xfdf2f8)
      .stroke({ color: 0xfbcfe8, width: 3 });

    const statsText = new Text({
      text:
        `トータルスコア   :   ${formatScore(this.summary.totalScore ?? 0)}\n` +
        `クリアステージ数 :   ${this.summary.clearedStages} ステージ\n` +
        `トータルタイム   :   ${formatPlayTime(this.summary.totalTimeSec)}\n` +
        `ミス・リトライ数 :   ${this.summary.totalRetries} 回`,
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 19,
        fontWeight: 'bold',
        lineHeight: 31,
        fill: 0x1e293b,
      }),
    });
    statsText.anchor.set(0.5);
    statsText.position.set(cx, 403);

    // アクションボタン2種
    this.replayBtn = new PopButton({
      label: '★ もういちど遊ぶ',
      width: 250,
      height: 56,
      fontSize: 20,
      variant: 'primary',
      onClick: () => this.replayFromStart(),
    });
    this.replayBtn.view.position.set(cx - 140, 542);

    this.titleBtn = new PopButton({
      label: 'タイトルへもどる',
      width: 250,
      height: 56,
      fontSize: 20,
      variant: 'secondary',
      onClick: () => this.backToTitle(),
    });
    this.titleBtn.view.position.set(cx + 140, 542);

    const footerHint = new Text({
      text: '← → キーで選択・Enter / Space で決定（またはボタンをタップ）',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13.5,
        fill: 0x64748b,
      }),
    });
    footerHint.anchor.set(0.5);
    footerHint.position.set(cx, 608);

    this.root.addChild(
      card,
      headerText,
      subText,
      podium,
      this.mascotContainer,
      statsBox,
      statsText,
      this.replayBtn.view,
      this.titleBtn.view,
      footerHint,
    );
  }
}
