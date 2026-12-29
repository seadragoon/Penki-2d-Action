import type { Rect } from '../../engine/physics/AABB';
import type { EnemySpawnData } from '../entities/EnemyTypes';
import type {
  CheckpointSpawnData,
  MovingPlatformSpawnData,
  SpikeSpawnData,
  TreasureChestSpawnData,
} from '../entities/Gimmicks';
import type { StageItemSpawnData } from '../entities/StageItem';

/** 地形ブロックの見た目種別 */
export type PlatformKind = 'ground' | 'ice' | 'stone' | 'bridge';

/** ステージの背景・配色テーマ（ぬいぐるみの世界観に合わせたポップ＆ファンタジー配色） */
export type StageThemeId = 'pastel-sky' | 'dream-twilight';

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
  checkpoints?: CheckpointSpawnData[];
  chests?: TreasureChestSpawnData[];
  items?: StageItemSpawnData[];
  markers?: StageMarker[];
}
