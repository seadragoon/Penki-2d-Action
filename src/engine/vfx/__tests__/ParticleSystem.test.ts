import { describe, expect, it } from 'vitest';
import { STAGES } from '../../../game/level/stages';
import { StageView } from '../../../game/level/StageView';
import {
  emitAttackHitEffect,
  emitCelebrationSparkles,
  emitFootDust,
  emitPlayerHurtEffect,
  emitStompBounceEffect,
} from '../../../game/vfx/gameEffects';
import { ParticleSystem } from '../ParticleSystem';

describe('ParticleSystem & gameEffects & StageView パララックス', () => {
  it('パーティクルの生成・経過消滅・上限キャップ・clear() が正常に動作する', () => {
    const ps = new ParticleSystem(10);
    expect(ps.activeCount).toBe(0);

    for (let i = 0; i < 15; i++) {
      ps.spawn({
        x: 100,
        y: 200,
        vx: 30,
        vy: -40,
        gravity: 200,
        drag: 3,
        sizeStart: 8,
        sizeEnd: 2,
        color: 0xfef08a,
        lifetime: 0.2,
        shape: i % 3 === 0 ? 'star' : i % 3 === 1 ? 'ring' : 'circle',
      });
    }

    // maxParticles (10) で上限キャップされる
    expect(ps.activeCount).toBe(10);

    // 0.1s 経過時点ではまだ生存
    ps.update(0.1);
    expect(ps.activeCount).toBe(10);

    // さらに 0.15s 経過で寿命 (0.2s) を超えて全消滅する
    ps.update(0.15);
    expect(ps.activeCount).toBe(0);
  });

  it('各ゲーム演出プリセット（砂埃・ヒット・踏みつけ・被弾・祝福きらきら）がパーティクルを発火する', () => {
    const ps = new ParticleSystem();
    emitFootDust(ps, 100, 300, 'takeoff');
    emitFootDust(ps, 100, 300, 'land');
    emitFootDust(ps, 100, 300, 'step');
    emitAttackHitEffect(ps, 200, 260, true);
    emitStompBounceEffect(ps, 220, 280);
    emitPlayerHurtEffect(ps, 150, 260);
    emitCelebrationSparkles(ps, 300, 240, 'heal');

    expect(ps.activeCount).toBeGreaterThan(30);
    ps.update(1 / 60);
    ps.clear();
    expect(ps.activeCount).toBe(0);
  });

  it('StageView の4層パララックス背景がカメラ座標に応じて異なる視差オフセットを適用する', () => {
    const stage = STAGES[0]!;
    const view = new StageView(stage);
    expect(view.parallaxLayerCount).toBe(4);

    view.updateParallax(1000, 80);
    const bgRoot = view.container.children[0]!;
    const layer0 = bgRoot.children[0]!;
    const layer3 = bgRoot.children[3]!;

    // 遠景 (factorX=0.06) の方が近景 (factorX=0.72) より大きくカメラ移動を打ち消す（画面上でゆっくり動く）
    expect(layer0.position.x).toBeGreaterThan(layer3.position.x);
    expect(layer3.position.x).toBeGreaterThan(0);
  });
});
