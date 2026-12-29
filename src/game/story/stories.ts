import type { StoryId, StoryScript } from './StoryTypes';

/**
 * ゲーム内で再生されるストーリー台本一覧。
 * セリフ・あらすじの調整やマップ2以降のストーリー追加はここを編集する。
 */
export const STORY_SCRIPTS: Record<StoryId, StoryScript> = {
  opening: {
    id: 'opening',
    defaultBackground: 'night-stars',
    defaultBgm: 'bgm-title',
    steps: [
      {
        type: 'narration',
        title: 'プロローグ 〜伝説のみかん〜',
        text:
          'この世界のどこかに、\n' +
          'ひと口食べるとほっぺがとろけるほど甘い\n' +
          '『伝説のみかん』が眠っているという……。',
        background: 'night-stars',
        prop: 'legend-mikan',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'えっ！？ 世界のどこかに\n『伝説のみかん』があるんだって！？',
        background: 'pastel-sky',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'ぺんきは、みかんがだいすきなんだ！\nこれはもう、さがしに行くしかないよね！',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'まずは目の前の『ふわふわランド』から出発だ！\n待っててね、伝説のみかん〜！',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'determined' },
        ],
      },
      {
        type: 'narration',
        text: 'こうして、みかん大好きなぺんきの\nふわふわ大冒険がはじまった！',
        background: 'pastel-sky',
        prop: 'legend-mikan',
      },
    ],
  },

  'world1-clear': {
    id: 'world1-clear',
    defaultBackground: 'castle-interior',
    defaultBgm: 'bgm-result',
    steps: [
      {
        type: 'narration',
        title: 'ワールド1 クリア！',
        text:
          'おおぞら雲のお城の大ボスを\n' +
          'みごと撃破したぺんき！\n' +
          'しかし、お城の奥を探しても『伝説のみかん』は見当たらない……。',
        background: 'castle-interior',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'ふぅ〜、強かった……！\nあれ？ でも、伝説のみかんはどこにもないみたい……。',
        background: 'castle-interior',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'narration',
        text:
          'そのとき、お城の窓から遠くの空をながめると……\n' +
          '雲の向こうに、あたらしい不思議な大地が見えた！',
        background: 'dream-twilight',
        prop: 'sparkle-map',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'あっちの島に、伝説のみかんのヒントがあるかも！\nよーし、つぎのマップへしゅっぱーつ！',
        background: 'dream-twilight',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
    ],
  },
};

/** ストーリーIDから台本データを取得する */
export function getStoryScript(id: StoryId): StoryScript {
  return STORY_SCRIPTS[id];
}
