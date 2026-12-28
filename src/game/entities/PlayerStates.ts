import type { IState } from '../../engine/fsm/StateMachine';
import type { Player } from './Player';

/** プレイヤーの基本アクション状態ID */
export type PlayerStateId = 'idle' | 'run' | 'jump' | 'fall';

/** 地上走行へ遷移・維持する水平速度しきい値 (px/s) */
const RUN_SPEED_THRESHOLD = 8;

/**
 * 待機状態（Idle）: 接地しており、移動入力がなく停止している状態
 */
export class PlayerIdleState implements IState<Player, PlayerStateId> {
  public readonly id = 'idle' as const;

  public onUpdate(player: Player, dt: number): void {
    if (player.tryConsumeJump(dt)) {
      return;
    }

    player.applyHorizontalMovement(dt);

    if (!player.grounded) {
      player.fsm.changeState('fall');
      return;
    }

    if (player.moveAxis !== 0 || Math.abs(player.vx) > RUN_SPEED_THRESHOLD) {
      player.fsm.changeState('run');
    }
  }
}

/**
 * 走行状態（Run）: 接地して左右に移動・加減速している状態
 */
export class PlayerRunState implements IState<Player, PlayerStateId> {
  public readonly id = 'run' as const;

  public onUpdate(player: Player, dt: number): void {
    if (player.tryConsumeJump(dt)) {
      return;
    }

    player.applyHorizontalMovement(dt);

    if (!player.grounded) {
      player.fsm.changeState('fall');
      return;
    }

    if (player.moveAxis === 0 && Math.abs(player.vx) <= RUN_SPEED_THRESHOLD) {
      player.fsm.changeState('idle');
    }
  }
}

/**
 * ジャンプ上昇状態（Jump）: 上向き速度（vy < 0）で上昇中の状態。
 * ボタン早期離しによる可変ジャンプ高度制御を担当する。
 */
export class PlayerJumpState implements IState<Player, PlayerStateId> {
  public readonly id = 'jump' as const;

  public onEnter(player: Player): void {
    player.executeJumpTakeoff();
  }

  public onUpdate(player: Player, dt: number): void {
    player.applyHorizontalMovement(dt);
    player.checkVariableJumpCut();

    if (player.vy >= 0) {
      player.fsm.changeState('fall');
    }
  }
}

/**
 * 落下状態（Fall）: 空中で下降中、または足場から踏み外した直後の状態。
 * コヨーテタイム期間内であれば空中からのジャンプ入力を受け付ける。
 */
export class PlayerFallState implements IState<Player, PlayerStateId> {
  public readonly id = 'fall' as const;

  public onUpdate(player: Player, dt: number): void {
    if (player.tryConsumeJump(dt)) {
      return;
    }

    player.applyHorizontalMovement(dt);
  }
}
