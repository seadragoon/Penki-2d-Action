import { ENEMY_CONFIG, GIMMICK_CONFIG, PLAYER_CONFIG } from '../config/constants';
import type { BossProjectilePattern } from '../entities/BossEnemy';
import type { EnemyKind } from '../entities/Enemy';
import type { EnemySpawnData } from '../entities/EnemyTypes';
import type {
  CheckpointSpawnData,
  FallingIcePlatformSpawnData,
  IceWallSpawnData,
  MovingPlatformSpawnData,
  SpikeSpawnData,
  TreasureChestSpawnData,
} from '../entities/Gimmicks';
import type { StageItemKind, StageItemSpawnData } from '../entities/StageItem';
import type {
  BossArenaData,
  BossArenaTier,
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
  'forest-morning': 0x60a5fa,
  'forest-deep': 0x3b82f6,
  'forest-castle': 0x0f1f2e,
  'snow-gelande': 0x7dd3fc,
  'ice-cave': 0x0c2d48,
  'ice-mountain': 0x38bdf8,
  'ice-castle': 0x0f172a,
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
 * - `X` : トゲかぶり型の敵 (`spiky` — 踏みつけ無効)
 * - `R` : 遠距離ショット型の敵 (`shooter`)
 * - `L` : 群れ・ミニ系の敵 (`mini`)
 * - `^` : トゲ（ダメージ床 `spike`、横隣接タイルは自動結合）
 * - `H` : 横移動リフト (`movingPlatform` 水平往復)
 * - `V` : 縦移動リフト (`movingPlatform` 上下往復)
 * - `M` : チェックポイント旗 (`checkpoint`)
 * - `K` : 回復アイテム・ケーキ (`cake`)
 * - `O` : パワーアップアイテム・みかん (`mikan`)
 * - `S` : 装備アイテム・剣 (`sword`)
 * - `D` : 1UPアイテム・ドクターイエロー (`doctor-yellow`)
 * - `C` : 技習得アイテム・唐辛子 (`chili` — 火炎放射)
 * - `T` : 宝箱（ジャンプボタンで開封、既定の中身は剣 `sword`）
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
/** 横方向に連結して1つのステージを構成するセクション単位のグリッド定義 */
export interface TilemapSectionJson {
  /** セクションの役割メモ（例: '前半1: スタート＆基本ジャンプ'） */
  name?: string;
  /** このセクションの文字グリッド（全セクションで同じ行数に揃える） */
  grid: readonly string[];
}

/** JSON 内でボスアリーナのターゲット敵を指定する定義 */
export interface TilemapBossArenaEnemyJson {
  kind: EnemyKind;
  /** アリーナ左端からのタイル列オフセット（省略時はアリーナ右側寄り） */
  colOffset?: number;
  /** タイル行番号（省略時は地面の直上付近） */
  row?: number;
  /** 直接 px 指定 */
  x?: number;
  y?: number;
  maxHp?: number;
  initialFacing?: 1 | -1;
  /** ボス用飛び道具パターン ('none' | 'ice-line' | 'ice-spread') */
  projectilePattern?: BossProjectilePattern;
}

/** JSON 内でスクロール固定ボスアリーナを定義する形式 */
export interface TilemapBossArenaJson {
  id: string;
  tier: BossArenaTier;
  name: string;
  /** `sections` 形式の場合、指定セクションの範囲全体をアリーナにする */
  sectionIndex?: number;
  /** タイル列での範囲指定 */
  minCol?: number;
  maxCol?: number;
  triggerCol?: number;
  /** 直接 px での範囲指定 */
  minX?: number;
  maxX?: number;
  triggerX?: number;
  lockCameraY?: number;
  enemies: readonly TilemapBossArenaEnemyJson[];
  rewardItem?: StageItemKind;
}

export interface TilemapStageJson {
  id: string;
  name: string;
  tileSize?: number;
  theme?: StageThemeId;
  /** "#8be0ff" または "0x8be0ff" または数値での背景色指定（省略時は theme の標準色） */
  skyColor?: number | string;
  /** 文字列の行配列で記述する2Dタイルマップ */
  grid?: readonly string[];
  /** 複数の短い文字グリッドセクションを横方向へ自動連結する形式（AI・人間ともに編集しやすい推奨形式） */
  sections?: readonly TilemapSectionJson[];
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
  /** 座標や個別パラメータを直接指定して追加する敵・ギミック・アイテム・ボスアリーナ定義 */
  enemies?: readonly EnemySpawnData[];
  spikes?: readonly SpikeSpawnData[];
  movingPlatforms?: readonly MovingPlatformSpawnData[];
  iceWalls?: readonly IceWallSpawnData[];
  fallingIcePlatforms?: readonly FallingIcePlatformSpawnData[];
  checkpoints?: readonly CheckpointSpawnData[];
  chests?: readonly TreasureChestSpawnData[];
  items?: readonly StageItemSpawnData[];
  bossArenas?: readonly TilemapBossArenaJson[];
}

export type TileCellSemantics =
  | { type: 'empty' }
  | { type: 'platform'; kind: PlatformKind; oneWay?: boolean }
  | { type: 'spawn' }
  | { type: 'goal' }
  | { type: 'enemy'; kind: EnemyKind }
  | { type: 'spike' }
  | { type: 'movingPlatform'; axis: 'horizontal' | 'vertical' }
  | { type: 'iceWall'; maxHits?: number }
  | { type: 'fallingIce' }
  | { type: 'checkpoint' }
  | { type: 'chest'; contents: StageItemKind }
  | { type: 'item'; kind: StageItemKind }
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
  X: { type: 'enemy', kind: 'spiky' },
  R: { type: 'enemy', kind: 'shooter' },
  L: { type: 'enemy', kind: 'mini' },
  A: { type: 'enemy', kind: 'ice-armor' },
  U: { type: 'enemy', kind: 'shield' },
  N: { type: 'enemy', kind: 'heavy' },
  '^': { type: 'spike' },
  H: { type: 'movingPlatform', axis: 'horizontal' },
  V: { type: 'movingPlatform', axis: 'vertical' },
  Y: { type: 'iceWall', maxHits: 1 },
  '4': { type: 'iceWall', maxHits: 4 },
  I: { type: 'fallingIce' },
  M: { type: 'checkpoint' },
  K: { type: 'item', kind: 'cake' },
  O: { type: 'item', kind: 'mikan' },
  S: { type: 'item', kind: 'sword' },
  D: { type: 'item', kind: 'doctor-yellow' },
  C: { type: 'item', kind: 'chili' },
  T: { type: 'chest', contents: 'sword' },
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
  10: { type: 'enemy', kind: 'spiky' },
  11: { type: 'enemy', kind: 'shooter' },
  12: { type: 'enemy', kind: 'mini' },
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
  const movingPlatforms: MovingPlatformSpawnData[] = [];
  const checkpoints: CheckpointSpawnData[] = [];
  const chests: TreasureChestSpawnData[] = [];
  const items: StageItemSpawnData[] = [];

  // 1. スポーン・ゴール・敵・ギミック・アイテム・拡張マーカーの抽出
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
      } else if (cell.type === 'movingPlatform') {
        movingPlatforms.push(createMovingPlatformFromCell(cell.axis, c, r, tileSize));
      } else if (cell.type === 'checkpoint') {
        const cpW = GIMMICK_CONFIG.checkpoint.width;
        const cpH = GIMMICK_CONFIG.checkpoint.height;
        checkpoints.push({
          x: Math.round(c * tileSize + (tileSize - cpW) * 0.5),
          y: (r + 1) * tileSize - cpH,
          width: cpW,
          height: cpH,
        });
      } else if (cell.type === 'chest') {
        const chW = GIMMICK_CONFIG.chest.width;
        const chH = GIMMICK_CONFIG.chest.height;
        chests.push({
          x: Math.round(c * tileSize + (tileSize - chW) * 0.5),
          y: (r + 1) * tileSize - chH,
          contents: cell.contents,
          width: chW,
          height: chH,
        });
      } else if (cell.type === 'item') {
        const itemCfg =
          cell.kind === 'mikan'
            ? GIMMICK_CONFIG.mikan
            : cell.kind === 'sword'
              ? GIMMICK_CONFIG.sword
              : cell.kind === 'doctor-yellow'
                ? GIMMICK_CONFIG.doctorYellow
                : cell.kind === 'chili'
                  ? GIMMICK_CONFIG.chili
                  : GIMMICK_CONFIG.cake;
        items.push({
          kind: cell.kind,
          x: Math.round(c * tileSize + (tileSize - itemCfg.width) * 0.5),
          y: Math.round(r * tileSize + (tileSize - itemCfg.height) * 0.5),
        });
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

  const spikes = mergeSpikeTiles(matrix, rows, cols, tileSize);
  const iceWalls = mergeIceWallTiles(matrix, rows, cols, tileSize);
  const fallingIcePlatforms = mergeFallingIceTiles(matrix, rows, cols, tileSize);

  if (raw.enemies) {
    for (const e of raw.enemies) enemies.push({ ...e });
  }
  if (raw.spikes) {
    for (const s of raw.spikes) spikes.push({ ...s });
  }
  if (raw.movingPlatforms) {
    for (const mp of raw.movingPlatforms) movingPlatforms.push({ ...mp });
  }
  if (raw.iceWalls) {
    for (const iw of raw.iceWalls) iceWalls.push({ ...iw });
  }
  if (raw.fallingIcePlatforms) {
    for (const fi of raw.fallingIcePlatforms) fallingIcePlatforms.push({ ...fi });
  }
  if (raw.checkpoints) {
    for (const cp of raw.checkpoints) checkpoints.push({ ...cp });
  }
  if (raw.chests) {
    for (const ch of raw.chests) chests.push({ ...ch });
  }
  if (raw.items) {
    for (const it of raw.items) items.push({ ...it });
  }

  if (!spawnPos) {
    throw new Error(`TilemapLoader [${raw.id}]: player spawn ('P' or spawnOverride) is missing.`);
  }
  if (!goalRect) {
    throw new Error(`TilemapLoader [${raw.id}]: goal ('G' or goalOverride) is missing.`);
  }

  // 2. 隣接する同一種別タイルを矩形結合（Greedy Meshing）して PlatformData[] を生成
  const platforms = mergePlatformTiles(matrix, rows, cols, tileSize);

  const bossArenas = resolveBossArenas(raw, cols, rows, tileSize);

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
    spikes,
    movingPlatforms,
    iceWalls,
    fallingIcePlatforms,
    checkpoints,
    chests,
    items,
    bossArenas,
    markers,
  };
}

/** JSON 内の bossArenas 定義（sectionIndex / 列指定 / px指定）を BossArenaData へ解決する */
function resolveBossArenas(
  raw: TilemapStageJson,
  totalCols: number,
  totalRows: number,
  tileSize: number,
): BossArenaData[] {
  if (!raw.bossArenas || raw.bossArenas.length === 0) return [];

  // 各セクションの開始列と幅を事前計算
  const sectionRanges: Array<{ startCol: number; cols: number }> = [];
  if (raw.sections) {
    let cursor = 0;
    for (const sec of raw.sections) {
      const secCols = sec.grid[0]?.length ?? 0;
      sectionRanges.push({ startCol: cursor, cols: secCols });
      cursor += secCols;
    }
  }

  return raw.bossArenas.map((arena) => {
    let minX = arena.minX ?? 0;
    let maxX = arena.maxX ?? totalCols * tileSize;

    if (arena.sectionIndex !== undefined && sectionRanges[arena.sectionIndex]) {
      const range = sectionRanges[arena.sectionIndex]!;
      minX = range.startCol * tileSize;
      maxX = (range.startCol + range.cols) * tileSize;
    } else if (arena.minCol !== undefined && arena.maxCol !== undefined) {
      minX = arena.minCol * tileSize;
      maxX = arena.maxCol * tileSize;
    }

    const triggerX =
      arena.triggerX ??
      (arena.triggerCol !== undefined
        ? arena.triggerCol * tileSize
        : minX + Math.min(180, (maxX - minX) * 0.2));

    const minColResolved = Math.round(minX / tileSize);
    const spanCols = Math.max(1, Math.round((maxX - minX) / tileSize));
    const defaultRow = Math.max(0, totalRows - 6);

    const resolvedEnemies: EnemySpawnData[] = arena.enemies.map((e, idx) => {
      if (e.x !== undefined && e.y !== undefined) {
        return {
          kind: e.kind,
          x: e.x,
          y: e.y,
          maxHp: e.maxHp,
          initialFacing: e.initialFacing ?? -1,
          projectilePattern: e.projectilePattern,
        };
      }
      const col =
        minColResolved +
        (e.colOffset ?? Math.max(2, Math.floor(spanCols * 0.72) - idx * 3));
      const row = e.row ?? defaultRow;
      const base = createEnemySpawnFromCell(e.kind, col, row, tileSize);
      return {
        ...base,
        maxHp: e.maxHp ?? base.maxHp,
        initialFacing: e.initialFacing ?? -1,
        projectilePattern: e.projectilePattern,
      };
    });

    return {
      id: arena.id,
      tier: arena.tier,
      name: arena.name,
      triggerX,
      minX,
      maxX,
      lockCameraY: arena.lockCameraY,
      enemies: resolvedEnemies,
      rewardItem: arena.rewardItem,
    };
  });
}

/** 横方向に連続するトゲ記号 ('^') を1つのトゲベッドに結合する */
function mergeSpikeTiles(
  matrix: readonly (readonly TileCellSemantics[])[],
  rows: number,
  cols: number,
  tileSize: number,
): SpikeSpawnData[] {
  const spikes: SpikeSpawnData[] = [];
  const spikeH = Math.min(tileSize, GIMMICK_CONFIG.spike.visualHeight);

  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (matrix[r]![c]!.type !== 'spike') {
        c++;
        continue;
      }
      let runWidth = 1;
      while (c + runWidth < cols && matrix[r]![c + runWidth]!.type === 'spike') {
        runWidth++;
      }
      spikes.push({
        x: c * tileSize,
        y: (r + 1) * tileSize - spikeH,
        width: runWidth * tileSize,
        height: spikeH,
      });
      c += runWidth;
    }
  }

  return spikes;
}

/** 同じ耐久値の隣接する氷壁タイル ('Y' / '4') を1つの矩形氷壁に結合する */
function mergeIceWallTiles(
  matrix: readonly (readonly TileCellSemantics[])[],
  rows: number,
  cols: number,
  tileSize: number,
): IceWallSpawnData[] {
  const visited: boolean[][] = Array.from({ length: rows }, () =>
    Array<boolean>(cols).fill(false),
  );
  const walls: IceWallSpawnData[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (visited[r]![c]) continue;
      const cell = matrix[r]![c]!;
      if (cell.type !== 'iceWall') continue;

      const maxHits = cell.maxHits ?? GIMMICK_CONFIG.iceWall.defaultMaxHits;
      let runWidth = 1;
      while (c + runWidth < cols && !visited[r]![c + runWidth]) {
        const next = matrix[r]![c + runWidth]!;
        if (
          next.type === 'iceWall' &&
          (next.maxHits ?? GIMMICK_CONFIG.iceWall.defaultMaxHits) === maxHits
        ) {
          runWidth++;
        } else {
          break;
        }
      }

      let runHeight = 1;
      while (r + runHeight < rows) {
        let canExtend = true;
        for (let k = 0; k < runWidth; k++) {
          if (visited[r + runHeight]![c + k]) {
            canExtend = false;
            break;
          }
          const below = matrix[r + runHeight]![c + k]!;
          if (
            below.type !== 'iceWall' ||
            (below.maxHits ?? GIMMICK_CONFIG.iceWall.defaultMaxHits) !== maxHits
          ) {
            canExtend = false;
            break;
          }
        }
        if (!canExtend) break;
        runHeight++;
      }

      for (let dr = 0; dr < runHeight; dr++) {
        for (let dc = 0; dc < runWidth; dc++) {
          visited[r + dr]![c + dc] = true;
        }
      }

      walls.push({
        x: c * tileSize,
        y: r * tileSize,
        width: runWidth * tileSize,
        height: runHeight * tileSize,
        maxHits,
      });
    }
  }

  return walls;
}

/** 横方向に連続する落ちる氷の足場記号 ('I') を1枚の足場に結合する */
function mergeFallingIceTiles(
  matrix: readonly (readonly TileCellSemantics[])[],
  rows: number,
  cols: number,
  tileSize: number,
): FallingIcePlatformSpawnData[] {
  const platforms: FallingIcePlatformSpawnData[] = [];
  const platH = Math.min(tileSize, GIMMICK_CONFIG.fallingIce.defaultHeight);

  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (matrix[r]![c]!.type !== 'fallingIce') {
        c++;
        continue;
      }
      let runWidth = 1;
      while (c + runWidth < cols && matrix[r]![c + runWidth]!.type === 'fallingIce') {
        runWidth++;
      }
      platforms.push({
        x: c * tileSize,
        y: r * tileSize,
        width: runWidth * tileSize,
        height: platH,
        oneWay: true,
      });
      c += runWidth;
    }
  }

  return platforms;
}

/** タイル座標 (col, row) から横移動または縦移動リフト配置を生成する */
function createMovingPlatformFromCell(
  axis: 'horizontal' | 'vertical',
  col: number,
  row: number,
  tileSize: number,
): MovingPlatformSpawnData {
  const cfg = GIMMICK_CONFIG.movingPlatform;
  return {
    x: col * tileSize,
    y: row * tileSize,
    width: cfg.defaultWidth,
    height: cfg.defaultHeight,
    moveX: axis === 'horizontal' ? cfg.defaultHorizontalMoveX : 0,
    moveY: axis === 'vertical' ? cfg.defaultVerticalMoveY : 0,
    period: cfg.defaultPeriod,
    oneWay: true,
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

  const size =
    kind === 'boss'
      ? ENEMY_CONFIG.boss
      : kind === 'mid-boss'
        ? ENEMY_CONFIG.midBoss
        : kind === 'jumper'
          ? ENEMY_CONFIG.jumper
          : kind === 'spiky'
            ? ENEMY_CONFIG.spiky
            : kind === 'shooter'
              ? ENEMY_CONFIG.shooter
              : kind === 'mini'
                ? ENEMY_CONFIG.mini
                : kind === 'ice-armor'
                  ? ENEMY_CONFIG.iceArmor
                  : kind === 'shield'
                    ? ENEMY_CONFIG.shield
                    : kind === 'heavy'
                      ? ENEMY_CONFIG.heavy
                      : ENEMY_CONFIG.patrol;
  return {
    kind,
    x: Math.round(col * tileSize + (tileSize - size.width) * 0.5),
    y: (row + 1) * tileSize - size.height,
  };
}

/**
 * `sections` 配列の各文字グリッドを横方向に連結して1枚の `string[]` へ統合する。
 * 行数不一致やセクション内の列数ズレがあれば詳細なエラーを投げる。
 */
export function composeSectionsToGrid(
  stageId: string,
  sections: readonly TilemapSectionJson[],
): string[] {
  if (sections.length === 0) {
    throw new Error(`TilemapLoader [${stageId}]: sections must not be empty.`);
  }

  const first = sections[0]!;
  const expectedRows = first.grid.length;
  if (expectedRows === 0) {
    throw new Error(`TilemapLoader [${stageId}]: section #0 grid must not be empty.`);
  }

  const mergedRows: string[] = Array.from({ length: expectedRows }, () => '');

  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const sec = sections[sIdx]!;
    const secLabel = sec.name ? `section #${sIdx} ("${sec.name}")` : `section #${sIdx}`;

    if (sec.grid.length !== expectedRows) {
      throw new Error(
        `TilemapLoader [${stageId}]: ${secLabel} row count (${sec.grid.length}) does not match section #0 (${expectedRows}).`,
      );
    }

    const secCols = sec.grid[0]?.length ?? 0;
    if (secCols === 0) {
      throw new Error(`TilemapLoader [${stageId}]: ${secLabel} must have at least 1 column.`);
    }

    for (let r = 0; r < expectedRows; r++) {
      const line = sec.grid[r]!;
      if (line.length !== secCols) {
        throw new Error(
          `TilemapLoader [${stageId}]: ${secLabel} row ${r} length (${line.length}) does not match row 0 length (${secCols}).`,
        );
      }
      mergedRows[r] += line;
    }
  }

  return mergedRows;
}

/** 入力フォーマット（sections / grid / tiles / tiledLayer）を統一された2次元セル意味配列に変換する */
export function buildSemanticsMatrix(raw: TilemapStageJson): TileCellSemantics[][] {
  const customLegend = raw.legend ?? {};

  const resolvedGrid = raw.sections
    ? composeSectionsToGrid(raw.id, raw.sections)
    : raw.grid;

  if (resolvedGrid) {
    if (resolvedGrid.length === 0) return [];
    const expectedCols = resolvedGrid[0]!.length;

    return resolvedGrid.map((line, rowIdx) => {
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
