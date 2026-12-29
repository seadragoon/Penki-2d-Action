import type { GameBgmId } from '../audio/gameSounds';

/** ゲーム内で再生するストーリーの識別子 */
export type StoryId =
  | 'opening'
  | 'world1-clear'
  | 'world2-clear'
  | 'world3-clear'
  | 'world4-clear'
  | 'world5-clear'
  | 'ending';

/** ストーリー背景テーマの識別子 */
export type StoryBackgroundId =
  | 'pastel-sky'
  | 'dream-twilight'
  | 'castle-interior'
  | 'night-stars';

/** ストーリー画面に配置できるキャラクター識別子（将来の拡張対応） */
export type StoryCharacterId = 'penki';

/** キャラクターの配置スロット */
export type StoryCharacterSlot = 'left' | 'center' | 'right';

/** キャラクターの感情・リアクション演出 */
export type StoryEmotion = 'normal' | 'happy' | 'surprised' | 'determined';

/** ストーリー画面の吹き出し付近や中央に添える小さな挿絵アイコン */
export type StoryPropId = 'legend-mikan' | 'sparkle-map';

/** 会話ステップに配置する1キャラクター分の定義 */
export interface StoryCharacterPlacement {
  id: StoryCharacterId;
  slot: StoryCharacterSlot;
  /** 向き（1: 右向き / -1: 左向き） */
  facing?: 1 | -1;
  emotion?: StoryEmotion;
}

/** パターンA：あらすじ文章（ナレーション）ステップ */
export interface NarrationStep {
  type: 'narration';
  /** 章見出し・サブタイトル（任意） */
  title?: string;
  /** あらすじ本文（改行可） */
  text: string;
  /** 背景テーマ（省略時は直前ステップまたはデフォルトを引き継ぐ） */
  background?: StoryBackgroundId;
  /** BGM切替（省略時は直前BGMを継続） */
  bgm?: GameBgmId;
  /** 任意のワンポイント小道具（例: 伝説のみかん） */
  prop?: StoryPropId;
}

/** パターンB：キャラクター表示＋吹き出しコメントステップ */
export interface DialogueStep {
  type: 'dialogue';
  /** 吹き出しのラベルに表示する話者名 */
  speakerName: string;
  /** 吹き出しのしっぽを向けるキャラクター位置 */
  speakerSlot: StoryCharacterSlot;
  /** セリフ本文（改行可） */
  text: string;
  /** 画面上に表示するキャラクター一覧 */
  characters: StoryCharacterPlacement[];
  /** 背景テーマ（省略時は直前ステップまたはデフォルトを引き継ぐ） */
  background?: StoryBackgroundId;
  /** BGM切替（省略時は直前BGMを継続） */
  bgm?: GameBgmId;
  /** 任意のワンポイント小道具 */
  prop?: StoryPropId;
}

/** ストーリーを構成する1ページ分のステップ */
export type StoryStep = NarrationStep | DialogueStep;

/** 1本分のストーリー台本データ */
export interface StoryScript {
  id: StoryId;
  /** デフォルトの背景テーマ */
  defaultBackground: StoryBackgroundId;
  /** ストーリー開始時のデフォルト BGM */
  defaultBgm: GameBgmId;
  /** 順番に再生するステップ一覧 */
  steps: StoryStep[];
}
