import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FloatingTextSystem } from '../FloatingTextSystem';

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

describe('FloatingTextSystem（頭上1UPポップアップ等）', () => {
  it('テキスト生成後に上方向へ浮かび上がり、lifetime 経過後に自動消滅する', () => {
    const system = new FloatingTextSystem();
    expect(system.activeCount).toBe(0);

    system.spawn({
      text: '1UP',
      x: 300,
      y: 200,
      lifetime: 0.5,
      riseSpeed: 60,
    });
    expect(system.activeCount).toBe(1);

    const label = system.container.children[0]!;
    const initialY = label.position.y;

    // 中間時点では上昇しておりまだ表示中
    system.update(0.25);
    expect(system.activeCount).toBe(1);
    expect(label.position.y).toBeLessThan(initialY);

    // 寿命超過後に自動破棄される
    system.update(0.3);
    expect(system.activeCount).toBe(0);
    expect(system.container.children).toHaveLength(0);
  });

  it('clear() で表示中のポップアップを即座に破棄する', () => {
    const system = new FloatingTextSystem();
    system.spawn({ text: '1UP', x: 100, y: 100, lifetime: 1.0 });
    expect(system.activeCount).toBe(1);

    system.clear();
    expect(system.activeCount).toBe(0);
    expect(system.container.children).toHaveLength(0);
  });
});
