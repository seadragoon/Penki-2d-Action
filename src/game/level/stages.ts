import stage1Json from './data/stage1.json';
import stage2Json from './data/stage2.json';
import type { StageData } from './StageTypes';
import { parseTilemapStage, type TilemapStageJson } from './TilemapLoader';

/**
 * JSON タイルマップ定義から構築された全ステージリスト。
 */
export const STAGES: readonly StageData[] = [
  parseTilemapStage(stage1Json as TilemapStageJson),
  parseTilemapStage(stage2Json as TilemapStageJson),
];
