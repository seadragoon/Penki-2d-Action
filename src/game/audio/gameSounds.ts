import type { SoundManager } from '../../engine/audio/SoundManager';
import type { StageThemeId } from '../level/StageTypes';

/** ゲーム内で使用する BGM 識別子 */
export type GameBgmId =
  | 'bgm-title'
  | 'bgm-pastel-sky'
  | 'bgm-dream-twilight'
  | 'bgm-boss'
  | 'bgm-result';

/** ゲーム内で使用する SE 識別子 */
export type GameSeId =
  | 'jump'
  | 'stomp'
  | 'attack'
  | 'sword-attack'
  | 'sword-attack-2'
  | 'sword-attack-3'
  | 'sword-charge-ready'
  | 'sword-shockwave'
  | 'sword-equip'
  | 'sword-drop'
  | 'flame-breath'
  | 'ice-attack'
  | 'ice-freeze'
  | 'ice-shatter'
  | 'thunder-attack'
  | 'skill-learn'
  | 'chest-open'
  | 'enemy-hit'
  | 'enemy-defeat'
  | 'enemy-shoot'
  | 'player-hurt'
  | 'heal'
  | 'powerup'
  | 'one-up'
  | 'checkpoint'
  | 'stage-clear'
  | 'ui-select'
  | 'ui-confirm';

type WaveShape = 'sine' | 'triangle' | 'softSquare' | 'noise';

interface ToneNote {
  /** 開始時刻 (秒) */
  startSec: number;
  /** 持続時間 (秒) */
  durationSec: number;
  /** 開始周波数 (Hz) */
  freqStart: number;
  /** 終了周波数 (Hz、省略時は freqStart 固定) */
  freqEnd?: number;
  /** 波形種別 */
  wave?: WaveShape;
  /** 音量ゲイン (0.0 ~ 1.0) */
  gain?: number;
  /** アタック秒数 */
  attackSec?: number;
}

const SAMPLE_RATE = 22050;

/** ステージテーマに対応する BGM ID を返す */
export function getBgmIdForTheme(theme: StageThemeId | undefined): GameBgmId {
  if (
    theme === 'dream-twilight' ||
    theme === 'forest-deep' ||
    theme === 'forest-castle' ||
    theme === 'ice-cave' ||
    theme === 'ice-castle'
  ) {
    return 'bgm-dream-twilight';
  }
  return 'bgm-pastel-sky';
}

/**
 * ゲーム標準の BGM / SE 一式をプロシージャル 16-bit PCM WAV として生成し、`SoundManager`（`@pixi/sound`）に登録する。
 * 外部音声ファイル未配置の状態でも優しいオルゴール＆トイシンセ調のサウンドが再生され、
 * 後から `soundManager.registerUrl()` で任意の `.mp3` / `.ogg` 音源へ差し替えることも可能。
 */
export function registerDefaultGameSounds(soundManager: SoundManager): void {
  // ===== 効果音 (SE) =====

  // 1. ジャンプ（ぴょん♪ 軽やかな上昇スイープ）
  soundManager.registerBuffer(
    'jump',
    'se',
    synthesizeWav(0.15, [
      { startSec: 0, durationSec: 0.14, freqStart: 290, freqEnd: 620, wave: 'triangle', gain: 0.55 },
      { startSec: 0.02, durationSec: 0.12, freqStart: 580, freqEnd: 920, wave: 'sine', gain: 0.22 },
    ]),
  );

  // 2. 踏みつけ小ジャンプ（ぽよんっ♪ 弾力のある2段バウンス）
  soundManager.registerBuffer(
    'stomp',
    'se',
    synthesizeWav(0.2, [
      { startSec: 0, durationSec: 0.07, freqStart: 210, freqEnd: 420, wave: 'triangle', gain: 0.6 },
      { startSec: 0.05, durationSec: 0.14, freqStart: 420, freqEnd: 780, wave: 'sine', gain: 0.52 },
    ]),
  );

  // 3. 羽スイング攻撃（シュッ☆ 風切り＋きらきらベル）
  soundManager.registerBuffer(
    'attack',
    'se',
    synthesizeWav(0.16, [
      { startSec: 0, durationSec: 0.11, freqStart: 600, freqEnd: 240, wave: 'noise', gain: 0.28 },
      { startSec: 0.02, durationSec: 0.12, freqStart: 880, freqEnd: 1320, wave: 'sine', gain: 0.32 },
    ]),
  );

  // 3b. 剣スラッシュ攻撃 1段目（シャキーン☆ 軽快なクリスタル斬撃音）
  soundManager.registerBuffer(
    'sword-attack',
    'se',
    synthesizeWav(0.2, [
      { startSec: 0, durationSec: 0.12, freqStart: 850, freqEnd: 320, wave: 'noise', gain: 0.3 },
      { startSec: 0, durationSec: 0.08, freqStart: 1046.5, freqEnd: 1480, wave: 'triangle', gain: 0.42 },
      { startSec: 0.04, durationSec: 0.14, freqStart: 1480, freqEnd: 1174.66, wave: 'sine', gain: 0.34 },
    ]),
  );

  // 3b-1. 剣スラッシュ攻撃 2段目（シュバッ☆ 少し高ピッチの逆袈裟斬り上げ）
  soundManager.registerBuffer(
    'sword-attack-2',
    'se',
    synthesizeWav(0.2, [
      { startSec: 0, durationSec: 0.12, freqStart: 1050, freqEnd: 420, wave: 'noise', gain: 0.32 },
      { startSec: 0, durationSec: 0.08, freqStart: 1174.66, freqEnd: 1760, wave: 'triangle', gain: 0.45 },
      { startSec: 0.04, durationSec: 0.14, freqStart: 1760, freqEnd: 1396.91, wave: 'sine', gain: 0.38 },
    ]),
  );

  // 3b-1b. 剣スラッシュ攻撃 3段目フィニッシュ（ズバァァン★ 重厚な風切り＋華やかな高音残響）
  soundManager.registerBuffer(
    'sword-attack-3',
    'se',
    synthesizeWav(0.32, [
      { startSec: 0, durationSec: 0.2, freqStart: 1350, freqEnd: 240, wave: 'noise', gain: 0.42 },
      { startSec: 0, durationSec: 0.11, freqStart: 587.33, freqEnd: 1174.66, wave: 'softSquare', gain: 0.3 },
      { startSec: 0.03, durationSec: 0.14, freqStart: 1318.5, freqEnd: 2093.0, wave: 'triangle', gain: 0.48 },
      { startSec: 0.1, durationSec: 0.21, freqStart: 2093.0, freqEnd: 1567.98, wave: 'sine', gain: 0.4 },
    ]),
  );

  // 3b-2. 剣チャージ完了音（キラーン♪ 高音クリスタルベル）
  soundManager.registerBuffer(
    'sword-charge-ready',
    'se',
    synthesizeWav(0.22, [
      { startSec: 0, durationSec: 0.07, freqStart: 1046.5, freqEnd: 1318.5, wave: 'sine', gain: 0.4 },
      { startSec: 0.05, durationSec: 0.16, freqStart: 1567.98, freqEnd: 2093.0, wave: 'sine', gain: 0.44 },
    ]),
  );

  // 3b-3. 剣の溜め衝撃波発射音（ズバァン☆ ソニックウェーブ）
  soundManager.registerBuffer(
    'sword-shockwave',
    'se',
    synthesizeWav(0.3, [
      { startSec: 0, durationSec: 0.22, freqStart: 1200, freqEnd: 260, wave: 'noise', gain: 0.36 },
      { startSec: 0, durationSec: 0.12, freqStart: 783.99, freqEnd: 1567.98, wave: 'triangle', gain: 0.48 },
      { startSec: 0.08, durationSec: 0.2, freqStart: 1318.5, freqEnd: 659.25, wave: 'sine', gain: 0.42 },
    ]),
  );

  // 3c. 剣装備音（カチャッ・キラーン♪）
  soundManager.registerBuffer(
    'sword-equip',
    'se',
    synthesizeWav(0.28, [
      { startSec: 0, durationSec: 0.07, freqStart: 659.25, freqEnd: 880, wave: 'triangle', gain: 0.48 },
      { startSec: 0.06, durationSec: 0.2, freqStart: 1318.5, wave: 'sine', gain: 0.5 },
    ]),
  );

  // 3d. 被弾時の剣ドロップ音（ぴょーん… 上昇→下降バウンド音）
  soundManager.registerBuffer(
    'sword-drop',
    'se',
    synthesizeWav(0.28, [
      { startSec: 0, durationSec: 0.11, freqStart: 440, freqEnd: 740, wave: 'triangle', gain: 0.42 },
      { startSec: 0.1, durationSec: 0.17, freqStart: 740, freqEnd: 310, wave: 'sine', gain: 0.4 },
    ]),
  );

  // 3e. 特殊攻撃1：火炎放射（ボォォォッ！）
  soundManager.registerBuffer(
    'flame-breath',
    'se',
    synthesizeWav(0.55, [
      { startSec: 0, durationSec: 0.54, freqStart: 520, freqEnd: 180, wave: 'noise', gain: 0.42, attackSec: 0.04 },
      { startSec: 0, durationSec: 0.42, freqStart: 190, freqEnd: 110, wave: 'softSquare', gain: 0.24, attackSec: 0.05 },
      { startSec: 0.06, durationSec: 0.36, freqStart: 320, freqEnd: 150, wave: 'noise', gain: 0.26, attackSec: 0.06 },
    ]),
  );

  // 3e-2. 特殊攻撃2：氷攻撃フロストランス（ヒュィィン・キラーン❄ 澄んだ冷気発射音）
  soundManager.registerBuffer(
    'ice-attack',
    'se',
    synthesizeWav(0.36, [
      { startSec: 0, durationSec: 0.22, freqStart: 1600, freqEnd: 780, wave: 'noise', gain: 0.26, attackSec: 0.02 },
      { startSec: 0, durationSec: 0.14, freqStart: 1318.5, freqEnd: 2349.3, wave: 'sine', gain: 0.4 },
      { startSec: 0.06, durationSec: 0.26, freqStart: 2093.0, freqEnd: 1567.98, wave: 'triangle', gain: 0.32 },
    ]),
  );

  // 3e-3. 氷凍結音（カキィン❄ 氷結クリスタル音）
  soundManager.registerBuffer(
    'ice-freeze',
    'se',
    synthesizeWav(0.26, [
      { startSec: 0, durationSec: 0.09, freqStart: 1760, freqEnd: 2637, wave: 'sine', gain: 0.42 },
      { startSec: 0.05, durationSec: 0.2, freqStart: 2349.3, freqEnd: 1975.5, wave: 'triangle', gain: 0.34 },
    ]),
  );

  // 3e-4. 氷砕け音（パリーン☆ 爽快な氷晶クラッシュ）
  soundManager.registerBuffer(
    'ice-shatter',
    'se',
    synthesizeWav(0.28, [
      { startSec: 0, durationSec: 0.18, freqStart: 2400, freqEnd: 650, wave: 'noise', gain: 0.38 },
      { startSec: 0, durationSec: 0.08, freqStart: 2637, freqEnd: 1318.5, wave: 'sine', gain: 0.36 },
      { startSec: 0.06, durationSec: 0.16, freqStart: 2093, freqEnd: 1046.5, wave: 'triangle', gain: 0.3 },
    ]),
  );

  // 3e-5. 特殊攻撃3：雷攻撃サンダーチェイン（バリバリッ・ドゴォン⚡ 電撃＆落雷）
  soundManager.registerBuffer(
    'thunder-attack',
    'se',
    synthesizeWav(0.46, [
      { startSec: 0, durationSec: 0.12, freqStart: 2200, freqEnd: 480, wave: 'noise', gain: 0.46 },
      { startSec: 0.02, durationSec: 0.16, freqStart: 980, freqEnd: 140, wave: 'softSquare', gain: 0.38 },
      { startSec: 0.08, durationSec: 0.32, freqStart: 420, freqEnd: 95, wave: 'noise', gain: 0.36, attackSec: 0.02 },
      { startSec: 0.12, durationSec: 0.16, freqStart: 1760, freqEnd: 880, wave: 'softSquare', gain: 0.22 },
    ]),
  );

  // 3f. 技習得ファンファーレ（唐辛子：アツくてワクワクする上昇和音♪）
  soundManager.registerBuffer(
    'skill-learn',
    'se',
    synthesizeWav(0.68, [
      { startSec: 0.0, durationSec: 0.1, freqStart: 523.25, wave: 'triangle', gain: 0.48 },
      { startSec: 0.09, durationSec: 0.1, freqStart: 659.25, wave: 'triangle', gain: 0.5 },
      { startSec: 0.18, durationSec: 0.1, freqStart: 783.99, wave: 'triangle', gain: 0.52 },
      { startSec: 0.28, durationSec: 0.12, freqStart: 1046.5, wave: 'triangle', gain: 0.55 },
      { startSec: 0.28, durationSec: 0.38, freqStart: 1318.51, wave: 'sine', gain: 0.32 },
      { startSec: 0.38, durationSec: 0.28, freqStart: 1567.98, wave: 'sine', gain: 0.46 },
    ]),
  );

  // 3e. 宝箱開封ファンファーレ（パカッ＋タラララン♪）
  soundManager.registerBuffer(
    'chest-open',
    'se',
    synthesizeWav(0.54, [
      { startSec: 0, durationSec: 0.06, freqStart: 220, freqEnd: 360, wave: 'softSquare', gain: 0.42 },
      { startSec: 0.06, durationSec: 0.11, freqStart: 523.25, wave: 'triangle', gain: 0.46 },
      { startSec: 0.15, durationSec: 0.11, freqStart: 659.25, wave: 'triangle', gain: 0.48 },
      { startSec: 0.24, durationSec: 0.11, freqStart: 783.99, wave: 'triangle', gain: 0.5 },
      { startSec: 0.33, durationSec: 0.2, freqStart: 1046.5, wave: 'sine', gain: 0.54 },
    ]),
  );

  // 4. 敵ヒット（ポカッ！）
  soundManager.registerBuffer(
    'enemy-hit',
    'se',
    synthesizeWav(0.14, [
      { startSec: 0, durationSec: 0.09, freqStart: 240, freqEnd: 110, wave: 'softSquare', gain: 0.55 },
      { startSec: 0, durationSec: 0.05, freqStart: 400, wave: 'noise', gain: 0.3 },
    ]),
  );

  // 5. 敵撃破（ポン・ピョン♪ ポップな2音チャイム）
  soundManager.registerBuffer(
    'enemy-defeat',
    'se',
    synthesizeWav(0.24, [
      { startSec: 0, durationSec: 0.09, freqStart: 523.25, freqEnd: 659.25, wave: 'triangle', gain: 0.52 },
      { startSec: 0.08, durationSec: 0.15, freqStart: 783.99, freqEnd: 1046.5, wave: 'sine', gain: 0.55 },
    ]),
  );

  // 5b. 敵ショット発射（ポポン♪ 軽快なエネルギー弾発射音）
  soundManager.registerBuffer(
    'enemy-shoot',
    'se',
    synthesizeWav(0.16, [
      { startSec: 0, durationSec: 0.06, freqStart: 420, freqEnd: 740, wave: 'triangle', gain: 0.34 },
      { startSec: 0.03, durationSec: 0.11, freqStart: 620, freqEnd: 310, wave: 'sine', gain: 0.3 },
    ]),
  );

  // 6. プレイヤー被弾（あいたっ… 下降ワブル音）
  soundManager.registerBuffer(
    'player-hurt',
    'se',
    synthesizeWav(0.28, [
      { startSec: 0, durationSec: 0.12, freqStart: 390, freqEnd: 220, wave: 'softSquare', gain: 0.5 },
      { startSec: 0.11, durationSec: 0.16, freqStart: 250, freqEnd: 145, wave: 'softSquare', gain: 0.48 },
    ]),
  );

  // 7. ケーキ回復（キラキラ〜♪ 上昇アルペジオ）
  soundManager.registerBuffer(
    'heal',
    'se',
    synthesizeWav(0.42, [
      { startSec: 0.0, durationSec: 0.14, freqStart: 523.25, wave: 'sine', gain: 0.45 },
      { startSec: 0.08, durationSec: 0.14, freqStart: 659.25, wave: 'sine', gain: 0.46 },
      { startSec: 0.16, durationSec: 0.16, freqStart: 783.99, wave: 'sine', gain: 0.48 },
      { startSec: 0.24, durationSec: 0.18, freqStart: 1046.5, wave: 'triangle', gain: 0.52 },
    ]),
  );

  // 7b. みかんパワーアップ取得（タララララン♪ 元気な上昇ファンファーレ）
  soundManager.registerBuffer(
    'powerup',
    'se',
    synthesizeWav(0.5, [
      { startSec: 0.0, durationSec: 0.1, freqStart: 587.33, wave: 'triangle', gain: 0.48 },
      { startSec: 0.07, durationSec: 0.1, freqStart: 739.99, wave: 'triangle', gain: 0.5 },
      { startSec: 0.14, durationSec: 0.1, freqStart: 880.0, wave: 'triangle', gain: 0.52 },
      { startSec: 0.21, durationSec: 0.12, freqStart: 1174.66, wave: 'sine', gain: 0.55 },
      { startSec: 0.3, durationSec: 0.2, freqStart: 1479.98, wave: 'sine', gain: 0.5 },
    ]),
  );

  // 7c. ドクターイエロー1UP（王道の明るい上昇チャイム♪）
  soundManager.registerBuffer(
    'one-up',
    'se',
    synthesizeWav(0.62, [
      { startSec: 0.0, durationSec: 0.1, freqStart: 659.25, wave: 'triangle', gain: 0.48 },
      { startSec: 0.08, durationSec: 0.1, freqStart: 783.99, wave: 'triangle', gain: 0.48 },
      { startSec: 0.16, durationSec: 0.1, freqStart: 1318.51, wave: 'triangle', gain: 0.5 },
      { startSec: 0.24, durationSec: 0.1, freqStart: 1046.5, wave: 'triangle', gain: 0.5 },
      { startSec: 0.32, durationSec: 0.1, freqStart: 1174.66, wave: 'triangle', gain: 0.52 },
      { startSec: 0.4, durationSec: 0.22, freqStart: 1567.98, wave: 'sine', gain: 0.56 },
    ]),
  );

  // 8. チェックポイント点灯（ティロリロン♪）
  soundManager.registerBuffer(
    'checkpoint',
    'se',
    synthesizeWav(0.45, [
      { startSec: 0.0, durationSec: 0.11, freqStart: 587.33, wave: 'triangle', gain: 0.48 },
      { startSec: 0.09, durationSec: 0.11, freqStart: 739.99, wave: 'triangle', gain: 0.48 },
      { startSec: 0.18, durationSec: 0.26, freqStart: 880.0, wave: 'sine', gain: 0.55 },
    ]),
  );

  // 9. ステージクリアファンファーレ
  soundManager.registerBuffer(
    'stage-clear',
    'se',
    synthesizeWav(0.95, [
      { startSec: 0.0, durationSec: 0.13, freqStart: 523.25, wave: 'triangle', gain: 0.5 },
      { startSec: 0.12, durationSec: 0.13, freqStart: 659.25, wave: 'triangle', gain: 0.5 },
      { startSec: 0.24, durationSec: 0.13, freqStart: 783.99, wave: 'triangle', gain: 0.52 },
      { startSec: 0.38, durationSec: 0.54, freqStart: 1046.5, wave: 'triangle', gain: 0.58 },
      { startSec: 0.38, durationSec: 0.54, freqStart: 523.25, wave: 'sine', gain: 0.32 },
    ]),
  );

  // 10. UI カーソル移動・決定
  soundManager.registerBuffer(
    'ui-select',
    'se',
    synthesizeWav(0.07, [
      { startSec: 0, durationSec: 0.06, freqStart: 660, freqEnd: 760, wave: 'sine', gain: 0.35 },
    ]),
  );
  soundManager.registerBuffer(
    'ui-confirm',
    'se',
    synthesizeWav(0.18, [
      { startSec: 0, durationSec: 0.08, freqStart: 659.25, wave: 'triangle', gain: 0.42 },
      { startSec: 0.07, durationSec: 0.11, freqStart: 987.77, wave: 'sine', gain: 0.45 },
    ]),
  );

  // ===== BGM ループ音源 =====

  // Title BGM: 優しいオルゴールマーチ (C major, BPM 116, 16拍ループ)
  soundManager.registerBuffer(
    'bgm-title',
    'bgm',
    buildMelodyLoopWav(
      116,
      16,
      [
        // [拍オフセット, 長さ(拍), MIDIノート]
        [0, 1, 72],
        [1, 1, 76],
        [2, 1.5, 79],
        [3.5, 0.5, 76],
        [4, 1, 77],
        [5, 1, 74],
        [6, 2, 72],
        [8, 1, 76],
        [9, 1, 79],
        [10, 1.5, 81],
        [11.5, 0.5, 79],
        [12, 1, 77],
        [13, 1, 74],
        [14, 2, 79],
      ],
      [
        [0, 2, 60],
        [2, 2, 64],
        [4, 2, 65],
        [6, 2, 60],
        [8, 2, 64],
        [10, 2, 57],
        [12, 2, 62],
        [14, 2, 55],
      ],
      'sine',
    ),
  );

  // Stage 1 (Pastel Sky) BGM: 軽快でポップなパステル冒険ループ (F major, BPM 136, 16拍)
  soundManager.registerBuffer(
    'bgm-pastel-sky',
    'bgm',
    buildMelodyLoopWav(
      136,
      16,
      [
        [0, 0.75, 77],
        [1, 0.75, 81],
        [2, 1, 84],
        [3, 0.75, 81],
        [4, 1, 82],
        [5, 0.75, 79],
        [6, 1.75, 77],
        [8, 0.75, 79],
        [9, 0.75, 82],
        [10, 1, 86],
        [11, 0.75, 84],
        [12, 1, 81],
        [13, 1, 79],
        [14, 1.75, 77],
      ],
      [
        [0, 1, 53],
        [1, 1, 60],
        [2, 1, 57],
        [3, 1, 60],
        [4, 1, 58],
        [5, 1, 62],
        [6, 1, 53],
        [7, 1, 60],
        [8, 1, 55],
        [9, 1, 62],
        [10, 1, 58],
        [11, 1, 62],
        [12, 1, 60],
        [13, 1, 55],
        [14, 2, 53],
      ],
      'triangle',
    ),
  );

  // Stage 2 (Dream Twilight) BGM: 星空トワイライトの幻想トイシンセループ (A minor / C major, BPM 126, 16拍)
  soundManager.registerBuffer(
    'bgm-dream-twilight',
    'bgm',
    buildMelodyLoopWav(
      126,
      16,
      [
        [0, 1, 76],
        [1, 1, 79],
        [2, 1.5, 81],
        [3.5, 0.5, 83],
        [4, 1, 84],
        [5, 1, 81],
        [6, 1.8, 79],
        [8, 1, 77],
        [9, 1, 81],
        [10, 1.5, 79],
        [11.5, 0.5, 76],
        [12, 1, 74],
        [13, 1, 76],
        [14, 1.8, 72],
      ],
      [
        [0, 2, 57],
        [2, 2, 64],
        [4, 2, 60],
        [6, 2, 55],
        [8, 2, 53],
        [10, 2, 60],
        [12, 2, 50],
        [14, 2, 55],
      ],
      'sine',
    ),
  );

  // Result BGM: 明るく祝福感のあるクリアジングルループ (G major, BPM 132, 16拍)
  soundManager.registerBuffer(
    'bgm-result',
    'bgm',
    buildMelodyLoopWav(
      132,
      16,
      [
        [0, 1, 79],
        [1, 1, 83],
        [2, 1, 86],
        [3, 1, 83],
        [4, 1.5, 84],
        [5.5, 0.5, 83],
        [6, 1.8, 81],
        [8, 1, 79],
        [9, 1, 81],
        [10, 1, 83],
        [11, 1, 86],
        [12, 1.5, 88],
        [13.5, 0.5, 84],
        [14, 1.8, 86],
      ],
      [
        [0, 2, 55],
        [2, 2, 59],
        [4, 2, 60],
        [6, 2, 62],
        [8, 2, 55],
        [10, 2, 59],
        [12, 2, 60],
        [14, 2, 62],
      ],
      'triangle',
    ),
  );

  // 5. ボス戦 BGM（疾走感のあるマイナー調チップチューン風）
  soundManager.registerBuffer(
    'bgm-boss',
    'bgm',
    buildMelodyLoopWav(
      148,
      16,
      [
        [0, 0.75, 69],
        [1, 0.75, 72],
        [2, 0.75, 76],
        [3, 0.75, 75],
        [4, 1.5, 74],
        [6, 0.75, 72],
        [7, 0.75, 69],
        [8, 0.75, 71],
        [9, 0.75, 74],
        [10, 0.75, 77],
        [11, 0.75, 76],
        [12, 1.5, 79],
        [14, 0.75, 76],
        [15, 0.75, 72],
      ],
      [
        [0, 1, 45],
        [1, 1, 45],
        [2, 1, 48],
        [3, 1, 48],
        [4, 1, 50],
        [5, 1, 50],
        [6, 1, 48],
        [7, 1, 47],
        [8, 1, 47],
        [9, 1, 47],
        [10, 1, 50],
        [11, 1, 50],
        [12, 1, 52],
        [13, 1, 52],
        [14, 1, 48],
        [15, 1, 45],
      ],
      'softSquare',
    ),
  );
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function buildMelodyLoopWav(
  bpm: number,
  totalBeats: number,
  melody: readonly (readonly [number, number, number])[],
  bass: readonly (readonly [number, number, number])[],
  melodyWave: WaveShape,
): ArrayBuffer {
  const secPerBeat = 60 / bpm;
  const totalSec = totalBeats * secPerBeat;
  const notes: ToneNote[] = [];

  for (const [beatStart, beatDur, midi] of melody) {
    const freq = midiToFreq(midi);
    notes.push({
      startSec: beatStart * secPerBeat,
      durationSec: beatDur * secPerBeat,
      freqStart: freq,
      wave: melodyWave,
      gain: 0.28,
      attackSec: 0.015,
    });
    // オルゴール風の高音倍音きらめきを薄く重ねる
    notes.push({
      startSec: beatStart * secPerBeat,
      durationSec: Math.min(0.22, beatDur * secPerBeat * 0.6),
      freqStart: freq * 2,
      wave: 'sine',
      gain: 0.08,
      attackSec: 0.008,
    });
  }

  for (const [beatStart, beatDur, midi] of bass) {
    notes.push({
      startSec: beatStart * secPerBeat,
      durationSec: beatDur * secPerBeat * 0.92,
      freqStart: midiToFreq(midi),
      wave: 'triangle',
      gain: 0.22,
      attackSec: 0.02,
    });
  }

  return synthesizeWav(totalSec, notes);
}

/**
 * 指定されたノート配列を 16-bit モノラル PCM RIFF WAV の ArrayBuffer へレンダリングする。
 */
export function synthesizeWav(
  totalDurationSec: number,
  notes: readonly ToneNote[],
): ArrayBuffer {
  const numSamples = Math.max(64, Math.floor(totalDurationSec * SAMPLE_RATE));
  const mix = new Float32Array(numSamples);

  // 決定論的な簡易ノイズシード
  let noiseSeed = 0x12345678;

  for (const note of notes) {
    const startIdx = Math.max(0, Math.floor(note.startSec * SAMPLE_RATE));
    const lenSamples = Math.max(1, Math.floor(note.durationSec * SAMPLE_RATE));
    const endIdx = Math.min(numSamples, startIdx + lenSamples);

    const f0 = note.freqStart;
    const f1 = note.freqEnd ?? f0;
    const gain = note.gain ?? 0.5;
    const wave = note.wave ?? 'sine';
    const attackSamples = Math.max(
      1,
      Math.floor((note.attackSec ?? 0.008) * SAMPLE_RATE),
    );

    let phase = 0;

    for (let i = startIdx; i < endIdx; i++) {
      const localIdx = i - startIdx;
      const progress = localIdx / lenSamples;
      const freq = f0 + (f1 - f0) * progress;

      phase += (Math.PI * 2 * freq) / SAMPLE_RATE;

      let sample = 0;
      if (wave === 'sine') {
        sample = Math.sin(phase);
      } else if (wave === 'triangle') {
        const norm = (phase / (Math.PI * 2)) % 1;
        sample = 4 * Math.abs(norm - 0.5) - 1;
      } else if (wave === 'softSquare') {
        sample = Math.tanh(Math.sin(phase) * 2.2);
      } else {
        noiseSeed ^= noiseSeed << 13;
        noiseSeed ^= noiseSeed >>> 17;
        noiseSeed ^= noiseSeed << 5;
        sample = ((noiseSeed & 0xffff) / 32768 - 1) * (1 - progress * 0.4);
      }

      // クリックノイズを防ぐ滑らかなアタック＆ディケイ包絡線
      const attackEnv = Math.min(1, localIdx / attackSamples);
      const releaseEnv = Math.pow(1 - progress, 1.35);
      mix[i]! += sample * gain * attackEnv * releaseEnv;
    }
  }

  // WAV ヘッダ (44 bytes) + 16-bit PCM データ生成
  const dataByteLen = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, 1, true); // Mono = 1 channel
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLen, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, mix[i]!));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(44 + i * 2, int16, true);
  }

  return buffer;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
