/** 軸並行境界ボックス（Axis-Aligned Bounding Box）の基本矩形インターフェース */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** キネマティック移動＋地形衝突解決の結果 */
export interface KinematicMoveResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  hitCeiling: boolean;
  hitWallLeft: boolean;
  hitWallRight: boolean;
}

/** 2つの矩形が重なっているか判定する（境界接触のみの場合は false） */
export function intersectsAABB(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * X軸 → Y軸の軸分離方式で移動とソリッド地形との押し戻しを解決する。
 * タイルの継ぎ目での引っかかりを防ぎ、正確な接地判定（grounded）を得る。
 */
export function moveAndSlideAABB(
  body: Rect,
  vx: number,
  vy: number,
  dt: number,
  solids: readonly Rect[],
): KinematicMoveResult {
  let nextX = body.x + vx * dt;
  let nextY = body.y;
  let nextVx = vx;
  let nextVy = vy;

  let grounded = false;
  let hitCeiling = false;
  let hitWallLeft = false;
  let hitWallRight = false;

  // 1. X軸の移動と衝突解決
  const boxX: Rect = {
    x: nextX,
    y: nextY,
    width: body.width,
    height: body.height,
  };

  for (const solid of solids) {
    if (!intersectsAABB(boxX, solid)) continue;

    if (nextVx > 0) {
      boxX.x = solid.x - body.width;
      hitWallRight = true;
    } else if (nextVx < 0) {
      boxX.x = solid.x + solid.width;
      hitWallLeft = true;
    }
    nextVx = 0;
  }
  nextX = boxX.x;

  // 2. Y軸の移動と衝突解決
  nextY = body.y + vy * dt;
  const boxY: Rect = {
    x: nextX,
    y: nextY,
    width: body.width,
    height: body.height,
  };

  for (const solid of solids) {
    if (!intersectsAABB(boxY, solid)) continue;

    if (nextVy > 0) {
      boxY.y = solid.y - body.height;
      grounded = true;
    } else if (nextVy < 0) {
      boxY.y = solid.y + solid.height;
      hitCeiling = true;
    }
    nextVy = 0;
  }
  nextY = boxY.y;

  return {
    x: nextX,
    y: nextY,
    vx: nextVx,
    vy: nextVy,
    grounded,
    hitCeiling,
    hitWallLeft,
    hitWallRight,
  };
}
