import { Container } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import { InputManager } from '../../../engine/input/InputManager';
import { resolveCombatHits } from '../../../engine/physics/Combat';
import { DEFAULT_KEY_BINDINGS, GIMMICK_CONFIG, PLAYER_CONFIG } from '../../config/constants';
import { Checkpoint, MovingPlatform, SpikeHazard } from '../Gimmicks';
import { Player } from '../Player';
import type { ICharacterVisual } from '../PlayerVisual';
import { CakeItem, MikanItem } from '../StageItem';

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

  it('MikanItem & みかんパワーアップ: HP満タンでも取得でき、効果中は無敵かつ空中で何回でもジャンプ可能になり時間経過で解除される', () => {
    const { player, input: inp } = createTestPlayer();
    const floor = { x: 0, y: 500, width: 1000, height: 80 };
    player.spawnAt(200, 500 - player.height);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();

    expect(player.grounded).toBe(true);
    expect(player.isFullHp).toBe(true);

    // 1. HP満タンでもみかんは取得でき、パワーアップ状態になる
    const mikan = new MikanItem('mikan-1', {
      kind: 'mikan',
      x: 205,
      y: 500 - 30,
      powerDuration: 1.0,
    });
    expect(mikan.tryCollectBy(player)).toBe(true);
    expect(mikan.isActive).toBe(false);
    expect(player.hasMikanPower).toBe(true);
    expect(player.isInvincible).toBe(true);
    expect(player.hurtbox.active).toBe(false);

    // 2. 無敵中はダメージを一切受けない
    expect(player.takeDamage(1, -1)).toBe(false);
    expect(player.hp).toBe(PLAYER_CONFIG.maxHp);

    // 3. 地上ジャンプ後、着地せずに空中で3回連続（上昇中・落下中問わず）再ジャンプできる
    const tapJump = (holdFrames = 4): void => {
      inp.setVirtualAction('jump', true);
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
      inp.setVirtualAction('jump', false);
      for (let f = 0; f < holdFrames; f++) {
        player.fixedUpdate(DT, inp, [floor]);
        inp.endFrame();
      }
    };

    // 地上1回目ジャンプ
    tapJump(5);
    expect(player.grounded).toBe(false);
    expect(player.currentAirJumpCount).toBe(0);

    // 空中1回目・2回目・3回目ジャンプ（どんどん高く上がれる）
    tapJump(4);
    expect(player.currentAirJumpCount).toBe(1);
    const yAfterAir1 = player.y;

    tapJump(4);
    expect(player.currentAirJumpCount).toBe(2);
    const yAfterAir2 = player.y;
    expect(yAfterAir2).toBeLessThan(yAfterAir1);

    // 一旦落下状態 (vy > 0) になるまで待ってから3回目の空中ジャンプを発動
    for (let f = 0; f < 25; f++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }
    expect(player.vy).toBeGreaterThan(0);
    tapJump(2);
    expect(player.currentAirJumpCount).toBe(3);

    // 4. 持続時間 (1.0s = 60フレーム) が切れると無敵と空中ジャンプが解除される
    for (let i = 0; i < 65; i++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }
    expect(player.hasMikanPower).toBe(false);
    expect(player.isInvincible).toBe(false);
    expect(player.hurtbox.active).toBe(true);

    // 空中にいる状態でジャンプを押しても、みかん効果終了後は再ジャンプできない
    if (!player.grounded) {
      const prevAirCount = player.currentAirJumpCount;
      inp.setVirtualAction('jump', true);
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
      inp.setVirtualAction('jump', false);
      expect(player.currentAirJumpCount).toBe(prevAirCount);
    }
  });

  it('連続空中ジャンプで上端(y<0)へは自由に昇って天井まで続く内部壁も飛び越えられ、ステージ左右端(minX/maxX)より外へはどの高度でも進入できない', () => {
    const { player, input: inp } = createTestPlayer();
    const floor = { x: 0, y: 500, width: 1280, height: 80 };
    // row 0 (y=0) までびっしり積まれた「一見ステージ端に見える内部壁」(ステージ右端 maxX=1280 ではない)
    const fullHeightInteriorWall = { x: 400, y: 0, width: 40, height: 500 };

    player.setWorldBounds({ minX: 0, maxX: 1280 });
    player.spawnAt(320, 500 - player.height);
    player.activateMikanPower(8.0);

    // 1. 連続空中ジャンプで y < 0（画面上端より上）まで昇り、y=0 まで積まれた内部壁を上から飛び越える
    let wentAboveTopEdge = false;
    inp.setVirtualAction('right', true);
    for (let jumpNum = 0; jumpNum < 12; jumpNum++) {
      inp.setVirtualAction('jump', true);
      for (let f = 0; f < 8; f++) {
        player.fixedUpdate(DT, inp, [floor, fullHeightInteriorWall]);
        inp.endFrame();
        if (player.y + player.height < 0) {
          wentAboveTopEdge = true;
        }
        // どの高度でもステージ左端(0)・右端(1280)より外へは出ない
        expect(player.x).toBeGreaterThanOrEqual(0);
        expect(player.x + player.width).toBeLessThanOrEqual(1280);
      }
      inp.setVirtualAction('jump', false);
      player.fixedUpdate(DT, inp, [floor, fullHeightInteriorWall]);
      inp.endFrame();
    }

    // 上方 (y < 0) へ昇って内部壁 (x: 400~440) の向こう側へ飛び越えられていること
    expect(wentAboveTopEdge).toBe(true);
    expect(player.x).toBeGreaterThan(440);

    // 2. そのまま上空または地上で右へ進み続けても、ステージ真の右端 (maxX = 1280) より外へは進入できない
    for (let f = 0; f < 180; f++) {
      player.fixedUpdate(DT, inp, [floor, fullHeightInteriorWall]);
      inp.endFrame();
    }
    expect(player.x + player.width).toBe(1280);

    // 3. 左端 (minX = 0) 側も同様にどの高度でも外へ出られない
    player.spawnAt(20, -120);
    inp.setVirtualAction('right', false);
    inp.setVirtualAction('left', true);
    for (let f = 0; f < 30; f++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }
    expect(player.x).toBe(0);
  });
});
