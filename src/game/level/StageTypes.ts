import type { Rect } from '../../engine/physics/AABB';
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

/** ボス戦アリーナの格（中ボス／大ボス） */
export type BossArenaTier = 'mid-boss' | 'boss';

/**
 * スクロール固定＆封鎖ゲート付きボス戦アリーナの構成データ。
 * プレイヤーが triggerX を越えると minX〜maxX へカメラと移動範囲が固定され、
 * enemies をすべて撃破するとゲートが開いて先へ進めるようになる。
 */
export interface BossArenaData {
  /** アリーナ識別子 */
  id: string;
  /** 中ボスか大ボスか */
  tier: BossArenaTier;
  /** HUDおよび登場バナーに表示するボス名 */
  name: string;
  /** ボス戦開始トリガーとなるX座標 (px) */
  triggerX: number;
  /** アリーナ左端X座標 (px) */
  minX: number;
  /** アリーナ右端X座標 (px) */
  maxX: number;
  /** 縦スクロールも固定したい場合のカメラ固定Y範囲（任意） */
  lockCameraY?: number;
  /** アリーナ内で倒すべき特定の敵・ボス配列 */
  enemies: EnemySpawnData[];
  /** 撃破後にアリーナ中央付近へ出現する報酬アイテム（任意） */
  rewardItem?: StageItemKind;
}

/** 地形ブロックの見た目種別 */
export type PlatformKind = 'ground' | 'ice' | 'stone' | 'bridge';

/** ステージの背景・配色テーマ（ぬいぐるみの世界観に合わせたポップ＆ファンタジー配色） */
export type StageThemeId =
  | 'pastel-sky'
  | 'dream-twilight'
  | 'forest-morning'
  | 'forest-deep'
  | 'forest-castle'
  | 'snow-gelande'
  | 'ice-cave'
  | 'ice-mountain'
  | 'ice-castle';

/** ステージ内の足場・地形ブロック定義 */
export interface PlatformData extends Rect {
  kind?: PlatformKind;
  /** true の場合、下から飛び乗れる＆「下＋ジャンプ」で降りられるすり抜け床として扱う */
  oneWay?: boolean;
}

/** 指定足場がすり抜け床（One-way Platform）かどうか判定する */
export function isOneWayPlatform(platform: PlatformData): boolean {
  return platform.oneWay === true || platform.kind === 'bridge';
}

/** マップ上に配置された拡張マーカー（Phase 3 の敵・アイテム・ギミック配置用にも利用可能） */
export interface StageMarker {
  symbol: string;
  col: number;
  row: number;
  x: number;
  y: number;
}

/**
 * 1ステージ分の構成データ。
 * 今後ここに enemies（敵配置）や gimmicks（動く床・トゲ等）を追加して拡張する。
 */
export interface StageData {
  id: string;
  name: string;
  width: number;
  height: number;
  tileSize?: number;
  theme?: StageThemeId;
  skyColor: number;
  spawn: { x: number; y: number };
  goal: Rect;
  platforms: PlatformData[];
  enemies?: EnemySpawnData[];
  spikes?: SpikeSpawnData[];
  movingPlatforms?: MovingPlatformSpawnData[];
  iceWalls?: IceWallSpawnData[];
  fallingIcePlatforms?: FallingIcePlatformSpawnData[];
  checkpoints?: CheckpointSpawnData[];
  chests?: TreasureChestSpawnData[];
  items?: StageItemSpawnData[];
  bossArenas?: BossArenaData[];
  markers?: StageMarker[];
}
