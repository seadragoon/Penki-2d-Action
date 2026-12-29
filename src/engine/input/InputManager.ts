/**
 * キーボード入力および仮想コントローラー（スマホ用タッチUI）の入力を
 * アクション名単位で統合・抽象化して管理するクラス。
 * 固定タイムステップ更新の末尾で endFrame() を呼ぶことで、
 * フレーム間の入力取りこぼしや二重発火を防ぐ。
 */
export class InputManager {
  private bindings = new Map<string, string[]>();

  // キーボード入力状態（KeyboardEvent.code 単位）
  private downCodes = new Set<string>();
  private justPressedCodes = new Set<string>();
  private justReleasedCodes = new Set<string>();

  // 仮想パッド入力状態（アクション名単位）
  private virtualDownActions = new Set<string>();
  private virtualJustPressedActions = new Set<string>();
  private virtualJustReleasedActions = new Set<string>();

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    // 矢印キーやスペースでのブラウザスクロールを抑止
    if (this.isBoundCode(e.code)) {
      e.preventDefault();
    }
    if (!this.downCodes.has(e.code)) {
      this.justPressedCodes.add(e.code);
    }
    this.downCodes.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    if (this.downCodes.has(e.code)) {
      this.downCodes.delete(e.code);
      this.justReleasedCodes.add(e.code);
    }
  };

  private readonly handleBlur = (): void => {
    this.clearAll();
  };

  constructor(initialBindings?: Record<string, string[]>) {
    if (initialBindings) {
      for (const [action, codes] of Object.entries(initialBindings)) {
        this.bind(action, codes);
      }
    }
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  /** アクション名に KeyboardEvent.code の配列を割り当てる */
  public bind(action: string, codes: string[]): void {
    this.bindings.set(action, codes);
  }

  /**
   * 仮想コントローラー（タッチパッド等）からアクションの押下状態を更新する。
   * 状態が変化した瞬間に justPressed / justReleased を記録する。
   */
  public setVirtualAction(action: string, pressed: boolean): void {
    const wasPressed = this.virtualDownActions.has(action);
    if (pressed === wasPressed) return;

    if (pressed) {
      this.virtualDownActions.add(action);
      this.virtualJustPressedActions.add(action);
    } else {
      this.virtualDownActions.delete(action);
      this.virtualJustReleasedActions.add(action);
    }
  }

  /** 仮想入力をすべて解放する（画面回転時や非アクティブ時用） */
  public releaseAllVirtualActions(): void {
    for (const action of this.virtualDownActions) {
      this.virtualJustReleasedActions.add(action);
    }
    this.virtualDownActions.clear();
  }

  /** キーボード・仮想入力を含む全入力状態をクリアする */
  public clearAll(): void {
    this.downCodes.clear();
    this.justPressedCodes.clear();
    this.justReleasedCodes.clear();
    this.virtualDownActions.clear();
    this.virtualJustPressedActions.clear();
    this.virtualJustReleasedActions.clear();
  }

  /** 指定アクションが押下中か */
  public isDown(action: string): boolean {
    if (this.virtualDownActions.has(action)) return true;
    const codes = this.bindings.get(action);
    if (!codes) return false;
    return codes.some((code) => this.downCodes.has(code));
  }

  /** 指定アクションがこの固定フレームで押された瞬間か */
  public isJustPressed(action: string): boolean {
    if (this.virtualJustPressedActions.has(action)) return true;
    const codes = this.bindings.get(action);
    if (!codes) return false;
    return codes.some((code) => this.justPressedCodes.has(code));
  }

  /**
   * 指定アクションの今フレーム押下瞬間フラグ（justPressed）を消費済みにしてクリアする。
   * 宝箱をジャンプボタンで開けた瞬間に通常のジャンプが同時暴発しないようにするために使用する。
   */
  public consumeJustPressed(action: string): void {
    this.virtualJustPressedActions.delete(action);
    const codes = this.bindings.get(action);
    if (!codes) return;
    for (const code of codes) {
      this.justPressedCodes.delete(code);
    }
  }

  /** 指定アクションがこの固定フレームで離された瞬間か */
  public isJustReleased(action: string): boolean {
    if (this.virtualJustReleasedActions.has(action)) return true;
    const codes = this.bindings.get(action);
    if (!codes) return false;
    return codes.some((code) => this.justReleasedCodes.has(code));
  }

  /** 左右などの2方向アクションから -1, 0, +1 の入力軸を返す */
  public getAxis(negativeAction: string, positiveAction: string): number {
    const neg = this.isDown(negativeAction) ? 1 : 0;
    const pos = this.isDown(positiveAction) ? 1 : 0;
    return pos - neg;
  }

  /** 1回の固定タイムステップ更新完了時に呼び出し、瞬間フラグをリセットする */
  public endFrame(): void {
    this.justPressedCodes.clear();
    this.justReleasedCodes.clear();
    this.virtualJustPressedActions.clear();
    this.virtualJustReleasedActions.clear();
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  private isBoundCode(code: string): boolean {
    for (const codes of this.bindings.values()) {
      if (codes.includes(code)) return true;
    }
    return false;
  }
}
