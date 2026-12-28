import { afterEach, describe, expect, it } from 'vitest';
import {
  getBgmIdForTheme,
  registerDefaultGameSounds,
  synthesizeWav,
} from '../../../game/audio/gameSounds';
import { SoundManager } from '../SoundManager';

describe('SoundManager & プロシージャルWAVサウンド基盤', () => {
  let soundManager: SoundManager | null = null;

  afterEach(() => {
    soundManager?.destroy();
    soundManager = null;
  });

  it('synthesizeWav が有効な RIFF WAVE 16-bit PCM ヘッダとサンプルデータを生成する', () => {
    const buf = synthesizeWav(0.1, [
      { startSec: 0, durationSec: 0.1, freqStart: 440, wave: 'sine', gain: 0.5 },
    ]);

    expect(buf.byteLength).toBeGreaterThan(44);
    const view = new DataView(buf);
    const riff = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3),
    );
    const wave = String.fromCharCode(
      view.getUint8(8),
      view.getUint8(9),
      view.getUint8(10),
      view.getUint8(11),
    );
    expect(riff).toBe('RIFF');
    expect(wave).toBe('WAVE');
    // PCM format = 1, bitsPerSample = 16
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(34, true)).toBe(16);
  });

  it('標準BGM・SE一式の登録、BGM切り替え、SE再生履歴、ミュート切替が正常に動作する', () => {
    soundManager = new SoundManager();
    registerDefaultGameSounds(soundManager);

    expect(soundManager.hasSound('jump')).toBe(true);
    expect(soundManager.hasSound('bgm-title')).toBe(true);
    expect(getBgmIdForTheme('pastel-sky')).toBe('bgm-pastel-sky');
    expect(getBgmIdForTheme('dream-twilight')).toBe('bgm-dream-twilight');

    soundManager.playBgm('bgm-title');
    expect(soundManager.activeBgmId).toBe('bgm-title');

    soundManager.playBgm('bgm-pastel-sky');
    expect(soundManager.activeBgmId).toBe('bgm-pastel-sky');

    soundManager.playSe('jump');
    expect(soundManager.lastPlayedSeId).toBe('jump');

    expect(soundManager.isMuted).toBe(false);
    expect(soundManager.toggleMute()).toBe(true);
    expect(soundManager.isMuted).toBe(true);

    soundManager.stopBgm();
    expect(soundManager.activeBgmId).toBeNull();
  });
});
