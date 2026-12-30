import { intersectsAABB, type Rect } from './AABB';

/** 戦闘判定の所属陣営 */
export type CombatFaction = 'player' | 'enemy' | 'hazard';

/** 被弾側の陣営（環境ギミック hazard は被弾しない） */
export type DefenderFaction = Exclude<CombatFaction, 'hazard'>;

/**
 * 攻撃判定（Hitbox）データ。
 * 地形衝突用のソリッド AABB とは独立して生成・管理される。
 */
export interface Hitbox {
  /** 1回の攻撃アクションごとに発行される一意ID */
  readonly instanceId: string;
  /** 技・攻撃スロット識別子（'wing-swing' や将来の特殊攻撃IDなど） */
  readonly skillId: string;
  /** 攻撃側の陣営 */
  readonly faction: CombatFaction;
  /** ワールド空間での攻撃判定矩形 */
  rect: Rect;
  /** ヒット時に与えるダメージ量 */
  readonly damage: number;
  /** ノックバック水平方向の指定（1: 右, -1: 左, 0: 双方の中心座標から自動算出） */
  readonly knockbackDirX: -1 | 0 | 1;
  /** ノックバック水平速度の倍率（既定 1.0、剣3連撃のフィニッシュ等で強調） */
  readonly knockbackScaleX: number;
  /** ノックバック垂直速度の倍率（既定 1.0） */
  readonly knockbackScaleY: number;
  /**
   * true（既定）の場合、同一 instanceId の攻撃は同じ対象に1回だけヒットする（多段ヒット防止）。
   * トゲや敵の接触判定など継続ダメージ源では false を指定し、相手の無敵時間で間隔を制御する。
   */
  readonly oncePerSwing: boolean;
  /** すでにヒット済みの対象エンティティIDセット */
  readonly hitEntityIds: Set<string>;
}

/** Hitbox 生成用のオプション */
export interface CreateHitboxParams {
  instanceId: string;
  skillId: string;
  faction: CombatFaction;
  rect: Rect;
  damage: number;
  knockbackDirX?: -1 | 0 | 1;
  knockbackScaleX?: number;
  knockbackScaleY?: number;
  oncePerSwing?: boolean;
}

/**
 * 被弾判定（Hurtbox）データ。
 * 地形当たり判定（AABB）より少し内側に設定するなど柔軟に分離できる。
 */
export interface Hurtbox {
  /** エンティティの一意ID */
  readonly entityId: string;
  /** 被弾側の陣営 */
  readonly faction: DefenderFaction;
  /** ワールド空間での被弾判定矩形 */
  rect: Rect;
  /** 無敵時間中や戦闘不能時は false にして被弾を無効化する */
  active: boolean;
}

/** 1件のヒット成立結果 */
export interface CombatHitEvent {
  readonly hitbox: Hitbox;
  readonly hurtbox: Hurtbox;
  readonly damage: number;
  /** 被弾側が吹き飛ぶ水平方向 (-1: 左, 1: 右) */
  readonly knockbackDir: -1 | 1;
  /** ノックバック水平倍率 */
  readonly knockbackScaleX: number;
  /** ノックバック垂直倍率 */
  readonly knockbackScaleY: number;
}

/** Hitbox オブジェクトを既定値付きで生成するヘルパー */
export function createHitbox(params: CreateHitboxParams): Hitbox {
  return {
    instanceId: params.instanceId,
    skillId: params.skillId,
    faction: params.faction,
    rect: params.rect,
    damage: params.damage,
    knockbackDirX: params.knockbackDirX ?? 0,
    knockbackScaleX: params.knockbackScaleX ?? 1,
    knockbackScaleY: params.knockbackScaleY ?? 1,
    oncePerSwing: params.oncePerSwing ?? true,
    hitEntityIds: new Set<string>(),
  };
}

/** 攻撃側陣営が被弾側陣営にダメージを与えられる組み合わせか判定する */
export function canFactionHit(attacker: CombatFaction, defender: DefenderFaction): boolean {
  if (attacker === 'player') {
    return defender === 'enemy';
  }
  // 'enemy' および 'hazard'（トゲ等）はプレイヤーにのみダメージを与える
  return defender === 'player';
}

/**
 * アクティブな Hitbox 群と Hurtbox 群の交差を一括判定し、成立したヒットイベント配列を返す。
 */
export function resolveCombatHits(
  hitboxes: readonly Hitbox[],
  hurtboxes: readonly Hurtbox[],
): CombatHitEvent[] {
  const events: CombatHitEvent[] = [];

  for (const hitbox of hitboxes) {
    for (const hurtbox of hurtboxes) {
      if (!hurtbox.active) continue;
      if (!canFactionHit(hitbox.faction, hurtbox.faction)) continue;
      if (hitbox.oncePerSwing && hitbox.hitEntityIds.has(hurtbox.entityId)) continue;
      if (!intersectsAABB(hitbox.rect, hurtbox.rect)) continue;

      if (hitbox.oncePerSwing) {
        hitbox.hitEntityIds.add(hurtbox.entityId);
      }

      let knockbackDir: -1 | 1;
      if (hitbox.knockbackDirX !== 0) {
        knockbackDir = hitbox.knockbackDirX;
      } else {
        const hitCenterX = hitbox.rect.x + hitbox.rect.width * 0.5;
        const hurtCenterX = hurtbox.rect.x + hurtbox.rect.width * 0.5;
        knockbackDir = hurtCenterX >= hitCenterX ? 1 : -1;
      }

      events.push({
        hitbox,
        hurtbox,
        damage: hitbox.damage,
        knockbackDir,
        knockbackScaleX: hitbox.knockbackScaleX,
        knockbackScaleY: hitbox.knockbackScaleY,
      });
    }
  }

  return events;
}
