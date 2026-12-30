import { Container } from 'pixi.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SoundManager } from '../../../engine/audio/SoundManager';
import type { Game } from '../../../engine/core/Game';
import { SceneManager } from '../../../engine/core/SceneManager';
import { InputManager } from '../../../engine/input/InputManager';
import { registerDefaultGameSounds } from '../../audio/gameSounds';
import { DEFAULT_KEY_BINDINGS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../config/constants';
import { STAGES } from '../../level/stages';
import { createInitialSaveData } from '../../save/SaveData';
import { SaveManager, type StorageLike } from '../../save/SaveManager';
import { formatPlayTime, GameScene } from '../GameScene';
import { ResultScene } from '../ResultScene';
import { StoryScene } from '../StoryScene';
import { TitleScene } from '../TitleScene';
import { WorldMapScene } from '../WorldMapScene';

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

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('formatPlayTime', () => {
  it('秒数を MM:SS.d 形式で整形する', () => {
    expect(formatPlayTime(0)).toBe('00:00.0');
    expect(formatPlayTime(65.43)).toBe('01:05.4');
    expect(formatPlayTime(-3)).toBe('00:00.0');
  });
});

describe('シーン遷移フロー（TitleScene → WorldMapScene → GameScene → ResultScene）', () => {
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

  function pressAction(inp: InputManager, scenes: SceneManager, action: string): void {
    inp.setVirtualAction(action, true);
    scenes.fixedUpdate(1 / 60);
    inp.endFrame();
    inp.setVirtualAction(action, false);
  }

  it('本番ビルド・セーブデータ無し時は TitleScene に「はじめから」のみ表示され、オープニング StoryScene → WorldMapScene を経由して GameScene を開始する（初回開始時は未保存）', () => {
    const { game, input: inp, scenes, getControlsVisible } = createMockGame();
    const saveMgr = new SaveManager({ storage: createMemoryStorage() });

    const title = new TitleScene(game, 0, saveMgr, false);
    scenes.changeScene(title);
    expect(scenes.activeScene).toBeInstanceOf(TitleScene);
    expect(title.hasContinueOption).toBe(false);
    expect(title.selectedMenuOption).toBe('new-game');
    expect(getControlsVisible()).toBe(false);

    // 決定入力でオープニング StoryScene へ遷移
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(StoryScene);
    const openingStory = scenes.activeScene as StoryScene;
    expect(openingStory.storyId).toBe('opening');
    expect(getControlsVisible()).toBe(false);

    // ストーリー終了（スキップ）で WorldMapScene（ふわふわランド 1-1）へ遷移
    openingStory.skip();
    expect(scenes.activeScene).toBeInstanceOf(WorldMapScene);
    const mapScene = scenes.activeScene as WorldMapScene;
    expect(mapScene.activeWorldId).toBe('world-1');
    expect(mapScene.selectedStageNodeId).toBe('1-1');
    expect(mapScene.isWorldSelectVisible).toBe(false);
    expect(getControlsVisible()).toBe(false);

    // 決定入力で 1-1 の GameScene 開始（はじめから直後のためステージ開始時点ではまだ保存されない）
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(GameScene);
    expect(getControlsVisible()).toBe(true);
    expect(saveMgr.hasSaveData()).toBe(false);

    // ポーズ開閉およびタイトル帰還
    const activeGameScene = scenes.activeScene as GameScene;
    pressAction(inp, scenes, 'pause');
    expect(activeGameScene.isPaused).toBe(true);
    expect(getControlsVisible()).toBe(false);

    pressAction(inp, scenes, 'pause');
    expect(activeGameScene.isPaused).toBe(false);
    expect(getControlsVisible()).toBe(true);

    pressAction(inp, scenes, 'pause');
    pressAction(inp, scenes, 'left');
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(TitleScene);
    expect(getControlsVisible()).toBe(false);
  });

  it('セーブデータ有り時は TitleScene に「つづきから」が表示され、ステージ開始時保存とマップ1クリア後のマップ選択UIが機能する', () => {
    const { game, input: inp, scenes } = createMockGame();
    const saveMgr = new SaveManager({ storage: createMemoryStorage() });

    // マップ1クリア済み（1-1〜1-5クリア、world-2解放済み）のセーブデータを事前保存
    const seeded = createInitialSaveData();
    seeded.lives = 4;
    seeded.hp = 2;
    seeded.mp = 6;
    seeded.unlockedSpecialSlots = ['special1'];
    seeded.clearedStageIds = ['1-1', '1-2', '1-3', '1-4', '1-5'];
    seeded.unlockedWorldIds = ['world-1', 'world-2'];
    seeded.currentWorldId = 'world-1';
    seeded.currentStageNodeId = '1-2';
    saveMgr.save(seeded);

    const saveSpy = vi.spyOn(saveMgr, 'save');

    const title = new TitleScene(game, 0, saveMgr, false);
    scenes.changeScene(title);
    expect(title.hasContinueOption).toBe(true);
    expect(title.selectedMenuOption).toBe('continue');

    // 「つづきから」で WorldMapScene へ遷移
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(WorldMapScene);
    const mapScene = scenes.activeScene as WorldMapScene;
    expect(mapScene.activeWorldId).toBe('world-1');
    expect(mapScene.selectedStageNodeId).toBe('1-2');
    // マップ1クリア後なのでマップ選択UIが表示される
    expect(mapScene.isWorldSelectVisible).toBe(true);

    // ワールド切替（world-1 → world-2）
    mapScene.cycleWorld(1);
    expect(mapScene.activeWorldId).toBe('world-2');
    expect(mapScene.selectedStageNodeId).toBe('2-1');

    // ステージに挑戦 → 「はじめから」ではないのでステージ開始時にセーブが実行される
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(GameScene);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saveMgr.load()?.currentWorldId).toBe('world-2');
    expect(saveMgr.load()?.currentStageNodeId).toBe('2-1');

    // WorldMapScene の右上「タイトルに戻る」（back入力）で TitleScene へ戻れる
    scenes.changeScene(
      new WorldMapScene(game, {
        saveData: saveMgr.load()!,
        isNewGameSession: false,
        saveManager: saveMgr,
        enableDebugWorld: false,
      }),
    );
    pressAction(inp, scenes, 'back');
    expect(scenes.activeScene).toBeInstanceOf(TitleScene);
  });

  it('開発ビルド時はマップ1未クリアでも WORLD 0 デバッグランドへ切り替えられ、プレイしてもセーブデータを汚さない', () => {
    const { game, input: inp, scenes } = createMockGame();
    const saveMgr = new SaveManager({ storage: createMemoryStorage() });

    const title = new TitleScene(game, 0, saveMgr, true);
    scenes.changeScene(title);
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(StoryScene);
    (scenes.activeScene as StoryScene).skip();

    expect(scenes.activeScene).toBeInstanceOf(WorldMapScene);
    const mapScene = scenes.activeScene as WorldMapScene;
    expect(mapScene.activeWorldId).toBe('world-1');
    expect(mapScene.isWorldSelectVisible).toBe(true);

    // デバッグランド（world-debug）へ切替
    mapScene.cycleWorld(1);
    expect(mapScene.activeWorldId).toBe('world-debug');
    expect(mapScene.selectedStageNodeId).toBe('D-1');

    // D-2 も最初から解放されている
    mapScene.moveSelection(1);
    expect(mapScene.selectedStageNodeId).toBe('D-2');

    // デバッグステージを開始してもセーブデータには保存されない
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(GameScene);
    expect(saveMgr.hasSaveData()).toBe(false);
  });

  it('全ステージクリア後に ResultScene へ遷移し、もう一度遊ぶ／タイトルへ戻るが動作する', () => {
    const { game, input: inp, scenes } = createMockGame();

    // ワールドマップ非連携の単独起動で最終ステージクリア→ResultScene遷移を検証
    const finalStageIdx = STAGES.length - 1;
    const gameScene = new GameScene(game, finalStageIdx);
    scenes.changeScene(gameScene);

    const finalStage = STAGES[finalStageIdx]!;
    pressAction(inp, scenes, 'nextStage');

    expect(scenes.activeScene).toBeInstanceOf(ResultScene);
    expect(finalStage.id).toBe('2-5');

    // ResultScene で右キー（タイトルへもどる選択）→ 決定で TitleScene へ遷移
    pressAction(inp, scenes, 'right');
    pressAction(inp, scenes, 'confirm');

    expect(scenes.activeScene).toBeInstanceOf(TitleScene);
  });

  it('1-5 初回クリア後はクリアムービー（StoryScene）を再生してマップへ戻り、2回目クリア時はスキップされる', () => {
    const { game, input: inp, scenes } = createMockGame();
    const saveMgr = new SaveManager({ storage: createMemoryStorage() });

    const preClearSave = createInitialSaveData();
    preClearSave.clearedStageIds = ['1-1', '1-2', '1-3', '1-4'];
    preClearSave.currentStageNodeId = '1-5';
    saveMgr.save(preClearSave);

    // 1-5 を開始してゴール到達
    const stage15Index = STAGES.findIndex((s) => s.id === '1-5');
    expect(stage15Index).toBeGreaterThanOrEqual(0);
    const gameScene = new GameScene(game, stage15Index, {
      saveData: preClearSave,
      worldId: 'world-1',
      stageNodeId: '1-5',
      isNewGameSession: false,
      saveManager: saveMgr,
      enableDebugWorld: false,
    });
    scenes.changeScene(gameScene);

    // ゴール到達処理を直接トリガーしてクリアモーダルを開く
    (gameScene as unknown as { onReachGoal: () => void }).onReachGoal();
    // クリアモーダルで「マップ2へすすむ ▶」を決定 → world1-clear ストーリーへ遷移
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(StoryScene);
    const clearStory = scenes.activeScene as StoryScene;
    expect(clearStory.storyId).toBe('world1-clear');
    expect(saveMgr.load()?.viewedStoryIds).toContain('world1-clear');

    // ストーリー終了で WorldMapScene へ遷移
    clearStory.skip();
    expect(scenes.activeScene).toBeInstanceOf(WorldMapScene);

    // 2回目の 1-5 クリア時は world1-clear が視聴済みのため直接 WorldMapScene へ戻る
    const secondRun = new GameScene(game, stage15Index, {
      saveData: saveMgr.load()!,
      worldId: 'world-1',
      stageNodeId: '1-5',
      isNewGameSession: false,
      saveManager: saveMgr,
      enableDebugWorld: false,
    });
    scenes.changeScene(secondRun);
    (secondRun as unknown as { onReachGoal: () => void }).onReachGoal();
    pressAction(inp, scenes, 'confirm');
    expect(scenes.activeScene).toBeInstanceOf(WorldMapScene);
  });
});
