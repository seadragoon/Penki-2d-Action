import { afterEach, describe, expect, it } from 'vitest';
import { InputManager } from '../InputManager';
import { TouchControls } from '../TouchControls';

describe('TouchControls', () => {
  let input: InputManager | null = null;
  let touch: TouchControls | null = null;

  afterEach(() => {
    touch?.destroy();
    input?.destroy();
    touch = null;
    input = null;
  });

  function createControls() {
    input = new InputManager({});
    touch = new TouchControls(input, document.body);
    return {
      fire: document.querySelector('.action-btn--fire') as HTMLDivElement,
      ice: document.querySelector('.action-btn--ice') as HTMLDivElement,
      thunder: document.querySelector('.action-btn--thunder') as HTMLDivElement,
    };
  }

  function readLabel(btn: HTMLElement): { key: string | null; sub: string | null } {
    return {
      key: btn.querySelector('.action-btn__key')?.textContent ?? null,
      sub: btn.querySelector('.action-btn__sub')?.textContent ?? null,
    };
  }

  it('初期状態では炎・氷・雷ボタンが何の能力か分からないロック表示（🔒 / ???）になっている', () => {
    const { fire, ice, thunder } = createControls();

    for (const btn of [fire, ice, thunder]) {
      expect(btn.classList.contains('is-locked')).toBe(true);
      expect(readLabel(btn)).toEqual({ key: '🔒', sub: '???' });
    }
  });

  it('setSpecialButtonsState で習得済みのボタンのみアイコンと属性名が表示され、未習得はロック表示を維持する', () => {
    const { fire, ice, thunder } = createControls();

    touch!.setSpecialButtonsState({
      special1Unlocked: true,
      special1Ready: true,
      special2Unlocked: false,
      special2Ready: false,
      special3Unlocked: false,
      special3Ready: false,
    });

    expect(fire.classList.contains('is-locked')).toBe(false);
    expect(fire.classList.contains('is-depleted')).toBe(false);
    expect(readLabel(fire)).toEqual({ key: '🔥', sub: '炎' });

    expect(ice.classList.contains('is-locked')).toBe(true);
    expect(readLabel(ice)).toEqual({ key: '🔒', sub: '???' });

    expect(thunder.classList.contains('is-locked')).toBe(true);
    expect(readLabel(thunder)).toEqual({ key: '🔒', sub: '???' });

    // MP不足の解放済みボタンはアイコンを表示しつつ is-depleted が付く
    touch!.setSpecialButtonsState({
      special1Unlocked: true,
      special1Ready: false,
      special2Unlocked: true,
      special2Ready: true,
      special3Unlocked: true,
      special3Ready: false,
    });

    expect(fire.classList.contains('is-depleted')).toBe(true);
    expect(readLabel(fire)).toEqual({ key: '🔥', sub: '炎' });
    expect(ice.classList.contains('is-locked')).toBe(false);
    expect(readLabel(ice)).toEqual({ key: '❄', sub: '氷' });
    expect(thunder.classList.contains('is-locked')).toBe(false);
    expect(thunder.classList.contains('is-depleted')).toBe(true);
    expect(readLabel(thunder)).toEqual({ key: '⚡', sub: '雷' });

    // 再ロックされると再び何の能力か分からない表示へ戻る
    touch!.setSpecialButtonsState({
      special1Unlocked: false,
      special1Ready: false,
      special2Unlocked: false,
      special2Ready: false,
      special3Unlocked: false,
      special3Ready: false,
    });

    for (const btn of [fire, ice, thunder]) {
      expect(btn.classList.contains('is-locked')).toBe(true);
      expect(readLabel(btn)).toEqual({ key: '🔒', sub: '???' });
    }
  });
});
