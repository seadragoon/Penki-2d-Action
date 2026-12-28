import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { InputManager } from '../../engine/input/InputManager';
import { formatHudTime, formatScore } from './GameHud';
import { PopButton } from './PopButton';

export type GameOverAction = 'retry-stage' | 'title';

export interface GameOverOpenParams {
  stageName: string;
  score: number;
  elapsedSec: number;
}

/**
 * 残機が 0 になった際に表示されるゲームオーバー選択モーダル。
 * 現在のステージの最初から残機を回復して再挑戦するか、タイトル画面へ戻るかを選択できる。
 */
export class GameOverModal {
  public readonly view = new Container();

  private readonly statsText: Text;
  private readonly retryBtn: PopButton;
  private readonly titleBtn: PopButton;

  private selectedIndex: 0 | 1 = 0;

  constructor(options: {
    screenWidth: number;
    screenHeight: number;
    onAction: (action: GameOverAction) => void;
  }) {
    const cx = options.screenWidth * 0.5;
    const cy = options.screenHeight * 0.5;

    this.view.visible = false;

    const backdrop = new Graphics();
    backdrop
      .rect(0, 0, options.screenWidth, options.screenHeight)
      .fill({ color: 0x0f172a, alpha: 0.65 });
    backdrop.eventMode = 'static';

    const card = new Graphics();
    card
      .roundRect(cx - 300, cy - 150, 600, 300, 26)
      .fill({ color: 0xffffff, alpha: 0.96 })
      .stroke({ color: 0xfb7185, width: 5 });

    const title = new Text({
      text: '💔  GAME OVER  💔',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 34,
        fontWeight: 'bold',
        fill: 0xe11d48,
      }),
    });
    title.anchor.set(0.5);
    title.position.set(cx, cy - 92);

    this.statsText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 16.5,
        fontWeight: 'bold',
        align: 'center',
        lineHeight: 27,
        fill: 0x334155,
      }),
    });
    this.statsText.anchor.set(0.5);
    this.statsText.position.set(cx, cy - 20);

    this.retryBtn = new PopButton({
      label: '↻ このステージに再挑戦',
      width: 246,
      height: 52,
      fontSize: 18,
      variant: 'primary',
      onClick: () => options.onAction('retry-stage'),
    });
    this.retryBtn.view.position.set(cx - 118, cy + 74);

    this.titleBtn = new PopButton({
      label: '⌂ タイトルへ',
      width: 190,
      height: 52,
      fontSize: 17,
      variant: 'ghost',
      onClick: () => options.onAction('title'),
    });
    this.titleBtn.view.position.set(cx + 124, cy + 74);

    const hint = new Text({
      text: '← → キーで選択、Enter / Space またはタップで決定',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        fill: 0x64748b,
      }),
    });
    hint.anchor.set(0.5);
    hint.position.set(cx, cy + 124);

    this.view.addChild(
      backdrop,
      card,
      title,
      this.statsText,
      this.retryBtn.view,
      this.titleBtn.view,
      hint,
    );
  }

  public open(params: GameOverOpenParams): void {
    this.selectedIndex = 0;
    this.updateSelectionVisual();
    this.statsText.text =
      `${params.stageName}\n` +
      `残機がなくなっちゃった… もういちどチャレンジしよう！\n` +
      `SCORE ${formatScore(params.score)}    TIME ${formatHudTime(params.elapsedSec)}`;
    this.view.visible = true;
  }

  public close(): void {
    this.view.visible = false;
  }

  public handleInput(input: InputManager): GameOverAction | null {
    if (!this.view.visible) return null;

    if (input.isJustPressed('left') || input.isJustPressed('right')) {
      this.selectedIndex = this.selectedIndex === 0 ? 1 : 0;
      this.updateSelectionVisual();
      return null;
    }

    if (input.isJustPressed('reset')) {
      return 'retry-stage';
    }

    if (input.isJustPressed('back')) {
      return 'title';
    }

    if (input.isJustPressed('confirm') || input.isJustPressed('jump')) {
      return this.selectedIndex === 0 ? 'retry-stage' : 'title';
    }

    return null;
  }

  private updateSelectionVisual(): void {
    this.retryBtn.setSelected(this.selectedIndex === 0);
    this.titleBtn.setSelected(this.selectedIndex === 1);
  }
}
