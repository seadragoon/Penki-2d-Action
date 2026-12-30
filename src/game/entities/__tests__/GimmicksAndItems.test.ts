import { Container } from 'pixi.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../../../engine/input/InputManager';
import {
  resolveHighestPlatformCarry,
  type DynamicPlatformCarrier,
  type Rect,
} from '../../../engine/physics/AABB';
import { resolveCombatHits } from '../../../engine/physics/Combat';
import { DEFAULT_KEY_BINDINGS, GIMMICK_CONFIG, PLAYER_CONFIG } from '../../config/constants';
import { Checkpoint, MovingPlatform, SpikeHazard, TreasureChest } from '../Gimmicks';
import { Player } from '../Player';
import type { ICharacterVisual } from '../PlayerVisual';
import { FlameBreath } from '../FlameBreath';
import {
  CakeItem,
  ChiliItem,
  DoctorYellowItem,
  DroppedSword,
  MikanItem,
  SwordItem,
} from '../StageItem';
import { SwordShockwave } from '../SwordShockwave';

beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((
    contextId: string,
  ) => {
    if (contextId === '2d') {
      return {
        font: '',
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineJoin: 'miter',
        miterLimit: 10,
        textBaseline: 'alphabetic',
        textAlign: 'left',
        globalAlpha: 1,
        save: () => {},
        restore: () => {},
        scale: () => {},
        translate: () => {},
        clearRect: () => {},
        fillRect: () => {},
        fillText: () => {},
        strokeText: () => {},
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
          width: w,
          height: h,
        }),
        measureText: (text: string) => ({
          width: text.length * 10,
          actualBoundingBoxAscent: 12,
          actualBoundingBoxDescent: 4,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: text.length * 10,
          fontBoundingBoxAscent: 14,
          fontBoundingBoxDescent: 4,
        }),
      };
    }
    return null;
  }) as never);
});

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

  it('MovingPlatform(上下移動床)とすり抜け床が重なる時、ジャンプしていなければより高い方へ乗り移り下降床に連れ去られない', () => {
    const { player, input: inp } = createTestPlayer();
    const bridge: Rect = { x: 160, y: 360, width: 200, height: 16 };
    // y=400 から y=320 まで上下往復するリフト（y=360 のすり抜け床と中点で交差する）
    const verticalLift = new MovingPlatform({
      x: 200,
      y: 400,
      width: 120,
      height: 18,
      moveX: 0,
      moveY: -80,
      period: 2.0,
      oneWay: true,
    });

    const stepFrame = (): void => {
      verticalLift.fixedUpdate(DT);
      const carrier: DynamicPlatformCarrier = {
        x: verticalLift.x,
        y: verticalLift.y,
        width: verticalLift.width,
        height: verticalLift.height,
        prevX: verticalLift.prevX,
        prevY: verticalLift.prevY,
        deltaX: verticalLift.deltaX,
        deltaY: verticalLift.deltaY,
        rideTolerance: 3,
      };
      const carry = resolveHighestPlatformCarry(
        player.bounds,
        player.grounded,
        [carrier],
        [],
        [bridge],
      );
      if (carry) {
        player.applyPlatformCarry(carry.dx, carry.dy, [], [bridge]);
      }
      player.fixedUpdate(DT, inp, [], [bridge, verticalLift.collider]);
      inp.endFrame();
    };

    // 1. まずすり抜け床 (y=360) の上にプレイヤーを立たせる
    player.spawnAt(230, bridge.y - player.height);
    player.fixedUpdate(DT, inp, [], [bridge, verticalLift.collider]);
    inp.endFrame();
    expect(player.grounded).toBe(true);
    expect(player.y + player.height).toBeCloseTo(360, 2);

    // 2. 半周期 (1.0秒 = 60フレーム) 進めるとリフトが 400 -> 320 へ上昇して y=360 を追い越す
    // ジャンプしていないので、より高いリフトへ乗り移って y=320 付近まで一緒に上昇する
    for (let i = 0; i < 60; i++) {
      stepFrame();
    }
    expect(player.grounded).toBe(true);
    expect(player.y + player.height).toBeCloseTo(320, 2);

    // 3. さらに半周期 (1.0秒 = 60フレーム) 進めるとリフトは 320 -> 400 へ下降して y=360 を下向きに通過する
    // より高いすり抜け床 (y=360) に乗り移って留まり、リフト (y=400) に下に連れ去られないこと
    for (let i = 0; i < 60; i++) {
      stepFrame();
    }
    expect(player.grounded).toBe(true);
    expect(verticalLift.y).toBeCloseTo(400, 2);
    expect(player.y + player.height).toBeCloseTo(360, 2);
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

  it('TreasureChest: 未開封時は1回だけ開封して中身を返し、獲得アイテム演出が再生されて reset() で未開封に戻る', () => {
    const chest = new TreasureChest('chest-1', {
      x: 300,
      y: 466,
      contents: 'sword',
    });

    expect(chest.isOpened).toBe(false);
    expect(chest.isRevealing).toBe(false);
    chest.setPlayerNearby(true);
    chest.fixedUpdate(DT);

    // 開封すると中身 ('sword') が返り、獲得アイテムショーケース演出が始まる
    expect(chest.open()).toBe('sword');
    expect(chest.isOpened).toBe(true);
    expect(chest.isRevealing).toBe(true);
    // 開封済み宝箱は二重に開かない
    expect(chest.open()).toBeNull();

    // 演出時間を超えるとショーケース表示が完了する
    const frames = Math.ceil(GIMMICK_CONFIG.chest.revealDuration / DT) + 2;
    for (let i = 0; i < frames; i++) {
      chest.fixedUpdate(DT);
    }
    expect(chest.isRevealing).toBe(false);

    chest.reset();
    expect(chest.isOpened).toBe(false);
  });

  it('SwordItem & DroppedSword: 剣装備で通常攻撃が2倍範囲になり、被弾で飛散→3秒以内なら再装備・放置で点滅消滅する', () => {
    const { player, input: inp } = createTestPlayer();
    const floor = { x: 0, y: 500, width: 1200, height: 80 };
    player.spawnAt(300, 500 - player.height);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();

    expect(player.hasSword).toBe(false);

    // 1. 剣アイテムを取得して装備
    const swordItem = new SwordItem('sword-1', { kind: 'sword', x: 304, y: 470 });
    expect(swordItem.tryCollectBy(player)).toBe(true);
    expect(player.hasSword).toBe(true);

    // 2. 剣装備時はボタンを押した瞬間に即座に1段目（sword-slash-1）が発動する
    inp.setVirtualAction('attack', true);
    for (let f = 0; f < 3; f++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }

    const activeHits = player.getActiveHitboxes();
    expect(activeHits).toHaveLength(1);
    const swordHit = activeHits[0]!;
    expect(swordHit.skillId).toBe('sword-slash-1');
    expect(swordHit.damage).toBe(PLAYER_CONFIG.swordSlashDamage);
    expect(swordHit.rect.width).toBe(PLAYER_CONFIG.swordSlashWidth);
    expect(swordHit.rect.width).toBeGreaterThanOrEqual(PLAYER_CONFIG.wingSwingWidth * 2);
    // 頭上（プレイヤー上端 y より上）はカバーしつつ、背面（player.x より後ろ）には出ないこと
    expect(swordHit.rect.y).toBeLessThan(player.y - 30);
    expect(swordHit.rect.x).toBeGreaterThanOrEqual(player.x);
    expect(swordHit.rect.x).toBeLessThan(player.centerX);

    inp.setVirtualAction('attack', false);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();

    // 3. 被弾しても剣は手から外れず、ドロップイベントも発生しない（永続装備仕様）
    expect(player.takeDamage(1, -1)).toBe(true);
    expect(player.hasSword).toBe(true);
    expect(player.consumePendingSwordDrop()).toBeNull();

    // 4. DroppedSword 単体の再装備・時間経過消滅ロジック（互換維持）
    player.unequipSword();
    const dropped1 = new DroppedSword({
      x: 420,
      y: 440,
      launchDir: 1,
    });
    expect(dropped1.canBePickedUp).toBe(false);
    expect(dropped1.tryReequipBy(player)).toBe(false);

    for (let f = 0; f < 25; f++) {
      dropped1.fixedUpdate(DT, [floor], [], 1200);
    }
    expect(dropped1.canBePickedUp).toBe(true);
    player.x = dropped1.x;
    player.y = dropped1.y - 10;
    expect(player.isInvincible).toBe(true);
    expect(dropped1.tryReequipBy(player)).toBe(true);
    expect(player.hasSword).toBe(true);
    expect(dropped1.isFinished).toBe(true);

    // 4. もう一度落とした剣を放置すると、段階的に点滅（alpha変化）したのち約3秒後に消滅する
    const dropped2 = new DroppedSword({
      x: 500,
      y: 440,
      launchDir: -1,
      pickupGraceDuration: 0.2,
      collectibleDuration: 3.0,
    });
    let sawBlinkAlpha = false;
    const totalFrames = Math.ceil(3.25 / DT);
    for (let f = 0; f < totalFrames; f++) {
      dropped2.fixedUpdate(DT, [floor], [], 1200);
      if (dropped2.isAlive && dropped2.container.alpha < 0.5) {
        sawBlinkAlpha = true;
      }
    }
    expect(sawBlinkAlpha).toBe(true);
    expect(dropped2.isAlive).toBe(false);
    expect(dropped2.isFinished).toBe(true);
  });

  it('剣の溜め攻撃（SwordShockwave）: 攻撃ボタン長押し完了後に離すと前方のみ（上下拡張なし）に約3倍距離飛ぶ衝撃波を放つ', () => {
    const { player, input: inp } = createTestPlayer();
    const floor = { x: 0, y: 500, width: 1400, height: 80 };
    player.spawnAt(200, 500 - player.height);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();

    // 1. 未装備時は長押ししても溜めが発生しない
    inp.setVirtualAction('attack', true);
    for (let f = 0; f < 45; f++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }
    expect(player.isSwordChargeReady).toBe(false);
    inp.setVirtualAction('attack', false);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();
    expect(player.consumePendingShockwave()).toBeNull();

    // 2. 剣装備中は押下瞬間に即1段目が出つつ、溜め完了未満（0.25秒）で離しても衝撃波は出ない
    player.equipSword();
    inp.setVirtualAction('attack', true);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();
    expect(player.isAttacking).toBe(true);
    for (let f = 1; f < 15; f++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }
    expect(player.isSwordChargeReady).toBe(false);
    inp.setVirtualAction('attack', false);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();
    expect(player.consumePendingShockwave()).toBeNull();

    // 通常剣スラッシュのクールダウン終了まで進める
    for (let f = 0; f < 22; f++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }

    // 3. 溜め時間（0.6秒 = 36フレーム以上）長押ししてから離すと前方衝撃波イベントが発火する
    inp.setVirtualAction('attack', true);
    const chargeFrames = Math.ceil(PLAYER_CONFIG.swordChargeDuration / DT) + 2;
    for (let f = 0; f < chargeFrames; f++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
    }
    expect(player.isSwordChargeReady).toBe(true);
    expect(player.swordChargeProgress).toBe(1);

    inp.setVirtualAction('attack', false);
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();

    const waveEvent = player.consumePendingShockwave();
    expect(waveEvent).not.toBeNull();
    expect(waveEvent!.direction).toBe(1);

    const wave = new SwordShockwave({
      id: 'wave-1',
      ...waveEvent!,
    });

    // 上下方向には広がらず、プレイヤー胴体の高さ範囲内に収まっていること
    expect(wave.bounds.y).toBeGreaterThanOrEqual(player.y);
    expect(wave.bounds.y + wave.bounds.height).toBeLessThanOrEqual(
      player.y + player.height,
    );

    // 約200px離れた前方の敵にもしっかり届いてヒットすること
    const distantEnemyHurtbox = {
      entityId: 'far-enemy',
      faction: 'enemy' as const,
      rect: { x: player.x + player.width + 210, y: player.y + 10, width: 36, height: 32 },
      active: true,
    };

    let hitFarEnemy = false;
    for (let f = 0; f < 40; f++) {
      wave.fixedUpdate(DT, [floor], 1400);
      if (wave.isAlive) {
        const hits = resolveCombatHits([wave.hitbox], [distantEnemyHurtbox]);
        if (hits.length > 0) {
          hitFarEnemy = true;
        }
      }
    }
    expect(hitFarEnemy).toBe(true);
    // 最大射程（256px）を飛び切ると自動消滅すること
    expect(wave.isAlive).toBe(false);
    expect(wave.distanceTraveled).toBeGreaterThanOrEqual(PLAYER_CONFIG.swordShockwaveRange);
  });

  it('DoctorYellowItem: 体力満タンでも取得でき、addExtraLife(1) が1回だけ呼ばれて消滅・reset()で復活する', () => {
    const { player } = createTestPlayer();
    player.spawnAt(200, 300);

    const dyItem = new DoctorYellowItem('dy-1', {
      kind: 'doctor-yellow',
      x: 205,
      y: 310,
    });

    let addedLives = 0;
    const target = {
      bounds: player.bounds,
      hp: player.hp,
      maxHp: player.maxHp,
      heal: (amount: number) => player.heal(amount),
      addExtraLife: (count: number) => {
        addedLives += count;
      },
    };

    expect(dyItem.isActive).toBe(true);
    expect(dyItem.tryCollectBy(target)).toBe(true);
    expect(addedLives).toBe(1);
    expect(dyItem.isActive).toBe(false);
    // 二重取得されない
    expect(dyItem.tryCollectBy(target)).toBe(false);
    expect(addedLives).toBe(1);

    const frames = Math.ceil(GIMMICK_CONFIG.doctorYellow.collectDuration / DT) + 2;
    for (let i = 0; i < frames; i++) {
      dyItem.fixedUpdate(DT);
    }
    expect(dyItem.isRemoved).toBe(true);
    expect(dyItem.container.visible).toBe(false);

    dyItem.reset();
    expect(dyItem.isActive).toBe(true);
    expect(dyItem.container.visible).toBe(true);
  });

  it('ChiliItem & MP / 火炎放射: 習得前はMPゲージ無し、唐辛子で永続習得するとMP満タン解放→消費して火炎放射→通常攻撃ヒットでMP回復', () => {
    const { player, input: inp } = createTestPlayer();
    const floor = { x: 0, y: 500, width: 1200, height: 80 };
    player.spawnAt(200, 500 - player.height);

    // 1. 習得前は MP ゲージ無し・special1 発動不可
    expect(player.hasMpGauge).toBe(false);
    expect(player.isSpecial1Unlocked).toBe(false);
    expect(player.tryStartAttack('special1')).toBe(false);

    // 2. 唐辛子を食べると火炎放射を習得し、MPゲージが maxMp (10) で解放される
    const chili = new ChiliItem('chili-1', { kind: 'chili', x: 204, y: 470 });
    expect(chili.tryCollectBy(player)).toBe(true);
    expect(player.hasMpGauge).toBe(true);
    expect(player.isSpecial1Unlocked).toBe(true);
    expect(player.maxMp).toBe(10);
    expect(player.mp).toBe(10);
    // すでに習得済みなら2つ目は食べない
    const chili2 = new ChiliItem('chili-2', { kind: 'chili', x: 204, y: 470 });
    expect(chili2.tryCollectBy(player)).toBe(false);

    // 3. spawnAt (リスポーンやステージ遷移) を呼んでも一度覚えた火炎放射は消えない
    player.spawnAt(220, 500 - player.height, true, true);
    expect(player.isSpecial1Unlocked).toBe(true);
    expect(player.hasMpGauge).toBe(true);

    // 4. special1 (X) を押すと MP を消費して火炎放射を発動する
    expect(player.tryStartAttack('special1')).toBe(true);
    expect(player.mp).toBe(10 - PLAYER_CONFIG.flameBreathMpCost);

    const ev = player.consumePendingFlameBreath();
    expect(ev).not.toBeNull();
    const flame = new FlameBreath({
      id: 'flame-1',
      ...ev!,
    });
    flame.fixedUpdate(0.15, ev!.originX, ev!.originY);
    expect(flame.isAlive).toBe(true);
    expect(flame.bounds.width).toBeGreaterThan(80);

    // 5. 通常攻撃ヒット時に restoreMp(1) で MP が 1 回復し、上限 10 を超えない
    const mpAfterSkill = player.mp;
    expect(player.restoreMp(PLAYER_CONFIG.mpGainOnNormalHit)).toBe(1);
    expect(player.mp).toBe(mpAfterSkill + 1);
    player.restoreMp(99);
    expect(player.mp).toBe(10);

    // 炎の持続時間が終了すると自動消滅する
    flame.fixedUpdate(PLAYER_CONFIG.flameBreathDuration + 0.1, ev!.originX, ev!.originY);
    expect(flame.isAlive).toBe(false);

    // 未使用警告防止のため1フレームだけ更新
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();
  });
});
