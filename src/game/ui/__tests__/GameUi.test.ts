import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../../../engine/input/InputManager';
import { DEFAULT_KEY_BINDINGS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../config/constants';
import { formatHudTime, formatScore, GameHud } from '../GameHud';
import { GameOverModal } from '../GameOverModal';
import { PauseModal } from '../PauseModal';
import { computeStageProgressRatio } from '../../scenes/GameScene';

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

describe('UI / HUD レイヤー（GameHud / PauseModal / GameOverModal）', () => {
  let input: InputManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
  });

  it('formatScore と formatHudTime がゼロ埋め・時間表記を正しく整形する', () => {
    expect(formatScore(0)).toBe('000000');
    expect(formatScore(350)).toBe('000350');
    expect(formatScore(1234567)).toBe('1234567');
    expect(formatHudTime(72.89)).toBe('01:12.8');
  });

  it('GameHud: HP増減・残機・スコア・進行バー更新が例外なく動作する', () => {
    let pauseClicked = false;
    const hud = new GameHud({
      onPauseClick: () => {
        pauseClicked = true;
      },
    });

    hud.update(
      {
        stageTitle: 'Stage 1: Test (1/2)',
        hp: 3,
        maxHp: 3,
        lives: 3,
        score: 0,
        elapsedSec: 10.5,
        retries: 0,
        progressRatio: 0.25,
        checkpoints: [{ ratio: 0.5, activated: false }],
        hasReachedCheckpoint: false,
        isTouchDevice: false,
      },
      1 / 60,
    );

    // 被弾（HP 3→1）・スコア加算・チェックポイント通過・タッチモード切替
    hud.update(
      {
        stageTitle: 'Stage 1: Test (1/2)',
        hp: 1,
        maxHp: 3,
        lives: 2,
        score: 450,
        elapsedSec: 25.2,
        retries: 1,
        progressRatio: 0.65,
        checkpoints: [{ ratio: 0.5, activated: true }],
        hasReachedCheckpoint: true,
        isTouchDevice: true,
        hasSword: true,
        hasMpGauge: true,
        mp: 7,
        maxMp: 10,
        mikanPowerRemaining: 5.4,
      },
      1 / 60,
    );

    expect(pauseClicked).toBe(false);
    expect(hud.view.children.length).toBeGreaterThan(0);
  });

  it('PauseModal: キーボード選択で resume / world-map / title の各アクションを返す', () => {
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    const modal = new PauseModal({
      screenWidth: SCREEN_WIDTH,
      screenHeight: SCREEN_HEIGHT,
      onAction: () => {},
    });

    expect(modal.isOpen).toBe(false);
    modal.open({
      stageName: 'Stage 1',
      score: 500,
      elapsedSec: 30,
      lives: 3,
      hasReachedCheckpoint: true,
      isTouchDevice: false,
    });
    expect(modal.isOpen).toBe(true);

    // 初期選択 (index 0) は resume
    input.setVirtualAction('confirm', true);
    expect(modal.handleInput(input)).toBe('resume');
    input.endFrame();
    input.setVirtualAction('confirm', false);

    // 右キー1回 (index 1) で world-map
    input.setVirtualAction('right', true);
    expect(modal.handleInput(input)).toBeNull();
    input.endFrame();
    input.setVirtualAction('right', false);

    input.setVirtualAction('confirm', true);
    expect(modal.handleInput(input)).toBe('world-map');
    input.endFrame();
    input.setVirtualAction('confirm', false);

    // さらに右キー1回 (index 2) で title
    input.setVirtualAction('right', true);
    expect(modal.handleInput(input)).toBeNull();
    input.endFrame();
    input.setVirtualAction('right', false);

    input.setVirtualAction('confirm', true);
    expect(modal.handleInput(input)).toBe('title');
    input.endFrame();
    input.setVirtualAction('confirm', false);

    modal.close();
    expect(modal.isOpen).toBe(false);
  });

  it('GameOverModal: 再挑戦とタイトル帰還をキーボードで選択できる', () => {
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    const modal = new GameOverModal({
      screenWidth: SCREEN_WIDTH,
      screenHeight: SCREEN_HEIGHT,
      onAction: () => {},
    });

    modal.open({ stageName: 'Stage 2', score: 900, elapsedSec: 48 });
    expect(modal.view.visible).toBe(true);

    // 初期選択は retry-stage
    input.setVirtualAction('confirm', true);
    expect(modal.handleInput(input)).toBe('retry-stage');
    input.endFrame();
    input.setVirtualAction('confirm', false);

    // 右キーで title へ切り替え
    input.setVirtualAction('right', true);
    expect(modal.handleInput(input)).toBeNull();
    input.endFrame();
    input.setVirtualAction('right', false);

    input.setVirtualAction('confirm', true);
    expect(modal.handleInput(input)).toBe('title');
    input.endFrame();
  });

  it('computeStageProgressRatio: 縦長ステージでは Y 座標（縦方向）で進行度とチェックポイント比率を計算する', () => {
    const verticalStage = {
      width: 1280,
      height: 3840,
      spawn: { x: 120, y: 3632 }, // 足元 = 3632 + 48 = 3680
      goal: { x: 1080, y: 196, width: 48, height: 84 }, // 足元 = 196 + 84 = 280
    };

    // スタート地点では横移動しても 0（縦に進んでいないため）
    expect(computeStageProgressRatio(verticalStage, 120, 3680, 48)).toBe(0);
    expect(computeStageProgressRatio(verticalStage, 1080, 3680, 48)).toBe(0);

    // ちょうど中間高さ（足元 = 1980）で 0.5
    expect(computeStageProgressRatio(verticalStage, 600, 1980, 48)).toBeCloseTo(0.5, 5);

    // ゴール高さ（足元 = 280）で 1.0
    expect(computeStageProgressRatio(verticalStage, 1080, 280, 48)).toBe(1);

    // 横長ステージでは従来通り X 座標で計算する
    const horizontalStage = {
      width: 8320,
      height: 800,
      spawn: { x: 120, y: 552 },
      goal: { x: 8120, y: 516, width: 48, height: 84 },
    };
    expect(computeStageProgressRatio(horizontalStage, 4120, 552, 48)).toBeCloseTo(0.5, 5);
  });
});
