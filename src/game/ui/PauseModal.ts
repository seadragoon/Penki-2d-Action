import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { InputManager } from '../../engine/input/InputManager';
import { formatHudTime, formatScore } from './GameHud';
import { PopButton } from './PopButton';

export type PauseMenuAction = 'resume' | 'world-map' | 'title';

export interface PauseModalOpenParams {
  stageName: string;
  score: number;
  elapsedSec: number;
  lives: number;
  hasReachedCheckpoint: boolean;
  isTouchDevice: boolean;
  isMuted?: boolean;
}

/**
 * ゲーム一時停止中に `uiContainer` 最前面へ表示されるポーズメニュー画面。
 * - キーボード（←→ / ↑↓ で選択、Enter / Space で決定、Esc / P で即再開）
 * - マウスクリック／スマホタップの両操作に対応
 */
export class PauseModal {
  public readonly view = new Container();

  private readonly statsText: Text;
  private readonly controlsGuideText: Text;
  private readonly resumeBtn: PopButton;
  private readonly worldMapBtn: PopButton;
  private readonly titleBtn: PopButton;
  private readonly muteBtn: PopButton;

  private selectedIndex: 0 | 1 | 2 = 0;

  constructor(options: {
    screenWidth: number;
    screenHeight: number;
    onAction: (action: PauseMenuAction) => void;
    onToggleMute?: () => boolean;
  }) {
    const cx = options.screenWidth * 0.5;
    const cy = options.screenHeight * 0.5;

    this.view.visible = false;

    const backdrop = new Graphics();
    backdrop
      .rect(0, 0, options.screenWidth, options.screenHeight)
      .fill({ color: 0x0f172a, alpha: 0.58 });
    backdrop.eventMode = 'static';

    const card = new Graphics();
    card
      .roundRect(cx - 320, cy - 188, 640, 376, 28)
      .fill({ color: 0x0f172a, alpha: 0.3 })
      .roundRect(cx - 320, cy - 194, 640, 376, 28)
      .fill({ color: 0xffffff, alpha: 0.96 })
      .stroke({ color: 0x7dd3fc, width: 5 });

    const title = new Text({
      text: '⏸  PAUSE  —  ひとやすみ中',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 30,
        fontWeight: 'bold',
        fill: 0x0284c7,
      }),
    });
    title.anchor.set(0.5);
    title.position.set(cx, cy - 140);

    const statusBox = new Graphics();
    statusBox
      .roundRect(cx - 268, cy - 102, 536, 94, 16)
      .fill(0xf0f9ff)
      .stroke({ color: 0xbae6fd, width: 2.5 });

    this.statsText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 16,
        fontWeight: 'bold',
        align: 'center',
        lineHeight: 26,
        fill: 0x1e293b,
      }),
    });
    this.statsText.anchor.set(0.5);
    this.statsText.position.set(cx, cy - 55);

    const guideBox = new Graphics();
    guideBox
      .roundRect(cx - 268, cy + 4, 536, 56, 12)
      .fill(0xf8fafc)
      .stroke({ color: 0xe2e8f0, width: 1.5 });

    this.controlsGuideText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        align: 'center',
        lineHeight: 20,
        fill: 0x475569,
      }),
    });
    this.controlsGuideText.anchor.set(0.5);
    this.controlsGuideText.position.set(cx, cy + 32);

    this.resumeBtn = new PopButton({
      label: '▶ つづける',
      width: 184,
      height: 52,
      fontSize: 17.5,
      variant: 'primary',
      onClick: () => options.onAction('resume'),
    });
    this.resumeBtn.view.position.set(cx - 200, cy + 106);

    this.worldMapBtn = new PopButton({
      label: '🗺 マップに戻る',
      width: 192,
      height: 52,
      fontSize: 16.5,
      variant: 'secondary',
      onClick: () => options.onAction('world-map'),
    });
    this.worldMapBtn.view.position.set(cx + 2, cy + 106);

    this.titleBtn = new PopButton({
      label: '⌂ タイトルへ',
      width: 172,
      height: 52,
      fontSize: 16.5,
      variant: 'ghost',
      onClick: () => options.onAction('title'),
    });
    this.titleBtn.view.position.set(cx + 198, cy + 106);

    this.muteBtn = new PopButton({
      label: '🔊 音: ON',
      width: 124,
      height: 36,
      fontSize: 13.5,
      variant: 'ghost',
      onClick: () => {
        if (options.onToggleMute) {
          const nextMuted = options.onToggleMute();
          this.setMutedState(nextMuted);
        }
      },
    });
    this.muteBtn.view.position.set(cx + 226, cy - 140);

    const footerHint = new Text({
      text: 'Esc / P: 再開  ・  M: ミュート切替  ・  ← →: 選択、Enter / Space で決定',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 12.5,
        fill: 0x64748b,
      }),
    });
    footerHint.anchor.set(0.5);
    footerHint.position.set(cx, cy + 156);

    this.view.addChild(
      backdrop,
      card,
      title,
      statusBox,
      this.statsText,
      guideBox,
      this.controlsGuideText,
      this.resumeBtn.view,
      this.worldMapBtn.view,
      this.titleBtn.view,
      this.muteBtn.view,
      footerHint,
    );
  }

  public setMutedState(isMuted: boolean): void {
    this.muteBtn.setLabel(isMuted ? '🔇 音: OFF' : '🔊 音: ON');
  }

  public get isOpen(): boolean {
    return this.view.visible;
  }

  /** ポーズ画面を開いて最新のステージ情報・操作説明を反映する */
  public open(params: PauseModalOpenParams): void {
    this.selectedIndex = 0;
    this.updateSelectionVisual();
    this.setMutedState(params.isMuted ?? false);

    const cpLabel = params.hasReachedCheckpoint ? '🚩 チェックポイント到達済' : 'スタート地点';
    this.statsText.text =
      `${params.stageName}\n` +
      `SCORE ${formatScore(params.score)}   TIME ${formatHudTime(params.elapsedSec)}   残機 ×${params.lives}   [${cpLabel}]`;

    this.controlsGuideText.text = params.isTouchDevice
      ? '【タッチ操作】 左スティック: 移動（下+JUMPで床降り）\nJUMP: ジャンプ・敵踏みつけ   ATK: 羽スイング攻撃'
      : '【キーボード操作】 移動: ←→ / AD   ジャンプ: Space / Z / W（下+で床降り）\n攻撃: X / J   ステージ最初から: R   判定デバッグ表示: F2';

    this.view.visible = true;
  }

  public close(): void {
    this.view.visible = false;
  }

  /** ポーズ中のキーボード入力を処理し、決定されたアクションがあれば返す */
  public handleInput(input: InputManager): PauseMenuAction | null {
    if (!this.view.visible) return null;

    if (input.isJustPressed('pause') || input.isJustPressed('back')) {
      return 'resume';
    }

    if (input.isJustPressed('left') || input.isJustPressed('up')) {
      this.selectedIndex = ((this.selectedIndex + 2) % 3) as 0 | 1 | 2;
      this.updateSelectionVisual();
      return null;
    }

    if (input.isJustPressed('right') || input.isJustPressed('down')) {
      this.selectedIndex = ((this.selectedIndex + 1) % 3) as 0 | 1 | 2;
      this.updateSelectionVisual();
      return null;
    }

    if (input.isJustPressed('confirm') || input.isJustPressed('jump')) {
      if (this.selectedIndex === 0) return 'resume';
      if (this.selectedIndex === 1) return 'world-map';
      return 'title';
    }

    return null;
  }

  private updateSelectionVisual(): void {
    this.resumeBtn.setSelected(this.selectedIndex === 0);
    this.worldMapBtn.setSelected(this.selectedIndex === 1);
    this.titleBtn.setSelected(this.selectedIndex === 2);
  }
}
