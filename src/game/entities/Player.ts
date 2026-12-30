import { Container } from 'pixi.js';
import { StateMachine } from '../../engine/fsm/StateMachine';
import type { InputManager } from '../../engine/input/InputManager';
import {
  intersectsAABB,
  moveAndSlideAABB,
  type OneWayPlatformRect,
  type Rect,
} from '../../engine/physics/AABB';
import { createHitbox, type Hitbox, type Hurtbox } from '../../engine/physics/Combat';
import { getPlayerTextures } from '../assets/playerAssets';
import { GIMMICK_CONFIG, PLAYER_CONFIG } from '../config/constants';
import {
  PlayerFallState,
  PlayerHurtState,
  PlayerIdleState,
  PlayerJumpState,
  PlayerRunState,
  type PlayerStateId,
} from './PlayerStates';
import {
  PenguinSpriteVisual,
  PlaceholderPenguinVisual,
  type ICharacterVisual,
} from './PlayerVisual';

/**
 * 攻撃スロット識別子。
 * - 'normal': 通常攻撃（羽スイング / 剣3連撃）
 * - 'special1': 炎（火炎放射）
 * - 'special2': 氷（フロストランス）
 * - 'special3': 雷（サンダーチェイン）
 */
export type AttackSlotId = 'normal' | 'special1' | 'special2' | 'special3';

/**
 * プレイヤーが進入できないステージ左右端の外周境界。
 * 上方向（y < 0）は開放しているため、みかんの連続ジャンプで画面上端や内部の高い壁（row 0 まで積まれた壁）を
 * 上から飛び越えて先のエリアへ進むことができ、ステージ定義の真の左端（minX）・右端（maxX）より外へはどの高度でも出られない。
 */
export interface PlayerWorldBounds {
  minX: number;
  maxX: number;
}

/**
 * プレイヤーエンティティ。
 * - 地形衝突判定（bounds: AABB）
 * - 被弾判定（hurtbox: Hurtbox）
 * - 攻撃判定（getActiveHitboxes(): Hitbox[]）
 * - ステートマシン（Idle / Run / Jump / Fall / Hurt）
 * - 見た目（ICharacterVisual）
 * をそれぞれ分離して管理する。
 */
export class Player {
  public readonly entityId = 'player';
  public readonly container = new Container();
  public readonly fsm: StateMachine<Player, PlayerStateId>;

  /** ワールド空間での地形衝突用AABB左上座標とサイズ */
  public x = 0;
  public y = 0;
  public readonly width = PLAYER_CONFIG.hitboxWidth;
  public readonly height = PLAYER_CONFIG.hitboxHeight;

  /** 速度 (px/s) */
  public vx = 0;
  public vy = 0;

  /** 接地・向きフラグ */
  public grounded = false;
  public groundedOnOneWay = false;
  public facing: 1 | -1 = 1;

  /** HP 管理 */
  public readonly maxHp = PLAYER_CONFIG.maxHp;
  public hp: number = PLAYER_CONFIG.maxHp;

  /** MP 管理（特殊攻撃を1つでも習得するまではゲージ非表示） */
  public readonly maxMp = PLAYER_CONFIG.maxMp;
  public mp = 0;

  /** 現フレームの入力キャッシュ（各 State から参照） */
  public moveAxis = 0;
  public isJumpHeld = false;

  /** ジャンプ・床すり抜け・踏みつけ判定補助 */
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private oneWayDropTimer = 0;
  private jumpCutApplied = false;
  private prevBottom = 0;

  /** 被弾ノックバック＆無敵時間・みかんパワーアップタイマー */
  private hurtStunTimer = 0;
  private invincibleTimer = 0;
  private mikanPowerTimer = 0;
  private airJumpCount = 0;
  private worldBounds: PlayerWorldBounds | null = null;

  /** 攻撃アクション管理（通常攻撃／剣3連撃＋3属性特殊攻撃スロット） */
  private readonly unlockedSpecialSlots = new Set<Exclude<AttackSlotId, 'normal'>>();
  private swordEquipped = false;
  private activeAttackSlot: AttackSlotId | null = null;
  private activeAttackIsSword = false;
  private swordComboStep: 1 | 2 | 3 = 1;
  private swordComboResetTimer = 0;
  private swordComboBuffered = false;
  private attackFacing: 1 | -1 = 1;
  private attackElapsed = 0;
  private attackStartupDuration = 0;
  private attackActiveDuration = 0;
  private attackCooldownTimer = 0;
  private currentAttackHitbox: Hitbox | null = null;
  private attackInstanceCounter = 0;
  private swordCharging = false;
  private swordChargeTimer = 0;
  private pendingSwordDrop: { x: number; y: number; launchDir: -1 | 1 } | null = null;
  private pendingShockwave: { x: number; y: number; direction: 1 | -1 } | null = null;
  private pendingFlameBreath: { originX: number; originY: number; direction: 1 | -1 } | null = null;
  private pendingIceAttack: { originX: number; originY: number; direction: 1 | -1 } | null = null;
  private pendingThunderAttack: { originX: number; originY: number; direction: 1 | -1 } | null =
    null;
  private specialAttackCooldownTimer = 0;

  private visual: ICharacterVisual;

  constructor(visual?: ICharacterVisual) {
    if (visual) {
      this.visual = visual;
    } else {
      const textures = getPlayerTextures();
      this.visual = textures
        ? new PenguinSpriteVisual(textures)
        : new PlaceholderPenguinVisual();
    }
    this.container.addChild(this.visual.view);

    this.fsm = new StateMachine<Player, PlayerStateId>(this)
      .register(new PlayerIdleState())
      .register(new PlayerRunState())
      .register(new PlayerJumpState())
      .register(new PlayerFallState())
      .register(new PlayerHurtState());
    this.fsm.changeState('idle');
  }

  /** 現在のステートマシン状態IDを返す */
  public get state(): PlayerStateId {
    return this.fsm.currentStateId ?? 'idle';
  }

  /** 被弾後の無敵時間、またはみかんパワーアップ無敵中か */
  public get isInvincible(): boolean {
    return this.invincibleTimer > 0 || this.mikanPowerTimer > 0;
  }

  /** みかん取得による「無敵＋空中無限ジャンプ」パワーアップ中か */
  public get hasMikanPower(): boolean {
    return this.mikanPowerTimer > 0;
  }

  /** みかんパワーアップの残り秒数 */
  public get mikanPowerRemaining(): number {
    return this.mikanPowerTimer;
  }

  /** 着地までの連続空中ジャンプ回数（演出・テスト確認用） */
  public get currentAirJumpCount(): number {
    return this.airJumpCount;
  }

  /** 現在「剣」を装備しているか */
  public get hasSword(): boolean {
    return this.swordEquipped;
  }

  /** 現在実行中の攻撃が剣スラッシュ攻撃か */
  public get isUsingSwordAttack(): boolean {
    return this.activeAttackSlot === 'normal' && this.activeAttackIsSword;
  }

  /** 現在（または直前）の剣3連撃コンボ段数 (1 | 2 | 3) */
  public get currentSwordComboStep(): 1 | 2 | 3 {
    return this.swordComboStep;
  }

  /** 剣の溜め進行度 (0.0 ~ 1.0、1.0 で衝撃波発射準備完了) */
  public get swordChargeProgress(): number {
    if (
      !this.swordCharging ||
      !this.swordEquipped ||
      this.swordChargeTimer < PLAYER_CONFIG.swordChargeVisualStart
    ) {
      return 0;
    }
    const span = Math.max(
      0.01,
      PLAYER_CONFIG.swordChargeDuration - PLAYER_CONFIG.swordChargeVisualStart,
    );
    return Math.min(
      1,
      (this.swordChargeTimer - PLAYER_CONFIG.swordChargeVisualStart) / span,
    );
  }

  /** 剣の溜めが完了しており、攻撃ボタンを離せば衝撃波を発射できる状態か */
  public get isSwordChargeReady(): boolean {
    return (
      this.swordCharging &&
      this.swordEquipped &&
      this.swordChargeTimer >= PLAYER_CONFIG.swordChargeDuration
    );
  }

  /** 溜め攻撃解放時に生成された前方衝撃波の発射イベントを1回取り出す */
  public consumePendingShockwave(): {
    x: number;
    y: number;
    direction: 1 | -1;
  } | null {
    const ev = this.pendingShockwave;
    this.pendingShockwave = null;
    return ev;
  }

  /** 特殊攻撃1（火炎放射）の発射イベントを1回取り出す */
  public consumePendingFlameBreath(): {
    originX: number;
    originY: number;
    direction: 1 | -1;
  } | null {
    const ev = this.pendingFlameBreath;
    this.pendingFlameBreath = null;
    return ev;
  }

  /** 特殊攻撃2（氷攻撃：フロストランス）の発射イベントを1回取り出す */
  public consumePendingIceAttack(): {
    originX: number;
    originY: number;
    direction: 1 | -1;
  } | null {
    const ev = this.pendingIceAttack;
    this.pendingIceAttack = null;
    return ev;
  }

  /** 特殊攻撃3（雷攻撃：サンダーチェイン）の発射イベントを1回取り出す */
  public consumePendingThunderAttack(): {
    originX: number;
    originY: number;
    direction: 1 | -1;
  } | null {
    const ev = this.pendingThunderAttack;
    this.pendingThunderAttack = null;
    return ev;
  }

  /** いずれかの特殊攻撃を習得しており MP ゲージが表示される状態か */
  public get hasMpGauge(): boolean {
    return this.unlockedSpecialSlots.size > 0;
  }

  /** 特殊攻撃1（火炎放射）を習得済みか */
  public get isSpecial1Unlocked(): boolean {
    return this.unlockedSpecialSlots.has('special1');
  }

  /** 特殊攻撃2（氷攻撃）を習得済みか */
  public get isSpecial2Unlocked(): boolean {
    return this.unlockedSpecialSlots.has('special2');
  }

  /** 特殊攻撃3（雷攻撃）を習得済みか */
  public get isSpecial3Unlocked(): boolean {
    return this.unlockedSpecialSlots.has('special3');
  }

  /** 唐辛子を食べて特殊攻撃1「火炎放射」を永続習得する（初回習得時は MP を満タンにする） */
  public unlockSpecial1(): void {
    const wasUnlocked = this.unlockedSpecialSlots.has('special1');
    const hadAnySkill = this.unlockedSpecialSlots.size > 0;
    this.unlockedSpecialSlots.add('special1');
    if (!wasUnlocked && !hadAnySkill) {
      this.mp = this.maxMp;
    }
  }

  /** 特殊攻撃2「氷攻撃」を永続習得する（初回スキル習得時は MP を満タンにする） */
  public unlockSpecial2(): void {
    const wasUnlocked = this.unlockedSpecialSlots.has('special2');
    const hadAnySkill = this.unlockedSpecialSlots.size > 0;
    this.unlockedSpecialSlots.add('special2');
    if (!wasUnlocked && !hadAnySkill) {
      this.mp = this.maxMp;
    }
  }

  /** 特殊攻撃3「雷攻撃」を永続習得する（初回スキル習得時は MP を満タンにする） */
  public unlockSpecial3(): void {
    const wasUnlocked = this.unlockedSpecialSlots.has('special3');
    const hadAnySkill = this.unlockedSpecialSlots.size > 0;
    this.unlockedSpecialSlots.add('special3');
    if (!wasUnlocked && !hadAnySkill) {
      this.mp = this.maxMp;
    }
  }

  /** 通常攻撃ヒット時などに MP を回復する（上限 maxMp） */
  public restoreMp(amount: number): number {
    if (!this.hasMpGauge || amount <= 0 || this.hp <= 0) return 0;
    const prev = this.mp;
    this.mp = Math.min(this.maxMp, this.mp + amount);
    return this.mp - prev;
  }

  /** 剣を装備する（通常攻撃が2倍リーチの剣スラッシュへ変化） */
  public equipSword(): void {
    if (this.hp <= 0) return;
    this.swordEquipped = true;
  }

  /** 剣の装備を解除する */
  public unequipSword(): void {
    this.swordEquipped = false;
    this.resetSwordCharge();
  }

  /** 被弾によって手から弾き飛ばされた剣のドロップ発生イベントを1回取り出す */
  public consumePendingSwordDrop(): { x: number; y: number; launchDir: -1 | 1 } | null {
    const ev = this.pendingSwordDrop;
    this.pendingSwordDrop = null;
    return ev;
  }

  /** HPが最大値（満タン）か */
  public get isFullHp(): boolean {
    return this.hp >= this.maxHp;
  }

  /** 被弾ノックバックによる操作硬直中か */
  public get isHurtStunned(): boolean {
    return this.hurtStunTimer > 0;
  }

  /** 現在攻撃アクション中（前隙〜攻撃判定持続中）か */
  public get isAttacking(): boolean {
    return this.activeAttackSlot !== null;
  }

  /** 現在攻撃判定（Hitbox）が発生しているフレーム区間か */
  public get isAttackHitboxActive(): boolean {
    if (!this.activeAttackSlot || !this.currentAttackHitbox) return false;
    return (
      this.attackElapsed >= this.attackStartupDuration &&
      this.attackElapsed < this.attackStartupDuration + this.attackActiveDuration
    );
  }

  /** 後からキャラクタービジュアルを差し替えるためのメソッド */
  public setVisual(nextVisual: ICharacterVisual): void {
    this.container.removeChild(this.visual.view);
    this.visual.view.destroy({ children: true });
    this.visual = nextVisual;
    this.container.addChild(this.visual.view);
    this.syncContainerPosition();
  }

  /** ステージのスクロール境界（上端・左右端）を設定する */
  public setWorldBounds(bounds: PlayerWorldBounds | null): void {
    this.worldBounds = bounds;
  }

  /**
   * 指定座標（AABB左上）へ配置し、速度・タイマー・状態・戦闘状態をリセットする。
   * resetHp = true（既定）の場合は HP も最大値へ回復する。
   * resetEquipment = true（既定は resetHp と同値）の場合は装備中の剣も初期解除する。
   */
  public spawnAt(x: number, y: number, resetHp = true, resetEquipment = resetHp): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.groundedOnOneWay = false;
    this.facing = 1;
    this.moveAxis = 0;
    this.isJumpHeld = false;

    if (resetHp) {
      this.hp = this.maxHp;
    }
    if (resetEquipment) {
      this.swordEquipped = false;
    }
    this.pendingSwordDrop = null;
    this.pendingShockwave = null;
    this.pendingFlameBreath = null;
    this.pendingIceAttack = null;
    this.pendingThunderAttack = null;
    this.specialAttackCooldownTimer = 0;
    this.swordComboStep = 1;
    this.swordComboResetTimer = 0;
    this.swordComboBuffered = false;
    this.resetSwordCharge();

    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.oneWayDropTimer = 0;
    this.jumpCutApplied = false;
    this.prevBottom = y + this.height;
    this.hurtStunTimer = 0;
    this.invincibleTimer = 0;
    this.mikanPowerTimer = 0;
    this.airJumpCount = 0;
    this.attackCooldownTimer = 0;
    this.cancelAttack();
    this.resetSwordCharge();

    this.fsm.changeState('fall', true);
    this.syncContainerPosition();
  }

  /** 地形衝突用の当たり判定矩形（AABB）を返す */
  public get bounds(): Rect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }

  /**
   * 被弾判定（Hurtbox）を返す。
   * 地形AABBよりわずかに内側に設定し、無敵時間中やHP0時は active = false となる。
   */
  public get hurtbox(): Hurtbox {
    const insetX = PLAYER_CONFIG.hurtboxInsetX;
    const insetY = PLAYER_CONFIG.hurtboxInsetY;
    return {
      entityId: this.entityId,
      faction: 'player',
      rect: {
        x: this.x + insetX,
        y: this.y + insetY,
        width: Math.max(4, this.width - insetX * 2),
        height: Math.max(4, this.height - insetY * 2),
      },
      active: !this.isInvincible && this.hp > 0,
    };
  }

  /** 現在アクティブな攻撃判定（Hitbox）配列を返す */
  public getActiveHitboxes(): readonly Hitbox[] {
    if (!this.isAttackHitboxActive || !this.currentAttackHitbox) {
      return [];
    }
    return [this.currentAttackHitbox];
  }

  /** 足元の踏みつけ攻撃センサー矩形を返す */
  public get stompHitboxRect(): Rect {
    const insetX = PLAYER_CONFIG.stompFootInsetX;
    const footH = Math.min(this.height, PLAYER_CONFIG.stompFootHeight);
    return {
      x: this.x + insetX,
      y: this.y + this.height - footH,
      width: Math.max(6, this.width - insetX * 2),
      height: footH,
    };
  }

  /** 現在プレイヤーが敵を踏みつけ可能な落下状態か */
  public canStomp(): boolean {
    return this.hp > 0 && !this.isHurtStunned && this.vy > 0;
  }

  /**
   * 指定された敵の被弾矩形（Hurtbox）を上から踏みつけたか判定する。
   * 落下中（vy > 0）に足元センサーが重なり、かつ前フレームの足元が敵の上半身より上から進入した場合に成立する。
   */
  public canStompTarget(targetRect: Rect): boolean {
    if (!this.canStomp()) return false;
    if (!intersectsAABB(this.stompHitboxRect, targetRect)) return false;

    const maxAllowedPrevBottom =
      targetRect.y +
      Math.max(PLAYER_CONFIG.stompTopTolerance, targetRect.height * 0.55);
    const targetCenterY = targetRect.y + targetRect.height * 0.5;

    return this.prevBottom <= maxAllowedPrevBottom && this.centerY < targetCenterY;
  }

  /**
   * 敵を踏みつけた直後の小ジャンプ（ミニバウンド）を発動する。
   * ジャンプボタンを押しっぱなしにしていなくても一定の高さで気持ちよく跳ねるよう jumpCutApplied を有効化する。
   */
  public bounceFromStomp(snapBottomY?: number): void {
    if (snapBottomY !== undefined) {
      this.y = snapBottomY - this.height;
    }

    this.fsm.changeState('jump', true);
    this.vy = PLAYER_CONFIG.stompBounceVelocity;
    this.jumpCutApplied = true;
    this.oneWayDropTimer = 0;
    this.prevBottom = this.y + this.height;

    this.visual.update(
      {
        facing: this.facing,
        vx: this.vx,
        vy: this.vy,
        grounded: false,
        state: this.state,
        attackProgress: this.getAttackVisualProgress(),
        attackFacing: this.attackFacing,
        invincible: this.invincibleTimer > 0 && !this.hasMikanPower,
        invincibleTimer: this.invincibleTimer,
        powerUpRemaining: this.mikanPowerTimer,
        hasSword: this.swordEquipped,
        attackIsSword: this.activeAttackIsSword,
        swordComboStep: this.swordComboStep,
        swordChargeProgress: this.swordChargeProgress,
      },
      0,
    );
    this.syncContainerPosition();
  }

  /** 将来の特殊攻撃スロットを条件達成時に解放／ロック制御する */
  public setSpecialSlotUnlocked(slot: Exclude<AttackSlotId, 'normal'>, unlocked: boolean): void {
    if (unlocked) {
      this.unlockedSpecialSlots.add(slot);
    } else {
      this.unlockedSpecialSlots.delete(slot);
    }
  }

  /** 指定した攻撃スロットが現在解放されているか */
  public isAttackSlotUnlocked(slot: AttackSlotId): boolean {
    if (slot === 'normal') return true;
    return this.unlockedSpecialSlots.has(slot);
  }

  /** カメラ追従用の中心X座標 */
  public get centerX(): number {
    return this.x + this.width * 0.5;
  }

  /** カメラ追従用の中心Y座標 */
  public get centerY(): number {
    return this.y + this.height * 0.5;
  }

  /**
   * 固定タイムステップごとの入力・ステートマシン・攻撃・物理更新。
   */
  public fixedUpdate(
    dt: number,
    input: InputManager,
    solids: readonly Rect[],
    oneWayPlatforms: readonly OneWayPlatformRect[] = [],
  ): void {
    this.prevBottom = this.y + this.height;
    this.moveAxis = input.getAxis('left', 'right');
    this.isJumpHeld = input.isDown('jump');

    // 1. 無敵・みかんパワー・被弾硬直・攻撃クールダウンのタイマー更新
    if (this.invincibleTimer > 0) {
      this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
    }
    if (this.mikanPowerTimer > 0) {
      this.mikanPowerTimer = Math.max(0, this.mikanPowerTimer - dt);
    }
    if (this.hurtStunTimer > 0) {
      this.hurtStunTimer = Math.max(0, this.hurtStunTimer - dt);
    }
    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    }
    if (this.specialAttackCooldownTimer > 0) {
      this.specialAttackCooldownTimer = Math.max(0, this.specialAttackCooldownTimer - dt);
    }
    if (this.swordComboResetTimer > 0 && this.activeAttackSlot === null) {
      this.swordComboResetTimer = Math.max(0, this.swordComboResetTimer - dt);
      if (this.swordComboResetTimer <= 0) {
        this.swordComboStep = 1;
      }
    }

    // 2. 接地中はコヨーテタイムを満タンに維持し空中ジャンプ回数をリセット（被弾硬直中を除く）
    if (this.grounded && !this.isHurtStunned) {
      this.coyoteTimer = PLAYER_CONFIG.coyoteTime;
      this.airJumpCount = 0;
    }

    // 3. 被弾硬直中でなければジャンプ・攻撃入力を受け付ける
    if (!this.isHurtStunned) {
      if (input.isJustPressed('jump')) {
        if (this.grounded && this.groundedOnOneWay && input.isDown('down')) {
          this.performOneWayDrop();
        } else {
          this.jumpBufferTimer = PLAYER_CONFIG.jumpBufferTime;
        }
      }

      if (input.isJustPressed('attack')) {
        if (this.swordEquipped) {
          // 剣装備時は押した瞬間に即座に斬撃（3連撃）を発動し、そのまま押し続ければ溜めへ移行する
          const started = this.tryStartAttack('normal');
          if (!started && this.activeAttackSlot === 'normal' && this.activeAttackIsSword) {
            // 1・2段目の振り終わり直前に押された場合は次段コンボを先行入力予約する
            if (this.swordComboStep < 3) {
              this.swordComboBuffered = true;
            }
          }
          // 長押しによる衝撃波チャージも同時開始
          this.swordCharging = true;
          this.swordChargeTimer = 0;
        } else {
          this.tryStartAttack('normal');
        }
      } else if (input.isJustPressed('special1')) {
        this.tryStartAttack('special1');
      } else if (input.isJustPressed('special2')) {
        this.tryStartAttack('special2');
      } else if (input.isJustPressed('special3')) {
        this.tryStartAttack('special3');
      }

      // 先行入力された剣コンボの自動消化
      if (
        this.swordComboBuffered &&
        this.swordEquipped &&
        this.activeAttackSlot === null &&
        this.attackCooldownTimer <= 0
      ) {
        this.swordComboBuffered = false;
        this.tryStartAttack('normal');
      }
    }

    // 3b. 剣の溜め長押し蓄積とボタン解放時の前方衝撃波発射
    this.updateSwordCharge(dt, input);

    // 4. 現在のステート（Idle / Run / Jump / Fall / Hurt）に応じた更新
    this.fsm.update(dt);

    // 5. 補助タイマーのカウントダウン
    if (!this.grounded) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }
    if (this.oneWayDropTimer > 0) {
      this.oneWayDropTimer = Math.max(0, this.oneWayDropTimer - dt);
    }

    // 6. 重力加算とAABB軸分離移動（ソリッド＋すり抜け床）
    this.vy = Math.min(this.vy + PLAYER_CONFIG.gravity * dt, PLAYER_CONFIG.maxFallSpeed);

    const result = moveAndSlideAABB(this.bounds, this.vx, this.vy, dt, solids, {
      oneWayPlatforms,
      ignoreOneWay: this.oneWayDropTimer > 0,
    });

    this.x = result.x;
    this.y = result.y;
    this.vx = result.vx;
    this.vy = result.vy;
    this.grounded = result.grounded;
    this.groundedOnOneWay = result.groundedOnOneWay;

    // 6b. スクロール外周境界（上端・左右端）でのクランプ
    this.clampToWorldBounds();

    // 7. 攻撃タイマー進行とプレイヤー座標に追従する Hitbox 位置更新
    this.updateActiveAttack(dt);

    // 8. 物理衝突結果に基づく状態同期
    this.reconcileStateAfterPhysics();

    // 9. ビジュアル更新と描画座標同期
    this.visual.update(
      {
        facing: this.facing,
        vx: this.vx,
        vy: this.vy,
        grounded: this.grounded,
        state: this.state,
        attackProgress: this.getAttackVisualProgress(),
        attackFacing: this.attackFacing,
        invincible: this.invincibleTimer > 0 && !this.hasMikanPower,
        invincibleTimer: this.invincibleTimer,
        powerUpRemaining: this.mikanPowerTimer,
        hasSword: this.swordEquipped,
        attackIsSword: this.activeAttackIsSword,
        swordComboStep: this.swordComboStep,
        swordChargeProgress: this.swordChargeProgress,
      },
      dt,
    );
    this.syncContainerPosition();
  }

  /**
   * 指定スロットの攻撃を開始する。
   * 'normal' スロットは、未装備時は羽スイング、剣装備時はリーチ2倍の剣スラッシュに変化する。
   */
  public tryStartAttack(slot: AttackSlotId = 'normal'): boolean {
    if (this.isHurtStunned || this.hp <= 0) return false;
    if (!this.isAttackSlotUnlocked(slot)) return false;
    if (this.attackCooldownTimer > 0 || this.activeAttackSlot !== null) return false;

    if (slot === 'normal') {
      const useSword = this.swordEquipped;
      this.activeAttackSlot = 'normal';
      this.activeAttackIsSword = useSword;
      this.attackFacing = this.facing;
      this.attackElapsed = 0;

      if (useSword) {
        // 3連撃コンボ段数を決定（受付猶予中なら 1→2→3 へ派生、それ以外は 1 段目）
        const nextStep: 1 | 2 | 3 =
          this.swordComboResetTimer > 0
            ? this.swordComboStep === 1
              ? 2
              : this.swordComboStep === 2
                ? 3
                : 1
            : 1;
        this.swordComboStep = nextStep;
        this.swordComboResetTimer = nextStep < 3 ? PLAYER_CONFIG.swordComboWindow : 0;
        this.swordComboBuffered = false;

        this.attackStartupDuration = PLAYER_CONFIG.swordSlashStartup;
        this.attackActiveDuration =
          nextStep === 3
            ? PLAYER_CONFIG.swordSlashActive + 0.03
            : PLAYER_CONFIG.swordSlashActive - 0.02;
        this.attackCooldownTimer =
          nextStep === 1
            ? PLAYER_CONFIG.swordCombo1Cooldown
            : nextStep === 2
              ? PLAYER_CONFIG.swordCombo2Cooldown
              : PLAYER_CONFIG.swordCombo3Cooldown;

        // 2段目・3段目は地上なら前方へ軽く踏み込んで手触りを強調する
        if (this.grounded) {
          if (nextStep === 2) {
            this.vx = this.attackFacing * Math.max(Math.abs(this.vx), PLAYER_CONFIG.swordCombo2StepSpeed);
          } else if (nextStep === 3) {
            this.vx = this.attackFacing * Math.max(Math.abs(this.vx), PLAYER_CONFIG.swordCombo3StepSpeed);
          }
        }

        const kbScaleX =
          nextStep === 1
            ? PLAYER_CONFIG.swordCombo1KnockbackX
            : nextStep === 2
              ? PLAYER_CONFIG.swordCombo2KnockbackX
              : PLAYER_CONFIG.swordCombo3KnockbackX;
        const kbScaleY =
          nextStep === 1
            ? PLAYER_CONFIG.swordCombo1KnockbackY
            : nextStep === 2
              ? PLAYER_CONFIG.swordCombo2KnockbackY
              : PLAYER_CONFIG.swordCombo3KnockbackY;

        this.attackInstanceCounter++;
        this.currentAttackHitbox = createHitbox({
          instanceId: `sword-slash-${this.attackInstanceCounter}`,
          skillId: `sword-slash-${nextStep}`,
          faction: 'player',
          rect: this.computeNormalAttackRect(true, nextStep),
          damage: PLAYER_CONFIG.swordSlashDamage,
          knockbackDirX: this.attackFacing,
          knockbackScaleX: kbScaleX,
          knockbackScaleY: kbScaleY,
          oncePerSwing: true,
        });
      } else {
        this.attackStartupDuration = PLAYER_CONFIG.wingSwingStartup;
        this.attackActiveDuration = PLAYER_CONFIG.wingSwingActive;
        this.attackCooldownTimer = PLAYER_CONFIG.wingSwingCooldown;

        this.attackInstanceCounter++;
        this.currentAttackHitbox = createHitbox({
          instanceId: `wing-swing-${this.attackInstanceCounter}`,
          skillId: 'wing-swing',
          faction: 'player',
          rect: this.computeNormalAttackRect(false),
          damage: PLAYER_CONFIG.wingSwingDamage,
          knockbackDirX: this.attackFacing,
          oncePerSwing: true,
        });
      }
      return true;
    }

    if (slot === 'special1') {
      if (this.specialAttackCooldownTimer > 0) return false;
      const cost = PLAYER_CONFIG.flameBreathMpCost;
      if (this.mp < cost) return false;

      this.mp -= cost;
      this.specialAttackCooldownTimer = PLAYER_CONFIG.flameBreathCooldown;
      const mouthX = this.facing === 1 ? this.x + this.width - 2 : this.x + 2;
      const mouthY = this.y + Math.round(this.height * 0.25);
      this.pendingFlameBreath = {
        originX: mouthX,
        originY: mouthY,
        direction: this.facing,
      };
      return true;
    }

    if (slot === 'special2') {
      if (this.specialAttackCooldownTimer > 0) return false;
      const cost = PLAYER_CONFIG.iceAttackMpCost;
      if (this.mp < cost) return false;

      this.mp -= cost;
      this.specialAttackCooldownTimer = PLAYER_CONFIG.iceAttackCooldown;
      const originX = this.facing === 1 ? this.x + this.width + 2 : this.x - 2;
      const originY = this.y + Math.round(this.height * 0.42);
      this.pendingIceAttack = {
        originX,
        originY,
        direction: this.facing,
      };
      return true;
    }

    if (slot === 'special3') {
      if (this.specialAttackCooldownTimer > 0) return false;
      const cost = PLAYER_CONFIG.thunderAttackMpCost;
      if (this.mp < cost) return false;

      this.mp -= cost;
      this.specialAttackCooldownTimer = PLAYER_CONFIG.thunderAttackCooldown;
      this.pendingThunderAttack = {
        originX: this.centerX,
        originY: this.centerY,
        direction: this.facing,
      };
      return true;
    }

    return false;
  }

  /**
   * 敵やギミックからダメージを受け、ノックバックと無敵時間を発生させる。
   * 剣を装備していた場合は手から外れ、ノックバックと逆方向（前方または後方）へ弾き飛ばすイベントを記録する。
   */
  public takeDamage(amount: number, knockbackDir: -1 | 1): boolean {
    if (amount <= 0 || this.isInvincible || this.hp <= 0) {
      return false;
    }

    const hadSword = this.swordEquipped;
    this.hp = Math.max(0, this.hp - amount);
    this.invincibleTimer = PLAYER_CONFIG.invincibleDuration;
    this.hurtStunTimer = PLAYER_CONFIG.hurtStunDuration;

    if (hadSword) {
      this.swordEquipped = false;
      const dropW = GIMMICK_CONFIG.droppedSword.width;
      const dropH = GIMMICK_CONFIG.droppedSword.height;
      // プレイヤーが吹き飛ぶ方向と逆側（前方被弾なら前方、後方被弾なら後方）へ剣がぴょーんと飛ぶ
      const launchDir: -1 | 1 = knockbackDir === 1 ? -1 : 1;
      this.pendingSwordDrop = {
        x: this.centerX - dropW * 0.5,
        y: this.y + Math.max(0, (this.height - dropH) * 0.35),
        launchDir,
      };
    }

    this.cancelAttack();
    this.resetSwordCharge();
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;

    this.vx = knockbackDir * PLAYER_CONFIG.knockbackSpeedX;
    this.vy = PLAYER_CONFIG.knockbackSpeedY;
    this.grounded = false;
    this.groundedOnOneWay = false;

    this.fsm.changeState('hurt', true);
    return true;
  }

  /**
   * みかんアイテム取得時の「一定時間無敵＋空中で何回でもジャンプ可能」状態を付与する。
   */
  public activateMikanPower(
    durationSec: number = GIMMICK_CONFIG.mikan.powerDuration,
  ): void {
    if (durationSec <= 0 || this.hp <= 0) return;
    this.mikanPowerTimer = Math.max(this.mikanPowerTimer, durationSec);
    this.hurtStunTimer = 0;
  }

  /**
   * 回復アイテム（ケーキ等）を取得した際にHPを回復する。
   * 実際に回復したHP量を返す。
   */
  public heal(amount: number): number {
    if (amount <= 0 || this.hp <= 0) {
      return 0;
    }
    const prevHp = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    return this.hp - prevHp;
  }

  /**
   * 動く足場に乗っている際、足場のフレーム移動量 (dx, dy) に追従して座標を移動させる。
   * 静的ソリッド壁にぶつかる場合は押し潰されないよう手前で停止する。
   */
  public applyPlatformCarry(dx: number, dy: number, staticSolids: readonly Rect[]): void {
    if (dx === 0 && dy === 0) return;
    if (this.oneWayDropTimer > 0) return;

    const carried = moveAndSlideAABB(this.bounds, dx, dy, 1, staticSolids);
    this.x = carried.x;
    this.y = carried.y;
    this.clampToWorldBounds();
    this.prevBottom = this.y + this.height;
    this.syncContainerPosition();
  }

  /** ステージ定義の左端・右端より外（進入禁止エリア）へ出ないように水平座標と速度を制限する */
  private clampToWorldBounds(): void {
    if (!this.worldBounds) return;

    const { minX, maxX } = this.worldBounds;

    if (this.x < minX) {
      this.x = minX;
      if (this.vx < 0) this.vx = 0;
    } else if (this.x + this.width > maxX) {
      this.x = Math.max(minX, maxX - this.width);
      if (this.vx > 0) this.vx = 0;
    }
  }

  /** 左右入力に基づく水平方向の加減速を適用する */
  public applyHorizontalMovement(dt: number): void {
    if (this.moveAxis !== 0) {
      this.facing = this.moveAxis > 0 ? 1 : -1;
      const accel = this.grounded ? PLAYER_CONFIG.groundAccel : PLAYER_CONFIG.airAccel;
      const targetVx = this.moveAxis * PLAYER_CONFIG.moveSpeed;
      this.vx = approach(this.vx, targetVx, accel * dt);
    } else {
      const decel = this.grounded ? PLAYER_CONFIG.groundDecel : PLAYER_CONFIG.airDecel;
      this.vx = approach(this.vx, 0, decel * dt);
    }
  }

  /** ジャンプバッファと接地（またはコヨーテタイム、みかんパワー中の空中無限ジャンプ）が有効ならジャンプを発動する */
  public tryConsumeJump(dt: number): boolean {
    const canGroundOrCoyote = this.grounded || this.coyoteTimer > 0;
    const canMikanAirJump = this.hasMikanPower;
    if (this.jumpBufferTimer <= 0 || (!canGroundOrCoyote && !canMikanAirJump)) {
      return false;
    }

    if (!canGroundOrCoyote && canMikanAirJump) {
      this.airJumpCount++;
    } else {
      this.airJumpCount = 0;
    }

    this.fsm.changeState('jump', true);
    this.applyHorizontalMovement(dt);
    this.checkVariableJumpCut();
    return true;
  }

  /** JumpState 突入時のジャンプ初速付与と各種タイマー消費 */
  public executeJumpTakeoff(): void {
    this.vy = PLAYER_CONFIG.jumpVelocity;
    this.grounded = false;
    this.groundedOnOneWay = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpCutApplied = false;
  }

  /** 上昇中にジャンプボタンが離されたら上向き速度を減衰させる（可変ジャンプ高度） */
  public checkVariableJumpCut(): void {
    if (!this.isJumpHeld && !this.jumpCutApplied && this.vy < 0) {
      this.vy *= PLAYER_CONFIG.jumpCutMultiplier;
      this.jumpCutApplied = true;
    }
  }

  /** 攻撃タイマーを進め、持続時間終了時に攻撃状態をクリアする */
  private updateActiveAttack(dt: number): void {
    if (!this.activeAttackSlot) return;

    this.attackElapsed += dt;
    const totalAttackTime = this.attackStartupDuration + this.attackActiveDuration;

    if (this.attackElapsed >= totalAttackTime) {
      this.cancelAttack();
      return;
    }

    if (this.currentAttackHitbox) {
      this.currentAttackHitbox.rect = this.computeNormalAttackRect(
        this.activeAttackIsSword,
        this.swordComboStep,
      );
    }
  }

  private cancelAttack(): void {
    this.activeAttackSlot = null;
    this.activeAttackIsSword = false;
    this.attackElapsed = 0;
    this.currentAttackHitbox = null;
  }

  private resetSwordCharge(): void {
    this.swordCharging = false;
    this.swordChargeTimer = 0;
  }

  /** 攻撃ボタン長押し中の剣チャージ進行と、ボタンを離した際の前方衝撃波発射を管理する */
  private updateSwordCharge(dt: number, input: InputManager): void {
    if (!this.swordCharging) return;

    if (!this.swordEquipped || this.isHurtStunned || this.hp <= 0) {
      this.resetSwordCharge();
      return;
    }

    if (input.isDown('attack')) {
      this.swordChargeTimer += dt;
      return;
    }

    // 攻撃ボタンが離された瞬間：溜め完了時のみ前方衝撃波を放つ（短押し時は押下時に即斬撃済み）
    const wasReady = this.swordChargeTimer >= PLAYER_CONFIG.swordChargeDuration;
    this.resetSwordCharge();

    if (wasReady) {
      // 溜め解放時はフィニッシュ風に斬撃モーションも同時再生して衝撃波を飛ばす
      this.attackCooldownTimer = 0;
      this.cancelAttack();
      this.swordComboResetTimer = 0;
      this.tryStartAttack('normal');

      const waveW = PLAYER_CONFIG.swordShockwaveWidth;
      const waveH = PLAYER_CONFIG.swordShockwaveHeight;
      const dir = this.facing;
      const spawnX =
        dir === 1 ? this.x + this.width - 4 : this.x + 4 - waveW;
      const spawnY = this.y + Math.round((this.height - waveH) * 0.5);

      this.pendingShockwave = {
        x: spawnX,
        y: spawnY,
        direction: dir,
      };
    }
  }

  /** プレイヤーの現在位置と攻撃向きから羽スイング（または剣3連撃スラッシュ）の Hitbox 矩形を算出する */
  private computeNormalAttackRect(isSword: boolean, comboStep: 1 | 2 | 3 = 1): Rect {
    if (isSword && comboStep === 3) {
      // 3段目フィニッシュ：円形ではなく前方へ長く突き出す横長楕円攻撃範囲
      const hitW = PLAYER_CONFIG.swordCombo3Width;
      const hitH = PLAYER_CONFIG.swordCombo3Height;
      const offsetX = PLAYER_CONFIG.swordCombo3OffsetX;
      const offsetY = PLAYER_CONFIG.swordCombo3OffsetY;
      const hitX =
        this.attackFacing === 1
          ? this.x + this.width - offsetX
          : this.x + offsetX - hitW;
      return {
        x: hitX,
        y: this.y + offsetY,
        width: hitW,
        height: hitH,
      };
    }

    const hitW = isSword ? PLAYER_CONFIG.swordSlashWidth : PLAYER_CONFIG.wingSwingWidth;
    const hitH = isSword ? PLAYER_CONFIG.swordSlashHeight : PLAYER_CONFIG.wingSwingHeight;
    const offsetX = isSword
      ? PLAYER_CONFIG.swordSlashOffsetX
      : PLAYER_CONFIG.wingSwingOffsetX;
    const offsetY = isSword
      ? PLAYER_CONFIG.swordSlashOffsetY
      : PLAYER_CONFIG.wingSwingOffsetY;

    const hitX =
      this.attackFacing === 1
        ? this.x + this.width - offsetX
        : this.x + offsetX - hitW;

    return {
      x: hitX,
      y: this.y + offsetY,
      width: hitW,
      height: hitH,
    };
  }

  /** 描画用の攻撃アニメーション進行度 (0.0 ~ 1.0) を算出する */
  private getAttackVisualProgress(): number | null {
    if (!this.activeAttackSlot) return null;
    const total = Math.max(0.001, this.attackStartupDuration + this.attackActiveDuration);
    return Math.min(1, Math.max(0, this.attackElapsed / total));
  }

  /** すり抜け床の上で「下＋ジャンプ」が押された際の下り開始処理 */
  private performOneWayDrop(): void {
    this.oneWayDropTimer = PLAYER_CONFIG.oneWayDropDuration;
    this.grounded = false;
    this.groundedOnOneWay = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.vy = Math.max(this.vy, PLAYER_CONFIG.oneWayDropVelocity);
    this.fsm.changeState('fall');
  }

  /** 物理移動・衝突解決後の接地状態と FSM 状態を整合させる */
  private reconcileStateAfterPhysics(): void {
    const current = this.state;

    // 被弾ノックバック硬直中は HurtState 側で復帰タイミングを管理する
    if (current === 'hurt' && this.isHurtStunned) {
      return;
    }

    if (this.grounded) {
      this.coyoteTimer = PLAYER_CONFIG.coyoteTime;
      if (current === 'fall' || current === 'jump' || current === 'hurt') {
        const shouldRun = this.moveAxis !== 0 || Math.abs(this.vx) > 8;
        this.fsm.changeState(shouldRun ? 'run' : 'idle');
      }
    } else {
      if (current === 'idle' || current === 'run' || current === 'hurt') {
        this.fsm.changeState('fall');
      } else if (current === 'jump' && this.vy >= 0) {
        this.fsm.changeState('fall');
      }
    }
  }

  /** AABB足元中央に描画コンテナ原点を合わせる */
  private syncContainerPosition(): void {
    this.container.position.set(this.x + this.width * 0.5, this.y + this.height);
  }
}

/** 現在値を目標値へ最大 maxDelta だけ近づけるヘルパー関数 */
function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) {
    return Math.min(current + maxDelta, target);
  }
  if (current > target) {
    return Math.max(current - maxDelta, target);
  }
  return target;
}
