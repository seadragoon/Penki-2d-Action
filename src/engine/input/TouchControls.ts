import type { InputManager } from './InputManager';

type ActionButtonType = 'jump' | 'attack';

/**
 * スマートフォン・タブレット向けの仮想タッチコントローラー＆横持ち専用制御クラス。
 * - 左側: 丸型ジョイスティック（left / right アクション出力）
 * - 右側: 左下＝ジャンプ（jump）、右上＝攻撃（attack）の2ボタン（マルチタッチ・スライド対応）
 * - 縦持ち（ポートレート）検出時は案内オーバーレイを表示し、横持ち専用とする
 */
export class TouchControls {
  private readonly input: InputManager;

  private readonly controlsRoot: HTMLDivElement;
  private readonly joystickZone: HTMLDivElement;
  private readonly joystickBase: HTMLDivElement;
  private readonly joystickKnob: HTMLDivElement;
  private readonly actionZone: HTMLDivElement;
  private readonly jumpBtn: HTMLDivElement;
  private readonly attackBtn: HTMLDivElement;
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

    // 右側：左下ジャンプ、右上攻撃ボタン
    this.actionZone = document.createElement('div');
    this.actionZone.className = 'action-buttons-zone';

    this.jumpBtn = document.createElement('div');
    this.jumpBtn.className = 'action-btn action-btn--jump';
    this.jumpBtn.textContent = 'JUMP';

    this.attackBtn = document.createElement('div');
    this.attackBtn.className = 'action-btn action-btn--attack';
    this.attackBtn.textContent = 'ATK';

    this.actionZone.append(this.jumpBtn, this.attackBtn);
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
    // iOS Safari での2本指同時操作（スティック＋ボタン）時のピンチズーム誤爆を防止
    document.addEventListener('gesturestart', this.preventDefaultEvent, { passive: false });

    // PCブラウザのスマホエミュレーション切り替えやタッチ対応2in1端末の検出用
    window.addEventListener('pointerdown', this.handleFirstTouchDetect, { passive: true });

    // コンテキストメニュー（長押しメニュー）の抑止
    this.controlsRoot.addEventListener('contextmenu', (e) => e.preventDefault());
    this.orientationOverlay.addEventListener('contextmenu', (e) => e.preventDefault());

    // ジョイスティック開始
    this.joystickZone.addEventListener('pointerdown', this.handleJoystickDown);

    // 右側ボタン開始（ボタン上またはボタン周辺ゾーン）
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

    // scale(0.88) 等のCSS縮小がかかっている場合も見た目の半径に合わせる
    const scale = rect.width > 0 ? rect.width / 124 : 1;
    const maxRadius = TouchControls.MAX_STICK_RADIUS * scale;

    let clampedX = dx;
    let clampedY = dy;
    if (distance > maxRadius && distance > 0) {
      const ratio = maxRadius / distance;
      clampedX = dx * ratio;
      clampedY = dy * ratio;
    }

    // CSS側で親が縮小されている分を補正してノブ座標に反映
    const cssX = scale > 0 ? clampedX / scale : clampedX;
    const cssY = scale > 0 ? clampedY / scale : clampedY;
    this.joystickKnob.style.transform = `translate3d(${cssX.toFixed(1)}px, ${cssY.toFixed(1)}px, 0)`;

    // 水平軸・下方向軸の正規化値 (-1.0 ~ +1.0) から入力を決定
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

  // ===== 右側アクションボタン制御（左下ジャンプ・右上攻撃） =====

  private readonly handleActionZoneDown = (e: PointerEvent): void => {
    if (this.portraitBlocked) return;

    const hit = this.hitTestActionButton(e.clientX, e.clientY);
    if (!hit) return;

    e.preventDefault();
    this.activeButtonPointers.set(e.pointerId, hit);
    this.syncActionButtonsState();
  };

  /** 指定座標がジャンプ／攻撃ボタンの円形ヒット領域内にあるか判定する */
  private hitTestActionButton(clientX: number, clientY: number): ActionButtonType | null {
    // 少し余白（+10px）を持たせて親指の端でも反応しやすくする
    const hitMargin = 10;

    const jumpDist = TouchControls.distanceToElementCenter(this.jumpBtn, clientX, clientY);
    const jumpRadius = this.jumpBtn.getBoundingClientRect().width * 0.5 + hitMargin;

    const atkDist = TouchControls.distanceToElementCenter(this.attackBtn, clientX, clientY);
    const atkRadius = this.attackBtn.getBoundingClientRect().width * 0.5 + hitMargin;

    const inJump = jumpDist <= jumpRadius;
    const inAtk = atkDist <= atkRadius;

    if (inJump && inAtk) {
      return jumpDist <= atkDist ? 'jump' : 'attack';
    }
    if (inJump) return 'jump';
    if (inAtk) return 'attack';
    return null;
  }

  private syncActionButtonsState(): void {
    let jumpPressed = false;
    let attackPressed = false;

    for (const action of this.activeButtonPointers.values()) {
      if (action === 'jump') jumpPressed = true;
      if (action === 'attack') attackPressed = true;
    }

    this.jumpBtn.classList.toggle('is-pressed', jumpPressed);
    this.attackBtn.classList.toggle('is-pressed', attackPressed);

    this.input.setVirtualAction('jump', jumpPressed);
    this.input.setVirtualAction('attack', attackPressed);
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
