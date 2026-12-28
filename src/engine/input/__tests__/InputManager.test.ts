import { afterEach, describe, expect, it } from 'vitest';
import { InputManager } from '../InputManager';

describe('InputManager', () => {
  let input: InputManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
  });

  it('キーボードの押下瞬間・押下中・離した瞬間と endFrame リセットを正しく追跡する', () => {
    input = new InputManager({
      left: ['ArrowLeft', 'KeyA'],
      right: ['ArrowRight', 'KeyD'],
      jump: ['Space'],
    });

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    expect(input.isDown('jump')).toBe(true);
    expect(input.isJustPressed('jump')).toBe(true);
    expect(input.isJustReleased('jump')).toBe(false);

    // リピート keydown では isJustPressed が再発火しない
    input.endFrame();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    expect(input.isDown('jump')).toBe(true);
    expect(input.isJustPressed('jump')).toBe(false);

    // キーを離したフレームだけ isJustReleased が true になる
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    expect(input.isDown('jump')).toBe(false);
    expect(input.isJustReleased('jump')).toBe(true);

    input.endFrame();
    expect(input.isJustReleased('jump')).toBe(false);
  });

  it('getAxis と仮想コントローラー入力（setVirtualAction）を統合して判定する', () => {
    input = new InputManager({
      left: ['ArrowLeft'],
      right: ['ArrowRight'],
      jump: ['Space'],
    });

    expect(input.getAxis('left', 'right')).toBe(0);

    input.setVirtualAction('right', true);
    expect(input.getAxis('left', 'right')).toBe(1);
    expect(input.isJustPressed('right')).toBe(true);

    // 左右同時入力時は相殺して 0 になる
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }));
    expect(input.getAxis('left', 'right')).toBe(0);

    input.releaseAllVirtualActions();
    expect(input.getAxis('left', 'right')).toBe(-1);

    // blur イベントで全入力が安全にクリアされる
    window.dispatchEvent(new Event('blur'));
    expect(input.getAxis('left', 'right')).toBe(0);
    expect(input.isDown('left')).toBe(false);
  });
});
