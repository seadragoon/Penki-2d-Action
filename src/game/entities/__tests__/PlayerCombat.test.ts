import { Container } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import { InputManager } from '../../../engine/input/InputManager';
import type { Rect } from '../../../engine/physics/AABB';
import { DEFAULT_KEY_BINDINGS, PLAYER_CONFIG } from '../../config/constants';
import { Player } from '../Player';
import type { CharacterVisualState, ICharacterVisual } from '../PlayerVisual';

class CombatStubVisual implements ICharacterVisual {
  public readonly view = new Container();
  public lastState: CharacterVisualState | null = null;

  public update(state: CharacterVisualState): void {
    this.lastState = state;
  }
}

const DT = 1 / 60;

describe('Player 戦闘ロジック（Hurtbox分離・羽スイング攻撃・被弾ノックバック・無敵点滅）', () => {
  let input: InputManager | null = null;

  afterEach(() => {
    input?.destroy();
    input = null;
  });

  function setup(): { player: Player; input: InputManager; visual: CombatStubVisual } {
    input = new InputManager(DEFAULT_KEY_BINDINGS);
    const visual = new CombatStubVisual();
    const player = new Player(visual);
    return { player, input, visual };
  }

  function stepFrames(
    player: Player,
    inp: InputManager,
    frames: number,
    solids: readonly Rect[],
  ): void {
    for (let i = 0; i < frames; i++) {
      player.fixedUpdate(DT, inp, solids);
      inp.endFrame();
    }
  }

  it('地形衝突AABB（bounds）より内側に被弾判定（hurtbox）が分離生成される', () => {
    const { player } = setup();
    player.spawnAt(100, 200);

    const bounds = player.bounds;
    const hurt = player.hurtbox;

    expect(hurt.active).toBe(true);
    expect(hurt.rect.x).toBeGreaterThan(bounds.x);
    expect(hurt.rect.y).toBeGreaterThan(bounds.y);
    expect(hurt.rect.width).toBeLessThan(bounds.width);
    expect(hurt.rect.height).toBeLessThan(bounds.height);
  });

  it('通常攻撃（羽スイング）が前隙→攻撃判定発生→終了→クールダウンの順で遷移し、向きに応じた前方にHitboxを出す', () => {
    const { player, input: inp, visual } = setup();
    const floor: Rect = { x: 0, y: 500, width: 1000, height: 100 };
    player.spawnAt(200, 500 - player.height);
    stepFrames(player, inp, 2, [floor]);

    // 1. 右向きで攻撃入力
    inp.setVirtualAction('attack', true);
    stepFrames(player, inp, 1, [floor]);
    inp.setVirtualAction('attack', false);

    expect(player.isAttacking).toBe(true);
    // 前隙（0.035s ≒ 約2フレーム）直後はまだ Hitbox 未発生
    expect(player.getActiveHitboxes()).toHaveLength(0);

    // 3フレーム進めると攻撃判定がアクティブになり、右前方に Hitbox が出る
    stepFrames(player, inp, 3, [floor]);
    const rightHits = player.getActiveHitboxes();
    expect(rightHits).toHaveLength(1);
    expect(rightHits[0]!.skillId).toBe('wing-swing');
    expect(rightHits[0]!.rect.x).toBeGreaterThan(player.x);
    expect(rightHits[0]!.knockbackDirX).toBe(1);
    expect(visual.lastState?.attackProgress).not.toBeNull();

    // クールダウン中は再攻撃不可
    expect(player.tryStartAttack('normal')).toBe(false);

    // クールダウン完了まで進める
    const cooldownFrames = Math.ceil(PLAYER_CONFIG.wingSwingCooldown / DT) + 2;
    stepFrames(player, inp, cooldownFrames, [floor]);
    expect(player.isAttacking).toBe(false);
    expect(player.getActiveHitboxes()).toHaveLength(0);

    // 2. 左向きに転向して空中ジャンプしながら羽スイング攻撃
    inp.setVirtualAction('left', true);
    inp.setVirtualAction('jump', true);
    stepFrames(player, inp, 2, [floor]);
    inp.setVirtualAction('jump', false);

    inp.setVirtualAction('attack', true);
    stepFrames(player, inp, 4, [floor]);
    inp.setVirtualAction('attack', false);

    const leftAirHits = player.getActiveHitboxes();
    expect(leftAirHits).toHaveLength(1);
    expect(leftAirHits[0]!.rect.x).toBeLessThan(player.x);
    expect(leftAirHits[0]!.knockbackDirX).toBe(-1);
  });

  it('被弾するとHP減少・ノックバック速度付与・Hurt状態遷移・無敵時間点滅が発生し、無敵中の追撃を防ぐ', () => {
    const { player, input: inp, visual } = setup();
    const floor: Rect = { x: 0, y: 500, width: 1000, height: 100 };
    player.spawnAt(300, 500 - player.height);
    stepFrames(player, inp, 2, [floor]);

    expect(player.hp).toBe(PLAYER_CONFIG.maxHp);

    // 左方向（-1）へノックバックする1ダメージを受ける
    const applied = player.takeDamage(1, -1);
    expect(applied).toBe(true);
    expect(player.hp).toBe(PLAYER_CONFIG.maxHp - 1);
    expect(player.state).toBe('hurt');
    expect(player.isInvincible).toBe(true);
    expect(player.hurtbox.active).toBe(false);
    expect(player.vx).toBeLessThan(0);
    expect(player.vy).toBeLessThan(0);

    // 無敵時間中の連続ダメージは無効化される
    stepFrames(player, inp, 3, [floor]);
    expect(visual.lastState?.invincible).toBe(true);
    expect(player.takeDamage(1, 1)).toBe(false);
    expect(player.hp).toBe(PLAYER_CONFIG.maxHp - 1);

    // ノックバック硬直（0.22s）が解けると通常状態へ復帰するが、無敵点滅（1.2s）はまだ継続する
    const stunFrames = Math.ceil(PLAYER_CONFIG.hurtStunDuration / DT) + 5;
    stepFrames(player, inp, stunFrames, [floor]);
    expect(player.state).not.toBe('hurt');
    expect(player.isInvincible).toBe(true);

    // 無敵時間終了後は再び hurtbox が有効に戻る
    const remainInvFrames = Math.ceil(PLAYER_CONFIG.invincibleDuration / DT) + 5;
    stepFrames(player, inp, remainInvFrames, [floor]);
    expect(player.isInvincible).toBe(false);
    expect(player.hurtbox.active).toBe(true);
    expect(visual.lastState?.invincible).toBe(false);
  });

  it('将来の特殊攻撃スロット（special1 / special2）は初期ロックされており、条件解放フラグを制御できる', () => {
    const { player } = setup();
    expect(player.isAttackSlotUnlocked('normal')).toBe(true);
    expect(player.isAttackSlotUnlocked('special1')).toBe(false);
    expect(player.isAttackSlotUnlocked('special2')).toBe(false);
    expect(player.tryStartAttack('special1')).toBe(false);

    player.setSpecialSlotUnlocked('special1', true);
    expect(player.isAttackSlotUnlocked('special1')).toBe(true);
  });

  it('落下中に敵を上から踏むと canStompTarget が成立し、bounceFromStomp でボタン非押下でも一定の高さだけ小ジャンプする', () => {
    const { player, input: inp } = setup();
    const floor: Rect = { x: 0, y: 500, width: 1000, height: 100 };

    // 敵のHurtbox（y: 468 ~ 498）の少し上からプレイヤーを自然落下させる
    const enemyHurtRect: Rect = { x: 202, y: 468, width: 32, height: 30 };
    player.spawnAt(200, 468 - player.height - 8);

    // 落下して敵の上部に足元が重なるまでフレームを進める
    let stomped = false;
    for (let i = 0; i < 10; i++) {
      player.fixedUpdate(DT, inp, [floor]);
      inp.endFrame();
      if (player.canStompTarget(enemyHurtRect)) {
        stomped = true;
        break;
      }
    }
    expect(stomped).toBe(true);

    // 踏みつけ小ジャンプを発動（敵上端にスナップ）
    player.bounceFromStomp(enemyHurtRect.y);
    expect(player.y + player.height).toBe(enemyHurtRect.y);
    expect(player.vy).toBe(PLAYER_CONFIG.stompBounceVelocity);
    // 通常ジャンプより控えめな小ジャンプ初速であること
    expect(Math.abs(player.vy)).toBeLessThan(Math.abs(PLAYER_CONFIG.jumpVelocity));
    expect(player.state).toBe('jump');

    // ジャンプボタンを押していなくても次フレームで可変ジャンプ減衰（jumpCut）がかからないこと
    player.fixedUpdate(DT, inp, [floor]);
    inp.endFrame();
    const expectedVyAfterGravity = PLAYER_CONFIG.stompBounceVelocity + PLAYER_CONFIG.gravity * DT;
    expect(player.vy).toBeCloseTo(expectedVyAfterGravity, 1);

    // 横から地上接触した場合や上昇中は canStompTarget が false になること
    player.spawnAt(170, 500 - player.height);
    stepFrames(player, inp, 2, [floor]);
    expect(player.canStompTarget(enemyHurtRect)).toBe(false);
  });
});
