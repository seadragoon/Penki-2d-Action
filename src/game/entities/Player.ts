import { Container } from 'pixi.js';
import { StateMachine } from '../../engine/fsm/StateMachine';
import type { InputManager } from '../../engine/input/InputManager';
import { moveAndSlideAABB, type Rect } from '../../engine/physics/AABB';
import { getPlayerTextures } from '../assets/playerAssets';
import { PLAYER_CONFIG } from '../config/constants';
import {
  PlayerFallState,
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
 * プレイヤーエンティティ。
 * 物理・当たり判定（AABB）、ステートマシン（Idle / Run / Jump / Fall）、
 * および見た目（ICharacterVisual）を分離して保持する。
 */
export class Player {
  public readonly container = new Container();
  public readonly fsm: StateMachine<Player, PlayerStateId>;

  /** ワールド空間でのAABB左上座標とサイズ */
  public x = 0;
  public y = 0;
  public readonly width = PLAYER_CONFIG.hitboxWidth;
  public readonly height = PLAYER_CONFIG.hitboxHeight;

  /** 速度 (px/s) */
  public vx = 0;
  public vy = 0;

  /** 状態フラグ */
  public grounded = false;
  public groundedOnOneWay = false;
  public facing: 1 | -1 = 1;

  /** 現フレームの入力キャッシュ（各 State から参照） */
  public moveAxis = 0;
  public isJumpHeld = false;

  /** アクション補助タイマー群 */
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private oneWayDropTimer = 0;
  private jumpCutApplied = false;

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
      .register(new PlayerFallState());
    this.fsm.changeState('idle');
  }

  /** 現在のステートマシン状態IDを返す */
  public get state(): PlayerStateId {
    return this.fsm.currentStateId ?? 'idle';
  }

  /** 後からキャラクタービジュアルを差し替えるためのメソッド */
  public setVisual(nextVisual: ICharacterVisual): void {
    this.container.removeChild(this.visual.view);
    this.visual.view.destroy({ children: true });
    this.visual = nextVisual;
    this.container.addChild(this.visual.view);
    this.syncContainerPosition();
  }

  /** 指定座標（AABB左上）へ配置し、速度・タイマー・状態をリセットする */
  public spawnAt(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.groundedOnOneWay = false;
    this.facing = 1;
    this.moveAxis = 0;
    this.isJumpHeld = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.oneWayDropTimer = 0;
    this.jumpCutApplied = false;
    this.fsm.changeState('fall', true);
    this.syncContainerPosition();
  }

  /** 現在の当たり判定矩形を返す */
  public get bounds(): Rect {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
    };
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
   * 固定タイムステップごとの入力・ステートマシン・物理更新。
   */
  public fixedUpdate(
    dt: number,
    input: InputManager,
    solids: readonly Rect[],
    oneWayPlatforms: readonly Rect[] = [],
  ): void {
    this.moveAxis = input.getAxis('left', 'right');
    this.isJumpHeld = input.isDown('jump');

    // 1. 接地中はコヨーテタイムを満タンに維持
    if (this.grounded) {
      this.coyoteTimer = PLAYER_CONFIG.coyoteTime;
    }

    // 2. ジャンプ押下瞬間の処理（すり抜け床の下り判定 or ジャンプバッファ登録）
    if (input.isJustPressed('jump')) {
      if (this.grounded && this.groundedOnOneWay && input.isDown('down')) {
        this.performOneWayDrop();
      } else {
        this.jumpBufferTimer = PLAYER_CONFIG.jumpBufferTime;
      }
    }

    // 3. 現在のステート（Idle / Run / Jump / Fall）に応じた更新
    this.fsm.update(dt);

    // 4. 補助タイマーのカウントダウン
    if (!this.grounded) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }
    if (this.oneWayDropTimer > 0) {
      this.oneWayDropTimer = Math.max(0, this.oneWayDropTimer - dt);
    }

    // 5. 重力加算とAABB軸分離移動（ソリッド＋すり抜け床）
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

    // 6. 物理衝突結果に基づく状態同期（着地・天井衝突・崖からの踏み外し）
    this.reconcileStateAfterPhysics();

    // 7. ビジュアル更新と描画座標同期
    this.visual.update(
      {
        facing: this.facing,
        vx: this.vx,
        vy: this.vy,
        grounded: this.grounded,
        state: this.state,
      },
      dt,
    );
    this.syncContainerPosition();
  }

  /** 左右入力に基づく水平方向の加減速を適用する（各 State から1フレーム1回呼ばれる） */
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

  /**
   * ジャンプバッファと接地（またはコヨーテタイム）が有効なら Jump 状態へ遷移してジャンプを発動する。
   */
  public tryConsumeJump(dt: number): boolean {
    const canJump = this.grounded || this.coyoteTimer > 0;
    if (this.jumpBufferTimer <= 0 || !canJump) {
      return false;
    }

    this.fsm.changeState('jump', true);
    this.applyHorizontalMovement(dt);
    // 先行入力（ジャンプバッファ）時にすでにボタンが離されていた場合も小ジャンプにする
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

    if (this.grounded) {
      this.coyoteTimer = PLAYER_CONFIG.coyoteTime;
      if (current === 'fall' || current === 'jump') {
        const shouldRun = this.moveAxis !== 0 || Math.abs(this.vx) > 8;
        this.fsm.changeState(shouldRun ? 'run' : 'idle');
      }
    } else {
      if (current === 'idle' || current === 'run') {
        // 足場から踏み外して空中へ出た瞬間（coyoteTimer は残るため猶予ジャンプ可能）
        this.fsm.changeState('fall');
      } else if (current === 'jump' && this.vy >= 0) {
        // 天井に頭をぶつけた、または頂点に達した瞬間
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
