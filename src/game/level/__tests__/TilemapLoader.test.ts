import { describe, expect, it } from 'vitest';
import { intersectsAABB } from '../../../engine/physics/AABB';
import { PLAYER_CONFIG } from '../../config/constants';
import { isOneWayPlatform } from '../StageTypes';
import { STAGES } from '../stages';
import { parseTilemapStage } from '../TilemapLoader';

describe('parseTilemapStage（タイルマップローダー）', () => {
  it('文字グリッドからスポーン・ゴール・矩形結合されたソリッド床とすり抜け床を生成する', () => {
    const stage = parseTilemapStage({
      id: 'test-grid',
      name: 'Test Grid Stage',
      tileSize: 40,
      theme: 'pastel-sky',
      grid: [
        '..........',
        '...---....',
        '..-----...',
        '.P.....G..',
        '##########',
        '##########',
      ],
    });

    expect(stage.width).toBe(10 * 40);
    expect(stage.height).toBe(6 * 40);
    expect(stage.theme).toBe('pastel-sky');

    // P (col=1, row=3) の足元が row=4 (y=160) の地面上面にぴったり揃う
    expect(stage.spawn.y + PLAYER_CONFIG.hitboxHeight).toBe(4 * 40);
    // G (col=7, row=3) の台座下端が row=4 (y=160) の地面上面にぴったり揃う
    expect(stage.goal.y + stage.goal.height).toBe(4 * 40);

    // 10x2 の '#' 地面は1つの大きな ground 矩形に結合される
    const solids = stage.platforms.filter((p) => !isOneWayPlatform(p));
    expect(solids).toHaveLength(1);
    expect(solids[0]).toMatchObject({
      x: 0,
      y: 160,
      width: 400,
      height: 80,
      kind: 'ground',
      oneWay: false,
    });

    // 2段の '-' すり抜け床は横方向には結合され、縦方向には別々の足場として維持される
    const bridges = stage.platforms.filter((p) => isOneWayPlatform(p));
    expect(bridges).toHaveLength(2);
    expect(bridges[0]).toMatchObject({
      x: 3 * 40,
      y: 1 * 40,
      width: 3 * 40,
      kind: 'bridge',
      oneWay: true,
    });
    expect(bridges[1]).toMatchObject({
      x: 2 * 40,
      y: 2 * 40,
      width: 5 * 40,
      kind: 'bridge',
      oneWay: true,
    });
  });

  it('数値2次元配列（tiles）および Tiled風1次元レイヤー（tiledLayer）からも読み込める', () => {
    const from2D = parseTilemapStage({
      id: 'num-2d',
      name: 'Numeric 2D',
      tileSize: 32,
      tiles: [
        [3, 0, 0, 0, 3],
        [3, 8, 4, 9, 3],
        [3, 1, 1, 1, 3],
      ],
    });

    expect(from2D.width).toBe(5 * 32);
    expect(from2D.height).toBe(3 * 32);
    expect(from2D.platforms.some((p) => p.kind === 'stone')).toBe(true);
    expect(from2D.platforms.some((p) => p.kind === 'ground')).toBe(true);
    expect(from2D.platforms.some((p) => isOneWayPlatform(p))).toBe(true);

    const fromTiled = parseTilemapStage({
      id: 'tiled-1d',
      name: 'Tiled 1D',
      tileSize: 32,
      tiledLayer: {
        cols: 4,
        rows: 3,
        data: [
          0, 0, 0, 0,
          8, 2, 2, 9,
          1, 1, 1, 1,
        ],
      },
    });

    expect(fromTiled.width).toBe(4 * 32);
    expect(fromTiled.platforms.some((p) => p.kind === 'ice' && p.width === 64)).toBe(true);
  });

  it('敵タイル記号（W: patrol, J: jumper, F: flyer）から敵スポーン配列を抽出する', () => {
    const stage = parseTilemapStage({
      id: 'enemy-markers',
      name: 'Enemy Markers',
      tileSize: 40,
      grid: [
        '.....F....',
        '.P..W..J.G',
        '##########',
      ],
    });

    expect(stage.enemies).toHaveLength(3);
    expect(stage.enemies?.map((e) => e.kind)).toEqual(['flyer', 'patrol', 'jumper']);
  });

  it('ギミック・アイテム記号（^: トゲ結合, H/V: 動く足場, M: チェックポイント, T: 宝箱, K/O/S/D/C: アイテム）を正しく抽出する', () => {
    const stage = parseTilemapStage({
      id: 'gimmick-markers',
      name: 'Gimmick Markers',
      tileSize: 40,
      grid: [
        '.S.O.K.D.C..',
        'TP.^^^.H.V.M',
        '###########G',
        '############',
      ],
    });

    // 3連続の '^' は幅 120px の1つのトゲベッドに結合される
    expect(stage.spikes).toHaveLength(1);
    expect(stage.spikes?.[0]?.width).toBe(3 * 40);

    // 横移動リフト ('H') と縦移動リフト ('V')
    expect(stage.movingPlatforms).toHaveLength(2);
    expect(stage.movingPlatforms?.[0]?.moveX).toBeGreaterThan(0);
    expect(stage.movingPlatforms?.[0]?.moveY).toBe(0);
    expect(stage.movingPlatforms?.[1]?.moveX).toBe(0);
    expect(stage.movingPlatforms?.[1]?.moveY).toBeLessThan(0);

    // チェックポイント ('M')、宝箱 ('T': sword)、アイテム ('S': sword, 'O': mikan, 'K': cake, 'D': doctor-yellow, 'C': chili)
    expect(stage.checkpoints).toHaveLength(1);
    expect(stage.chests).toHaveLength(1);
    expect(stage.chests?.[0]?.contents).toBe('sword');
    expect(stage.items).toHaveLength(5);
    expect(stage.items?.map((it) => it.kind)).toEqual([
      'sword',
      'mikan',
      'cake',
      'doctor-yellow',
      'chili',
    ]);
  });

  it('未知の記号を拡張マーカー（markers）として保持し、行長不一致やスポーン欠落時は例外を投げる', () => {
    const withMarkers = parseTilemapStage({
      id: 'markers',
      name: 'Markers',
      tileSize: 40,
      grid: [
        '.P..E..Q.G',
        '##########',
      ],
    });
    expect(withMarkers.markers).toEqual([
      { symbol: 'E', col: 4, row: 0, x: 160, y: 0 },
      { symbol: 'Q', col: 7, row: 0, x: 280, y: 0 },
    ]);

    expect(() =>
      parseTilemapStage({
        id: 'bad-row',
        name: 'Bad Row',
        grid: ['....', '..'],
      }),
    ).toThrow(/length/);

    expect(() =>
      parseTilemapStage({
        id: 'no-spawn',
        name: 'No Spawn',
        grid: ['...G', '####'],
      }),
    ).toThrow(/spawn/);
  });
});

describe('本番ステージデータ（STAGES: stage1.json / stage2.json）の整合性検証', () => {
  it('全ステージのスポーン地点がソリッド地形にめり込んでおらず、ゴール直下に足場が存在する', () => {
    expect(STAGES.length).toBeGreaterThanOrEqual(2);

    for (const stage of STAGES) {
      expect(stage.width).toBeGreaterThanOrEqual(4000);
      expect(stage.height).toBeGreaterThanOrEqual(720);

      const solids = stage.platforms.filter((p) => !isOneWayPlatform(p));
      const oneWays = stage.platforms.filter((p) => isOneWayPlatform(p));
      expect(solids.length).toBeGreaterThan(0);
      expect(oneWays.length).toBeGreaterThan(0);
      expect((stage.spikes ?? []).length).toBeGreaterThan(0);
      expect((stage.movingPlatforms ?? []).length).toBeGreaterThan(0);
      expect((stage.checkpoints ?? []).length).toBeGreaterThan(0);
      expect((stage.chests ?? []).length).toBeGreaterThan(0);
      expect((stage.items ?? []).some((it) => it.kind === 'cake')).toBe(true);
      expect((stage.items ?? []).some((it) => it.kind === 'mikan')).toBe(true);
      expect((stage.items ?? []).some((it) => it.kind === 'doctor-yellow')).toBe(true);

      // 宝箱のすぐ足元にソリッド床が存在すること
      for (const ch of stage.chests ?? []) {
        const chH = ch.height ?? 34;
        const chW = ch.width ?? 40;
        const chFootProbe = {
          x: ch.x + 6,
          y: ch.y + chH,
          width: chW - 12,
          height: 4,
        };
        expect(solids.some((solid) => intersectsAABB(chFootProbe, solid))).toBe(true);
      }

      // チェックポイント旗のすぐ足元にソリッド床が存在すること
      for (const cp of stage.checkpoints ?? []) {
        const cpH = cp.height ?? 68;
        const cpW = cp.width ?? 36;
        const cpFootProbe = {
          x: cp.x + 6,
          y: cp.y + cpH,
          width: cpW - 12,
          height: 4,
        };
        expect(solids.some((solid) => intersectsAABB(cpFootProbe, solid))).toBe(true);
      }

      // スポーン時のプレイヤーAABBがどのソリッド地形とも重なっていないこと
      const playerSpawnBox = {
        x: stage.spawn.x,
        y: stage.spawn.y,
        width: PLAYER_CONFIG.hitboxWidth,
        height: PLAYER_CONFIG.hitboxHeight,
      };
      for (const solid of solids) {
        expect(intersectsAABB(playerSpawnBox, solid)).toBe(false);
      }

      // ゴールのすぐ足元（+2px下）にソリッド床が存在し、空中に浮いていないこと
      const goalFootProbe = {
        x: stage.goal.x + 8,
        y: stage.goal.y + stage.goal.height,
        width: stage.goal.width - 16,
        height: 4,
      };
      const hasFloorUnderGoal = solids.some((solid) => intersectsAABB(goalFootProbe, solid));
      expect(hasFloorUnderGoal).toBe(true);
    }
  });
});
