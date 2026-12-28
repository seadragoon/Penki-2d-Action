import { Container } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import { InputManager } from '../../../engine/input/InputManager';
import { resolveCombatHits } from '../../../engine/physics/Combat';
import { DEFAULT_KEY_BINDINGS, GIMMICK_CONFIG, PLAYER_CONFIG } from '../../config/constants';
import { Checkpoint, MovingPlatform, SpikeHazard } from '../Gimmicks';
import { Player } from '../Player';
import type { ICharacterVisual } from '../PlayerVisual';
import { CakeItem } from '../StageItem';

class StubPlayerVisual implements ICharacterVisual {
  public readonly view = new Container();
  public update(): void {}
}

const DT = 1 / 60;

describe('ステージギミック（SpikeHazard / MovingPlatform / Checkpoint）とケーキ（CakeItem）', () => {
  let input: InputManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
  });

  function createTestPlayer(): { player: Player; input: InputManager } {
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    const player = new Player(new StubPlayerVisual());
    return { player, input };
  }

  it('SpikeHazard: hazard陣営の継続Hitboxを持ち、プレイヤーにのみダメージを与える', () => {
    const { player } = createTestPlayer();
    const spike = new SpikeHazard('s1', { x: 200, y: 476, width: 80, height: 24 });

    expect(spike.hitbox.faction).toBe('hazard');
    expect(spike.hitbox.oncePerSwing).toBe(false);
    expect(spike.hitbox.rect.width).toBeLessThan(spike.bounds.width);

    // プレイヤーがトゲに重なるとヒットが成立する
    player.spawnAt(210, 500 - player.height);
    const hits = resolveCombatHits([spike.hitbox], [player.hurtbox]);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.damage).toBe(GIMMICK_CONFIG.spike.damage);

    // 敵陣営の Hurtbox にはヒットしない
    const enemyHits = resolveCombatHits(
      [spike.hitbox],
      [
        {
          entityId: 'enemy-1',
          faction: 'enemy',
          rect: { ...spike.bounds },
          active: true,
        },
      ],
    );
    expect(enemyHits).toHaveLength(0);
  });

  it('MovingPlatform: 往復運動し、上に乗っているプレイヤーを水平・垂直ともに追従移動させる', () => {
    const { player, input: inp } = createTestPlayer();
    const lift = new MovingPlatform({
      x: 200,
      y: 400,
      width: 120,
      height: 18,
      moveX: 160,
      moveY: -80,
      period: 2.0,
      oneWay: true,
    });

    // リフト上面にプレイヤーを配置して1フレーム着地させる
    player.spawnAt(230, 400 - player.height);
    player.fixedUpdate(DT, inp, [], [lift.collider]);
    inp.endFrame();
    expect(player.grounded).toBe(true);

    const startPlayerX = player.x;
    const startPlayerY = player.y;

    // 30フレーム（0.5秒 = 1/4周期）進めるとリフトが右上へ動き、プレイヤーも接地を維持したまま一緒に運ばれる
    for (let i = 0; i < 30; i++) {
      lift.fixedUpdate(DT);
      if (lift.isEntityRiding(player.bounds, player.grounded)) {
        player.applyPlatformCarry(lift.deltaX, lift.deltaY, []);
      }
      player.fixedUpdate(DT, inp, [], [lift.collider]);
      inp.endFrame();
    }

    expect(player.grounded).toBe(true);
    expect(player.x).toBeGreaterThan(startPlayerX + 35);
    expect(player.y).toBeLessThan(startPlayerY - 15);

    lift.reset();
    expect(lift.x).toBeCloseTo(200, 3);
    expect(lift.y).toBeCloseTo(400, 3);
  });

  it('Checkpoint: 点灯状態の切り替えとプレイヤー足元基準のリスポーン座標算出が正しく動作する', () => {
    const cp = new Checkpoint('cp-1', { x: 500, y: 432, width: 36, height: 68 });
    expect(cp.isActivated).toBe(false);

    expect(cp.activate()).toBe(true);
    expect(cp.isActivated).toBe(true);
    // 2回目以降の activate() は false を返す
    expect(cp.activate()).toBe(false);

    const respawn = cp.getRespawnPosition(PLAYER_CONFIG.hitboxWidth, PLAYER_CONFIG.hitboxHeight);
    expect(respawn.y + PLAYER_CONFIG.hitboxHeight).toBe(432 + 68);

    cp.reset();
    expect(cp.isActivated).toBe(false);
  });

  it('CakeItem & Player.heal: HP満タン時はケーキを取得せず温存し、HP減少時のみ取得して上限まで回復する', () => {
    const { player } = createTestPlayer();
    player.spawnAt(100, 200);
    expect(player.isFullHp).toBe(true);

    const cake = new CakeItem('cake-1', { kind: 'cake', x: 105, y: 210 });
    expect(cake.isActive).toBe(true);

    // 1. HP満タン時にケーキへ重なっても取得されずフィールドに残る
    expect(cake.tryCollectBy(player)).toBe(false);
    expect(cake.isActive).toBe(true);

    // 2. ダメージを受けてHPが減った状態で触れると取得でき、HPが回復する
    player.takeDamage(2, -1);
    expect(player.hp).toBe(PLAYER_CONFIG.maxHp - 2);
    expect(player.isFullHp).toBe(false);

    expect(cake.tryCollectBy(player)).toBe(true);
    expect(cake.tryCollectBy(player)).toBe(false);
    expect(cake.isActive).toBe(false);
    expect(player.hp).toBe(PLAYER_CONFIG.maxHp - 1);

    // 大量回復しても maxHp を超えない
    const healed2 = player.heal(5);
    expect(healed2).toBe(1);
    expect(player.hp).toBe(PLAYER_CONFIG.maxHp);

    // 取得ポップ演出完了後に非表示消滅
    const frames = Math.ceil(GIMMICK_CONFIG.cake.collectDuration / DT) + 2;
    for (let i = 0; i < frames; i++) {
      cake.fixedUpdate(DT);
    }
    expect(cake.isRemoved).toBe(true);
    expect(cake.container.visible).toBe(false);

    cake.reset();
    expect(cake.isActive).toBe(true);
    expect(cake.container.visible).toBe(true);
  });
});
