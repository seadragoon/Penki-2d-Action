/** WebKit プレフィックス付きの Fullscreen API 型拡張 */
interface WebkitFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface ScreenOrientationWithLock extends ScreenOrientation {
  lock?: (orientation: 'landscape') => Promise<void>;
}

const ICON_ENTER_FULLSCREEN = `
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M8 3H5a2 2 0 0 0-2 2v3" />
  <path d="M16 3h3a2 2 0 0 1 2 2v3" />
  <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
  <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
</svg>
`;

const ICON_EXIT_FULLSCREEN = `
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 14h6v6" />
  <path d="M20 10h-6V4" />
  <path d="M14 10l7-7" />
  <path d="M3 21l7-7" />
</svg>
`;

/**
 * 画面右上に常駐するワンタップ全画面 ON/OFF 切り替えボタン。
 * - PC（Fキーショートカット対応）・Android・iPad では標準/WebKit Fullscreen API を切り替え
 * - Fullscreen API 非対応の iPhone Safari 等ではホーム画面追加（PWA全画面）の案内を表示
 */
export class FullscreenControl {
  private readonly button: HTMLButtonElement;
  private readonly toast: HTMLDivElement;
  private readonly onStateChange?: () => void;
  private toastTimerId: number | null = null;

  constructor(parentElement: HTMLElement = document.body, onStateChange?: () => void) {
    this.onStateChange = onStateChange;

    this.button = document.createElement('button');
    this.button.type = 'button';
    // Spaceキー（ジャンプ）でフォーカス中のボタンが誤発火しないようにする
    this.button.tabIndex = -1;
    this.button.className = 'fullscreen-btn';
    this.button.title = '全画面表示 切り替え (F)';
    this.button.setAttribute('aria-label', '全画面表示の切り替え');

    this.toast = document.createElement('div');
    this.toast.className = 'fullscreen-toast';

    // スタンドアロン（ホーム画面追加済み）で既に全画面動作中の場合はボタンを非表示にする
    if (FullscreenControl.isStandaloneMode()) {
      this.button.style.display = 'none';
    }

    parentElement.append(this.button, this.toast);

    this.syncVisualState();
    this.bindEvents();
  }

  /** 現在フルスクリーン表示中か */
  public get isFullscreen(): boolean {
    const doc = document as WebkitFullscreenDocument;
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  }

  /** フルスクリーン状態をトグルする */
  public async toggle(): Promise<void> {
    this.button.blur();

    if (!FullscreenControl.isFullscreenSupported()) {
      this.showUnsupportedHint();
      return;
    }

    try {
      if (this.isFullscreen) {
        await this.exitFullscreen();
      } else {
        await this.enterFullscreen();
      }
    } catch {
      this.showToast('ブラウザの制限により全画面に切り替えられませんでした。');
    }
  }

  public destroy(): void {
    this.button.removeEventListener('click', this.handleClick);
    this.button.removeEventListener('pointerdown', this.stopPropagation);
    window.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
    }
    this.button.remove();
    this.toast.remove();
  }

  private bindEvents(): void {
    this.button.addEventListener('pointerdown', this.stopPropagation);
    this.button.addEventListener('click', this.handleClick);
    window.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange);
  }

  private readonly stopPropagation = (e: PointerEvent): void => {
    e.stopPropagation();
  };

  private readonly handleClick = (): void => {
    void this.toggle();
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      void this.toggle();
    }
  };

  private readonly handleFullscreenChange = (): void => {
    this.syncVisualState();
    this.onStateChange?.();
    // モバイルでシステムバーが引っ込むアニメーション完了後にも再フィットさせる
    window.setTimeout(() => {
      this.onStateChange?.();
    }, 120);
  };

  private async enterFullscreen(): Promise<void> {
    const root = document.documentElement as WebkitFullscreenElement;
    if (typeof root.requestFullscreen === 'function') {
      await root.requestFullscreen({ navigationUI: 'hide' });
    } else if (typeof root.webkitRequestFullscreen === 'function') {
      await root.webkitRequestFullscreen();
    }

    // 対応ブラウザ（Android Chrome 等）では全画面化と同時に横向きロックを試みる
    const orientation = screen.orientation as ScreenOrientationWithLock | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      orientation.lock('landscape').catch(() => {
        // 非対応環境では無視
      });
    }
  }

  private async exitFullscreen(): Promise<void> {
    const doc = document as WebkitFullscreenDocument;
    if (typeof doc.exitFullscreen === 'function' && doc.fullscreenElement) {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function' && doc.webkitFullscreenElement) {
      await doc.webkitExitFullscreen();
    }

    const orientation = screen.orientation as ScreenOrientationWithLock | undefined;
    if (orientation && typeof orientation.unlock === 'function') {
      try {
        orientation.unlock();
      } catch {
        // 無視
      }
    }
  }

  private syncVisualState(): void {
    const active = this.isFullscreen;
    this.button.classList.toggle('is-fullscreen', active);
    this.button.innerHTML = active ? ICON_EXIT_FULLSCREEN : ICON_ENTER_FULLSCREEN;
    this.button.title = active ? '全画面を終了 (F / Esc)' : '全画面表示に切り替え (F)';
  }

  private showUnsupportedHint(): void {
    window.scrollTo(0, 1);
    this.showToast(
      'iPhone Safariはブラウザ仕様上ボタン全画面に非対応です。共有メニュー「ホーム画面に追加」から開くと完全な全画面で遊べます。',
    );
  }

  private showToast(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add('is-visible');
    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
    }
    this.toastTimerId = window.setTimeout(() => {
      this.toast.classList.remove('is-visible');
      this.toastTimerId = null;
    }, 4000);
  }

  private static isFullscreenSupported(): boolean {
    const doc = document as WebkitFullscreenDocument;
    const root = document.documentElement as WebkitFullscreenElement;
    return Boolean(
      (doc.fullscreenEnabled && typeof root.requestFullscreen === 'function') ||
        (doc.webkitFullscreenEnabled && typeof root.webkitRequestFullscreen === 'function'),
    );
  }

  private static isStandaloneMode(): boolean {
    const nav = navigator as Navigator & { standalone?: boolean };
    return (
      window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
    );
  }
}
