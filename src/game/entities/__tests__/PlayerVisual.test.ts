import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { PenguinSpriteVisual } from '../PlayerVisual';

function createSizedTexture(width: number, height: number): Texture {
  return new Texture({
    source: {
      width,
      height,
      pixelWidth: width,
      pixelHeight: height,
      style: {},
    } as never,
  });
}

describe('PenguinSpriteVisual（右向き・左向き専用テクスチャ切替とサイズ正規化）', () => {
  it('左向き専用テクスチャがある場合は反転せず左向き画像へ切り替え、表示高さを揃える', () => {
    const rightDown = createSizedTexture(114, 180);
    const rightUp = createSizedTexture(114, 180);
    // 元画像サイズが異なる左向きテクスチャでも targetHeight に正規化されるか検証
    const leftDown = createSizedTexture(240, 360);
    const leftUp = createSizedTexture(240, 360);

    const visual = new PenguinSpriteVisual(
      {
        wingDown: rightDown,
        wingUp: rightUp,
        leftWingDown: leftDown,
        leftWingUp: leftUp,
      },
      76,
    );

    const bodyMotion = visual.view.children[1] as Container;
    const sprite = bodyMotion.children[0] as Sprite;

    // 1. 右向き待機 → rightDown, 正のスケール
    visual.update({ facing: 1, vx: 0, vy: 0, grounded: true, state: 'idle' }, 1 / 60);
    expect(sprite.texture).toBe(rightDown);
    expect(bodyMotion.scale.x).toBeGreaterThan(0);
    expect(sprite.height).toBeCloseTo(76, 3);

    // 2. 左向き待機 → leftDown, 反転なし（正のスケール）、表示高さ 76 に一致
    visual.update({ facing: -1, vx: 0, vy: 0, grounded: true, state: 'idle' }, 1 / 60);
    expect(sprite.texture).toBe(leftDown);
    expect(bodyMotion.scale.x).toBeGreaterThan(0);
    expect(sprite.height).toBeCloseTo(76, 3);

    // 3. 左向きジャンプ上昇 → leftUp
    visual.update({ facing: -1, vx: -200, vy: -500, grounded: false, state: 'jump' }, 1 / 60);
    expect(sprite.texture).toBe(leftUp);
    expect(bodyMotion.scale.x).toBeGreaterThan(0);
    expect(sprite.height).toBeCloseTo(76, 3);
  });

  it('左向き専用テクスチャが未指定の場合は右向きテクスチャを水平反転してフォールバックする', () => {
    const rightDown = createSizedTexture(114, 180);
    const rightUp = createSizedTexture(114, 180);

    const visual = new PenguinSpriteVisual({ wingDown: rightDown, wingUp: rightUp }, 76);
    const bodyMotion = visual.view.children[1]!;

    visual.update({ facing: -1, vx: 0, vy: 0, grounded: true, state: 'idle' }, 1 / 60);
    expect(bodyMotion.scale.x).toBeLessThan(0);
  });
});
