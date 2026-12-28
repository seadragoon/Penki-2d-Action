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
});
