import debugBossJson from './data/debug/debug-boss.json';
import debugStage1Json from './data/debug/debug-stage1.json';
import debugStage2Json from './data/debug/debug-stage2.json';
import type { StageData } from './StageTypes';
import { parseTilemapStage, type TilemapStageJson } from './TilemapLoader';

/**
 * 既存の開発・検証用ステージ（src/game/level/data/debug/ へ退避）。
 * 開発ビルド限定の「WORLD 0: デバッグランド」や自動回帰テストから参照する。
 */
export const DEBUG_STAGES: readonly StageData[] = [
  parseTilemapStage(debugStage1Json as TilemapStageJson),
  parseTilemapStage(debugStage2Json as TilemapStageJson),
  parseTilemapStage(debugBossJson as TilemapStageJson),
];

/**
 * 本番用ステージリスト。
 * ※ 1-1 〜 1-5 の本番ステージデータ作成までは仮で DEBUG_STAGES の先頭2ステージを割り当てている。
 */
export const STAGES: readonly StageData[] = DEBUG_STAGES.slice(0, 2);
