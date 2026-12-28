import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { intersectsAABB, type Rect } from '../../../engine/physics/AABB';
import { createHitbox, resolveCombatHits } from '../../../engine/physics/Combat';
import { ENEMY_CONFIG } from '../../config/constants';
import { createEnemy, FlyerEnemy, JumperEnemy, PatrolEnemy } from '../EnemyTypes';
import type { EnemyVisualState, IEnemyVisual } from '../EnemyVisual';

class StubEnemyVisual implements IEnemyVisual {
  public readonly view = new Container();
  public lastState: EnemyVisualState | null = null;

  public update(state: EnemyVisualState): void {
    this.lastState = state;
  }
}

const DT = 1 / 60;

describe('敵キャラクター基盤（PatrolEnemy / JumperEnemy / FlyerEnemy / Combat連携）', () => {
  it('PatrolEnemy: 足場の上を移動し、崖端および壁で自動的に向きを反転して往復パトロールする', () => {
    // 幅 160px (x: 100 ~ 260) の浮き島足場
    const island: Rect = { x: 100, y: 300, width: 160, height: 40 };
    const visual = new StubEnemyVisual();
    const enemy = new PatrolEnemy('patrol-1', {
      x: 160,
      y: 300 - ENEMY_CONFIG.patrol.height,
      initialFacing: -1,
      speed: 120,
      visual,
    });

    // 最初は左向き (-1) に進み、左の崖端付近で右向き (1) に折り返す
    for (let i = 0; i < 60; i++) {
      enemy.fixedUpdate(DT, [island]);
    }
    expect(enemy.grounded).toBe(true);
    expect(enemy.facing).toBe(1);
    expect(enemy.x).toBeGreaterThanOrEqual(island.x - 4);

    // そのまま25フレーム進めると右端に置いた壁に衝突して左向き (-1) に折り返す
    const rightWall: Rect = { x: 230, y: 220, width: 30, height: 80 };
    for (let i = 0; i < 25; i++) {
      enemy.fixedUpdate(DT, [island, rightWall]);
    }
    expect(enemy.facing).toBe(-1);
    expect(enemy.x + enemy.width).toBeLessThanOrEqual(rightWall.x + 0.01);
  });

  it('JumperEnemy: 地上で一定時間待機＋予備動作の後にジャンプし、着地後に再びサイクルを繰り返す', () => {
    const floor: Rect = { x: 0, y: 400, width: 800, height: 60 };
    const visual = new StubEnemyVisual();
    const jumper = new JumperEnemy('jumper-1', {
      x: 300,
      y: 400 - ENEMY_CONFIG.jumper.height,
      initialFacing: -1,
      jumpInterval: 0.5,
      jumpVelocity: -500,
      speed: 100,
      visual,
    });

    // まず1フレーム進めて接地を確定させる
    jumper.fixedUpdate(DT, [floor]);
    expect(jumper.grounded).toBe(true);

    // ジャンプ直前（約0.45s経過時点）ではしゃがみ予備動作パラメータ (actionParam > 0) が出る
    for (let i = 0; i < 25; i++) {
      jumper.fixedUpdate(DT, [floor]);
    }
    expect(jumper.grounded).toBe(true);
    expect(visual.lastState?.actionParam).toBeGreaterThan(0);

    // 待機時間を超えると上向き初速を得て離陸する
    for (let i = 0; i < 10; i++) {
      jumper.fixedUpdate(DT, [floor]);
    }
    expect(jumper.grounded).toBe(false);
    expect(jumper.y).toBeLessThan(400 - ENEMY_CONFIG.jumper.height);
    expect(jumper.x).toBeLessThan(300);
  });

  it('FlyerEnemy: 重力に落ちず水平往復しながらサイン波で上下に飛行する', () => {
    const visual = new StubEnemyVisual();
    const startY = 200;
    const amplitude = 40;
    const flyer = new FlyerEnemy('flyer-1', {
      x: 300,
      y: startY,
      initialFacing: 1,
      patrolRange: 80,
      speed: 160,
      waveAmplitude: amplitude,
      waveAngularSpeed: 4.0,
      visual,
    });

    let minY = startY;
    let maxY = startY;
    let sawTurnAround = false;

    for (let i = 0; i < 120; i++) {
      flyer.fixedUpdate(DT, []);
      minY = Math.min(minY, flyer.y);
      maxY = Math.max(maxY, flyer.y);
      if (flyer.facing === -1) {
        sawTurnAround = true;
      }
    }

    // 上下のサイン波振動が発生していること
    expect(maxY).toBeGreaterThan(startY + amplitude * 0.8);
    expect(minY).toBeLessThan(startY - amplitude * 0.8);
    // patrolRange (80px) 到達で反転していること
    expect(sawTurnAround).toBe(true);
    expect(flyer.grounded).toBe(false);
  });

  it('Combat連携とreset(): プレイヤー攻撃で被弾・撃破遷移し、撃破後は当たり判定が消え、reset()で初期状態に復活する', () => {
    const floor: Rect = { x: 0, y: 400, width: 600, height: 60 };
    const visual = new StubEnemyVisual();
    const enemy = createEnemy(
      'enemy-combat',
      {
        kind: 'jumper', // 既定 HP = 2
        x: 200,
        y: 400 - ENEMY_CONFIG.jumper.height,
        maxHp: 2,
      },
      visual,
    );

    expect(enemy.hp).toBe(2);
    expect(enemy.hurtbox.active).toBe(true);
    expect(enemy.getActiveHitboxes()).toHaveLength(1);

    // 1発目の羽スイング Hitbox を当てる → HP 1 に減少しノックバック＆フラッシュ発生
    const swing1 = createHitbox({
      instanceId: 'swing-1',
      skillId: 'wing-swing',
      faction: 'player',
      rect: { ...enemy.bounds },
      damage: 1,
      knockbackDirX: 1,
      oncePerSwing: true,
    });

    const hits1 = resolveCombatHits([swing1], [enemy.hurtbox]);
    expect(hits1).toHaveLength(1);
    enemy.takeDamage(hits1[0]!.damage, hits1[0]!.knockbackDir);

    expect(enemy.hp).toBe(1);
    expect(enemy.isAlive).toBe(true);
    expect(enemy.isHurtStunned).toBe(true);
    // 被弾硬直中は接触攻撃 Hitbox が一時無効化される
    expect(enemy.getActiveHitboxes()).toHaveLength(0);

    enemy.fixedUpdate(DT, [floor]);
    expect(visual.lastState?.isHurtFlashing).toBe(true);

    // 2発目の攻撃で HP 0 → 撃破状態へ遷移し Hurtbox / Hitbox ともに無効化される
    const swing2 = createHitbox({
      instanceId: 'swing-2',
      skillId: 'wing-swing',
      faction: 'player',
      rect: { ...enemy.bounds },
      damage: 1,
      knockbackDirX: 1,
      oncePerSwing: true,
    });
    const hits2 = resolveCombatHits([swing2], [enemy.hurtbox]);
    expect(hits2).toHaveLength(1);
    enemy.takeDamage(hits2[0]!.damage, hits2[0]!.knockbackDir);

    expect(enemy.hp).toBe(0);
    expect(enemy.isAlive).toBe(false);
    expect(enemy.isDefeated).toBe(true);
    expect(enemy.hurtbox.active).toBe(false);
    expect(enemy.getActiveHitboxes()).toHaveLength(0);

    // 撃破演出時間経過後に完全に消滅（isRemoved = true）
    const defeatFrames = Math.ceil(ENEMY_CONFIG.defeatDuration / DT) + 2;
    for (let i = 0; i < defeatFrames; i++) {
      enemy.fixedUpdate(DT, [floor]);
    }
    expect(enemy.isRemoved).toBe(true);
    expect(enemy.container.visible).toBe(false);

    // reset() で初期位置・最大HP・生存状態に完全復帰する
    enemy.reset();
    expect(enemy.isAlive).toBe(true);
    expect(enemy.isDefeated).toBe(false);
    expect(enemy.hp).toBe(2);
    expect(enemy.x).toBe(200);
    expect(enemy.container.visible).toBe(true);

    // 踏みつけダメージ（fromStomp = true）で生存した場合、上方向に跳ね上がらないこと
    enemy.takeDamage(1, 1, true);
    expect(enemy.hp).toBe(1);
    expect(enemy.vy).toBeGreaterThanOrEqual(0);
  });

  it('地上型エネミー（PatrolEnemy / JumperEnemy）はトゲ（hazardRects）の上に踏み込まず手前で折り返す', () => {
    const floor: Rect = { x: 0, y: 400, width: 800, height: 60 };
    // x: 180 ~ 260 の床上に置かれたトゲ領域
    const spikeBed: Rect = { x: 180, y: 376, width: 80, height: 24 };

    // 1. PatrolEnemy: トゲの右側 (x=310) から左 (-1) に向かって歩かせてもトゲに入らず右へ折り返す
    const patrol = new PatrolEnemy('patrol-spike', {
      x: 310,
      y: 400 - ENEMY_CONFIG.patrol.height,
      initialFacing: -1,
      speed: 120,
      visual: new StubEnemyVisual(),
    });

    let sawTurnRight = false;
    for (let i = 0; i < 60; i++) {
      patrol.fixedUpdate(DT, [floor], [], { hazardRects: [spikeBed] });
      expect(intersectsAABB(patrol.bounds, spikeBed)).toBe(false);
      if (patrol.facing === 1) {
        sawTurnRight = true;
      }
    }
    expect(sawTurnRight).toBe(true);

    // 2. JumperEnemy: 前方のジャンプ着地圏内にトゲがある場合、反対側（右）へ向きを変えてジャンプする
    const jumper = new JumperEnemy('jumper-spike', {
      x: 280,
      y: 400 - ENEMY_CONFIG.jumper.height,
      initialFacing: -1,
      jumpInterval: 0.3,
      jumpVelocity: -520,
      speed: 115,
      visual: new StubEnemyVisual(),
    });

    for (let i = 0; i < 30; i++) {
      jumper.fixedUpdate(DT, [floor], [], { hazardRects: [spikeBed] });
      expect(intersectsAABB(jumper.bounds, spikeBed)).toBe(false);
    }
    expect(jumper.facing).toBe(1);
    expect(jumper.x).toBeGreaterThan(280);
  });
});
