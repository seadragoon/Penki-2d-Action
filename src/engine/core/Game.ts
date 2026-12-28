import { Application, type Ticker } from 'pixi.js';
import { SoundManager } from '../audio/SoundManager';
import { InputManager } from '../input/InputManager';
import { TouchControls } from '../input/TouchControls';
import { FullscreenControl } from './FullscreenControl';
import { Scene } from './Scene';
import { SceneManager } from './SceneManager';

export interface GameOptions {
  width: number;
  height: number;
  backgroundColor: number;
  mountElement: HTMLElement;
  bindings?: Record<string, string[]>;
}

/**
 * PixiJS v8 Application の初期化、画面スケーリング、タッチUI統合、
 * 固定タイムステップ更新ループを統括するエンジンのコアクラス。
 */
export class Game {
  public readonly app = new Application();
  public readonly input: InputManager;
  public readonly touch: TouchControls;
  public readonly fullscreen: FullscreenControl;
  public readonly sound: SoundManager;
  public readonly scenes: SceneManager;
  public readonly width: number;
  public readonly height: number;

  /** 固定タイムステップ（60FPS = 1/60秒） */
  private static readonly FIXED_DT = 1 / 60;
  /** タブ非アクティブ復帰時などの暴走防止上限（秒） */
  private static readonly MAX_ACCUMULATOR = 0.25;

  private accumulator = 0;
  private readonly mountElement: HTMLElement;
  private readonly backgroundColor: number;

  private readonly handleResize = (): void => {
    this.fitCanvasToWindow();
  };

  constructor(options: GameOptions) {
    this.width = options.width;
    this.height = options.height;
    this.backgroundColor = options.backgroundColor;
    this.mountElement = options.mountElement;
    this.input = new InputManager(options.bindings);
    this.touch = new TouchControls(this.input, document.body);
    this.fullscreen = new FullscreenControl(document.body, this.handleResize);
    this.sound = new SoundManager();
    this.scenes = new SceneManager(this.app.stage);
  }

  /** PixiJS v8 の非同期初期化を実行し、メインループを開始する */
  public async init(initialScene?: Scene): Promise<void> {
    await this.app.init({
      width: this.width,
      height: this.height,
      background: this.backgroundColor,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    this.mountElement.appendChild(this.app.canvas);
    this.fitCanvasToWindow();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);

    if (initialScene) {
      this.scenes.changeScene(initialScene);
    }

    this.app.ticker.add((ticker: Ticker) => {
      // スマホ縦持ち案内表示中はゲーム進行を一時停止
      if (this.touch.isPortraitBlocked) {
        this.accumulator = 0;
        this.input.endFrame();
        return;
      }

      const elapsedSec = Math.min(ticker.deltaMS / 1000, Game.MAX_ACCUMULATOR);
      this.accumulator += elapsedSec;

      while (this.accumulator >= Game.FIXED_DT) {
        this.scenes.fixedUpdate(Game.FIXED_DT);
        this.input.endFrame();
        this.accumulator -= Game.FIXED_DT;
      }

      const alpha = this.accumulator / Game.FIXED_DT;
      this.scenes.renderUpdate(alpha);
    });
  }

  /** アスペクト比を維持したままモバイルVisualViewport含む画面内に Canvas をフィットさせる */
  private fitCanvasToWindow(): void {
    const winW = window.visualViewport?.width ?? window.innerWidth;
    const winH = window.visualViewport?.height ?? window.innerHeight;
    const scale = Math.min(winW / this.width, winH / this.height);

    const displayW = Math.floor(this.width * scale);
    const displayH = Math.floor(this.height * scale);

    this.app.canvas.style.width = `${displayW}px`;
    this.app.canvas.style.height = `${displayH}px`;
  }
}
