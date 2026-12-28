import { sound } from '@pixi/sound';

export type SoundChannelKind = 'bgm' | 'se';

export interface RegisterSoundOptions {
  volume?: number;
  singleInstance?: boolean;
  streaming?: boolean;
}

export interface PlaySeOptions {
  volume?: number;
  speed?: number;
}

/**
 * `@pixi/sound` をラップする汎用サウンド管理クラス。
 * - BGM（ループ再生・シーン間シームレス継続・ポーズ時ダッキング音量調整）と SE（効果音）をチャンネル分離して管理する
 * - ブラウザの自動再生ポリシー（初回ユーザー操作での AudioContext アンロック）に対応
 * - WebAudio 非対応のヘッドレス単体テスト環境（happy-dom 等）でも例外を出さず状態追跡が動作する
 */
export class SoundManager {
  private readonly registeredIds = new Set<string>();
  private currentBgmId: string | null = null;
  private muted = false;
  private bgmBaseVolume = 0.42;
  private seBaseVolume = 0.68;
  private bgmDucked = false;
  private unlockBound = false;
  private lastSeId: string | null = null;

  /** WebAudio が利用可能な実行環境か */
  public readonly isAudioSupported: boolean;

  constructor() {
    this.isAudioSupported = Boolean(
      typeof window !== 'undefined' &&
        (typeof window.AudioContext !== 'undefined' ||
          typeof (window as Window & { webkitAudioContext?: unknown }).webkitAudioContext !==
            'undefined') &&
        sound.supported,
    );

    if (this.isAudioSupported) {
      this.syncChannelVolumes();
      this.bindAutoUnlock();
    }
  }

  /** 現在再生中（または再生要求中）の BGM ID */
  public get activeBgmId(): string | null {
    return this.currentBgmId;
  }

  /** 直近に再生要求された SE ID（テスト・デバッグ確認用） */
  public get lastPlayedSeId(): string | null {
    return this.lastSeId;
  }

  /** 現在ミュート状態か */
  public get isMuted(): boolean {
    return this.muted;
  }

  /** WAV ArrayBuffer 等のメモリ音源を `@pixi/sound` に登録する */
  public registerBuffer(
    id: string,
    kind: SoundChannelKind,
    buffer: ArrayBuffer,
    options?: RegisterSoundOptions,
  ): void {
    this.registeredIds.add(id);
    if (!this.isAudioSupported) return;

    if (sound.exists(id)) {
      sound.remove(id);
    }

    sound.add(id, {
      source: buffer,
      channel: kind,
      preload: true,
      loop: kind === 'bgm',
      singleInstance: kind === 'bgm' ? true : (options?.singleInstance ?? false),
      volume: options?.volume ?? 1,
    });
  }

  /** 外部音声ファイル URL（`.mp3` / `.ogg` / `.wav` 等）を登録・上書きする */
  public registerUrl(
    id: string,
    kind: SoundChannelKind,
    url: string,
    options?: RegisterSoundOptions,
  ): void {
    this.registeredIds.add(id);
    if (!this.isAudioSupported) return;

    if (sound.exists(id)) {
      sound.remove(id);
    }

    sound.add(id, {
      url,
      channel: kind,
      preload: true,
      streaming: options?.streaming ?? kind === 'bgm',
      loop: kind === 'bgm',
      singleInstance: kind === 'bgm' ? true : (options?.singleInstance ?? false),
      volume: options?.volume ?? 1,
    });
  }

  /** 指定 ID の音源が登録済みか */
  public hasSound(id: string): boolean {
    return this.registeredIds.has(id);
  }

  /**
   * 指定 BGM をループ再生する。
   * すでに同じ BGM が再生中の場合は途切れさせずそのまま継続する。
   */
  public playBgm(id: string, forceRestart = false): void {
    if (!this.registeredIds.has(id)) return;

    if (this.currentBgmId === id && !forceRestart) {
      if (this.isAudioSupported && sound.exists(id) && !sound.find(id).isPlaying) {
        this.tryResumeContext();
        void sound.play(id, { loop: true });
      }
      return;
    }

    this.stopBgm();
    this.currentBgmId = id;

    if (this.isAudioSupported && sound.exists(id)) {
      this.tryResumeContext();
      try {
        void sound.play(id, { loop: true });
      } catch {
        // 自動再生ブロック時は次回ユーザー操作のアンロック時に再開される
      }
    }
  }

  /** 現在再生中の BGM を停止する */
  public stopBgm(): void {
    if (this.isAudioSupported) {
      try {
        sound.channel('bgm').stop();
      } catch {
        // 無視
      }
    }
    this.currentBgmId = null;
  }

  /** ポーズ画面中などに BGM 音量を一時的に控えめ（ダッキング）にする */
  public setBgmDucked(ducked: boolean): void {
    if (this.bgmDucked === ducked) return;
    this.bgmDucked = ducked;
    this.syncChannelVolumes();
  }

  /** 効果音（SE）を再生する */
  public playSe(id: string, options?: PlaySeOptions): void {
    if (!this.registeredIds.has(id)) return;
    this.lastSeId = id;

    if (this.muted || !this.isAudioSupported || !sound.exists(id)) {
      return;
    }

    this.tryResumeContext();
    try {
      void sound.play(id, {
        volume: options?.volume ?? 1,
        speed: options?.speed ?? 1,
      });
    } catch {
      // 無視
    }
  }

  /** 全体ミュート状態を切り替える */
  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** 全体ミュート状態を設定する */
  public setMuted(nextMuted: boolean): void {
    if (this.muted === nextMuted) return;
    this.muted = nextMuted;

    if (this.isAudioSupported) {
      if (this.muted) {
        sound.muteAll();
      } else {
        sound.unmuteAll();
        this.tryResumeContext();
      }
    }
  }

  /** BGM / SE のベース音量 (0.0 ~ 1.0) を設定する */
  public setVolumes(bgmVolume: number, seVolume: number): void {
    this.bgmBaseVolume = Math.max(0, Math.min(1, bgmVolume));
    this.seBaseVolume = Math.max(0, Math.min(1, seVolume));
    this.syncChannelVolumes();
  }

  public destroy(): void {
    this.unbindAutoUnlock();
    this.stopBgm();
  }

  private syncChannelVolumes(): void {
    if (!this.isAudioSupported) return;
    const duckMultiplier = this.bgmDucked ? 0.32 : 1;
    sound.channel('bgm').volume = this.bgmBaseVolume * duckMultiplier;
    sound.channel('se').volume = this.seBaseVolume;
  }

  private readonly handleUserGesture = (): void => {
    this.tryResumeContext();
    // 自動再生制限で止まっていた BGM があれば再生開始する
    if (
      this.currentBgmId &&
      this.isAudioSupported &&
      sound.exists(this.currentBgmId) &&
      !sound.find(this.currentBgmId).isPlaying
    ) {
      try {
        void sound.play(this.currentBgmId, { loop: true });
      } catch {
        // 無視
      }
    }
  };

  private tryResumeContext(): void {
    if (!this.isAudioSupported) return;
    const ctx = (sound.context as { audioContext?: AudioContext } | undefined)?.audioContext;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // 無視
      });
    }
  }

  private bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    window.addEventListener('pointerdown', this.handleUserGesture, { passive: true });
    window.addEventListener('keydown', this.handleUserGesture, { passive: true });
  }

  private unbindAutoUnlock(): void {
    if (!this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = false;
    window.removeEventListener('pointerdown', this.handleUserGesture);
    window.removeEventListener('keydown', this.handleUserGesture);
  }
}
