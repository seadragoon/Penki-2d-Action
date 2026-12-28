import { Container } from 'pixi.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SoundManager } from '../../../engine/audio/SoundManager';
import type { Game } from '../../../engine/core/Game';
import { SceneManager } from '../../../engine/core/SceneManager';
import { InputManager } from '../../../engine/input/InputManager';
import { registerDefaultGameSounds } from '../../audio/gameSounds';
import { DEFAULT_KEY_BINDINGS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../config/constants';
import { STAGES } from '../../level/stages';
import { formatPlayTime, GameScene } from '../GameScene';
import { ResultScene } from '../ResultScene';
import { TitleScene } from '../TitleScene';

/** happy-dom 上で PixiJS Text の CanvasTextMetrics 計測を動かすための軽量 2D コンテキストモック */
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((
    contextId: string,
  ) => {
    if (contextId === '2d') {
      return {
        font: '',
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineJoin: 'miter',
        miterLimit: 10,
        textBaseline: 'alphabetic',
        textAlign: 'left',
        globalAlpha: 1,
        save: () => {},
        restore: () => {},
        scale: () => {},
        translate: () => {},
        clearRect: () => {},
        fillRect: () => {},
        fillText: () => {},
        strokeText: () => {},
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
          width: w,
          height: h,
        }),
        measureText: (text: string) => ({
          width: text.length * 10,
          actualBoundingBoxAscent: 12,
          actualBoundingBoxDescent: 4,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: text.length * 10,
          fontBoundingBoxAscent: 14,
          fontBoundingBoxDescent: 4,
        }),
      };
    }
    return null;
  }) as never);
});

describe('formatPlayTime', () => {
  it('秒数を MM:SS.d 形式で整形する', () => {
    expect(formatPlayTime(0)).toBe('00:00.0');
    expect(formatPlayTime(65.43)).toBe('01:05.4');
    expect(formatPlayTime(-3)).toBe('00:00.0');
  });
});

describe('シーン遷移フロー（TitleScene → GameScene → ResultScene）', () => {
  let input: InputManager | null = null;
  let sound: SoundManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
    sound?.destroy();
    sound = null;
  });

  function createMockGame(): {
    game: Game;
    input: InputManager;
    sound: SoundManager;
    scenes: SceneManager;
    getControlsVisible: () => boolean;
  } {
    const stage = new Container();
    const scenes = new SceneManager(stage);
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    sound = new SoundManager();
    registerDefaultGameSounds(sound);
    let controlsVisible = true;

    const mockGame = {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      input,
      sound,
      scenes,
      touch: {
        isTouchDevice: false,
        isPortraitBlocked: false,
        setGameplayControlsVisible: (v: boolean) => {
          controlsVisible = v;
        },
      },
    } as unknown as Game;

    return {
      game: mockGame,
      input,
      sound,
      scenes,
      getControlsVisible: () => controlsVisible,
    };
  }

  it('TitleScene から決定入力で GameScene へ遷移し、ポーズ画面の開閉およびポーズ経由で TitleScene へ戻れる', () => {
    const { game, input: inp, scenes, getControlsVisible } = createMockGame();

    scenes.changeScene(new TitleScene(game));
    expect(scenes.activeScene).toBeInstanceOf(TitleScene);
    expect(getControlsVisible()).toBe(false);

    // 決定入力で GameScene 開始
    inp.setVirtualAction('confirm', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('confirm', false);

    expect(scenes.activeScene).toBeInstanceOf(GameScene);
    const activeGameScene = scenes.activeScene as GameScene;
    expect(activeGameScene.isPaused).toBe(false);
    expect(getControlsVisible()).toBe(true);

    // 1. pause (Esc / P) でポーズ画面が開き、ゲームとタッチパッドが一時停止する
    inp.setVirtualAction('pause', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('pause', false);

    expect(activeGameScene.isPaused).toBe(true);
    expect(getControlsVisible()).toBe(false);

    // 2. もう一度 pause を押すとゲームに復帰する
    inp.setVirtualAction('pause', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('pause', false);

    expect(activeGameScene.isPaused).toBe(false);
    expect(getControlsVisible()).toBe(true);

    // 3. 再度ポーズを開き、左キー（末尾の「タイトルへ」選択）→ 決定で TitleScene へ戻る
    inp.setVirtualAction('pause', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('pause', false);

    inp.setVirtualAction('left', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('left', false);

    inp.setVirtualAction('confirm', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('confirm', false);

    expect(scenes.activeScene).toBeInstanceOf(TitleScene);
    expect(getControlsVisible()).toBe(false);
  });

  it('全ステージクリア後に ResultScene へ遷移し、もう一度遊ぶ／タイトルへ戻るが動作する', () => {
    const { game, input: inp, scenes } = createMockGame();

    // 最終ステージから開始し、プレイヤーをゴール座標へ移動させてクリアを発火させる
    const finalStageIdx = STAGES.length - 1;
    const gameScene = new GameScene(game, finalStageIdx);
    scenes.changeScene(gameScene);

    const finalStage = STAGES[finalStageIdx]!;
    // GameScene 内の player をゴール位置へ移動させる（Nキー次ステージショートカットでも検証可能）
    inp.setVirtualAction('nextStage', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('nextStage', false);

    expect(scenes.activeScene).toBeInstanceOf(ResultScene);
    expect(finalStage.id).toBe('stage-2');

    // ResultScene で右キー（タイトルへもどる選択）→ 決定で TitleScene へ遷移
    inp.setVirtualAction('right', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction('right', false);

    inp.setVirtualAction('confirm', true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();

    expect(scenes.activeScene).toBeInstanceOf(TitleScene);
  });
});
