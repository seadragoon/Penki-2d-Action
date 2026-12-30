import type { InputManager } from './InputManager';

export type ActionButtonType = 'attack' | 'jump' | 'special1' | 'special2' | 'special3';

export interface SpecialButtonsVisualState {
  special1Unlocked: boolean;
  special1Ready: boolean;
  special2Unlocked: boolean;
  special2Ready: boolean;
  special3Unlocked?: boolean;
  special3Ready?: boolean;
}

type SpecialButtonType = 'special1' | 'special2' | 'special3';

const SPECIAL_BUTTON_UNLOCKED_LABELS: Record<
  SpecialButtonType,
  { key: string; sub: string }
> = {
  special1: { key: '🔥', sub: '炎' },
  special2: { key: '❄', sub: '氷' },
  special3: { key: '⚡', sub: '雷' },
};

const LOCKED_BUTTON_LABEL = { key: '🔒', sub: '???' } as const;

/**
 * スマートフォン・タブレット向けの仮想タッチコントローラー＆横持ち専用制御クラス。
 * - 左側: 丸型ジョイスティック（left / right / down アクション出力）
 * - 右側: メインAB（大きめ）＋ 3属性ボタン（小さめ3連、マルチタッチ・指スライド対応）
 *   - A (右下): 通常こうげき (`attack`)
 *   - B (左下): ジャンプ (`jump`)
 *   - 炎 (`special1` — 火炎放射)
 *   - 氷 (`special2` — フロストランス)
 *   - 雷 (`special3` — サンダーチェイン)
 * - 縦持ち（ポートレート）検出時は案内オーバーレイを表示し、横持ち専用とする
 */
export class TouchControls {
  private readonly input: InputManager;

  private readonly controlsRoot: HTMLDivElement;
  private readonly joystickZone: HTMLDivElement;
  private readonly joystickBase: HTMLDivElement;
  private readonly joystickKnob: HTMLDivElement;
  private readonly actionZone: HTMLDivElement;

  private readonly buttons: Record<ActionButtonType, HTMLDivElement>;
  private readonly orientationOverlay: HTMLDivElement;

  /** タッチ主体の端末（スマホ・タブレット）または一度でもタッチ操作されたか */
  private isTouchEnabled: boolean;
  /** 現在縦持ちブロック状態（横持ち専用案内表示中）か */
  private portraitBlocked = false;
  /** 現在のシーンでゲームプレイ用仮想パッドを表示するか（タイトル・リザルト画面では非表示） */
  private gameplayControlsEnabled = true;

  /** ジョイスティック操作中の pointerId */
  private joystickPointerId: number | null = null;
  /** ジョイスティックノブの最大可動半径 (px) */
  private static readonly MAX_STICK_RADIUS = 40;
  /** 左右入力がONになる水平デッドゾーン比率 (0.0 ~ 1.0) */
  private static readonly HORIZONTAL_DEADZONE = 0.22;
  /** 下入力（すり抜け床の降下等）がONになる垂直デッドゾーン比率 (0.0 ~ 1.0) */
  private static readonly VERTICAL_DOWN_DEADZONE = 0.5;

  /** 右側ボタンエリアで追跡中の pointerId と押下中アクションのマップ */
  private readonly activeButtonPointers = new Map<number, ActionButtonType | null>();

  constructor(input: InputManager, parentElement: HTMLElement = document.body) {
    this.input = input;
    this.isTouchEnabled = TouchControls.detectCoarsePointer();

    // 1. コントローラーDOM構築
    this.controlsRoot = document.createElement('div');
    this.controlsRoot.className = 'touch-controls';

    // 左側：丸型ジョイスティック
    this.joystickZone = document.createElement('div');
    this.joystickZone.className = 'joystick-zone';
    this.joystickBase = document.createElement('div');
    this.joystickBase.className = 'joystick-base';
    this.joystickKnob = document.createElement('div');
    this.joystickKnob.className = 'joystick-knob';
    this.joystickBase.appendChild(this.joystickKnob);
    this.joystickZone.appendChild(this.joystickBase);

    // 右側：メインAB（大きめ）＋ 炎・氷・雷（小さめ3連）
    this.actionZone = document.createElement('div');
    this.actionZone.className = 'action-buttons-zone';

    const btnA = TouchControls.createActionButton('action-btn--a', 'A', 'ATK');
    const btnB = TouchControls.createActionButton('action-btn--b', 'B', 'JUMP');
    // 初期状態では何の能力か分からないロック表示にする（習得後にアイコンと名前を解放）
    const btnFire = TouchControls.createActionButton(
      'action-btn--sp action-btn--fire',
      LOCKED_BUTTON_LABEL.key,
      LOCKED_BUTTON_LABEL.sub,
    );
    const btnIce = TouchControls.createActionButton(
      'action-btn--sp action-btn--ice',
      LOCKED_BUTTON_LABEL.key,
      LOCKED_BUTTON_LABEL.sub,
    );
    const btnThunder = TouchControls.createActionButton(
      'action-btn--sp action-btn--thunder',
      LOCKED_BUTTON_LABEL.key,
      LOCKED_BUTTON_LABEL.sub,
    );

    // 初期状態では特殊攻撃ボタンは未習得ロック表示
    btnFire.classList.add('is-locked');
    btnIce.classList.add('is-locked');
    btnThunder.classList.add('is-locked');

    this.buttons = {
      attack: btnA,
      jump: btnB,
      special1: btnFire,
      special2: btnIce,
      special3: btnThunder,
    };

    this.actionZone.append(btnFire, btnIce, btnThunder, btnA, btnB);
    this.controlsRoot.append(this.joystickZone, this.actionZone);

    // 2. 縦持ち時の横画面案内オーバーレイ構築
    this.orientationOverlay = document.createElement('div');
    this.orientationOverlay.className = 'orientation-overlay';
    this.orientationOverlay.innerHTML = `
      <div class="orientation-icon"></div>
      <div class="orientation-title">スマートフォンを横向きにしてください</div>
      <div class="orientation-sub">このゲームは横画面（ランドスケープ）専用です</div>
    `;

    parentElement.append(this.controlsRoot, this.orientationOverlay);

    this.bindEvents();
    this.refreshLayoutState();
  }

  /** タッチ端末として動作中か */
  public get isTouchDevice(): boolean {
    return this.isTouchEnabled;
  }

  /** 縦持ち状態のためゲーム進行を一時停止すべきか */
  public get isPortraitBlocked(): boolean {
    return this.portraitBlocked;
  }

  /** 3属性ボタン（炎 / 氷 / 雷）の習得状態・MP残量に応じた見た目を更新する */
  public setSpecialButtonsState(state: SpecialButtonsVisualState): void {
    this.updateSpecialButtonAppearance('special1', state.special1Unlocked, state.special1Ready);
    this.updateSpecialButtonAppearance('special2', state.special2Unlocked, state.special2Ready);
    this.updateSpecialButtonAppearance(
      'special3',
      Boolean(state.special3Unlocked),
      Boolean(state.special3Ready),
    );
  }

  /** 未習得時は「🔒 / ???」のロック表示にし、習得済み時のみ属性アイコンとラベルを表示する */
  private updateSpecialButtonAppearance(
    action: SpecialButtonType,
    unlocked: boolean,
    ready: boolean,
  ): void {
    const btn = this.buttons[action];
    btn.classList.toggle('is-locked', !unlocked);
    btn.classList.toggle('is-depleted', unlocked && !ready);

    const targetLabel = unlocked
      ? SPECIAL_BUTTON_UNLOCKED_LABELS[action]
      : LOCKED_BUTTON_LABEL;
    const keyEl = btn.querySelector('.action-btn__key');
    const subEl = btn.querySelector('.action-btn__sub');
    if (keyEl && keyEl.textContent !== targetLabel.key) {
      keyEl.textContent = targetLabel.key;
    }
    if (subEl && subEl.textContent !== targetLabel.sub) {
      subEl.textContent = targetLabel.sub;
    }
  }

  /** シーンに応じてゲームプレイ用仮想パッド（スティック＆ボタン）の表示可否を切り替える */
  public setGameplayControlsVisible(visible: boolean): void {
    if (this.gameplayControlsEnabled === visible) return;
    this.gameplayControlsEnabled = visible;
    if (!visible) {
      this.resetAllTouches();
    }
    this.refreshLayoutState();
  }

  public destroy(): void {
    window.removeEventListener('pointerdown', this.handleFirstTouchDetect);
    window.removeEventListener('pointermove', this.handleGlobalPointerMove);
    window.removeEventListener('pointerup', this.handleGlobalPointerUp);
    window.removeEventListener('pointercancel', this.handleGlobalPointerUp);
    window.removeEventListener('resize', this.handleViewportChange);
    window.removeEventListener('orientationchange', this.handleViewportChange);
    window.visualViewport?.removeEventListener('resize', this.handleViewportChange);
    document.removeEventListener('gesturestart', this.preventDefaultEvent);

    this.controlsRoot.remove();
    this.orientationOverlay.remove();
  }

  private readonly preventDefaultEvent = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    // iOS Safari での2本指同時操作時のピンチズーム誤爆を防止
    document.addEventListener('gesturestart', this.preventDefaultEvent, { passive: false });

    // PCブラウザのスマホエミュレーション切り替えやタッチ対応2in1端末の検出用
    window.addEventListener('pointerdown', this.handleFirstTouchDetect, { passive: true });

    // コンテキストメニュー（長押しメニュー）の抑止
    this.controlsRoot.addEventListener('contextmenu', (e) => e.preventDefault());
    this.orientationOverlay.addEventListener('contextmenu', (e) => e.preventDefault());

    // ジョイスティック開始
    this.joystickZone.addEventListener('pointerdown', this.handleJoystickDown);

    // 右側ボタン開始
    this.actionZone.addEventListener('pointerdown', this.handleActionZoneDown);

    // グローバル移動・離脱追跡（複数指の同時操作・指スライド対応）
    window.addEventListener('pointermove', this.handleGlobalPointerMove, { passive: false });
    window.addEventListener('pointerup', this.handleGlobalPointerUp);
    window.addEventListener('pointercancel', this.handleGlobalPointerUp);

    // 画面回転・リサイズ監視
    window.addEventListener('resize', this.handleViewportChange);
    window.addEventListener('orientationchange', this.handleViewportChange);
    window.visualViewport?.addEventListener('resize', this.handleViewportChange);
  }

  private readonly handleFirstTouchDetect = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && !this.isTouchEnabled) {
      this.isTouchEnabled = true;
      this.refreshLayoutState();
    }
  };

  private readonly handleViewportChange = (): void => {
    this.refreshLayoutState();
  };

  /** タッチ端末判定と縦横の向きに応じてパッド表示／案内オーバーレイを切り替える */
  private refreshLayoutState(): void {
    if (!this.isTouchEnabled && TouchControls.detectCoarsePointer()) {
      this.isTouchEnabled = true;
    }

    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const isPortrait = vh > vw;

    this.portraitBlocked = this.isTouchEnabled && isPortrait;

    if (this.portraitBlocked) {
      this.resetAllTouches();
      this.controlsRoot.classList.remove('is-visible');
      this.orientationOverlay.classList.add('is-visible');
    } else {
      this.orientationOverlay.classList.remove('is-visible');
      if (this.isTouchEnabled && this.gameplayControlsEnabled) {
        this.controlsRoot.classList.add('is-visible');
      } else {
        this.controlsRoot.classList.remove('is-visible');
      }
    }
  }

  // ===== ジョイスティック制御 =====

  private readonly handleJoystickDown = (e: PointerEvent): void => {
    if (this.portraitBlocked) return;
    if (this.joystickPointerId !== null) return;

    e.preventDefault();
    this.joystickPointerId = e.pointerId;
    this.joystickZone.classList.add('is-active');
    this.updateJoystickFromPoint(e.clientX, e.clientY);
  };

  private updateJoystickFromPoint(clientX: number, clientY: number): void {
    const rect = this.joystickBase.getBoundingClientRect();
    const centerX = rect.left + rect.width * 0.5;
    const centerY = rect.top + rect.height * 0.5;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const distance = Math.hypot(dx, dy);

    const scale = rect.width > 0 ? rect.width / 124 : 1;
    const maxRadius = TouchControls.MAX_STICK_RADIUS * scale;

    let clampedX = dx;
    let clampedY = dy;
    if (distance > maxRadius && distance > 0) {
      const ratio = maxRadius / distance;
      clampedX = dx * ratio;
      clampedY = dy * ratio;
    }

    const cssX = scale > 0 ? clampedX / scale : clampedX;
    const cssY = scale > 0 ? clampedY / scale : clampedY;
    this.joystickKnob.style.transform = `translate3d(${cssX.toFixed(1)}px, ${cssY.toFixed(1)}px, 0)`;

    const normalizedX = maxRadius > 0 ? clampedX / maxRadius : 0;
    const normalizedY = maxRadius > 0 ? clampedY / maxRadius : 0;
    const moveLeft = normalizedX <= -TouchControls.HORIZONTAL_DEADZONE;
    const moveRight = normalizedX >= TouchControls.HORIZONTAL_DEADZONE;
    const moveDown = normalizedY >= TouchControls.VERTICAL_DOWN_DEADZONE;

    this.input.setVirtualAction('left', moveLeft);
    this.input.setVirtualAction('right', moveRight);
    this.input.setVirtualAction('down', moveDown);
  }

  private releaseJoystick(): void {
    this.joystickPointerId = null;
    this.joystickZone.classList.remove('is-active');
    this.joystickKnob.style.transform = 'translate3d(0, 0, 0)';
    this.input.setVirtualAction('left', false);
    this.input.setVirtualAction('right', false);
    this.input.setVirtualAction('down', false);
  }

  // ===== 右側 ABXY アクションボタン制御 =====

  private readonly handleActionZoneDown = (e: PointerEvent): void => {
    if (this.portraitBlocked) return;

    const hit = this.hitTestActionButton(e.clientX, e.clientY);
    if (!hit) return;

    e.preventDefault();
    this.activeButtonPointers.set(e.pointerId, hit);
    this.syncActionButtonsState();
  };

  /** 指定座標が5ボタンのいずれかの円形ヒット領域内にあるか判定する（重なり時は中心が近い方を優先） */
  private hitTestActionButton(clientX: number, clientY: number): ActionButtonType | null {
    const order: ActionButtonType[] = ['attack', 'jump', 'special1', 'special2', 'special3'];

    let closestAction: ActionButtonType | null = null;
    let closestDist = Number.POSITIVE_INFINITY;

    for (const action of order) {
      const el = this.buttons[action];
      const dist = TouchControls.distanceToElementCenter(el, clientX, clientY);
      const hitMargin = action === 'attack' || action === 'jump' ? 8 : 5;
      const radius = el.getBoundingClientRect().width * 0.5 + hitMargin;
      if (dist <= radius && dist < closestDist) {
        closestDist = dist;
        closestAction = action;
      }
    }

    return closestAction;
  }

  private syncActionButtonsState(): void {
    const pressed: Record<ActionButtonType, boolean> = {
      attack: false,
      jump: false,
      special1: false,
      special2: false,
      special3: false,
    };

    for (const action of this.activeButtonPointers.values()) {
      if (action) {
        pressed[action] = true;
      }
    }

    (Object.keys(pressed) as ActionButtonType[]).forEach((action) => {
      const btn = this.buttons[action];
      const isPressed = pressed[action] && !btn.classList.contains('is-locked');
      btn.classList.toggle('is-pressed', isPressed);
      this.input.setVirtualAction(action, isPressed);
    });
  }

  // ===== グローバルポインターイベント統合 =====

  private readonly handleGlobalPointerMove = (e: PointerEvent): void => {
    if (this.joystickPointerId === e.pointerId) {
      e.preventDefault();
      this.updateJoystickFromPoint(e.clientX, e.clientY);
      return;
    }

    if (this.activeButtonPointers.has(e.pointerId)) {
      e.preventDefault();
      const hit = this.hitTestActionButton(e.clientX, e.clientY);
      this.activeButtonPointers.set(e.pointerId, hit);
      this.syncActionButtonsState();
    }
  };

  private readonly handleGlobalPointerUp = (e: PointerEvent): void => {
    if (this.joystickPointerId === e.pointerId) {
      this.releaseJoystick();
    }

    if (this.activeButtonPointers.has(e.pointerId)) {
      this.activeButtonPointers.delete(e.pointerId);
      this.syncActionButtonsState();
    }
  };

  private resetAllTouches(): void {
    this.releaseJoystick();
    this.activeButtonPointers.clear();
    this.syncActionButtonsState();
    this.input.releaseAllVirtualActions();
  }

  private static createActionButton(
    modifierClasses: string,
    mainLabel: string,
    subLabel: string,
  ): HTMLDivElement {
    const btn = document.createElement('div');
    btn.className = `action-btn ${modifierClasses}`;
    btn.innerHTML = `<span class="action-btn__key">${mainLabel}</span><span class="action-btn__sub">${subLabel}</span>`;
    return btn;
  }

  private static detectCoarsePointer(): boolean {
    return window.matchMedia('(pointer: coarse)').matches;
  }

  private static distanceToElementCenter(
    el: HTMLElement,
    clientX: number,
    clientY: number,
  ): number {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    return Math.hypot(clientX - cx, clientY - cy);
  }
}
