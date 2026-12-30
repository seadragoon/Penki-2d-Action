import { describe, expect, it } from 'vitest';
import type { PlatformData } from '../StageTypes';
import { computeExposedGroundTopSegments } from '../StageView';

describe('StageView: 地面(ground)の露出上面判定', () => {
  it('真上に別の ground が全面重なっている下段 ground は露出上面が空になる', () => {
    const upper: PlatformData = { x: 0, y: 600, width: 600, height: 40, kind: 'ground' };
    const lower: PlatformData = { x: 0, y: 640, width: 600, height: 120, kind: 'ground' };

    expect(computeExposedGroundTopSegments(upper, [upper, lower])).toEqual([
      { startX: 0, endX: 600 },
    ]);
    expect(computeExposedGroundTopSegments(lower, [upper, lower])).toEqual([]);
  });

  it('段差・凸地形で上段 ground が部分的に乗っている場合、覆われていない左右の区間だけ露出する', () => {
    const hillTop: PlatformData = { x: 160, y: 560, width: 160, height: 40, kind: 'ground' };
    const baseGround: PlatformData = { x: 0, y: 600, width: 480, height: 200, kind: 'ground' };

    expect(computeExposedGroundTopSegments(baseGround, [hillTop, baseGround])).toEqual([
      { startX: 0, endX: 160 },
      { startX: 320, endX: 480 },
    ]);
  });

  it('離れた高さの ground は露出判定に影響しない', () => {
    const ceiling: PlatformData = { x: 0, y: 400, width: 400, height: 40, kind: 'ground' };
    const floor: PlatformData = { x: 0, y: 600, width: 400, height: 80, kind: 'ground' };

    expect(computeExposedGroundTopSegments(floor, [ceiling, floor])).toEqual([
      { startX: 0, endX: 400 },
    ]);
  });
});
