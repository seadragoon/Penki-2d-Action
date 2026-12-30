import type { StageItemKind } from '../entities/StageItem';
import {
  buildSemanticsMatrix,
  parseTilemapStage,
  type TileCellSemantics,
  type TilemapStageJson,
} from './TilemapLoader';

/** ステージJSON自動チェックのオプション */
export interface StageValidationOptions {
  /** 配置を禁止するアイテム種別（例: マップ1では ['sword', 'chili'] を禁止） */
  forbiddenItems?: readonly StageItemKind[];
  /** ケーキ（回復アイテム）の最小配置数 */
  minCakes?: number;
  /** ケーキ（回復アイテム）の最大配置数 */
  maxCakes?: number;
  /** スタート(P)・ゴール(G)の真下に足場があることを必須にする（既定: true） */
  requireGroundedSpawnAndGoal?: boolean;
  /** トゲ(^)の真下に足場があることを必須にする（既定: true） */
  requireGroundedSpikes?: boolean;
  /** 地上敵(W/J)の真下に足場があることを必須にする（既定: true） */
  requireGroundedGroundEnemies?: boolean;
  /** 宝箱(T/chest)とチェックポイント(M)の真下に足場があることを必須にする（既定: true） */
  requireGroundedChestsAndCheckpoints?: boolean;
}

export interface StageValidationSummary {
  rows: number;
  cols: number;
  sectionCount: number;
  spawnCount: number;
  goalCount: number;
  itemCounts: Record<StageItemKind, number>;
  chestContents: StageItemKind[];
}

export interface StageValidationResult {
  valid: boolean;
  errors: string[];
  summary: StageValidationSummary;
}

function isSupportCell(cell: TileCellSemantics | undefined): boolean {
  return cell?.type === 'platform';
}

function isSolidCeilingCell(cell: TileCellSemantics | undefined): boolean {
  return (
    cell?.type === 'platform' &&
    cell.oneWay !== true &&
    cell.kind !== 'bridge'
  );
}

/**
 * ステージJSON（`grid` / `sections` / `tiles` / `tiledLayer`）の品質を自動検証する。
 * - 行数・列数の整合性（セクション間の行数・列数ズレ検知）
 * - スタート(P)とゴール(G)の個数（各1つ）および左右順序
 * - 空中浮遊ミス（P / G / トゲ / 地上敵 / 宝箱 / チェックポイントの真下に足場があるか）
 * - 禁止アイテム（例: マップ1での剣・唐辛子）の混入チェック（直置き＆宝箱中身）
 * - ケーキの個数範囲チェック
 */
export function validateTilemapStageJson(
  raw: TilemapStageJson,
  options: StageValidationOptions = {},
): StageValidationResult {
  const errors: string[] = [];
  const itemCounts: Record<StageItemKind, number> = {
    cake: 0,
    mikan: 0,
    sword: 0,
    'doctor-yellow': 0,
    chili: 0,
  };
  const chestContents: StageItemKind[] = [];

  const summary: StageValidationSummary = {
    rows: 0,
    cols: 0,
    sectionCount: raw.sections ? raw.sections.length : 1,
    spawnCount: 0,
    goalCount: 0,
    itemCounts,
    chestContents,
  };

  let matrix: TileCellSemantics[][];
  try {
    matrix = buildSemanticsMatrix(raw);
    parseTilemapStage(raw);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return { valid: false, errors, summary };
  }

  const rows = matrix.length;
  const cols = matrix[0]?.length ?? 0;
  summary.rows = rows;
  summary.cols = cols;

  const requireGroundedSpawnAndGoal = options.requireGroundedSpawnAndGoal ?? true;
  const requireGroundedSpikes = options.requireGroundedSpikes ?? true;
  const requireGroundedGroundEnemies = options.requireGroundedGroundEnemies ?? true;
  const requireGroundedChestsAndCheckpoints =
    options.requireGroundedChestsAndCheckpoints ?? true;

  let spawnCol = -1;
  let goalCol = -1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = matrix[r]![c]!;
      const below = r + 1 < rows ? matrix[r + 1]![c] : undefined;

      if (cell.type === 'spawn') {
        summary.spawnCount++;
        spawnCol = c;
        if (requireGroundedSpawnAndGoal && !isSupportCell(below)) {
          errors.push(`[${raw.id}] スタート(P)が空中浮遊しています (row=${r}, col=${c})`);
        }
      } else if (cell.type === 'goal') {
        summary.goalCount++;
        goalCol = c;
        if (requireGroundedSpawnAndGoal && !isSupportCell(below)) {
          errors.push(`[${raw.id}] ゴール(G)が空中浮遊しています (row=${r}, col=${c})`);
        }
      } else if (cell.type === 'spike') {
        if (requireGroundedSpikes && !isSupportCell(below)) {
          errors.push(`[${raw.id}] トゲ(^)の真下に足場がありません (row=${r}, col=${c})`);
        }
      } else if (
        cell.type === 'enemy' &&
        (cell.kind === 'patrol' ||
          cell.kind === 'jumper' ||
          cell.kind === 'spiky' ||
          cell.kind === 'shooter' ||
          cell.kind === 'mini' ||
          cell.kind === 'ice-armor' ||
          cell.kind === 'shield' ||
          cell.kind === 'heavy')
      ) {
        if (requireGroundedGroundEnemies && !isSupportCell(below)) {
          errors.push(
            `[${raw.id}] 地上敵(${cell.kind})の真下に足場がありません (row=${r}, col=${c})`,
          );
        }
      } else if (cell.type === 'checkpoint') {
        if (requireGroundedChestsAndCheckpoints && !isSupportCell(below)) {
          errors.push(
            `[${raw.id}] チェックポイント(M)の真下に足場がありません (row=${r}, col=${c})`,
          );
        }
      } else if (cell.type === 'chest') {
        chestContents.push(cell.contents);
        if (requireGroundedChestsAndCheckpoints && !isSupportCell(below)) {
          errors.push(`[${raw.id}] 宝箱の真下に足場がありません (row=${r}, col=${c})`);
        }
        const above = r - 1 >= 0 ? matrix[r - 1]![c] : undefined;
        if (isSolidCeilingCell(above)) {
          errors.push(
            `[${raw.id}] 宝箱の真上が塞がっており縦2マス空間がありません (row=${r}, col=${c})`,
          );
        }
      } else if (cell.type === 'item') {
        itemCounts[cell.kind]++;
      }
    }
  }

  // 直接配列指定（items / chests）も集計対象に含める
  if (raw.items) {
    for (const item of raw.items) {
      itemCounts[item.kind]++;
    }
  }
  if (raw.chests) {
    for (const chest of raw.chests) {
      chestContents.push(chest.contents);
    }
  }

  if (!raw.spawnOverride && summary.spawnCount !== 1) {
    errors.push(
      `[${raw.id}] スタート(P)はちょうど1つ必要です（現在: ${summary.spawnCount}個）`,
    );
  }
  if (!raw.goalOverride && summary.goalCount !== 1) {
    errors.push(
      `[${raw.id}] ゴール(G)はちょうど1つ必要です（現在: ${summary.goalCount}個）`,
    );
  }
  if (spawnCol >= 0 && goalCol >= 0 && spawnCol >= goalCol) {
    errors.push(
      `[${raw.id}] スタート(col=${spawnCol})はゴール(col=${goalCol})より左に配置してください`,
    );
  }

  // 禁止アイテムチェック（フィールド直置き＋宝箱中身の両方）
  if (options.forbiddenItems && options.forbiddenItems.length > 0) {
    for (const kind of options.forbiddenItems) {
      if (itemCounts[kind] > 0) {
        errors.push(
          `[${raw.id}] 禁止アイテム "${kind}" がフィールド上に ${itemCounts[kind]} 個配置されています`,
        );
      }
      const inChestCount = chestContents.filter((c) => c === kind).length;
      if (inChestCount > 0) {
        errors.push(
          `[${raw.id}] 禁止アイテム "${kind}" が宝箱の中身に ${inChestCount} 個含まれています`,
        );
      }
    }
  }

  // ケーキ（回復アイテム）個数チェック
  const totalCakes =
    itemCounts.cake + chestContents.filter((c) => c === 'cake').length;
  if (options.minCakes !== undefined && totalCakes < options.minCakes) {
    errors.push(
      `[${raw.id}] ケーキの数が不足しています（最小 ${options.minCakes} 個、現在 ${totalCakes} 個）`,
    );
  }
  if (options.maxCakes !== undefined && totalCakes > options.maxCakes) {
    errors.push(
      `[${raw.id}] ケーキの数が多すぎます（最大 ${options.maxCakes} 個、現在 ${totalCakes} 個）`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    summary,
  };
}
