import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { Camera2D } from '../Camera2D';

describe('Camera2D', () => {
  it('ステージ境界（0 〜 worldSize - viewportSize）を超えないようにクランプする', () => {
    const cam = new Camera2D(1280, 720);
    cam.setWorldBounds(2800, 800);

    // 左端・上端付近ではマイナス座標にならない
    cam.snapTo(50, 50);
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);

    // 右端・下端付近では上限で止まる
    cam.snapTo(2750, 790);
    expect(cam.x).toBe(2800 - 1280);
    expect(cam.y).toBe(800 - 720);
  });

  it('follow で目標位置へ滑らかに近づき、applyTo でコンテナ座標を逆オフセットする', () => {
    const cam = new Camera2D(1280, 720);
    cam.setWorldBounds(3000, 1000);
    cam.snapTo(640, 400);

    const initialX = cam.x;
    cam.follow(1400, 500, 1 / 60);
    expect(cam.x).toBeGreaterThan(initialX);
    expect(cam.x).toBeLessThan(1400 - 640);

    const world = new Container();
    cam.applyTo(world);
    expect(world.position.x).toBeCloseTo(-cam.x);
    expect(world.position.y).toBeCloseTo(-cam.y);
  });

  it('shake で論理座標を汚さずに描画オフセットを揺らし、時間経過で減衰停止する', () => {
    const cam = new Camera2D(1280, 720);
    cam.setWorldBounds(3000, 1000);
    cam.snapTo(1000, 500);

    const baseCamX = cam.x;
    const baseCamY = cam.y;

    cam.shake(8, 0.2);
    expect(cam.isShaking).toBe(true);

    cam.updateShake(0.03);
    expect(cam.x).toBe(baseCamX);
    expect(cam.y).toBe(baseCamY);
    expect(Math.hypot(cam.shakeOffsetX, cam.shakeOffsetY)).toBeGreaterThan(0);

    const world = new Container();
    cam.applyTo(world);
    expect(world.position.x).toBeCloseTo(-baseCamX + cam.shakeOffsetX);
    expect(world.position.y).toBeCloseTo(-baseCamY + cam.shakeOffsetY);

    // 持続時間を超えるとシェイクが完全停止しオフセット 0 に戻る
    cam.updateShake(0.25);
    expect(cam.isShaking).toBe(false);
    expect(cam.shakeOffsetX).toBe(0);
    expect(cam.shakeOffsetY).toBe(0);
  });
});
