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

/** 動く床のキャリー解決に渡す動的足場スナップショット（移動更新後の状態） */
export interface DynamicPlatformCarrier extends Rect {
  prevX: number;
  prevY: number;
  deltaX: number;
  deltaY: number;
  /** 前フレーム上面との乗り判定許容誤差 (px, 省略時 3) */
  rideTolerance?: number;
}

/** 動的足場からの追従移動（キャリー）解決結果 */
export interface PlatformCarryResult {
  dx: number;
  dy: number;
  /** 採用された動的足場のインデックス */
  carrierIndex: number;
}

/**
 * 接地中（ジャンプしていない）エンティティに対し、現在乗っている・または今フレームで接した
 * すべての床（静的床＋動的足場）のうち「最も高い床（Y座標が最小）」を優先して追従移動量を算出する。
 *
 * - 上下移動床が他の床（すり抜け床・ソリッド床・別リフト）より低くなる（下降する）場合、
 *   より高い床が残っていればそちらを優先し、下降床へ連れ去られないようにする。
 * - 上下移動床が下から上昇して他の床を追い越す（高くなる）場合、
 *   ジャンプ中でなければ上昇床の上面へ乗り移る。
 */
export function resolveHighestPlatformCarry(
  entityBounds: Rect,
  isGrounded: boolean,
  dynamicPlatforms: readonly DynamicPlatformCarrier[],
  staticSolids: readonly Rect[],
  staticOneWayPlatforms: readonly Rect[] = [],
): PlatformCarryResult | null {
  if (!isGrounded || dynamicPlatforms.length === 0) {
    return null;
  }

  const entityBottom = entityBounds.y + entityBounds.height;
  const staticSurfaceTolerance = 0.5;

  // 1. 現在エンティティが直接乗っている静的床の中で最も高い（Yが小さい）上面を探す
  let bestStaticTopY = Number.POSITIVE_INFINITY;
  const checkStaticList = (list: readonly Rect[]): void => {
    for (const plat of list) {
      const overlapsX =
        entityBounds.x < plat.x + plat.width &&
        entityBounds.x + entityBounds.width > plat.x;
      if (!overlapsX) continue;
      if (Math.abs(entityBottom - plat.y) <= staticSurfaceTolerance) {
        if (plat.y < bestStaticTopY) {
          bestStaticTopY = plat.y;
        }
      }
    }
  };
  checkStaticList(staticSolids);
  checkStaticList(staticOneWayPlatforms);

  // 2. 乗っていた動的足場、または下から上昇して足元をすくい上げた動的足場の中で最も高いものを探す
  let bestIndex = -1;
  let bestY = Number.POSITIVE_INFINITY;
  let bestDeltaY = Number.POSITIVE_INFINITY;

  for (let i = 0; i < dynamicPlatforms.length; i++) {
    const dp = dynamicPlatforms[i]!;
    const rideTol = dp.rideTolerance ?? 3;

    const wasRiding =
      entityBounds.x + 2 < dp.prevX + dp.width &&
      entityBounds.x + entityBounds.width - 2 > dp.prevX &&
      Math.abs(entityBottom - dp.prevY) <= rideTol;

    const scoopedFromBelow =
      dp.deltaY < 0 &&
      entityBounds.x < dp.x + dp.width &&
      entityBounds.x + entityBounds.width > dp.x &&
      entityBottom <= dp.prevY + staticSurfaceTolerance &&
      dp.y <= entityBottom + ONE_WAY_SURFACE_EPSILON;

    if (!wasRiding && !scoopedFromBelow) continue;

    if (dp.y < bestY || (dp.y === bestY && dp.deltaY < bestDeltaY)) {
      bestIndex = i;
      bestY = dp.y;
      bestDeltaY = dp.deltaY;
    }
  }

  if (bestIndex === -1) {
    return null;
  }

  const chosen = dynamicPlatforms[bestIndex]!;

  // 3. 静的床の方が高い（または同じ高さで動的足場が下降している）場合は静的床に留まる
  if (
    bestStaticTopY < chosen.y - ONE_WAY_SURFACE_EPSILON ||
    (Math.abs(bestStaticTopY - chosen.y) <= ONE_WAY_SURFACE_EPSILON &&
      chosen.deltaY > 0)
  ) {
    return null;
  }

  const dx = chosen.deltaX;
  const dy = chosen.y - entityBottom;
  if (dx === 0 && dy === 0) {
    return null;
  }

  return {
    dx,
    dy,
    carrierIndex: bestIndex,
  };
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
