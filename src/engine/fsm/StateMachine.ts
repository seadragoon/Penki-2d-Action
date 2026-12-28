/**
 * 汎用ステートマシン（Finite State Machine）の各状態インターフェース。
 * プレイヤーや敵AIなどの状態遷移ロジックをゲーム非依存で管理する。
 */
export interface IState<TContext, TStateId extends string = string> {
  /** 状態の一意識別子 */
  readonly id: TStateId;
  /** この状態へ遷移した瞬間に呼ばれる処理 */
  onEnter?(ctx: TContext, prevStateId: TStateId | null): void;
  /** 固定タイムステップごとに呼ばれる更新処理 */
  onUpdate?(ctx: TContext, dt: number): void;
  /** 別の状態へ遷移する直前に呼ばれる処理 */
  onExit?(ctx: TContext, nextStateId: TStateId): void;
}

/**
 * コンテキストオブジェクト（Player / Enemy 等）に紐づく軽量ステートマシン。
 */
export class StateMachine<TContext, TStateId extends string = string> {
  private readonly context: TContext;
  private readonly states = new Map<TStateId, IState<TContext, TStateId>>();
  private currentState: IState<TContext, TStateId> | null = null;

  constructor(context: TContext) {
    this.context = context;
  }

  /** 現在アクティブな状態ID（未設定時は null） */
  public get currentStateId(): TStateId | null {
    return this.currentState?.id ?? null;
  }

  /** 状態を登録する（メソッドチェーン可能） */
  public register(state: IState<TContext, TStateId>): this {
    this.states.set(state.id, state);
    return this;
  }

  /** 指定IDの状態が登録されているか */
  public hasState(id: TStateId): boolean {
    return this.states.has(id);
  }

  /**
   * 指定した状態へ遷移する。
   * force = false（既定）の場合、すでに同じ状態であれば何もしない。
   */
  public changeState(nextId: TStateId, force = false): void {
    if (!force && this.currentState?.id === nextId) {
      return;
    }

    const nextState = this.states.get(nextId);
    if (!nextState) {
      throw new Error(`StateMachine: unregistered state "${nextId}"`);
    }

    const prevId = this.currentState?.id ?? null;
    this.currentState?.onExit?.(this.context, nextId);
    this.currentState = nextState;
    this.currentState.onEnter?.(this.context, prevId);
  }

  /** 現在の状態の onUpdate を実行する */
  public update(dt: number): void {
    this.currentState?.onUpdate?.(this.context, dt);
  }
}
