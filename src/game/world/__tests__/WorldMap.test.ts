import { describe, expect, it } from 'vitest';
import { createInitialSaveData } from '../../save/SaveData';
import {
  applyStageClearToSaveData,
  getWorldById,
  hasClearedWorld1,
  isStageNodeUnlocked,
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
  });
});
