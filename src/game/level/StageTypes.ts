import type { Rect } from '../../engine/physics/AABB';

/** 地形ブロックの見た目種別 */
export type PlatformKind = 'ground' | 'ice' | 'stone';

/** ステージ内の足場・地形ブロック定義 */
export interface PlatformData extends Rect {
  kind?: PlatformKind;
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
  skyColor: number;
  spawn: { x: number; y: number };
  goal: Rect;
  platforms: PlatformData[];
}
