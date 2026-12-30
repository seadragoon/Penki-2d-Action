import { describe, expect, it } from 'vitest';
import type { Rect } from '../../../engine/physics/AABB';
import { ENEMY_CONFIG } from '../../config/constants';
import { parseTilemapStage } from '../../level/TilemapLoader';
import { validateTilemapStageJson } from '../../level/StageValidator';
import { BigBossEnemy, MidBossEnemy } from '../BossEnemy';
import { EnemyProjectile } from '../EnemyProjectile';
import {
  createEnemy,
  HeavyEnemy,
  IceArmorEnemy,
  ShieldEnemy,
} from '../EnemyTypes';
import { FallingIcePlatform, IceWall } from '../Gimmicks';

const FLOOR: Rect[] = [{ x: 0, y: 400, width: 1200, height: 40 }];

describe('マップ3新規ギミック（氷の壁・落ちる氷の足場）', () => {
  it('IceWall（分厚い氷壁 maxHits: 4）は同一火炎の重複を無視し、4回の火炎攻撃で融解して通れるようになる', () => {
    const wall = new IceWall('wall-4', {
      x: 200,
      y: 280,
      width: 40,
      height: 120,
      maxHits: 4,
    });

    expect(wall.isAlive).toBe(true);
    expect(wall.hitsRemaining).toBe(4);
    expect(wall.collider).not.toBeNull();

    // 1回目の火炎放射
    const hit1 = wall.applyFlameHit('flame-1');
    expect(hit1).toEqual({ melted: false, remainingHits: 3 });
    // 同じ火炎放射インスタンスの再ヒットは無視される
    expect(wall.applyFlameHit('flame-1')).toBeNull();
    expect(wall.hitsRemaining).toBe(3);

    // 2回目・3回目
    expect(wall.applyFlameHit('flame-2')).toEqual({ melted: false, remainingHits: 2 });
    expect(wall.applyFlameHit('flame-3')).toEqual({ melted: false, remainingHits: 1 });
    expect(wall.isAlive).toBe(true);
    expect(wall.collider).not.toBeNull();

    // 4回目で完全に融解し、コライダーが無効化される
    expect(wall.applyFlameHit('flame-4')).toEqual({ melted: true, remainingHits: 0 });
    expect(wall.isAlive).toBe(false);
    expect(wall.collider).toBeNull();

    // reset で復元される
    wall.reset();
    expect(wall.isAlive).toBe(true);
    expect(wall.hitsRemaining).toBe(4);
    expect(wall.collider).not.toBeNull();
  });

  it('FallingIcePlatform はプレイヤーが乗ると震え予告のあとに落下し、一定時間後に元位置へ再出現する', () => {
    const platform = new FallingIcePlatform('fi-1', {
      x: 300,
      y: 260,
      width: 80,
      height: 20,
      shakeDuration: 0.5,
      respawnDelay: 1.5,
    });

    expect(platform.currentState).toBe('idle');
    expect(platform.isColliderActive).toBe(true);

    // 足場上に乗ったプレイヤー矩形でトリガー
    const playerOnTop: Rect = { x: 320, y: 196, width: 38, height: 64 };
    expect(platform.triggerIfRiding(playerOnTop, true)).toBe(true);
    expect(platform.currentState).toBe('shaking');
    expect(platform.isColliderActive).toBe(true);

    // 0.3秒後はまだ震え中（乗れる）
    for (let i = 0; i < 18; i++) {
      platform.fixedUpdate(1 / 60);
    }
    expect(platform.currentState).toBe('shaking');
    expect(platform.isColliderActive).toBe(true);

    // さらに 0.3秒経過で落下開始するが、落下中も乗ってジャンプできるようコライダーは有効なまま
    for (let i = 0; i < 18; i++) {
      platform.fixedUpdate(1 / 60);
    }
    expect(platform.currentState).toBe('falling');
    expect(platform.isColliderActive).toBe(true);
    expect(platform.collider).not.toBeNull();
    expect(platform.deltaY).toBeGreaterThan(0);
    expect(platform.y).toBeGreaterThan(260);

    // respawnDelay 経過で元の位置へ再出現する
    for (let i = 0; i < 100; i++) {
      platform.fixedUpdate(1 / 60);
    }
    expect(platform.currentState).toBe('idle');
    expect(platform.isColliderActive).toBe(true);
    expect(platform.y).toBe(260);
  });
});

describe('マップ3新エネミー3種（ice-armor / shield / heavy）', () => {
  it('IceArmorEnemy は踏みつけ・通常攻撃・氷・雷をすべて弾き、火炎攻撃とみかん無敵のみ通る', () => {
    const enemy = createEnemy('ia-1', {
      kind: 'ice-armor',
      x: 200,
      y: 362,
    }) as IceArmorEnemy;

    expect(enemy).toBeInstanceOf(IceArmorEnemy);
    expect(enemy.isStompImmune).toBe(true);
    expect(enemy.checkAttackDefense('wing-swing', 150).blocked).toBe(true);
    expect(enemy.checkAttackDefense('sword-slash-1', 150).blocked).toBe(true);
    expect(enemy.checkAttackDefense('sword-shockwave', 150).blocked).toBe(true);
    expect(enemy.checkAttackDefense('ice-attack', 150).blocked).toBe(true);
    expect(enemy.checkAttackDefense('thunder-attack', 150).blocked).toBe(true);

    expect(enemy.checkAttackDefense('flame-breath', 150).blocked).toBe(false);
    expect(enemy.checkAttackDefense('mikan-touch', 150).blocked).toBe(false);
  });

  it('ShieldEnemy は正面からの通常攻撃を盾で防ぎ、背後攻撃・火炎攻撃（貫通）・踏みつけが有効', () => {
    const enemy = createEnemy('sh-1', {
      kind: 'shield',
      x: 300,
      y: 362,
      initialFacing: -1, // 左向き
    }) as ShieldEnemy;

    expect(enemy).toBeInstanceOf(ShieldEnemy);
    expect(enemy.isStompImmune).toBe(false);

    // 正面（左側 x=240）からの通常攻撃はガードされる
    expect(enemy.checkAttackDefense('sword-slash-1', 240)).toEqual({
      blocked: true,
      reason: 'shield-guard',
    });
    expect(enemy.checkAttackDefense('wing-swing', 240).blocked).toBe(true);

    // 背後（右側 x=380）からの通常攻撃は通る
    expect(enemy.checkAttackDefense('sword-slash-1', 380).blocked).toBe(false);

    // 正面（左側 x=240）でも火炎攻撃は盾を貫通して通る
    expect(enemy.checkAttackDefense('flame-breath', 240).blocked).toBe(false);
  });

  it('HeavyEnemy は高HP（6）で生成される', () => {
    const enemy = createEnemy('hv-1', {
      kind: 'heavy',
      x: 400,
      y: 350,
    }) as HeavyEnemy;

    expect(enemy).toBeInstanceOf(HeavyEnemy);
    expect(enemy.maxHp).toBe(ENEMY_CONFIG.heavy.hp);
    expect(enemy.width).toBe(ENEMY_CONFIG.heavy.width);
  });
});

describe('ボス飛び道具攻撃パターン（中ボス・大ボス）', () => {
  it('MidBossEnemy (ice-line) は突進後に氷弾を2連射する', () => {
    const boss = new MidBossEnemy('mb-ice', {
      x: 600,
      y: 400 - ENEMY_CONFIG.midBoss.height,
      projectilePattern: 'ice-line',
    });
    boss.grounded = true;

    const spawned: ReturnType<MidBossEnemy['consumePendingProjectiles']> = [];
    for (let i = 0; i < 360; i++) {
      boss.fixedUpdate(1 / 60, FLOOR, [], {
        playerCenterX: 200,
        arenaBounds: { minX: 100, maxX: 900 },
      });
      spawned.push(...boss.consumePendingProjectiles());
      if (spawned.length >= 2) break;
    }

    expect(spawned.length).toBeGreaterThanOrEqual(2);
    expect(spawned[0]?.style).toBe('ice');
    expect(spawned[0]?.direction).toBe(-1);
  });

  it('BigBossEnemy (ice-spread) は通常時3方向・怒り時5方向の扇状氷弾を発射し、EnemyProjectileが斜め飛行する', () => {
    const boss = new BigBossEnemy('bb-ice', {
      x: 650,
      y: 400 - ENEMY_CONFIG.boss.height,
      maxHp: 20,
      projectilePattern: 'ice-spread',
    });
    boss.grounded = true;

    let firstVolley: ReturnType<BigBossEnemy['consumePendingProjectiles']> = [];
    for (let i = 0; i < 360; i++) {
      boss.fixedUpdate(1 / 60, FLOOR, [], {
        playerCenterX: 200,
        arenaBounds: { minX: 100, maxX: 950 },
      });
      const list = boss.consumePendingProjectiles();
      if (list.length > 0) {
        firstVolley = list;
        break;
      }
    }

    expect(firstVolley).toHaveLength(3);
    // 斜め上・水平・斜め下それぞれの vy を持つ
    expect(firstVolley.some((p) => (p.vy ?? 0) < 0)).toBe(true);
    expect(firstVolley.some((p) => (p.vy ?? 0) > 0)).toBe(true);

    // 斜め弾の飛行を EnemyProjectile で確認
    const angled = firstVolley.find((p) => (p.vy ?? 0) < 0)!;
    const proj = new EnemyProjectile({
      id: 'ice-angled',
      x: angled.x,
      y: angled.y,
      direction: angled.direction,
      speed: angled.speed,
      vx: angled.vx,
      vy: angled.vy,
      maxRange: angled.maxRange,
      style: angled.style,
    });
    const startY = proj.y;
    proj.fixedUpdate(0.1, []);
    expect(proj.y).toBeLessThan(startY);
    expect(proj.style).toBe('ice');

    // HP50%以下の怒り状態では5方向ショットに強化される
    boss.takeDamage(12, 1);
    expect(boss.isEnraged).toBe(true);
    let enragedVolley: ReturnType<BigBossEnemy['consumePendingProjectiles']> = [];
    for (let i = 0; i < 420; i++) {
      boss.fixedUpdate(1 / 60, FLOOR, [], {
        playerCenterX: 200,
        arenaBounds: { minX: 100, maxX: 950 },
      });
      const list = boss.consumePendingProjectiles();
      if (list.length > 0) {
        enragedVolley = list;
        break;
      }
    }
    expect(enragedVolley).toHaveLength(5);
  });
});

describe('TilemapLoader & StageValidator のマップ3記号統合', () => {
  it('新記号 Y / 4 / I / A / U / N が正しくパース・結合・検証される', () => {
    const raw = {
      id: 'test-w3-symbols',
      name: 'W3テスト',
      grid: [
        '................',
        '.......II.......',
        '....Y......4....',
        '....Y......4....',
        '.P..Y.A.U.N4..G.',
        '################',
      ],
    };

    const validation = validateTilemapStageJson(raw);
    expect(validation.valid).toBe(true);

    const stage = parseTilemapStage(raw);
    expect(stage.iceWalls).toHaveLength(2);
    expect(stage.iceWalls?.[0]).toMatchObject({ maxHits: 1, width: 40, height: 120 });
    expect(stage.iceWalls?.[1]).toMatchObject({ maxHits: 4, width: 40, height: 120 });

    expect(stage.fallingIcePlatforms).toHaveLength(1);
    expect(stage.fallingIcePlatforms?.[0]).toMatchObject({ width: 80 });

    expect(stage.enemies?.map((e) => e.kind)).toEqual([
      'ice-armor',
      'shield',
      'heavy',
    ]);
  });
});
