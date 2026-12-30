import { describe, expect, it } from 'vitest';
import { resolveBuildConfig } from '../../config/buildConfig';
import { DEBUG_STAGES } from '../../level/stages';
import { createInitialSaveData } from '../../save/SaveData';
import {
  applyStageClearToSaveData,
  canShowWorldSelect,
  DEBUG_WORLD,
  DEBUG_WORLD_ID,
  getUnlockedWorlds,
  getWorldById,
  hasClearedWorld1,
  isStageNodeUnlocked,
  reconcileUnlockedWorlds,
  WORLDS,
} from '../worlds';

describe('ワールドマップ構成と進行解放ロジック', () => {
  it('仮ワールド1「ふわふわランド」は5ステージ（1-1〜1-5）で構成されている', () => {
    const world1 = getWorldById('world-1');
    expect(world1.name).toBe('ふわふわランド');
    expect(world1.nodes).toHaveLength(5);
    expect(world1.nodes.map((n) => n.id)).toEqual([
      '1-1',
      '1-2',
      '1-3',
      '1-4',
      '1-5',
    ]);
    expect(WORLDS.length).toBeGreaterThanOrEqual(2);

    const world2 = getWorldById('world-2');
    expect(world2.name).toBe('もりもりフォレスト');
    expect(world2.theme).toBe('morimori-forest');
    expect(world2.nodes.map((n) => n.id)).toEqual([
      '2-1',
      '2-2',
      '2-3',
      '2-4',
      '2-5',
    ]);
    expect(world2.nodes.map((n) => n.stageIndex)).toEqual([5, 6, 7, 8, 9]);

    const world3 = getWorldById('world-3');
    expect(world3.name).toBe('ひんやりスノー山');
    expect(world3.theme).toBe('snow-mountain');
    expect(world3.nodes.map((n) => n.id)).toEqual([
      '3-1',
      '3-2',
      '3-3',
      '3-4',
      '3-5',
    ]);
    expect(world3.nodes[4]?.isFinalStage).toBe(true);
  });

  it('2-5 クリアでマップ3（ひんやりスノー山）が解放され、火炎攻撃（special1）が解放される', () => {
    let data = createInitialSaveData();
    data.unlockedWorldIds = ['world-1', 'world-2'];
    data.currentWorldId = 'world-2';
    data.currentStageNodeId = '2-5';

    const res = applyStageClearToSaveData(data, 'world-2', '2-5');
    expect(res.unlockedNextWorldId).toBe('world-3');
    expect(res.nextData.unlockedWorldIds).toContain('world-3');
    expect(res.nextData.currentWorldId).toBe('world-3');
    expect(res.nextData.currentStageNodeId).toBe('3-1');
    expect(res.nextData.unlockedSpecialSlots).toContain('special1');
  });

  it('マップ3追加前に 2-5 をクリアしていた既存セーブデータでも reconcileUnlockedWorlds でマップ3と火炎攻撃が補完解放される', () => {
    const legacySave = createInitialSaveData();
    legacySave.clearedStageIds = ['1-1', '1-2', '1-3', '1-4', '1-5', '2-1', '2-2', '2-3', '2-4', '2-5'];
    legacySave.unlockedWorldIds = ['world-1', 'world-2'];
    legacySave.currentWorldId = 'world-2';
    legacySave.currentStageNodeId = '2-5';
    legacySave.swordEquipped = true;
    legacySave.unlockedSpecialSlots = [];

    const migrated = reconcileUnlockedWorlds(legacySave);
    expect(migrated.unlockedWorldIds).toContain('world-3');
    expect(migrated.unlockedSpecialSlots).toContain('special1');
    expect(getUnlockedWorlds(migrated.unlockedWorldIds, false).map((w) => w.id)).toContain('world-3');
  });

  it('ステージは 1-1 から順番に解放され、1-5 クリアで次のワールドが解放される', () => {
    const world1 = getWorldById('world-1');
    let data = createInitialSaveData();

    // 初期状態：1-1 のみ解放、マップ1未クリア
    expect(isStageNodeUnlocked(world1, 0, data.clearedStageIds)).toBe(true);
    expect(isStageNodeUnlocked(world1, 1, data.clearedStageIds)).toBe(false);
    expect(hasClearedWorld1(data.clearedStageIds)).toBe(false);

    // 1-1 〜 1-4 を順にクリア
    for (const stageId of ['1-1', '1-2', '1-3', '1-4']) {
      const res = applyStageClearToSaveData(data, 'world-1', stageId);
      data = res.nextData;
      expect(res.unlockedNextWorldId).toBeNull();
      expect(hasClearedWorld1(data.clearedStageIds)).toBe(false);
    }

    // 1-5 が解放されている
    expect(isStageNodeUnlocked(world1, 4, data.clearedStageIds)).toBe(true);
    expect(data.currentStageNodeId).toBe('1-5');

    // 1-5 をクリアするとマップ2（world-2）が解放され、マップ選択UI表示条件も満たす
    const finalRes = applyStageClearToSaveData(data, 'world-1', '1-5');
    expect(finalRes.unlockedNextWorldId).toBe('world-2');
    expect(finalRes.nextData.unlockedWorldIds).toContain('world-2');
    expect(hasClearedWorld1(finalRes.nextData.clearedStageIds)).toBe(true);
    expect(finalRes.nextData.currentWorldId).toBe('world-2');
    expect(finalRes.nextData.currentStageNodeId).toBe('2-1');
    expect(finalRes.nextData.swordEquipped).toBe(true);
  });

  it('開発ビルド設定時はデバッグワールド（WORLD 0）と退避ステージが有効になり、本番ビルド設定時は非表示になる', () => {
    const devCfg = resolveBuildConfig('development');
    const prodCfg = resolveBuildConfig('production');

    expect(devCfg.isDevBuild).toBe(true);
    expect(devCfg.enableDebugWorld).toBe(true);
    expect(prodCfg.isDevBuild).toBe(false);
    expect(prodCfg.enableDebugWorld).toBe(false);

    const data = createInitialSaveData();

    // 開発ビルド：マップ1未クリアでもマップ選択UIが出て、デバッグランドの全ノードが解放済み
    expect(canShowWorldSelect(data.clearedStageIds, devCfg.enableDebugWorld)).toBe(true);
    const devWorlds = getUnlockedWorlds(data.unlockedWorldIds, devCfg.enableDebugWorld);
    expect(devWorlds.some((w) => w.id === DEBUG_WORLD_ID)).toBe(true);
    expect(DEBUG_WORLD.nodes).toHaveLength(DEBUG_STAGES.length);
    expect(isStageNodeUnlocked(DEBUG_WORLD, 0, [])).toBe(true);
    expect(isStageNodeUnlocked(DEBUG_WORLD, 1, [])).toBe(true);

    // 本番ビルド：マップ1未クリアではマップ選択UIは非表示で、デバッグランドも含まれない
    expect(canShowWorldSelect(data.clearedStageIds, prodCfg.enableDebugWorld)).toBe(false);
    const prodWorlds = getUnlockedWorlds(data.unlockedWorldIds, prodCfg.enableDebugWorld);
    expect(prodWorlds.some((w) => w.id === DEBUG_WORLD_ID)).toBe(false);
  });
});
