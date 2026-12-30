import type { ParticleSystem } from '../../engine/vfx/ParticleSystem';

/**
 * 本作（パステル＆ぬいぐるみ世界観）向けのパーティクル演出プリセット関数群。
 */

/** ジャンプ離陸・着地・みかん空中ジャンプ時のふわふわ砂埃（綿パフ）を発生させる */
export function emitFootDust(
  particles: ParticleSystem,
  footX: number,
  footY: number,
  intensity: 'takeoff' | 'land' | 'step' | 'air-jump',
): void {
  if (intensity === 'air-jump') {
    particles.spawn({
      x: footX,
      y: footY - 4,
      sizeStart: 7,
      sizeEnd: 28,
      alphaStart: 0.85,
      color: 0xfb923c,
      lifetime: 0.22,
      shape: 'ring',
      ringWidth: 2.5,
    });
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      particles.spawn({
        x: footX + side * (4 + i * 2),
        y: footY - 3,
        vx: side * (45 + i * 16),
        vy: -10 + Math.random() * 24,
        drag: 5,
        sizeStart: 6.5,
        sizeEnd: 1.5,
        color: i % 2 === 0 ? 0xfef08a : 0xf97316,
        lifetime: 0.26,
        shape: 'star',
        rotationSpeed: side * 7,
      });
    }
    return;
  }
  if (intensity === 'step') {
    particles.spawn({
      x: footX + (Math.random() - 0.5) * 8,
      y: footY - 3,
      vx: (Math.random() - 0.5) * 28,
      vy: -18 - Math.random() * 18,
      drag: 5,
      sizeStart: 5.5,
      sizeEnd: 1.5,
      alphaStart: 0.72,
      color: 0xf8fafc,
      lifetime: 0.24,
      shape: 'circle',
    });
    return;
  }

  const count = intensity === 'land' ? 7 : 5;
  const spreadSpeed = intensity === 'land' ? 95 : 70;

  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const ratio = (Math.floor(i / 2) + 1) / Math.ceil(count / 2);
    particles.spawn({
      x: footX + side * (4 + ratio * 10),
      y: footY - 4,
      vx: side * (25 + ratio * spreadSpeed),
      vy: -16 - Math.random() * 34,
      drag: 6,
      sizeStart: intensity === 'land' ? 8.5 : 7,
      sizeEnd: 2,
      alphaStart: 0.85,
      color: i % 3 === 0 ? 0xfef9c3 : 0xffffff,
      lifetime: 0.28 + Math.random() * 0.1,
      shape: 'circle',
    });
  }
}

/** 攻撃ヒット／敵撃破時のパステル衝撃リング＆お星さまスプラッシュ */
export function emitAttackHitEffect(
  particles: ParticleSystem,
  x: number,
  y: number,
  defeated: boolean,
): void {
  // 広がるインパクトリング
  particles.spawn({
    x,
    y,
    sizeStart: 8,
    sizeEnd: defeated ? 38 : 26,
    alphaStart: 0.9,
    alphaEnd: 0,
    color: defeated ? 0xfef08a : 0xf9a8d4,
    lifetime: defeated ? 0.26 : 0.18,
    shape: 'ring',
    ringWidth: defeated ? 3.2 : 2.4,
  });

  const count = defeated ? 10 : 6;
  const colors = [0xfef08a, 0xf472b6, 0x7dd3fc, 0xffffff];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.35;
    const speed = (defeated ? 140 : 95) + Math.random() * 75;
    particles.spawn({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 25,
      gravity: 340,
      drag: 4.5,
      sizeStart: defeated ? 9.5 : 7.5,
      sizeEnd: 2,
      color: colors[i % colors.length]!,
      lifetime: 0.32 + Math.random() * 0.14,
      shape: i % 2 === 0 ? 'star' : 'circle',
      rotationSpeed: (i % 2 === 0 ? 1 : -1) * 7,
    });
  }
}

/** 敵を上から踏みつけて小ジャンプした際のバウンス波紋エフェクト */
export function emitStompBounceEffect(
  particles: ParticleSystem,
  x: number,
  y: number,
): void {
  particles.spawn({
    x,
    y,
    sizeStart: 10,
    sizeEnd: 34,
    alphaStart: 0.92,
    color: 0x7dd3fc,
    lifetime: 0.22,
    shape: 'ring',
    ringWidth: 3,
  });

  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    particles.spawn({
      x: x + side * 8,
      y,
      vx: side * (65 + (i % 3) * 35),
      vy: -35 - Math.random() * 45,
      gravity: 260,
      drag: 4,
      sizeStart: 8,
      sizeEnd: 2,
      color: i % 2 === 0 ? 0xfef08a : 0x38bdf8,
      lifetime: 0.28,
      shape: 'star',
      rotationSpeed: side * 8,
    });
  }
}

/** プレイヤー被弾時のダメージ火花エフェクト */
export function emitPlayerHurtEffect(
  particles: ParticleSystem,
  x: number,
  y: number,
): void {
  particles.spawn({
    x,
    y,
    sizeStart: 10,
    sizeEnd: 40,
    alphaStart: 0.9,
    color: 0xfb7185,
    lifetime: 0.24,
    shape: 'ring',
    ringWidth: 3.5,
  });

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const speed = 110 + Math.random() * 60;
    particles.spawn({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      drag: 5,
      sizeStart: 7.5,
      sizeEnd: 1.5,
      color: i % 2 === 0 ? 0xf43f5e : 0xffe4e6,
      lifetime: 0.28,
      shape: 'star',
      rotationSpeed: 6,
    });
  }
}

/** ケーキ回復・みかんパワーアップ・チェックポイント点灯・ゴール到達時の祝福きらきらエフェクト */
export function emitCelebrationSparkles(
  particles: ParticleSystem,
  x: number,
  y: number,
  preset: 'heal' | 'mikan' | 'sword' | 'one-up' | 'flame' | 'checkpoint' | 'goal',
): void {
  const count =
    preset === 'goal' || preset === 'one-up' || preset === 'flame'
      ? 16
      : preset === 'mikan' || preset === 'sword'
        ? 14
        : 10;
  const palette =
    preset === 'heal'
      ? [0xf472b6, 0xfef08a, 0xffffff]
      : preset === 'mikan'
        ? [0xf97316, 0xfb923c, 0xfef08a, 0xffffff]
        : preset === 'sword'
          ? [0x38bdf8, 0x7dd3fc, 0xfacc15, 0xffffff]
          : preset === 'one-up'
            ? [0xfacc15, 0xfef08a, 0x2563eb, 0xffffff]
            : preset === 'flame'
              ? [0xef4444, 0xf97316, 0xfacc15, 0xffffff]
              : preset === 'checkpoint'
                ? [0x34d399, 0xfef08a, 0xa7f3d0]
                : [0xfacc15, 0xf472b6, 0x38bdf8, 0x4ade80];

  for (let i = 0; i < count; i++) {
    const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
    const speed = (preset === 'goal' ? 140 : 90) + Math.random() * 90;
    particles.spawn({
      x: x + (Math.random() - 0.5) * 24,
      y: y + (Math.random() - 0.5) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      gravity: 210,
      drag: 2.5,
      sizeStart: preset === 'goal' ? 10 : 8.5,
      sizeEnd: 2,
      color: palette[i % palette.length]!,
      lifetime: 0.45 + Math.random() * 0.2,
      shape: 'star',
      rotationSpeed: (i % 2 === 0 ? 1 : -1) * 5,
    });
  }
}

/** 火炎放射の放射中に毎フレーム放出する火の粉スター＆上昇スパーク＆薄い熱煙パフ */
export function emitFlameBreathParticles(
  particles: ParticleSystem,
  originX: number,
  originY: number,
  direction: 1 | -1,
  flameLength: number,
  halfHeight: number,
  tiltAngleRad = 0.26,
): void {
  const len = Math.max(24, flameLength);
  const cos = Math.cos(tiltAngleRad);
  const sin = Math.sin(tiltAngleRad);

  // 1. 前方斜め下へ勢いよく吹き飛ぶ火の粉（星または丸）
  for (let i = 0; i < 2; i++) {
    const dist = len * (0.15 + Math.random() * 0.85);
    const spread = (Math.random() - 0.5) * halfHeight * 1.45;
    const px = originX + direction * (dist * cos) - spread * sin;
    const py = originY + dist * sin + spread * cos;
    const speed = 160 + Math.random() * 140;
    particles.spawn({
      x: px,
      y: py,
      vx: direction * speed * cos,
      vy: speed * sin + (Math.random() - 0.5) * 45,
      gravity: -60,
      drag: 2.2,
      sizeStart: 4.5 + Math.random() * 3.5,
      sizeEnd: 1,
      alphaStart: 0.95,
      color: i === 0 ? 0xfef08a : 0xf97316,
      lifetime: 0.24 + Math.random() * 0.14,
      shape: i === 0 ? 'star' : 'circle',
      rotationSpeed: direction * 9,
    });
  }

  // 2. 先端付近からふわっと立ち上る温かい煙パフ
  if (Math.random() < 0.55) {
    const tipDist = len * (0.65 + Math.random() * 0.35);
    particles.spawn({
      x: originX + direction * (tipDist * cos),
      y: originY + tipDist * sin + (Math.random() - 0.5) * halfHeight,
      vx: direction * (40 + Math.random() * 45),
      vy: -55 - Math.random() * 35,
      drag: 3.5,
      sizeStart: 7 + Math.random() * 4,
      sizeEnd: 15,
      alphaStart: 0.32,
      alphaEnd: 0,
      color: Math.random() < 0.5 ? 0xfed7aa : 0x64748b,
      lifetime: 0.36 + Math.random() * 0.12,
      shape: 'circle',
    });
  }
}

/** 剣3連撃フィニッシュヒット時の豪快な二重衝撃リング＆ゴールドスタースプラッシュ */
export function emitSwordFinisherHitEffect(
  particles: ParticleSystem,
  x: number,
  y: number,
  knockbackDir: -1 | 1,
): void {
  particles.spawn({
    x,
    y,
    sizeStart: 12,
    sizeEnd: 52,
    alphaStart: 0.96,
    alphaEnd: 0,
    color: 0xfacc15,
    lifetime: 0.28,
    shape: 'ring',
    ringWidth: 3.8,
  });
  particles.spawn({
    x,
    y,
    sizeStart: 8,
    sizeEnd: 36,
    alphaStart: 0.92,
    alphaEnd: 0,
    color: 0x38bdf8,
    lifetime: 0.22,
    shape: 'ring',
    ringWidth: 2.6,
  });

  const colors = [0xfef08a, 0xfacc15, 0x38bdf8, 0xffffff];
  for (let i = 0; i < 12; i++) {
    const spread = (Math.random() - 0.5) * 1.4;
    const speed = 150 + Math.random() * 140;
    particles.spawn({
      x,
      y,
      vx: knockbackDir * Math.cos(spread) * speed,
      vy: Math.sin(spread) * speed - 40,
      gravity: 300,
      drag: 3.8,
      sizeStart: 10.5,
      sizeEnd: 2,
      color: colors[i % colors.length]!,
      lifetime: 0.34 + Math.random() * 0.14,
      shape: i % 3 === 0 ? 'circle' : 'star',
      rotationSpeed: knockbackDir * 10,
    });
  }
}

/** 氷攻撃（フロストランス）の飛行中に上下へ広がる冷気ミスト＆氷晶スターを毎フレーム放出する */
export function emitIceTrailParticles(
  particles: ParticleSystem,
  x: number,
  y: number,
  direction: 1 | -1,
): void {
  // 1. 上下へふわっと散らばる氷晶スター
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    particles.spawn({
      x: x - direction * (4 + Math.random() * 18),
      y: y + side * (8 + Math.random() * 18),
      vx: -direction * (25 + Math.random() * 55),
      vy: side * (32 + Math.random() * 48),
      gravity: 15,
      drag: 3.4,
      sizeStart: 5 + Math.random() * 3,
      sizeEnd: 1.2,
      alphaStart: 0.96,
      color: i === 0 ? 0xffffff : 0x7dd3fc,
      lifetime: 0.28 + Math.random() * 0.14,
      shape: 'star',
      rotationSpeed: direction * side * 9,
    });
  }

  // 2. 上下に広がる濃いめの冷気ミストクラウド（凍てつく空気感）
  for (let m = 0; m < 2; m++) {
    const side = m === 0 ? -1 : 1;
    particles.spawn({
      x: x - direction * (6 + Math.random() * 14),
      y: y + side * (6 + Math.random() * 16),
      vx: -direction * (15 + Math.random() * 30),
      vy: side * (45 + Math.random() * 40),
      drag: 4.2,
      sizeStart: 8 + Math.random() * 5,
      sizeEnd: 20,
      alphaStart: 0.42,
      alphaEnd: 0,
      color: m === 0 ? 0xe0f2fe : 0xbae6fd,
      lifetime: 0.36 + Math.random() * 0.14,
      shape: 'circle',
    });
  }
}

/** 氷攻撃の着弾・凍結・氷砕け時のクリスタル飛散バースト */
export function emitIceBurstEffect(
  particles: ParticleSystem,
  x: number,
  y: number,
  shatter = false,
): void {
  particles.spawn({
    x,
    y,
    sizeStart: 8,
    sizeEnd: shatter ? 46 : 36,
    alphaStart: 0.94,
    alphaEnd: 0,
    color: 0x38bdf8,
    lifetime: 0.24,
    shape: 'ring',
    ringWidth: shatter ? 3.4 : 2.6,
  });

  const count = shatter ? 14 : 9;
  const colors = [0xffffff, 0xe0f2fe, 0x7dd3fc, 0x0ea5e9];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.35;
    const speed = (shatter ? 155 : 105) + Math.random() * 85;
    particles.spawn({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      gravity: 420,
      drag: 3.5,
      sizeStart: shatter ? 9.5 : 7.5,
      sizeEnd: 1.8,
      color: colors[i % colors.length]!,
      lifetime: 0.34 + Math.random() * 0.16,
      shape: i % 2 === 0 ? 'star' : 'circle',
      rotationSpeed: (i % 2 === 0 ? 1 : -1) * 9,
    });
  }
}

/** 雷攻撃発動時の帯電オーラリング */
export function emitThunderCastEffect(
  particles: ParticleSystem,
  x: number,
  y: number,
): void {
  particles.spawn({
    x,
    y,
    sizeStart: 12,
    sizeEnd: 58,
    alphaStart: 0.9,
    alphaEnd: 0,
    color: 0xfef08a,
    lifetime: 0.24,
    shape: 'ring',
    ringWidth: 3.2,
  });
  particles.spawn({
    x,
    y,
    sizeStart: 16,
    sizeEnd: 42,
    alphaStart: 0.8,
    alphaEnd: 0,
    color: 0xa855f7,
    lifetime: 0.2,
    shape: 'ring',
    ringWidth: 2.2,
  });
}

/** 雷攻撃の落雷・連鎖着弾時の電撃スパークバースト */
export function emitThunderImpactEffect(
  particles: ParticleSystem,
  x: number,
  y: number,
): void {
  particles.spawn({
    x,
    y,
    sizeStart: 10,
    sizeEnd: 48,
    alphaStart: 0.96,
    alphaEnd: 0,
    color: 0xfacc15,
    lifetime: 0.22,
    shape: 'ring',
    ringWidth: 3.4,
  });

  const colors = [0xffffff, 0xfef08a, 0xfacc15, 0xc084fc];
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2 + Math.random() * 0.3;
    const speed = 135 + Math.random() * 110;
    particles.spawn({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 20,
      gravity: 160,
      drag: 5.5,
      sizeStart: 8.5,
      sizeEnd: 1.5,
      color: colors[i % colors.length]!,
      lifetime: 0.24 + Math.random() * 0.12,
      shape: i % 2 === 0 ? 'star' : 'circle',
      rotationSpeed: (i % 2 === 0 ? 1 : -1) * 14,
    });
  }
}
