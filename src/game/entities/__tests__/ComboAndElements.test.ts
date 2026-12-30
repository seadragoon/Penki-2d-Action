import { describe, expect, it, vi } from 'vitest';
import { InputManager } from '../../../engine/input/InputManager';
import { TouchControls } from '../../../engine/input/TouchControls';
import { resolveCombatHits } from '../../../engine/physics/Combat';
import { DEFAULT_KEY_BINDINGS, PLAYER_CONFIG } from '../../config/constants';
import { createInitialSaveData, sanitizeSaveData } from '../../save/SaveData';
import { DebugAbilityPanel } from '../../ui/DebugAbilityPanel';
import { PatrolEnemy } from '../EnemyTypes';
import { IceAttack } from '../IceAttack';
import { Player } from '../Player';
import { PlaceholderPenguinVisual } from '../PlayerVisual';
import { ThunderAttack } from '../ThunderAttack';

const DT = 1 / 60;

function createTestSetup() {
  const input = new InputManager(DEFAULT_KEY_BINDINGS);
  const player = new Player(new PlaceholderPenguinVisual());
  const floor = { x: 0, y: 500, width: 1600, height: 80 };
  player.spawnAt(300, 500 - player.height);
  player.fixedUpdate(DT, input, [floor]);
  input.endFrame();
  return { input, player, floor };
}

describe('剣3連撃コンボ・氷攻撃・雷攻撃・AB+3ボタン・デバッグパネル', () => {
  it('剣3連撃: 押下即発動で1→2→3段目へ派生し、ダメージは全段1のまま3段目で強いノックバックを与える', () => {
    const { input, player, floor } = createTestSetup();
    player.equipSword();

    const stepSkillIds: string[] = [];
    const stepDamages: number[] = [];
    const stepKnockbackX: number[] = [];
    const stepWidths: number[] = [];
    const stepHeights: number[] = [];

    for (let step = 0; step < 3; step++) {
      input.setVirtualAction('attack', true);
      for (let f = 0; f < 3; f++) {
        player.fixedUpdate(DT, input, [floor]);
        input.endFrame();
      }
      const hits = player.getActiveHitboxes();
      expect(hits).toHaveLength(1);
      stepSkillIds.push(hits[0]!.skillId);
      stepDamages.push(hits[0]!.damage);
      stepKnockbackX.push(hits[0]!.knockbackScaleX);
      stepWidths.push(hits[0]!.rect.width);
      stepHeights.push(hits[0]!.rect.height);

      input.setVirtualAction('attack', false);
      // 攻撃終了＋クールダウン明けまで進める（コンボ受付猶予内）
      for (let f = 0; f < 14; f++) {
        player.fixedUpdate(DT, input, [floor]);
        input.endFrame();
      }
    }

    expect(stepSkillIds).toEqual(['sword-slash-1', 'sword-slash-2', 'sword-slash-3']);
    expect(stepDamages).toEqual([1, 1, 1]);
    expect(stepKnockbackX[2]!).toBeGreaterThan(stepKnockbackX[0]! * 2);
    // 3段目は1・2段目の高さ（頭上カバー）を保ったまま前方（幅）へ楕円状に大きく伸びる
    expect(stepWidths[2]!).toBeGreaterThan(stepWidths[0]! + 30);
    expect(stepHeights[2]!).toBe(stepHeights[0]!);

    // 敵へのノックバック反映を確認（1段目より3段目の方が大きく吹き飛ぶ）
    const enemy1 = new PatrolEnemy('e1', { x: 400, y: 468, maxHp: 5 });
    const enemy3 = new PatrolEnemy('e3', { x: 400, y: 468, maxHp: 5 });
    enemy1.takeDamage(1, 1, false, PLAYER_CONFIG.swordCombo1KnockbackX, PLAYER_CONFIG.swordCombo1KnockbackY);
    enemy3.takeDamage(1, 1, false, PLAYER_CONFIG.swordCombo3KnockbackX, PLAYER_CONFIG.swordCombo3KnockbackY);
    expect(enemy3.vx).toBeGreaterThan(enemy1.vx * 2);
  });

  it('氷攻撃（IceAttack）: special2でMP消費発動し長距離直進・壁衝突消滅・敵の凍結足止めが機能する', () => {
    const { input, player, floor } = createTestSetup();
    player.unlockSpecial2();
    expect(player.isSpecial2Unlocked).toBe(true);
    expect(player.mp).toBe(PLAYER_CONFIG.maxMp);

    input.setVirtualAction('special2', true);
    player.fixedUpdate(DT, input, [floor]);
    input.endFrame();
    input.setVirtualAction('special2', false);

    expect(player.mp).toBe(PLAYER_CONFIG.maxMp - PLAYER_CONFIG.iceAttackMpCost);
    const iceEv = player.consumePendingIceAttack();
    expect(iceEv).not.toBeNull();

    const ice = new IceAttack({ id: 'ice-test', ...iceEv! });
    const enemy = new PatrolEnemy('ice-target', { x: iceEv!.originX + 180, y: iceEv!.originY - 16, maxHp: 3 });
    const wall = { x: iceEv!.originX + 320, y: 300, width: 40, height: 220 };

    let hitEnemy = false;
    for (let f = 0; f < 40; f++) {
      ice.fixedUpdate(DT, [floor, wall]);
      if (ice.isAlive) {
        const events = resolveCombatHits([ice.hitbox], [enemy.hurtbox]);
        if (events.length > 0) {
          hitEnemy = true;
          enemy.takeDamage(events[0]!.damage, events[0]!.knockbackDir);
          enemy.applyFreeze(PLAYER_CONFIG.iceFreezeDuration);
        }
      }
    }

    expect(hitEnemy).toBe(true);
    expect(enemy.isFrozen).toBe(true);
    // 凍結中は接触ダメージHitboxが無効になり移動も停止する
    expect(enemy.getActiveHitboxes()).toHaveLength(0);
    const frozenX = enemy.x;
    enemy.fixedUpdate(DT, [floor]);
    expect(enemy.x).toBe(frozenX);
    // 壁に当たって消滅していること
    expect(ice.isAlive).toBe(false);
    expect(ice.didHitWall).toBe(true);
  });

  it('雷攻撃（ThunderAttack）: special3でMP消費発動し、連鎖ビジュアルと感電しびれが機能する', () => {
    const { input, player, floor } = createTestSetup();
    player.unlockSpecial3();
    expect(player.isSpecial3Unlocked).toBe(true);

    input.setVirtualAction('special3', true);
    player.fixedUpdate(DT, input, [floor]);
    input.endFrame();
    input.setVirtualAction('special3', false);

    expect(player.mp).toBe(PLAYER_CONFIG.maxMp - PLAYER_CONFIG.thunderAttackMpCost);
    const thunderEv = player.consumePendingThunderAttack();
    expect(thunderEv).not.toBeNull();

    // 敵不在時でも前方落雷が1点生成される
    const emptyThunder = new ThunderAttack({
      id: 't-empty',
      ...thunderEv!,
      targets: [],
    });
    expect(emptyThunder.strikePoints).toHaveLength(1);
    expect(emptyThunder.isAlive).toBe(true);

    // 感電状態の敵は接触判定が無効になり一定時間後に解除される
    const enemy = new PatrolEnemy('shock-target', { x: 400, y: 468, maxHp: 3 });
    enemy.applyShock(0.3);
    expect(enemy.isShocked).toBe(true);
    expect(enemy.getActiveHitboxes()).toHaveLength(0);

    for (let f = 0; f < 25; f++) {
      enemy.fixedUpdate(DT, [floor]);
    }
    expect(enemy.isShocked).toBe(false);
  });

  it('SaveData & TouchControls & DebugAbilityPanel: 3属性スロット保存・5ボタン生成・デバッグ切替が動作する', () => {
    const initial = createInitialSaveData();
    initial.unlockedSpecialSlots = ['special1', 'special2', 'special3'];
    const sanitized = sanitizeSaveData(initial);
    expect(sanitized?.unlockedSpecialSlots).toEqual(['special1', 'special2', 'special3']);

    // TouchControls が 5ボタン（A, B, 炎, 氷, 雷）を生成すること
    const host = document.createElement('div');
    document.body.appendChild(host);
    const inp = new InputManager(DEFAULT_KEY_BINDINGS);
    const touch = new TouchControls(inp, host);
    expect(host.querySelectorAll('.action-btn')).toHaveLength(5);
    touch.setSpecialButtonsState({
      special1Unlocked: true,
      special1Ready: true,
      special2Unlocked: true,
      special2Ready: false,
      special3Unlocked: false,
      special3Ready: false,
    });
    expect(host.querySelector('.action-btn--fire')?.classList.contains('is-locked')).toBe(false);
    expect(host.querySelector('.action-btn--ice')?.classList.contains('is-depleted')).toBe(true);
    expect(host.querySelector('.action-btn--thunder')?.classList.contains('is-locked')).toBe(true);
    touch.destroy();
    inp.destroy();
    host.remove();

    // DebugAbilityPanel の開閉と状態同期
    const onToggleSword = vi.fn();
    const panel = new DebugAbilityPanel({
      onToggleSword,
      onToggleFire: vi.fn(),
      onToggleIce: vi.fn(),
      onToggleThunder: vi.fn(),
      onUnlockAllAndRefill: vi.fn(),
    });
    expect(panel.isExpanded).toBe(false);
    panel.setExpanded(true);
    expect(panel.isExpanded).toBe(true);
    panel.syncState({
      hasSword: true,
      fireUnlocked: true,
      iceUnlocked: true,
      thunderUnlocked: true,
    });
  });
});
