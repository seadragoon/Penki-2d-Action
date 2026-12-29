import { Container } from 'pixi.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SoundManager } from '../../../engine/audio/SoundManager';
import type { Game } from '../../../engine/core/Game';
import { SceneManager } from '../../../engine/core/SceneManager';
import { InputManager } from '../../../engine/input/InputManager';
import { registerDefaultGameSounds } from '../../audio/gameSounds';
import { DEFAULT_KEY_BINDINGS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../config/constants';
import { sanitizeSaveData } from '../../save/SaveData';
import { StoryScene } from '../../scenes/StoryScene';
import { getStoryScript } from '../stories';
import type { StoryScript } from '../StoryTypes';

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

describe('StoryScene & ストーリー台本', () => {
  let input: InputManager | null = null;
  let sound: SoundManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
    sound?.destroy();
    sound = null;
  });

  function createMockGame() {
    const stage = new Container();
    const scenes = new SceneManager(stage);
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    sound = new SoundManager();
    registerDefaultGameSounds(sound);
    let controlsVisible = true;

    const game = {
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
      game,
      input,
      scenes,
      getControlsVisible: () => controlsVisible,
    };
  }

  function pressAction(inp: InputManager, scenes: SceneManager, action: string): void {
    inp.setVirtualAction(action, true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction(action, false);
  }

  it('全ストーリー台本（opening〜ending）にあらすじとキャラクター会話の両パターンが定義されている', () => {
    for (const id of [
      'opening',
      'world1-clear',
      'world2-clear',
      'world3-clear',
      'world4-clear',
      'world5-clear',
      'ending',
    ] as const) {
      const script = getStoryScript(id);
      expect(script.steps.length).toBeGreaterThanOrEqual(2);
      expect(script.steps.some((s) => s.type === 'narration')).toBe(true);
      expect(script.steps.some((s) => s.type === 'dialogue')).toBe(true);
    }
  });

  it('文字送り途中の入力で全文表示→次の入力で次ページ→最終ページで完了コールバックが呼ばれる', () => {
    const { game, input: inp, scenes, getControlsVisible } = createMockGame();
    const onComplete = vi.fn();

    const customScript: StoryScript = {
      id: 'opening',
      defaultBackground: 'night-stars',
      defaultBgm: 'bgm-title',
      steps: [
        {
          type: 'narration',
          title: 'プロローグ',
          text: '伝説のみかんを探す旅がはじまる。',
          prop: 'legend-mikan',
        },
        {
          type: 'dialogue',
          speakerName: 'ぺんき',
          speakerSlot: 'center',
          text: 'しゅっぱーつ！',
          background: 'pastel-sky',
          characters: [{ id: 'penki', slot: 'center', facing: 1, emotion: 'happy' }],
        },
      ],
    };

    const storyScene = new StoryScene(game, {
      script: customScript,
      onComplete,
    });
    scenes.changeScene(storyScene);

    expect(getControlsVisible()).toBe(false);
    expect(storyScene.currentStepIndex).toBe(0);
    expect(storyScene.isCurrentStepTextComplete).toBe(false);

    // 少しフレームを進めて文字送りが途中まで進むことを確認
    for (let i = 0; i < 6; i++) {
      scenes.fixedUpdate(1 / 60);
    }
    expect(storyScene.visibleText.length).toBeGreaterThan(0);
    expect(storyScene.isCurrentStepTextComplete).toBe(false);

    // 1回目の決定入力 → 全文を即時表示（ページはまだ進まない）
    pressAction(inp, scenes, 'confirm');
    expect(storyScene.currentStepIndex).toBe(0);
    expect(storyScene.isCurrentStepTextComplete).toBe(true);
    expect(storyScene.visibleText).toBe('伝説のみかんを探す旅がはじまる。');

    // 2回目の決定入力 → 2ページ目（キャラクター会話）へ進む
    pressAction(inp, scenes, 'confirm');
    expect(storyScene.currentStepIndex).toBe(1);
    expect(storyScene.isCurrentStepTextComplete).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();

    // 2ページ目を全文表示 → 完了
    pressAction(inp, scenes, 'confirm');
    expect(storyScene.isCurrentStepTextComplete).toBe(true);
    pressAction(inp, scenes, 'confirm');

    expect(storyScene.isCompleted).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('skip() または back 入力で途中から即座にストーリーを完了できる', () => {
    const { game, input: inp, scenes } = createMockGame();
    const onComplete = vi.fn();

    const storyScene = new StoryScene(game, {
      storyId: 'opening',
      onComplete,
    });
    scenes.changeScene(storyScene);
    expect(storyScene.currentStepIndex).toBe(0);

    pressAction(inp, scenes, 'back');
    expect(storyScene.isCompleted).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);

    // 二重に完了コールバックが呼ばれないこと
    storyScene.skip();
    storyScene.advance();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('ナレーションの中央揃え表示で文字送り中に行の座標（X/Y）がズレない', () => {
    const { game, scenes } = createMockGame();
    const storyScene = new StoryScene(game, {
      script: {
        id: 'opening',
        defaultBackground: 'night-stars',
        defaultBgm: 'bgm-title',
        steps: [
          {
            type: 'narration',
            text: '1行目のテキスト\n2行目のちょっと長めのテキスト',
          },
        ],
      },
      onComplete: () => {},
    });
    scenes.changeScene(storyScene);

    const lines = (
      storyScene as unknown as {
        narrationLines: Array<{ textObj: { x: number; y: number; text: string } }>;
      }
    ).narrationLines;
    expect(lines.length).toBe(2);

    const initialPositions = lines.map((l) => ({ x: l.textObj.x, y: l.textObj.y }));

    // 文字送り途中・全文表示後を通じて各行の座標が一切変わらないこと
    for (let i = 0; i < 30; i++) {
      scenes.fixedUpdate(1 / 60);
    }
    expect(lines.map((l) => ({ x: l.textObj.x, y: l.textObj.y }))).toEqual(
      initialPositions,
    );

    storyScene.advance();
    expect(storyScene.isCurrentStepTextComplete).toBe(true);
    expect(lines.map((l) => ({ x: l.textObj.x, y: l.textObj.y }))).toEqual(
      initialPositions,
    );
    expect(lines[0]!.textObj.text).toBe('1行目のテキスト');
    expect(lines[1]!.textObj.text).toBe('2行目のちょっと長めのテキスト');
  });

  it('旧セーブデータ（viewedStoryIds 未定義）でも安全に空配列へ正規化される', () => {
    const restored = sanitizeSaveData({
      version: 1,
      lives: 3,
      hp: 3,
      maxHp: 3,
      mp: 0,
      maxMp: 10,
      unlockedSpecialSlots: [],
      swordEquipped: false,
      score: 100,
      clearedStageIds: ['1-1'],
      unlockedWorldIds: ['world-1'],
      currentWorldId: 'world-1',
      currentStageNodeId: '1-2',
      updatedAt: 1000,
    });

    expect(restored).not.toBeNull();
    expect(restored!.viewedStoryIds).toEqual([]);
  });
});
