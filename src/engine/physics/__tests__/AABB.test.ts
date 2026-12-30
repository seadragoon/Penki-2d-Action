import { describe, expect, it } from 'vitest';
import {
  intersectsAABB,
  moveAndSlideAABB,
  resolveHighestPlatformCarry,
  type DynamicPlatformCarrier,
  type Rect,
} from '../AABB';

describe('intersectsAABB', () => {
  it('重なっている2つの矩形で true を返す', () => {
    const a: Rect = { x: 10, y: 10, width: 30, height: 40 };
    const b: Rect = { x: 35, y: 20, width: 20, height: 20 };
    expect(intersectsAABB(a, b)).toBe(true);
  });

  it('辺や角が接しているだけの場合は false を返す（継ぎ目引っかかり防止）', () => {
    const a: Rect = { x: 0, y: 0, width: 32, height: 32 };
    const rightNeighbor: Rect = { x: 32, y: 0, width: 32, height: 32 };
    const bottomNeighbor: Rect = { x: 0, y: 32, width: 32, height: 32 };

    expect(intersectsAABB(a, rightNeighbor)).toBe(false);
    expect(intersectsAABB(a, bottomNeighbor)).toBe(false);
  });
});

describe('moveAndSlideAABB（ソリッド地形）', () => {
  const dt = 1 / 60;

  it('落下中に床へ衝突すると上面に押し戻され grounded が true になる', () => {
    const body: Rect = { x: 100, y: 438, width: 38, height: 64 }; // 下端 = 502（次フレームで 500 の床にめり込む直前）
    const floor: Rect = { x: 0, y: 500, width: 400, height: 50 };

    const res = moveAndSlideAABB(body, 0, 300, dt, [floor]);
    expect(res.y).toBe(500 - 64);
    expect(res.vy).toBe(0);
    expect(res.grounded).toBe(true);
    expect(res.groundedOnOneWay).toBe(false);
  });

  it('右移動中に壁へ衝突すると壁の左側面で停止し hitWallRight が true になる', () => {
    const body: Rect = { x: 160, y: 200, width: 38, height: 64 }; // 右端 = 198
    const wall: Rect = { x: 200, y: 100, width: 32, height: 300 };

    const res = moveAndSlideAABB(body, 300, 0, dt, [wall]); // 160 + 5 = 165 -> 右端 203 > 200
    expect(res.x).toBe(200 - 38);
    expect(res.vx).toBe(0);
    expect(res.hitWallRight).toBe(true);
    expect(res.hitWallLeft).toBe(false);
  });

  it('上昇中に天井へ衝突すると天井の下面で停止し hitCeiling が true になる', () => {
    const body: Rect = { x: 100, y: 122, width: 38, height: 64 };
    const ceiling: Rect = { x: 0, y: 100, width: 300, height: 24 }; // 下面 = 124

    const res = moveAndSlideAABB(body, 0, -300, dt, [ceiling]);
    expect(res.y).toBe(124);
    expect(res.vy).toBe(0);
    expect(res.hitCeiling).toBe(true);
    expect(res.grounded).toBe(false);
  });

  it('隣接する複数タイル床の上を横移動しても継ぎ目に引っかからない', () => {
    const tile1: Rect = { x: 0, y: 500, width: 64, height: 64 };
    const tile2: Rect = { x: 64, y: 500, width: 64, height: 64 };
    const body: Rect = { x: 40, y: 500 - 64, width: 38, height: 64 };

    const res = moveAndSlideAABB(body, 300, 30, dt, [tile1, tile2]);
    expect(res.x).toBeCloseTo(40 + 300 * dt, 5);
    expect(res.hitWallRight).toBe(false);
    expect(res.grounded).toBe(true);
  });
});

describe('moveAndSlideAABB（すり抜け床 One-way Platform）', () => {
  const dt = 1 / 60;
  const bridge: Rect = { x: 100, y: 400, width: 200, height: 16 };

  it('上から落下して足元が上面を横切ると着地し groundedOnOneWay が true になる', () => {
    const body: Rect = { x: 140, y: 400 - 64 - 2, width: 38, height: 64 }; // 下端 = 398
    const res = moveAndSlideAABB(body, 0, 300, dt, [], {
      oneWayPlatforms: [bridge],
    });

    expect(res.y).toBe(400 - 64);
    expect(res.vy).toBe(0);
    expect(res.grounded).toBe(true);
    expect(res.groundedOnOneWay).toBe(true);
  });

  it('下から上へジャンプ中はすり抜け床に頭をぶつけずそのまま通過する', () => {
    const body: Rect = { x: 140, y: 395, width: 38, height: 64 };
    const res = moveAndSlideAABB(body, 0, -400, dt, [], {
      oneWayPlatforms: [bridge],
    });

    expect(res.y).toBeCloseTo(395 - 400 * dt, 5);
    expect(res.vy).toBe(-400);
    expect(res.hitCeiling).toBe(false);
    expect(res.grounded).toBe(false);
  });

  it('足元が床の上面より下にある状態（途中まで重なった状態）で落下しても上にワープ吸着しない', () => {
    const body: Rect = { x: 140, y: 408 - 64, width: 38, height: 64 }; // 下端 = 408 > 400
    const res = moveAndSlideAABB(body, 0, 200, dt, [], {
      oneWayPlatforms: [bridge],
    });

    expect(res.grounded).toBe(false);
    expect(res.y).toBeGreaterThan(408 - 64);
  });

  it('ignoreOneWay が true の間は上から落下してもすり抜けて通過する', () => {
    const body: Rect = { x: 140, y: 400 - 64, width: 38, height: 64 }; // 下端 = 400
    const res = moveAndSlideAABB(body, 0, 120, dt, [], {
      oneWayPlatforms: [bridge],
      ignoreOneWay: true,
    });

    expect(res.grounded).toBe(false);
    expect(res.groundedOnOneWay).toBe(false);
    expect(res.y).toBeGreaterThan(400 - 64);
  });

  it('同じ高さのソリッド床とすり抜け床の両方にまたがっている場合はソリッド接地扱いになる', () => {
    const solid: Rect = { x: 0, y: 400, width: 120, height: 64 };
    const body: Rect = { x: 105, y: 400 - 64, width: 38, height: 64 }; // x=105..143 で両方に重なる

    const res = moveAndSlideAABB(body, 0, 60, dt, [solid], {
      oneWayPlatforms: [bridge],
    });

    expect(res.grounded).toBe(true);
    expect(res.groundedOnOneWay).toBe(false);
  });
});

describe('resolveHighestPlatformCarry（動く床と他の床の接触時の乗り移り）', () => {
  const bridge: Rect = { x: 100, y: 300, width: 200, height: 16 };
  const playerOnBridge: Rect = { x: 160, y: 300 - 64, width: 38, height: 64 };

  it('すり抜け床の上に立っている時に上下移動床が下向きに通過しても連れ去られない', () => {
    const descendingLift: DynamicPlatformCarrier = {
      x: 140,
      y: 302,
      width: 120,
      height: 18,
      prevX: 140,
      prevY: 300,
      deltaX: 0,
      deltaY: 2,
    };

    const carry = resolveHighestPlatformCarry(
      playerOnBridge,
      true,
      [descendingLift],
      [],
      [bridge],
    );
    expect(carry).toBeNull();
  });

  it('すり抜け床の上に立っている時に上下移動床が下から上昇して高くなると、より高い動く床へ乗り移る', () => {
    const ascendingLift: DynamicPlatformCarrier = {
      x: 140,
      y: 298,
      width: 120,
      height: 18,
      prevX: 140,
      prevY: 301,
      deltaX: 0,
      deltaY: -3,
    };

    const carry = resolveHighestPlatformCarry(
      playerOnBridge,
      true,
      [ascendingLift],
      [],
      [bridge],
    );
    expect(carry).not.toBeNull();
    expect(carry!.carrierIndex).toBe(0);
    expect(carry!.dx).toBe(0);
    expect(carry!.dy).toBe(-2); // 300 -> 298 にピタッと合わせる
  });

  it('ジャンプ中（非接地）は動く床と接しても乗り移らない', () => {
    const ascendingLift: DynamicPlatformCarrier = {
      x: 140,
      y: 298,
      width: 120,
      height: 18,
      prevX: 140,
      prevY: 301,
      deltaX: 0,
      deltaY: -3,
    };

    const carry = resolveHighestPlatformCarry(
      playerOnBridge,
      false,
      [ascendingLift],
      [],
      [bridge],
    );
    expect(carry).toBeNull();
  });

  it('下降中のリフトと上昇中のリフトが交差した場合、配列順によらずより高いリフトを優先する', () => {
    const descendingLift: DynamicPlatformCarrier = {
      x: 140,
      y: 302,
      width: 120,
      height: 18,
      prevX: 140,
      prevY: 300,
      deltaX: 0,
      deltaY: 2,
    };
    const ascendingLift: DynamicPlatformCarrier = {
      x: 140,
      y: 298,
      width: 120,
      height: 18,
      prevX: 140,
      prevY: 300,
      deltaX: 0,
      deltaY: -2,
    };

    // 下降リフトが配列の先頭にあっても上昇リフト（高い方）が選ばれる
    const carry = resolveHighestPlatformCarry(
      playerOnBridge,
      true,
      [descendingLift, ascendingLift],
      [],
      [],
    );
    expect(carry).not.toBeNull();
    expect(carry!.carrierIndex).toBe(1);
    expect(carry!.dy).toBe(-2);
  });

  it('下降中の縦移動床と横移動床が同じ位置で交差した場合、より高い横移動床を優先する', () => {
    const descendingLift: DynamicPlatformCarrier = {
      x: 140,
      y: 302,
      width: 120,
      height: 18,
      prevX: 140,
      prevY: 300,
      deltaX: 0,
      deltaY: 2,
    };
    const horizontalLift: DynamicPlatformCarrier = {
      x: 142,
      y: 300,
      width: 120,
      height: 18,
      prevX: 140,
      prevY: 300,
      deltaX: 2,
      deltaY: 0,
    };

    const carry = resolveHighestPlatformCarry(
      playerOnBridge,
      true,
      [descendingLift, horizontalLift],
      [],
      [],
    );
    expect(carry).not.toBeNull();
    expect(carry!.carrierIndex).toBe(1);
    expect(carry!.dx).toBe(2);
    expect(carry!.dy).toBe(0);
  });
});
