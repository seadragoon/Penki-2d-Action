import { Container } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import { InputManager } from '../../../engine/input/InputManager';
import type { Rect } from '../../../engine/physics/AABB';
import { DEFAULT_KEY_BINDINGS, PLAYER_CONFIG } from '../../config/constants';
import { Player } from '../Player';
import type { CharacterVisualState, ICharacterVisual } from '../PlayerVisual';

/** WebGLテクスチャに依存しないテスト用軽量ビジュアルモック */
class StubCharacterVisual implements ICharacterVisual {
  public readonly view = new Container();
  public lastState: CharacterVisualState | null = null;

  public update(state: CharacterVisualState): void {
    this.lastState = state;
  }
}

const DT = 1 / 60;

describe('Player（FSM・ジャンプ補助・すり抜け床）', () => {
  let input: InputManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
  });

  function setupTestEnv(): { player: Player; input: InputManager; visual: StubCharacterVisual } {
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    const visual = new StubCharacterVisual();
    const player = new Player(visual);
    return { player, input, visual };
  }

  function stepFrames(
    player: Player,
    inp: InputManager,
    frames: number,
    solids: readonly Rect[],
    oneWays: readonly Rect[] = [],
  ): void {
    for (let i = 0; i < frames; i++) {
      player.fixedUpdate(DT, inp, solids, oneWays);
      inp.endFrame();
    }
  }

  it('着地後に Idle になり、左右入力で Run へ遷移・停止で Idle へ戻る', () => {
    const { player, input: inp } = setupTestEnv();
    const floor: Rect = { x: 0, y: 500, width: 1000, height: 100 };

    player.spawnAt(100, 500 - player.height - 4);
    expect(player.state).toBe('fall');

    stepFrames(player, inp, 10, [floor]);
    expect(player.grounded).toBe(true);
    expect(player.state).toBe('idle');

    // 右入力で Run 状態になる
    inp.setVirtualAction('right', true);
    stepFrames(player, inp, 5, [floor]);
    expect(player.state).toBe('run');
    expect(player.facing).toBe(1);
    expect(player.vx).toBeGreaterThan(0);

    // 入力解除で減速し Idle 状態へ戻る
    inp.setVirtualAction('right', false);
    stepFrames(player, inp, 20, [floor]);
    expect(player.vx).toBe(0);
    expect(player.state).toBe('idle');
  });

  it('可変ジャンプ高度：ボタン長押しの方が短押しより高くジャンプできる', () => {
    const floor: Rect = { x: 0, y: 600, width: 1000, height: 100 };

    // 1. 短押しジャンプ（2フレーム後にボタンを離す）
    const shortEnv = setupTestEnv();
    shortEnv.player.spawnAt(100, 600 - shortEnv.player.height);
    stepFrames(shortEnv.player, shortEnv.input, 2, [floor]);

    shortEnv.input.setVirtualAction('jump', true);
    stepFrames(shortEnv.player, shortEnv.input, 2, [floor]);
    shortEnv.input.setVirtualAction('jump', false);

    let shortMinY = shortEnv.player.y;
    for (let i = 0; i < 45; i++) {
      shortEnv.player.fixedUpdate(DT, shortEnv.input, [floor]);
      shortEnv.input.endFrame();
      shortMinY = Math.min(shortMinY, shortEnv.player.y);
    }
    shortEnv.input.destroy();

    // 2. 長押しジャンプ（頂点まで押しっぱなし）
    const fullEnv = setupTestEnv();
    fullEnv.player.spawnAt(100, 600 - fullEnv.player.height);
    stepFrames(fullEnv.player, fullEnv.input, 2, [floor]);

    fullEnv.input.setVirtualAction('jump', true);
    let fullMinY = fullEnv.player.y;
    for (let i = 0; i < 45; i++) {
      fullEnv.player.fixedUpdate(DT, fullEnv.input, [floor]);
      fullEnv.input.endFrame();
      fullMinY = Math.min(fullMinY, fullEnv.player.y);
    }

    const baseY = 600 - fullEnv.player.height;
    const shortJumpHeight = baseY - shortMinY;
    const fullJumpHeight = baseY - fullMinY;

    expect(shortJumpHeight).toBeGreaterThan(20);
    expect(fullJumpHeight).toBeGreaterThan(shortJumpHeight * 1.8);
  });

  it('コヨーテタイム：足場から踏み外した直後ならジャンプでき、猶予経過後はジャンプできない', () => {
    const ledge: Rect = { x: 0, y: 500, width: 200, height: 100 };

    // A. 踏み外して3フレーム後（0.05秒 < coyoteTime 0.10秒）にジャンプ → 成功
    const okEnv = setupTestEnv();
    okEnv.player.spawnAt(200 - 4, 500 - okEnv.player.height);
    stepFrames(okEnv.player, okEnv.input, 2, [ledge]);
    expect(okEnv.player.grounded).toBe(true);

    okEnv.input.setVirtualAction('right', true);
    // 崖の外に出るまで進める
    while (okEnv.player.grounded) {
      stepFrames(okEnv.player, okEnv.input, 1, [ledge]);
    }
    // 踏み外し後さらに2フレーム経過
    stepFrames(okEnv.player, okEnv.input, 2, [ledge]);
    expect(okEnv.player.state).toBe('fall');

    okEnv.input.setVirtualAction('jump', true);
    stepFrames(okEnv.player, okEnv.input, 1, [ledge]);
    expect(okEnv.player.state).toBe('jump');
    expect(okEnv.player.vy).toBeLessThan(0);
    okEnv.input.destroy();

    // B. 踏み外して10フレーム後（約0.167秒 > coyoteTime 0.10秒）にジャンプ → 不発
    const lateEnv = setupTestEnv();
    lateEnv.player.spawnAt(200 - 4, 500 - lateEnv.player.height);
    stepFrames(lateEnv.player, lateEnv.input, 2, [ledge]);

    lateEnv.input.setVirtualAction('right', true);
    while (lateEnv.player.grounded) {
      stepFrames(lateEnv.player, lateEnv.input, 1, [ledge]);
    }
    const coyoteFrames = Math.ceil(PLAYER_CONFIG.coyoteTime / DT) + 3;
    stepFrames(lateEnv.player, lateEnv.input, coyoteFrames, [ledge]);

    lateEnv.input.setVirtualAction('jump', true);
    stepFrames(lateEnv.player, lateEnv.input, 1, [ledge]);
    expect(lateEnv.player.state).toBe('fall');
    expect(lateEnv.player.vy).toBeGreaterThan(0);
  });

  it('ジャンプバッファ：着地直前に押したジャンプ入力が着地直後に自動発動する', () => {
    const { player, input: inp } = setupTestEnv();
    const floor: Rect = { x: 0, y: 500, width: 600, height: 100 };

    // 床の少し上（約3フレームで着地する高さ）から落下させる
    player.spawnAt(100, 500 - player.height - 14);
    player.vy = 260;

    // 空中で先行ジャンプ入力を入れる
    inp.setVirtualAction('jump', true);
    stepFrames(player, inp, 1, [floor]);
    expect(player.grounded).toBe(false);

    // そのまま数フレーム進めると着地と同時に自動でジャンプ状態へ移行する
    let jumpedAfterLanding = false;
    for (let i = 0; i < 6; i++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
      if (player.state === 'jump' && player.vy < -500) {
        jumpedAfterLanding = true;
        break;
      }
    }
    expect(jumpedAfterLanding).toBe(true);
  });

  it('すり抜け床：下から飛び乗ることができ、「下＋ジャンプ」で下へ降りられる', () => {
    const { player, input: inp } = setupTestEnv();
    const floor: Rect = { x: 0, y: 600, width: 600, height: 100 };
    const bridge: Rect = { x: 50, y: 510, width: 300, height: 16 };

    // 地面に着地させる
    player.spawnAt(120, 600 - player.height);
    stepFrames(player, inp, 2, [floor], [bridge]);
    expect(player.grounded).toBe(true);
    expect(player.groundedOnOneWay).toBe(false);

    // 地面からジャンプして上にあるすり抜け床へ飛び乗る
    inp.setVirtualAction('jump', true);
    stepFrames(player, inp, 45, [floor], [bridge]);
    inp.setVirtualAction('jump', false);

    expect(player.grounded).toBe(true);
    expect(player.groundedOnOneWay).toBe(true);
    expect(player.y).toBe(510 - player.height);

    // すり抜け床の上で「下＋ジャンプ」を押すと床をすり抜けて下の地面へ降りる
    inp.setVirtualAction('down', true);
    inp.setVirtualAction('jump', true);
    stepFrames(player, inp, 1, [floor], [bridge]);

    expect(player.grounded).toBe(false);
    expect(player.state).toBe('fall');
    expect(player.y).toBeGreaterThan(510 - player.height);

    inp.setVirtualAction('down', false);
    inp.setVirtualAction('jump', false);
    stepFrames(player, inp, 30, [floor], [bridge]);
    expect(player.grounded).toBe(true);
    expect(player.groundedOnOneWay).toBe(false);
    expect(player.y).toBe(600 - player.height);
  });
});
