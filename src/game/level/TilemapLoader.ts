import { ENEMY_CONFIG, PLAYER_CONFIG } from '../config/constants';
import type { EnemyKind } from '../entities/Enemy';
import type { EnemySpawnData } from '../entities/EnemyTypes';
import type {
  PlatformData,
  PlatformKind,
  StageData,
  StageMarker,
  StageThemeId,
} from './StageTypes';

/** デフォルトの1タイルサイズ (px) — 1280x720 がちょうど 32x18 タイルに割り切れる値 */
export const DEFAULT_TILE_SIZE = 40;

/** ゴールフラッグの標準当たり判定サイズ (px) */
export const DEFAULT_GOAL_WIDTH = 48;
export const DEFAULT_GOAL_HEIGHT = 84;

/** テーマごとのデフォルト空背景色 */
const THEME_DEFAULT_SKY_COLOR: Record<StageThemeId, number> = {
  'pastel-sky': 0x8be0ff,
  'dream-twilight': 0x6467f2,
};

/**
 * 文字グリッド（`grid: string[]`）または数値タイル配列（`tiles: number[][]` / Tiled形式1次元 `data`）から
 * StageData を構築するための JSON マップ定義フォーマット。
 *
 * デフォルト文字凡例:
 * - `.` / ` ` : 空白
 * - `#` : 地面ブロック (`ground`)
 * - `=` : 浮きキャンディ/氷ブロック (`ice`)
 * - `B` : 積み木・壁ブロック (`stone`)
 * - `-` : すり抜け床 (`bridge`, `oneWay: true`)
 * - `P` : プレイヤースポーン地点
 * - `G` : ゴール地点
 * - `W` : 往復パトロール型の敵 (`patrol`)
 * - `J` : ジャンプ型の敵 (`jumper`)
 * - `F` : サイン波飛行型の敵 (`flyer`)
 *
 * デフォルト数値タイルID（Tiled Map Editor 等の数値レイヤー互換）:
 * - `0` : 空白
 * - `1` : `ground`
 * - `2` : `ice`
 * - `3` : `stone`
 * - `4` : `bridge` (one-way)
 * - `5` : 敵 `patrol`
 * - `6` : 敵 `jumper`
 * - `7` : 敵 `flyer`
 * - `8` : プレイヤースポーン地点
 * - `9` : ゴール地点
 */
export interface TilemapStageJson {
  id: string;
  name: string;
  tileSize?: number;
  theme?: StageThemeId;
  /** "#8be0ff" または "0x8be0ff" または数値での背景色指定（省略時は theme の標準色） */
  skyColor?: number | string;
  /** 文字列の行配列で記述する2Dタイルマップ */
  grid?: readonly string[];
  /** 2次元数値配列で記述するタイルマップ */
  tiles?: readonly (readonly number[])[];
  /** Tiled Map Editor 風の1次元タイル配列＋列数指定 */
  tiledLayer?: {
    cols: number;
    rows: number;
    data: readonly number[];
  };
  /** 任意のカスタム文字凡例（追加マーカー等） */
  legend?: Record<string, TileCellSemantics>;
  /** マーカーを使わず座標を直接上書きしたい場合のオプション */
  spawnOverride?: { x: number; y: number };
  goalOverride?: { x: number; y: number; width?: number; height?: number };
  /** 座標や個別パラメータを直接指定して追加する敵スポーン定義 */
  enemies?: readonly EnemySpawnData[];
}

export type TileCellSemantics =
  | { type: 'empty' }
  | { type: 'platform'; kind: PlatformKind; oneWay?: boolean }
  | { type: 'spawn' }
  | { type: 'goal' }
  | { type: 'enemy'; kind: EnemyKind }
  | { type: 'marker'; symbol: string };

const DEFAULT_CHAR_LEGEND: Record<string, TileCellSemantics> = {
  '.': { type: 'empty' },
  ' ': { type: 'empty' },
  '#': { type: 'platform', kind: 'ground', oneWay: false },
  '=': { type: 'platform', kind: 'ice', oneWay: false },
  B: { type: 'platform', kind: 'stone', oneWay: false },
  '-': { type: 'platform', kind: 'bridge', oneWay: true },
  P: { type: 'spawn' },
  G: { type: 'goal' },
  W: { type: 'enemy', kind: 'patrol' },
  J: { type: 'enemy', kind: 'jumper' },
  F: { type: 'enemy', kind: 'flyer' },
};

const DEFAULT_NUMBER_LEGEND: Record<number, TileCellSemantics> = {
  0: { type: 'empty' },
  1: { type: 'platform', kind: 'ground', oneWay: false },
  2: { type: 'platform', kind: 'ice', oneWay: false },
  3: { type: 'platform', kind: 'stone', oneWay: false },
  4: { type: 'platform', kind: 'bridge', oneWay: true },
  5: { type: 'enemy', kind: 'patrol' },
  6: { type: 'enemy', kind: 'jumper' },
  7: { type: 'enemy', kind: 'flyer' },
  8: { type: 'spawn' },
  9: { type: 'goal' },
};

/**
 * JSON / 2Dグリッド定義から、連結ブロックを最適結合した StageData を生成する。
 */
export function parseTilemapStage(raw: TilemapStageJson): StageData {
  const tileSize = raw.tileSize ?? DEFAULT_TILE_SIZE;
  if (tileSize <= 0) {
    throw new Error(`TilemapLoader [${raw.id}]: tileSize must be positive.`);
  }

  const theme: StageThemeId = raw.theme ?? 'pastel-sky';
  const skyColor = resolveColor(raw.skyColor, THEME_DEFAULT_SKY_COLOR[theme]);

  const matrix = buildSemanticsMatrix(raw);
  const rows = matrix.length;
  const cols = matrix[0]?.length ?? 0;

  if (rows === 0 || cols === 0) {
    throw new Error(`TilemapLoader [${raw.id}]: map grid must not be empty.`);
  }

  let spawnPos: { x: number; y: number } | null = raw.spawnOverride ?? null;
  let goalRect: { x: number; y: number; width: number; height: number } | null =
    raw.goalOverride
      ? {
          x: raw.goalOverride.x,
          y: raw.goalOverride.y,
          width: raw.goalOverride.width ?? DEFAULT_GOAL_WIDTH,
          height: raw.goalOverride.height ?? DEFAULT_GOAL_HEIGHT,
        }
      : null;

  const markers: StageMarker[] = [];
  const enemies: EnemySpawnData[] = [];

  // 1. スポーン・ゴール・敵・拡張マーカーの抽出
  for (let r = 0; r < rows; r++) {
    const rowCells = matrix[r]!;
    for (let c = 0; c < cols; c++) {
      const cell = rowCells[c]!;
      if (cell.type === 'spawn' && !raw.spawnOverride) {
        spawnPos = {
          x: Math.round(c * tileSize + (tileSize - PLAYER_CONFIG.hitboxWidth) * 0.5),
          y: (r + 1) * tileSize - PLAYER_CONFIG.hitboxHeight,
        };
      } else if (cell.type === 'goal' && !raw.goalOverride) {
        goalRect = {
          x: Math.round(c * tileSize + (tileSize - DEFAULT_GOAL_WIDTH) * 0.5),
          y: (r + 1) * tileSize - DEFAULT_GOAL_HEIGHT,
          width: DEFAULT_GOAL_WIDTH,
          height: DEFAULT_GOAL_HEIGHT,
        };
      } else if (cell.type === 'enemy') {
        enemies.push(createEnemySpawnFromCell(cell.kind, c, r, tileSize));
      } else if (cell.type === 'marker') {
        markers.push({
          symbol: cell.symbol,
          col: c,
          row: r,
          x: c * tileSize,
          y: r * tileSize,
        });
      }
    }
  }

  if (raw.enemies && raw.enemies.length > 0) {
    for (const extraEnemy of raw.enemies) {
      enemies.push({ ...extraEnemy });
    }
  }

  if (!spawnPos) {
    throw new Error(`TilemapLoader [${raw.id}]: player spawn ('P' or spawnOverride) is missing.`);
  }
  if (!goalRect) {
    throw new Error(`TilemapLoader [${raw.id}]: goal ('G' or goalOverride) is missing.`);
  }

  // 2. 隣接する同一種別タイルを矩形結合（Greedy Meshing）して PlatformData[] を生成
  const platforms = mergePlatformTiles(matrix, rows, cols, tileSize);

  return {
    id: raw.id,
    name: raw.name,
    width: cols * tileSize,
    height: rows * tileSize,
    tileSize,
    theme,
    skyColor,
    spawn: spawnPos,
    goal: goalRect,
    platforms,
    enemies,
    markers,
  };
}

/** タイル座標 (col, row) と敵タイプから初期配置座標を算出する */
function createEnemySpawnFromCell(
  kind: EnemyKind,
  col: number,
  row: number,
  tileSize: number,
): EnemySpawnData {
  if (kind === 'flyer') {
    const { width, height } = ENEMY_CONFIG.flyer;
    return {
      kind: 'flyer',
      x: Math.round(col * tileSize + (tileSize - width) * 0.5),
      y: Math.round(row * tileSize + (tileSize - height) * 0.5),
    };
  }

  const size = kind === 'jumper' ? ENEMY_CONFIG.jumper : ENEMY_CONFIG.patrol;
  return {
    kind,
    x: Math.round(col * tileSize + (tileSize - size.width) * 0.5),
    y: (row + 1) * tileSize - size.height,
  };
}

/** 入力フォーマット（grid / tiles / tiledLayer）を統一された2次元セル意味配列に変換する */
function buildSemanticsMatrix(raw: TilemapStageJson): TileCellSemantics[][] {
  const customLegend = raw.legend ?? {};

  if (raw.grid) {
    if (raw.grid.length === 0) return [];
    const expectedCols = raw.grid[0]!.length;

    return raw.grid.map((line, rowIdx) => {
      if (line.length !== expectedCols) {
        throw new Error(
          `TilemapLoader [${raw.id}]: row ${rowIdx} length (${line.length}) does not match row 0 length (${expectedCols}).`,
        );
      }
      return Array.from(line).map((ch) => {
        const mapped = customLegend[ch] ?? DEFAULT_CHAR_LEGEND[ch];
        if (mapped) return mapped;
        // 未知の大文字・記号は拡張マーカーとして保持（敵やアイテム追加時に活用可能）
        return { type: 'marker', symbol: ch };
      });
    });
  }

  if (raw.tiles) {
    if (raw.tiles.length === 0) return [];
    const expectedCols = raw.tiles[0]!.length;

    return raw.tiles.map((row, rowIdx) => {
      if (row.length !== expectedCols) {
        throw new Error(
          `TilemapLoader [${raw.id}]: numeric row ${rowIdx} length (${row.length}) does not match row 0 length (${expectedCols}).`,
        );
      }
      return row.map((id) => mapNumericTile(id, customLegend, raw.id));
    });
  }

  if (raw.tiledLayer) {
    const { cols, rows, data } = raw.tiledLayer;
    if (cols <= 0 || rows <= 0 || data.length !== cols * rows) {
      throw new Error(
        `TilemapLoader [${raw.id}]: invalid tiledLayer dimensions (${cols}x${rows}, data=${data.length}).`,
      );
    }

    const result: TileCellSemantics[][] = [];
    for (let r = 0; r < rows; r++) {
      const rowCells: TileCellSemantics[] = [];
      for (let c = 0; c < cols; c++) {
        const id = data[r * cols + c]!;
        rowCells.push(mapNumericTile(id, customLegend, raw.id));
      }
      result.push(rowCells);
    }
    return result;
  }

  throw new Error(
    `TilemapLoader [${raw.id}]: one of "grid", "tiles", or "tiledLayer" must be provided.`,
  );
}

function mapNumericTile(
  id: number,
  customLegend: Record<string, TileCellSemantics>,
  stageId: string,
): TileCellSemantics {
  const fromCustom = customLegend[String(id)];
  if (fromCustom) return fromCustom;

  const fromDefault = DEFAULT_NUMBER_LEGEND[id];
  if (fromDefault) return fromDefault;

  throw new Error(`TilemapLoader [${stageId}]: unknown numeric tile ID ${id}.`);
}

/**
 * 同じ種別の隣接タイルを1つの大きな矩形コライダーへ結合する。
 * - すり抜け床（oneWay: true）は横方向のみ結合し、段違いの縦積み階層を維持する。
 * - ソリッドブロックは横方向に最大延長したあと、同じ幅・種別が続く限り縦方向にも結合する。
 */
function mergePlatformTiles(
  matrix: readonly (readonly TileCellSemantics[])[],
  rows: number,
  cols: number,
  tileSize: number,
): PlatformData[] {
  const visited: boolean[][] = Array.from({ length: rows }, () =>
    Array<boolean>(cols).fill(false),
  );
  const platforms: PlatformData[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (visited[r]![c]) continue;

      const cell = matrix[r]![c]!;
      if (cell.type !== 'platform') continue;

      const kind = cell.kind;
      const oneWay = isPlatformCellOneWay(cell);

      // 1. 横方向の連続長さを計測
      let runWidth = 1;
      while (c + runWidth < cols && !visited[r]![c + runWidth]) {
        const nextCell = matrix[r]![c + runWidth]!;
        if (
          nextCell.type === 'platform' &&
          nextCell.kind === kind &&
          isPlatformCellOneWay(nextCell) === oneWay
        ) {
          runWidth++;
        } else {
          break;
        }
      }

      // 2. ソリッドブロックの場合は縦方向にも同じ幅で結合可能か伸ばす
      let runHeight = 1;
      if (!oneWay) {
        while (r + runHeight < rows) {
          let canExtendRow = true;
          for (let k = 0; k < runWidth; k++) {
            if (visited[r + runHeight]![c + k]) {
              canExtendRow = false;
              break;
            }
            const belowCell = matrix[r + runHeight]![c + k]!;
            if (
              belowCell.type !== 'platform' ||
              belowCell.kind !== kind ||
              isPlatformCellOneWay(belowCell) !== oneWay
            ) {
              canExtendRow = false;
              break;
            }
          }
          if (!canExtendRow) break;
          runHeight++;
        }
      }

      // 3. 訪問済みにマーク
      for (let dr = 0; dr < runHeight; dr++) {
        for (let dc = 0; dc < runWidth; dc++) {
          visited[r + dr]![c + dc] = true;
        }
      }

      platforms.push({
        x: c * tileSize,
        y: r * tileSize,
        width: runWidth * tileSize,
        height: oneWay ? Math.min(16, tileSize) : runHeight * tileSize,
        kind,
        oneWay,
      });
    }
  }

  return platforms;
}

function isPlatformCellOneWay(cell: { kind: PlatformKind; oneWay?: boolean }): boolean {
  return cell.oneWay === true || cell.kind === 'bridge';
}

function resolveColor(color: number | string | undefined, fallback: number): number {
  if (typeof color === 'number') return color;
  if (typeof color === 'string') {
    const cleaned = color.trim().replace(/^#/, '').replace(/^0x/i, '');
    const parsed = Number.parseInt(cleaned, 16);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}
