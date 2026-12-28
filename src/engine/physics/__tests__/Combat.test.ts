import { describe, expect, it } from 'vitest';
import { createHitbox, resolveCombatHits, type Hurtbox } from '../Combat';

describe('Combat（Hitbox / Hurtbox 分離・衝突解決）', () => {
  it('陣営フィルタリング：プレイヤー攻撃は敵にのみ当たり、敵・ギミック攻撃はプレイヤーにのみ当たる', () => {
    const playerHurt: Hurtbox = {
      entityId: 'player',
      faction: 'player',
      rect: { x: 100, y: 100, width: 28, height: 52 },
      active: true,
    };
    const enemyHurt: Hurtbox = {
      entityId: 'enemy-1',
      faction: 'enemy',
      rect: { x: 110, y: 100, width: 32, height: 32 },
      active: true,
    };

    const playerSwing = createHitbox({
      instanceId: 'swing-1',
      skillId: 'wing-swing',
      faction: 'player',
      rect: { x: 95, y: 95, width: 50, height: 50 },
      damage: 1,
      knockbackDirX: 1,
    });

    // プレイヤーの攻撃は自分には当たらず、敵にのみヒットする
    const playerAtkEvents = resolveCombatHits([playerSwing], [playerHurt, enemyHurt]);
    expect(playerAtkEvents).toHaveLength(1);
    expect(playerAtkEvents[0]?.hurtbox.entityId).toBe('enemy-1');
    expect(playerAtkEvents[0]?.knockbackDir).toBe(1);

    // 環境ギミック（hazard）は敵には当たらず、プレイヤーにのみヒットする
    const spikeHazard = createHitbox({
      instanceId: 'spike-1',
      skillId: 'spike',
      faction: 'hazard',
      rect: { x: 100, y: 100, width: 40, height: 40 },
      damage: 1,
      oncePerSwing: false,
    });

    const hazardEvents = resolveCombatHits([spikeHazard], [playerHurt, enemyHurt]);
    expect(hazardEvents).toHaveLength(1);
    expect(hazardEvents[0]?.hurtbox.entityId).toBe('player');
  });

  it('多段ヒット防止（oncePerSwing: true）により同一スイングは同じ敵に1度しか当たらないが、別々の敵には同時に当たる', () => {
    const swing = createHitbox({
      instanceId: 'swing-multi',
      skillId: 'wing-swing',
      faction: 'player',
      rect: { x: 100, y: 100, width: 60, height: 48 },
      damage: 1,
      knockbackDirX: 1,
      oncePerSwing: true,
    });

    const enemyA: Hurtbox = {
      entityId: 'enemy-a',
      faction: 'enemy',
      rect: { x: 110, y: 105, width: 30, height: 30 },
      active: true,
    };
    const enemyB: Hurtbox = {
      entityId: 'enemy-b',
      faction: 'enemy',
      rect: { x: 130, y: 105, width: 30, height: 30 },
      active: true,
    };

    // 1フレーム目：2体同時にヒット
    const frame1 = resolveCombatHits([swing], [enemyA, enemyB]);
    expect(frame1).toHaveLength(2);

    // 2フレーム目：同じスイング持続中でも同じ2体には再ヒットしない
    const frame2 = resolveCombatHits([swing], [enemyA, enemyB]);
    expect(frame2).toHaveLength(0);
  });

  it('継続ダメージ源（oncePerSwing: false）は無敵中は無効化され、無敵解除後に再びヒットする', () => {
    const contactHitbox = createHitbox({
      instanceId: 'enemy-body-1',
      skillId: 'contact',
      faction: 'enemy',
      rect: { x: 120, y: 100, width: 36, height: 36 },
      damage: 1,
      oncePerSwing: false,
    });

    const playerHurt: Hurtbox = {
      entityId: 'player',
      faction: 'player',
      rect: { x: 100, y: 100, width: 28, height: 52 },
      active: true,
    };

    // 初回接触ヒット（プレイヤー中心 114 < 敵中心 138 のため左向き -1 にノックバック）
    const first = resolveCombatHits([contactHitbox], [playerHurt]);
    expect(first).toHaveLength(1);
    expect(first[0]?.knockbackDir).toBe(-1);

    // プレイヤーが無敵状態（active = false）の間はヒットしない
    playerHurt.active = false;
    expect(resolveCombatHits([contactHitbox], [playerHurt])).toHaveLength(0);

    // 無敵が切れてまだ接触していれば再ヒットする
    playerHurt.active = true;
    expect(resolveCombatHits([contactHitbox], [playerHurt])).toHaveLength(1);
  });
});
