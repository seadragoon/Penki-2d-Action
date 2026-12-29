import { Container } from 'pixi.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SoundManager } from '../../../engine/audio/SoundManager';
import { Camera2D } from '../../../engine/camera/Camera2D';
import type { Game } from '../../../engine/core/Game';
import { SceneManager } from '../../../engine/core/SceneManager';
import { InputManager } from '../../../engine/input/InputManager';
import { registerDefaultGameSounds } from '../../audio/gameSounds';
import { DEFAULT_KEY_BINDINGS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../config/constants';
import debugBossJson from '../../level/data/debug/debug-boss.json';
import { validateTilemapStageJson } from '../../level/StageValidator';
import { parseTilemapStage, type TilemapStageJson } from '../../level/TilemapLoader';
import { createInitialSaveData } from '../../save/SaveData';
import { GameScene } from '../../scenes/GameScene';
import { DEBUG_WORLD_ID } from '../../world/worlds';
import { BigBossEnemy, MidBossEnemy } from '../BossEnemy';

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

describe('ボス戦システム（Camera2D ロック・BossEnemy・ボスアリーナ）', () => {
  let input: InputManager | null = null;
  let sound: SoundManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
    sound?.destroy();
    sound = null;
  });

  it('Camera2D.lockBounds は指定アリーナ範囲へスクロールを固定し、unlockBounds で解除する', () => {
    const cam = new Camera2D(1280, 720);
    cam.setWorldBounds(5000, 800);
    cam.snapTo(400, 400);
    expect(cam.isLocked).toBe(false);

    // 1画面幅（1280px）のアリーナ [960, 2240] へロック
    cam.lockBounds(960, 2240);
    expect(cam.isLocked).toBe(true);

    // プレイヤーが右端近くへ動いてもカメラは 960 付近に固定される
    for (let i = 0; i < 60; i++) {
      cam.follow(2100, 400, 1 / 60);
    }
    expect(Math.round(cam.x)).toBe(960);

    // ロック解除後は通常の追従に戻る
    cam.unlockBounds();
    expect(cam.isLocked).toBe(false);
    for (let i = 0; i < 60; i++) {
      cam.follow(3200, 400, 1 / 60);
    }
    expect(cam.x).toBeGreaterThan(2000);
  });

  it('MidBossEnemy / BigBossEnemy は被弾無敵時間を持ち、大ボスはHP50%以下で怒り第2形態へ移行する', () => {
    const mid = new MidBossEnemy('mid-1', { x: 400, y: 500 });
    expect(mid.takeDamage(1, 1)).toBe(true);
    // 無敵時間中の即連続ヒットは無効
    expect(mid.takeDamage(1, 1)).toBe(false);
    expect(mid.hp).toBe(mid.maxHp - 1);

    const big = new BigBossEnemy('boss-1', { x: 600, y: 500, maxHp: 10 });
    expect(big.isEnraged).toBe(false);
    // HP を 5 まで削ると怒り第2形態へ移行
    for (let i = 0; i < 5; i++) {
      big.fixedUpdate(0.5, [{ x: 0, y: 600, width: 1200, height: 80 }]);
      expect(big.takeDamage(1, -1)).toBe(true);
    }
    expect(big.hp).toBe(5);
    expect(big.isEnraged).toBe(true);
  });

  it('debug-boss.json が自動バリデーションを通過し、中ボス・大ボスの2アリーナが正しく解決される', () => {
    const raw = debugBossJson as TilemapStageJson;
    const validation = validateTilemapStageJson(raw);
    expect(validation.valid).toBe(true);

    const stage = parseTilemapStage(raw);
    expect(stage.bossArenas).toHaveLength(2);
    expect(stage.bossArenas?.[0]).toMatchObject({
      id: 'debug-mid-boss',
      tier: 'mid-boss',
      minX: 24 * 40,
      maxX: 56 * 40,
    });
    expect(stage.bossArenas?.[1]).toMatchObject({
      id: 'debug-big-boss',
      tier: 'boss',
      minX: 76 * 40,
      maxX: 108 * 40,
    });
  });

  it('GameScene でボスアリーナ進入時にスクロール固定＆ボス出現し、全滅後にロック解除される', () => {
    const stageContainer = new Container();
    const scenes = new SceneManager(stageContainer);
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    sound = new SoundManager();
    registerDefaultGameSounds(sound);

    const mockGame = {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      input,
      sound,
      scenes,
      touch: {
        isTouchDevice: false,
        isPortraitBlocked: false,
        setGameplayControlsVisible: () => {},
      },
    } as unknown as Game;

    const scene = new GameScene(mockGame, 2, {
      saveData: createInitialSaveData(),
      worldId: DEBUG_WORLD_ID,
      stageNodeId: 'D-3',
      isNewGameSession: true,
    });
    scenes.changeScene(scene);

    expect(scene.activeBossArenaId).toBeNull();
    expect(scene.isCameraLocked).toBe(false);

    // プレイヤーを中ボスアリーナのトリガー座標（minX=960 + 180 = 1140）より右へ進める
    const internals = scene as unknown as {
      player: { x: number };
      activeBossArena: { enemies: Array<{ takeDamage: (dmg: number, dir: 1 | -1) => boolean; hp: number }> } | null;
    };
    internals.player.x = 1200;
    scenes.fixedUpdate(1 / 60);

    expect(scene.activeBossArenaId).toBe('debug-mid-boss');
    expect(scene.isCameraLocked).toBe(true);
    expect(internals.activeBossArena?.enemies.length).toBe(1);

    // アリーナ内のボスを撃破するとロック解除される
    const boss = internals.activeBossArena!.enemies[0]!;
    boss.takeDamage(boss.hp, 1);
    scenes.fixedUpdate(1 / 60);

    expect(scene.activeBossArenaId).toBeNull();
    expect(scene.isCameraLocked).toBe(false);
  });

  it('中ボス撃破後にチェックポイントを通過し大ボス戦でミス復帰した場合、中ボスは復活せず大ボスは再挑戦可能になる', () => {
    const stageContainer = new Container();
    const scenes = new SceneManager(stageContainer);
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    sound = new SoundManager();
    registerDefaultGameSounds(sound);

    const mockGame = {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      input,
      sound,
      scenes,
      touch: {
        isTouchDevice: false,
        isPortraitBlocked: false,
        setGameplayControlsVisible: () => {},
      },
    } as unknown as Game;

    const scene = new GameScene(mockGame, 2, {
      saveData: createInitialSaveData(),
      worldId: DEBUG_WORLD_ID,
      stageNodeId: 'D-3',
      isNewGameSession: true,
    });
    scenes.changeScene(scene);

    const internals = scene as unknown as {
      player: { x: number; y: number };
      activeRespawnPos: { x: number; y: number };
      enemies: Array<{ entityId: string; isAlive: boolean; takeDamage: (dmg: number, dir: 1 | -1) => boolean; hp: number }>;
      activeBossArena: { enemies: Array<{ takeDamage: (dmg: number, dir: 1 | -1) => boolean; hp: number }> } | null;
      respawnPlayer: () => void;
    };

    // 1. 中ボスアリーナ進入 → 撃破（撃破ヒットストップ 0.06s 経過後まで進める）
    internals.player.x = 1200;
    scenes.fixedUpdate(1 / 60);
    expect(scene.activeBossArenaId).toBe('debug-mid-boss');
    const midBoss = internals.activeBossArena!.enemies[0]!;
    midBoss.takeDamage(midBoss.hp, 1);
    for (let i = 0; i < 6; i++) {
      scenes.fixedUpdate(1 / 60);
    }
    expect(scene.activeBossArenaId).toBeNull();

    // 2. 中間チェックポイント（col=62 → x=2480）通過を模擬
    internals.activeRespawnPos = { x: 2480, y: 536 };

    // 3. 大ボスアリーナ（minX=3040）進入
    internals.player.x = 3300;
    scenes.fixedUpdate(1 / 60);
    expect(scene.activeBossArenaId).toBe('debug-big-boss');
    expect(scene.isCameraLocked).toBe(true);

    // 4. 大ボス戦でミスしてチェックポイントからリスポーン
    internals.respawnPlayer();

    // ロック解除され、中ボス・大ボスのどちらもフィールドに残っていない（中ボスは復活しない！）
    expect(scene.activeBossArenaId).toBeNull();
    expect(scene.isCameraLocked).toBe(false);
    expect(
      internals.enemies.some((e) => e.entityId.includes('debug-mid-boss')),
    ).toBe(false);
    expect(
      internals.enemies.some((e) => e.entityId.includes('debug-big-boss')),
    ).toBe(false);

    // 5. 再度大ボスアリーナへ入ると大ボス戦を再挑戦できる
    internals.player.x = 3300;
    scenes.fixedUpdate(1 / 60);
    expect(scene.activeBossArenaId).toBe('debug-big-boss');
  });
});
