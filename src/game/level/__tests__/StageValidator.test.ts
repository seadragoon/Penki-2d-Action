import { describe, expect, it } from 'vitest';
import debugStage1Json from '../data/debug/debug-stage1.json';
import debugStage2Json from '../data/debug/debug-stage2.json';
import {
  WORLD1_STAGE_JSONS,
  WORLD2_STAGE_JSONS,
  WORLD3_STAGE_JSONS,
} from '../stages';
import { validateTilemapStageJson } from '../StageValidator';
import {
  composeSectionsToGrid,
  parseTilemapStage,
  type TilemapStageJson,
} from '../TilemapLoader';

describe('sections 横連結 ＆ StageValidator（自動ステージ品質チェック）', () => {
  it('sections 配列を横連結して StageData を生成でき、境界をまたぐ地面も1つに結合される', () => {
    const raw: TilemapStageJson = {
      id: 'sec-test-1',
      name: 'セクション結合テスト',
      tileSize: 40,
      legend: {
        '1': { type: 'chest', contents: 'mikan' },
        '2': { type: 'chest', contents: 'doctor-yellow' },
      },
      sections: [
        {
          name: '前半',
          grid: [
            '..........',
            '....1.....',
            '...===....',
            '.P..K..W..',
            '##########',
          ],
        },
        {
          name: '後半',
          grid: [
            '..........',
            '.....2....',
            '....===...',
            '..M..K..G.',
            '##########',
          ],
        },
      ],
    };

    const merged = composeSectionsToGrid(raw.id, raw.sections!);
    expect(merged).toHaveLength(5);
    expect(merged[0]).toHaveLength(20);

    const stage = parseTilemapStage(raw);
    expect(stage.width).toBe(20 * 40);
    expect(stage.height).toBe(5 * 40);
    // 連結された最下行 20 マスの '#' が1つの大きな ground に結合される
    const grounds = stage.platforms.filter((p) => p.kind === 'ground');
    expect(grounds).toHaveLength(1);
    expect(grounds[0]?.width).toBe(20 * 40);
    expect(stage.chests?.map((c) => c.contents)).toEqual(['mikan', 'doctor-yellow']);

    // マップ1相当のルール（剣・唐辛子禁止、ケーキ2個）でバリデーション通過
    const result = validateTilemapStageJson(raw, {
      forbiddenItems: ['sword', 'chili'],
      minCakes: 2,
      maxCakes: 2,
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.summary.sectionCount).toBe(2);
    expect(result.summary.itemCounts.cake).toBe(2);
  });

  it('セクション間の行数不一致や列数ズレを検知する', () => {
    const mismatchedRows: TilemapStageJson = {
      id: 'bad-rows',
      name: '行数ズレ',
      sections: [
        { name: '前半', grid: ['.....', '.P...', '#####'] },
        { name: '後半', grid: ['..G..', '#####'] },
      ],
    };
    const rowRes = validateTilemapStageJson(mismatchedRows);
    expect(rowRes.valid).toBe(false);
    expect(rowRes.errors[0]).toContain('row count');

    const mismatchedCols: TilemapStageJson = {
      id: 'bad-cols',
      name: '列数ズレ',
      sections: [
        { name: '前半', grid: ['.....', '.P....', '#####'] },
        { name: '後半', grid: ['.....', '..G..', '#####'] },
      ],
    };
    const colRes = validateTilemapStageJson(mismatchedCols);
    expect(colRes.valid).toBe(false);
    expect(colRes.errors[0]).toContain('length');
  });

  it('空中浮遊ミス（トゲ・地上敵・宝箱・チェックポイント）と禁止アイテム混入を自動検知する', () => {
    const badStage: TilemapStageJson = {
      id: 'bad-placement',
      name: '配置ミス検証',
      sections: [
        {
          name: 'ミス詰め合わせ',
          grid: [
            '..^..W..T..M..',
            '..............',
            '.P....S....G..',
            '##############',
          ],
        },
      ],
    };

    const res = validateTilemapStageJson(badStage, {
      forbiddenItems: ['sword', 'chili'],
      minCakes: 2,
    });

    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('トゲ'))).toBe(true);
    expect(res.errors.some((e) => e.includes('地上敵'))).toBe(true);
    expect(res.errors.some((e) => e.includes('宝箱'))).toBe(true);
    expect(res.errors.some((e) => e.includes('チェックポイント'))).toBe(true);
    expect(res.errors.some((e) => e.includes('禁止アイテム "sword"'))).toBe(true);
    expect(res.errors.some((e) => e.includes('ケーキの数が不足'))).toBe(true);
  });

  it('既存の退避デバッグステージ2種が基本構造チェックを通過する', () => {
    const res1 = validateTilemapStageJson(debugStage1Json as TilemapStageJson);
    const res2 = validateTilemapStageJson(debugStage2Json as TilemapStageJson);
    expect(res1.valid).toBe(true);
    expect(res2.valid).toBe(true);
  });

  it('マップ1（ふわふわランド: 1-1〜1-5）の全ステージがガイドの品質基準とアイテム制約を満たす', () => {
    expect(WORLD1_STAGE_JSONS).toHaveLength(5);

    for (const raw of WORLD1_STAGE_JSONS) {
      const res = validateTilemapStageJson(raw, {
        forbiddenItems: ['sword', 'chili'],
        minCakes: 2,
        maxCakes: 2,
      });
      expect(res.errors, `${raw.id} のバリデーションエラー`).toEqual([]);
      expect(res.valid).toBe(true);
      expect(res.summary.sectionCount).toBeGreaterThanOrEqual(8);
      expect(res.summary.cols).toBeGreaterThanOrEqual(200);
      expect(res.summary.chestContents.length).toBeGreaterThanOrEqual(1);
    }

    // 1-1: みかん未登場・20行
    const s1 = validateTilemapStageJson(WORLD1_STAGE_JSONS[0]!);
    expect(s1.summary.rows).toBe(20);
    expect(s1.summary.itemCounts.mikan).toBe(0);
    expect(s1.summary.chestContents).toEqual(['doctor-yellow']);

    // 1-2: みかんチュートリアルあり・20行
    const s2 = validateTilemapStageJson(WORLD1_STAGE_JSONS[1]!);
    expect(s2.summary.rows).toBe(20);
    expect(s2.summary.itemCounts.mikan).toBe(1);
    expect(s2.summary.chestContents).toEqual(['doctor-yellow']);

    // 1-3: 中ボスアリーナあり・宝箱(みかん)
    const s3Stage = parseTilemapStage(WORLD1_STAGE_JSONS[2]!);
    expect(s3Stage.bossArenas).toHaveLength(1);
    expect(s3Stage.bossArenas?.[0]?.tier).toBe('mid-boss');
    expect(s3Stage.chests?.map((c) => c.contents)).toEqual(['mikan']);

    // 1-4: 縦＋横スクロール（48行・雲海タワー）・宝箱(1UP)
    const s4 = validateTilemapStageJson(WORLD1_STAGE_JSONS[3]!);
    expect(s4.summary.rows).toBe(48);
    expect(s4.summary.chestContents).toEqual(['doctor-yellow']);

    // 1-5: お城・大ボスアリーナあり・宝箱(みかん)
    const s5Stage = parseTilemapStage(WORLD1_STAGE_JSONS[4]!);
    expect(s5Stage.bossArenas).toHaveLength(1);
    expect(s5Stage.bossArenas?.[0]?.tier).toBe('boss');
    expect(s5Stage.chests?.map((c) => c.contents)).toEqual(['mikan']);
  });

  it('マップ2新敵記号（X: spiky / R: shooter / L: mini）を正しく読み込み、空中浮遊を自動検知する', () => {
    const validW2: TilemapStageJson = {
      id: 'w2-enemy-test',
      name: 'マップ2新敵テスト',
      tileSize: 40,
      sections: [
        {
          name: '新敵配置',
          grid: [
            '................',
            '.P..X..R..LLL.G.',
            '################',
          ],
        },
      ],
    };

    const stage = parseTilemapStage(validW2);
    expect(stage.enemies?.map((e) => e.kind)).toEqual([
      'spiky',
      'shooter',
      'mini',
      'mini',
      'mini',
    ]);
    const validRes = validateTilemapStageJson(validW2);
    expect(validRes.valid).toBe(true);

    // 空中浮遊させた場合は3種ともエラーになる
    const floatingW2: TilemapStageJson = {
      id: 'w2-floating-test',
      name: 'マップ2新敵空中浮遊テスト',
      sections: [
        {
          name: '空中配置ミス',
          grid: [
            '...X...R...L....',
            '................',
            '.P............G.',
            '################',
          ],
        },
      ],
    };
    const invalidRes = validateTilemapStageJson(floatingW2);
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.errors.some((e) => e.includes('spiky'))).toBe(true);
    expect(invalidRes.errors.some((e) => e.includes('shooter'))).toBe(true);
    expect(invalidRes.errors.some((e) => e.includes('mini'))).toBe(true);
  });

  it('マップ2（もりもりフォレスト: 2-1〜2-5）の全ステージが品質基準・テーマ・ボスHP目安を満たす', () => {
    expect(WORLD2_STAGE_JSONS).toHaveLength(5);

    for (const raw of WORLD2_STAGE_JSONS) {
      const res = validateTilemapStageJson(raw, {
        forbiddenItems: ['sword', 'chili'],
        minCakes: 2,
        maxCakes: 2,
      });
      expect(res.errors, `${raw.id} のバリデーションエラー`).toEqual([]);
      expect(res.valid).toBe(true);
      if (raw.id === '2-4') {
        // 2-4 は横1画面(32列)固定の完全縦スクロール大樹タワー
        expect(res.summary.cols).toBe(32);
        expect(res.summary.rows).toBeGreaterThanOrEqual(80);
      } else {
        expect(res.summary.sectionCount).toBeGreaterThanOrEqual(8);
        expect(res.summary.cols).toBeGreaterThanOrEqual(200);
      }
      expect(res.summary.chestContents.length).toBeGreaterThanOrEqual(1);
    }

    // 2-1: forest-morning・mini群れあり・木の上部に宝箱(みかん)
    const w2_1 = parseTilemapStage(WORLD2_STAGE_JSONS[0]!);
    expect(w2_1.theme).toBe('forest-morning');
    expect(w2_1.enemies?.some((e) => e.kind === 'mini')).toBe(true);
    expect(w2_1.chests?.map((c) => c.contents)).toEqual(['mikan']);

    // 2-2: forest-deep・spiky初登場・下に降りて左に戻ると宝箱(1UP)
    const w2_2 = parseTilemapStage(WORLD2_STAGE_JSONS[1]!);
    expect(w2_2.theme).toBe('forest-deep');
    expect(w2_2.enemies?.some((e) => e.kind === 'spiky')).toBe(true);
    expect(w2_2.chests?.map((c) => c.contents)).toEqual(['doctor-yellow']);

    // 2-3: forest-deep・shooter初登場・中ボス(HP 11)
    const w2_3 = parseTilemapStage(WORLD2_STAGE_JSONS[2]!);
    expect(w2_3.theme).toBe('forest-deep');
    expect(w2_3.enemies?.some((e) => e.kind === 'shooter')).toBe(true);
    expect(w2_3.bossArenas).toHaveLength(1);
    expect(w2_3.bossArenas?.[0]?.tier).toBe('mid-boss');
    expect(w2_3.bossArenas?.[0]?.enemies[0]?.maxHp).toBe(11);

    // 2-4: forest-morning・横32列×縦96行の完全縦スクロール大樹タワー・宝箱(1UP)
    const w2_4Val = validateTilemapStageJson(WORLD2_STAGE_JSONS[3]!);
    const w2_4 = parseTilemapStage(WORLD2_STAGE_JSONS[3]!);
    expect(w2_4Val.summary.cols).toBe(32);
    expect(w2_4Val.summary.rows).toBe(96);
    expect(w2_4.theme).toBe('forest-morning');
    expect(w2_4.chests?.map((c) => c.contents)).toEqual(['doctor-yellow']);

    // 2-5: forest-castle・48行(木登り→城内→屋上大ボス HP 17)・みかん無し・宝箱(1UP)
    const w2_5Val = validateTilemapStageJson(WORLD2_STAGE_JSONS[4]!);
    const w2_5 = parseTilemapStage(WORLD2_STAGE_JSONS[4]!);
    expect(w2_5Val.summary.rows).toBe(48);
    expect(w2_5Val.summary.itemCounts.mikan).toBe(0);
    expect(w2_5.theme).toBe('forest-castle');
    expect(w2_5.bossArenas).toHaveLength(1);
    expect(w2_5.bossArenas?.[0]?.tier).toBe('boss');
    expect(w2_5.bossArenas?.[0]?.enemies[0]?.maxHp).toBe(17);
    expect(w2_5.chests?.map((c) => c.contents)).toEqual(['doctor-yellow']);
  });

  it('マップ3（ひんやりスノー山: 3-1〜3-5）の全ステージがガイドの品質基準・火炎ギミック・登頂構造・飛び道具ボスを満たす', () => {
    expect(WORLD3_STAGE_JSONS).toHaveLength(5);

    for (const raw of WORLD3_STAGE_JSONS) {
      const res = validateTilemapStageJson(raw, {
        forbiddenItems: ['sword', 'chili'],
        minCakes: 2,
        maxCakes: 2,
      });
      expect(res.errors, `${raw.id} のバリデーションエラー`).toEqual([]);
      expect(res.valid).toBe(true);
      expect(res.summary.sectionCount).toBeGreaterThanOrEqual(8);
      expect(res.summary.cols).toBeGreaterThanOrEqual(200);
      expect(res.summary.chestContents.length).toBeGreaterThanOrEqual(1);

      const parsed = parseTilemapStage(raw);
      // 1ステージ最低2箇所の火炎攻撃ギミック（氷の壁）
      expect(
        (parsed.iceWalls ?? []).length,
        `${raw.id} の火炎ギミック（氷壁）数`,
      ).toBeGreaterThanOrEqual(2);
      // 落ちる氷の足場・動く床による空中移動要素
      expect((parsed.fallingIcePlatforms ?? []).length).toBeGreaterThanOrEqual(1);
      expect((parsed.movingPlatforms ?? []).length).toBeGreaterThanOrEqual(2);

      // スタート地点および各チェックポイント付近（水平160px以内・同高さ帯）に敵がいないこと
      const safePoints = [
        { label: 'spawn', x: parsed.spawn.x, y: parsed.spawn.y },
        ...(parsed.checkpoints ?? []).map((cp, i) => ({
          label: `checkpoint#${i}`,
          x: cp.x,
          y: cp.y,
        })),
      ];
      for (const pt of safePoints) {
        for (const enemy of parsed.enemies ?? []) {
          const dx = Math.abs(enemy.x - pt.x);
          const dy = Math.abs(enemy.y - pt.y);
          expect(
            dx < 160 && dy < 80,
            `${raw.id} の ${pt.label} 付近に敵(${enemy.kind})が近すぎます (dx=${dx}, dy=${dy})`,
          ).toBe(false);
        }
      }
    }

    // 3-1: snow-gelande・序盤ゲレンデ
    const w3_1 = parseTilemapStage(WORLD3_STAGE_JSONS[0]!);
    expect(w3_1.theme).toBe('snow-gelande');
    expect(w3_1.chests?.map((c) => c.contents)).toEqual(['mikan']);

    // 3-2: ice-cave・氷の洞窟・ice-armor / shield 初登場
    const w3_2 = parseTilemapStage(WORLD3_STAGE_JSONS[1]!);
    expect(w3_2.theme).toBe('ice-cave');
    expect(w3_2.enemies?.some((e) => e.kind === 'ice-armor')).toBe(true);
    expect(w3_2.enemies?.some((e) => e.kind === 'shield')).toBe(true);
    expect(w3_2.chests?.map((c) => c.contents)).toEqual(['doctor-yellow']);

    // 3-3: ice-mountain・だんだん登る構造(32行)・heavy初登場・飛び道具中ボス(ice-line)＆ゴールはアリーナ外
    const w3_3Val = validateTilemapStageJson(WORLD3_STAGE_JSONS[2]!);
    const w3_3 = parseTilemapStage(WORLD3_STAGE_JSONS[2]!);
    expect(w3_3Val.summary.rows).toBe(32);
    expect(w3_3.theme).toBe('ice-mountain');
    expect(w3_3.goal.y).toBeLessThan(w3_3.spawn.y);
    expect(w3_3.enemies?.some((e) => e.kind === 'heavy')).toBe(true);
    expect(w3_3.bossArenas?.[0]?.tier).toBe('mid-boss');
    expect(w3_3.bossArenas?.[0]?.enemies[0]?.projectilePattern).toBe('ice-line');
    expect(w3_3.goal.x).toBeGreaterThanOrEqual(w3_3.bossArenas![0]!.maxX);

    // 3-4: ice-mountain・だんだん登る絶壁(40行)・火炎4回突破の分厚い氷壁(maxHits: 4)
    const w3_4Val = validateTilemapStageJson(WORLD3_STAGE_JSONS[3]!);
    const w3_4 = parseTilemapStage(WORLD3_STAGE_JSONS[3]!);
    expect(w3_4Val.summary.rows).toBe(40);
    expect(w3_4.theme).toBe('ice-mountain');
    expect(w3_4.goal.y).toBeLessThan(w3_4.spawn.y);
    expect(w3_4.iceWalls?.some((w) => w.maxHits === 4)).toBe(true);
    expect(w3_4.chests?.some((c) => c.contents === 'doctor-yellow')).toBe(true);

    // 3-5: ice-castle・山頂登頂(40行)・飛び道具大ボス(ice-spread)＆ゴールはアリーナ外
    const w3_5Val = validateTilemapStageJson(WORLD3_STAGE_JSONS[4]!);
    const w3_5 = parseTilemapStage(WORLD3_STAGE_JSONS[4]!);
    expect(w3_5Val.summary.rows).toBe(40);
    expect(w3_5.theme).toBe('ice-castle');
    expect(w3_5.goal.y).toBeLessThan(w3_5.spawn.y);
    expect(w3_5.bossArenas?.[0]?.tier).toBe('boss');
    expect(w3_5.bossArenas?.[0]?.enemies[0]?.projectilePattern).toBe('ice-spread');
    expect(w3_5.goal.x).toBeGreaterThanOrEqual(w3_5.bossArenas![0]!.maxX);
    expect(w3_5.chests?.map((c) => c.contents)).toEqual(['doctor-yellow']);
  });
});
