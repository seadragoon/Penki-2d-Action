/** 軸並行境界ボックス（Axis-Aligned Bounding Box）の基本矩形インターフェース */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OneWayPlatformRect extends Rect {
  /** 動く足場の場合の前フレーム上面Y座標（上昇中の床とのすれ違い抜け防止用） */
  prevY?: number;
}

/** moveAndSlideAABB の追加衝突オプション */
export interface MoveAndSlideOptions {
  /** 下・横からは通過でき、上から落下した時のみ上面に着地できるすり抜け床リスト */
  oneWayPlatforms?: readonly OneWayPlatformRect[];
  /** true の間はすり抜け床との着地判定を無効化する（下り操作中など） */
  ignoreOneWay?: boolean;
}

/** キネマティック移動＋地形衝突解決の結果 */
export interface KinematicMoveResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  /** すり抜け床のみに接地している場合 true（通常ソリッド床に接地している場合は false） */
  groundedOnOneWay: boolean;
  hitCeiling: boolean;
  hitWallLeft: boolean;
  hitWallRight: boolean;
}

/** 浮動小数点誤差による境界抜け防止用の微小許容値 */
const ONE_WAY_SURFACE_EPSILON = 0.05;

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
 * X軸 → Y軸の軸分離方式で移動と地形（ソリッド＆すり抜け床）との押し戻しを解決する。
 * タイルの継ぎ目での引っかかりを防ぎ、正確な接地判定（grounded / groundedOnOneWay）を得る。
 */
export function moveAndSlideAABB(
  body: Rect,
  vx: number,
  vy: number,
  dt: number,
  solids: readonly Rect[],
  options?: MoveAndSlideOptions,
): KinematicMoveResult {
  let nextX = body.x + vx * dt;
  let nextY = body.y;
  let nextVx = vx;
  let nextVy = vy;

  let groundedOnSolid = false;
  let groundedOnOneWay = false;
  let hitCeiling = false;
  let hitWallLeft = false;
  let hitWallRight = false;

  // 1. X軸の移動とソリッド地形の衝突解決（すり抜け床は横方向の壁判定を持たない）
  const boxX: Rect = {
    x: nextX,
    y: nextY,
    width: body.width,
    height: body.height,
  };

  for (const solid of solids) {
    if (!intersectsAABB(boxX, solid)) continue;

    if (vx > 0) {
      boxX.x = solid.x - body.width;
      hitWallRight = true;
      nextVx = 0;
    } else if (vx < 0) {
      boxX.x = solid.x + solid.width;
      hitWallLeft = true;
      nextVx = 0;
    }
  }
  nextX = boxX.x;

  // 2. Y軸の移動とソリッド地形の衝突解決
  const prevBottom = body.y + body.height;
  nextY = body.y + vy * dt;
  const boxY: Rect = {
    x: nextX,
    y: nextY,
    width: body.width,
    height: body.height,
  };

  for (const solid of solids) {
    if (!intersectsAABB(boxY, solid)) continue;

    if (vy > 0) {
      boxY.y = solid.y - body.height;
      groundedOnSolid = true;
      nextVy = 0;
    } else if (vy < 0) {
      boxY.y = solid.y + solid.height;
      hitCeiling = true;
      nextVy = 0;
    }
  }

  // 3. すり抜け床（One-way Platform）の上面着地解決
  const oneWayPlatforms = options?.oneWayPlatforms;
  if (oneWayPlatforms && oneWayPlatforms.length > 0 && !options?.ignoreOneWay && vy >= 0) {
    for (const plat of oneWayPlatforms) {
      // 水平方向に重なっているか
      const overlapsX = boxY.x < plat.x + plat.width && boxY.x + boxY.width > plat.x;
      if (!overlapsX) continue;

      // 移動前の足元が床の上面以前（上昇中の動く床では前フレーム上面以前）にあり、移動後の足元が上面を越えた場合のみ着地
      const nextBottom = boxY.y + boxY.height;
      const effectivePrevTop = Math.max(plat.y, plat.prevY ?? plat.y);
      if (prevBottom <= effectivePrevTop + ONE_WAY_SURFACE_EPSILON && nextBottom > plat.y) {
        boxY.y = plat.y - body.height;
        nextVy = 0;
        if (!groundedOnSolid) {
          groundedOnOneWay = true;
        } else {
          // より高い位置にすり抜け床があった場合はすり抜け床への接地を優先
          groundedOnSolid = false;
          groundedOnOneWay = true;
        }
      }
    }
  }

  nextY = boxY.y;

  return {
    x: nextX,
    y: nextY,
    vx: nextVx,
    vy: nextVy,
    grounded: groundedOnSolid || groundedOnOneWay,
    groundedOnOneWay: groundedOnOneWay && !groundedOnSolid,
    hitCeiling,
    hitWallLeft,
    hitWallRight,
  };
}
