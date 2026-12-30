import debugBossJson from './data/debug/debug-boss.json';
import debugStage1Json from './data/debug/debug-stage1.json';
import debugStage2Json from './data/debug/debug-stage2.json';
import stage1_1Json from './data/world1/stage-1-1.json';
import stage1_2Json from './data/world1/stage-1-2.json';
import stage1_3Json from './data/world1/stage-1-3.json';
import stage1_4Json from './data/world1/stage-1-4.json';
import stage1_5Json from './data/world1/stage-1-5.json';
import stage2_1Json from './data/world2/stage-2-1.json';
import stage2_2Json from './data/world2/stage-2-2.json';
import stage2_3Json from './data/world2/stage-2-3.json';
import stage2_4Json from './data/world2/stage-2-4.json';
import stage2_5Json from './data/world2/stage-2-5.json';
import stage3_1Json from './data/world3/stage-3-1.json';
import stage3_2Json from './data/world3/stage-3-2.json';
import stage3_3Json from './data/world3/stage-3-3.json';
import stage3_4Json from './data/world3/stage-3-4.json';
import stage3_5Json from './data/world3/stage-3-5.json';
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
 * マップ1（ふわふわランド: 1-1 〜 1-5）の生 JSON 配列（StageValidator テスト等でも参照）。
 */
export const WORLD1_STAGE_JSONS: readonly TilemapStageJson[] = [
  stage1_1Json as TilemapStageJson,
  stage1_2Json as TilemapStageJson,
  stage1_3Json as TilemapStageJson,
  stage1_4Json as TilemapStageJson,
  stage1_5Json as TilemapStageJson,
];

/**
 * マップ2（もりもりフォレスト: 2-1 〜 2-5）の生 JSON 配列（StageValidator テスト等でも参照）。
 */
export const WORLD2_STAGE_JSONS: readonly TilemapStageJson[] = [
  stage2_1Json as TilemapStageJson,
  stage2_2Json as TilemapStageJson,
  stage2_3Json as TilemapStageJson,
  stage2_4Json as TilemapStageJson,
  stage2_5Json as TilemapStageJson,
];

/**
 * マップ3（ひんやりスノー山: 3-1 〜 3-5）の生 JSON 配列（StageValidator テスト等でも参照）。
 */
export const WORLD3_STAGE_JSONS: readonly TilemapStageJson[] = [
  stage3_1Json as TilemapStageJson,
  stage3_2Json as TilemapStageJson,
  stage3_3Json as TilemapStageJson,
  stage3_4Json as TilemapStageJson,
  stage3_5Json as TilemapStageJson,
];

/**
 * 本番用ステージリスト（マップ1: 0〜4 / マップ2: 5〜9 / マップ3: 10〜14）。
 */
export const STAGES: readonly StageData[] = [
  ...WORLD1_STAGE_JSONS,
  ...WORLD2_STAGE_JSONS,
  ...WORLD3_STAGE_JSONS,
].map((raw) => parseTilemapStage(raw));
