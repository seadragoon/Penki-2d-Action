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
          'しかし『伝説のみかん』は見当たらず、代わりに光る剣を見つけた。',
        background: 'castle-interior',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'あれれ？ 伝説のみかんはないみたい……\nでも、すごくかっこいい『剣』を見つけたよ！',
        background: 'castle-interior',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'えいっ、やあっ、てやーっ！\nわぁ、3連撃もできてすごく戦いやすくなったよ！',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
      {
        type: 'narration',
        text:
          'お城の窓から下をのぞくと……\n' +
          '緑がいっぱいに広がる『もりもりフォレスト』が見えた！',
        background: 'dream-twilight',
        prop: 'sparkle-map',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'あの森の中に、伝説のみかんがあるかも！\nよーし、新しい剣といっしょに『もりもりフォレスト』へしゅっぱーつ！',
        background: 'dream-twilight',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'determined' },
        ],
      },
    ],
  },

  'world2-clear': {
    id: 'world2-clear',
    defaultBackground: 'castle-interior',
    defaultBgm: 'bgm-result',
    steps: [
      {
        type: 'narration',
        title: 'ワールド2 クリア！',
        text:
          'もりもりフォレストの大ボスを撃破したぺんき！\n' +
          'お宝の箱を開けると、真っ赤でツヤツヤした実が入っていた。',
        background: 'castle-interior',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'ぷぇ！ 真っ赤でツヤツヤしてる！\nもしかして、これが伝説のみかん！？ いただきまーす！',
        background: 'castle-interior',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: '……ぷぇっ！？ か、からーーい！！ ボワッ！！\nこれ、みかんじゃなくて『唐辛子』だぁ〜！！',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'narration',
        text:
          'あまりの辛さに、ぺんきは口から『火炎』を\n' +
          '吹けるようになってしまった！\n' +
          'そのとき、遠くに真っ白な雪山が見えて……。',
        background: 'dream-twilight',
        prop: 'sparkle-map',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'ふぅ〜びっくりした！ でも火が吹けるなら寒いところもへっちゃらだね！\nつぎは『ひんやりスノー山』へしゅっぱーつ！',
        background: 'dream-twilight',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'determined' },
        ],
      },
    ],
  },

  'world3-clear': {
    id: 'world3-clear',
    defaultBackground: 'castle-interior',
    defaultBgm: 'bgm-result',
    steps: [
      {
        type: 'narration',
        title: 'ワールド3 クリア！',
        text:
          '火炎のパワーでひんやりスノー山の大ボスを撃破！\n' +
          '氷の宝箱の中には、オレンジ色に光るお宝が入っていた。',
        background: 'castle-interior',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'おおっ！ 今度こそオレンジ色だ！\n伝説のみかん、見ーつけたっ！ パクッ！',
        background: 'castle-interior',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'キーン！！ つ、つめたーーーい！！\nこれ、みかんじゃなくて『冷たいアイス』だぁ〜！！',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'narration',
        text:
          'あまりの冷たさに、ぺんきは敵をカチンコチンに凍らせる\n' +
          '『氷攻撃』を覚えてしまった！\n' +
          '雪山の向こうには、広大な砂漠が広がっている。',
        background: 'dream-twilight',
        prop: 'sparkle-map',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'うぅ〜頭がキーンとしたけど、ひんやりパワーが手に入ったよ！\n暑そうな『からからデザート』もこれなら平気だね！ しゅっぱーつ！',
        background: 'dream-twilight',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'determined' },
        ],
      },
    ],
  },

  'world4-clear': {
    id: 'world4-clear',
    defaultBackground: 'castle-interior',
    defaultBgm: 'bgm-result',
    steps: [
      {
        type: 'narration',
        title: 'ワールド4 クリア！',
        text:
          '氷のパワーでからからデザートの遺跡を大突破！\n' +
          '最奥の台座に、黄色くて丸い果実がちょこんと置かれていた。',
        background: 'castle-interior',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: '丸くてツヤツヤ、いいにおい……！\n今度こそ伝説のみかんだよね！ もぐっ！',
        background: 'castle-interior',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'す、すっぱーーーい！！ ビリビリッ！！\nこれ『酸っぱいレモン』じゃないかぁ〜！！',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'narration',
        text:
          'あまりの酸っぱさに全身がしびれ、\n' +
          'ぺんきは『電気攻撃』を使えるようになってしまった！\n' +
          '砂漠を抜けると、キラキラ光る青い海が見えてきた。',
        background: 'pastel-sky',
        prop: 'sparkle-map',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'まだほっぺがビリビリするよ〜！\nでも、この電気パワーがあれば……つぎは『ぷかぷかオーシャン』へしゅっぱーつ！',
        background: 'pastel-sky',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'determined' },
        ],
      },
    ],
  },

  'world5-clear': {
    id: 'world5-clear',
    defaultBackground: 'castle-interior',
    defaultBgm: 'bgm-result',
    steps: [
      {
        type: 'narration',
        title: 'ワールド5 クリア！',
        text:
          '電気のパワーでぷかぷかオーシャンのお城をクリア！\n' +
          'しかし、ここにも伝説のみかんは見当たらない……\n' +
          '代わりに海の秘宝が、ぺんきの剣に吸い込まれていく！',
        background: 'castle-interior',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'わわっ！？ ぺんきの剣がキラキラ光りだしたよ！\n……えいっ！ わぁ、遠くまで『斬撃』が飛んでいくー！！',
        background: 'castle-interior',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'narration',
        text:
          '剣がパワーアップして『斬撃飛ばし』を習得した！\n' +
          'すると海の向こうから、とびきり甘くて\n' +
          'おいしそうな香りがただよってきた！',
        background: 'dream-twilight',
        prop: 'sparkle-map',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'くんくん……この甘〜い香り、ぜったいあそこだ！\n最後の大冒険、『あまあまスイーツ国』へしゅっぱーつ！',
        background: 'dream-twilight',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
    ],
  },

  ending: {
    id: 'ending',
    defaultBackground: 'castle-interior',
    defaultBgm: 'bgm-result',
    steps: [
      {
        type: 'narration',
        title: 'エンディング 〜ついに見つけた！〜',
        text:
          '剣と火・氷・電気のすべてを駆使して、\n' +
          'あまあまスイーツ国の大ボスをついに撃破！\n' +
          'お城のてっぺんには、巨大なショートケーキがそびえ立っていた。',
        background: 'castle-interior',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'わぁぁ〜！ おっきなケーキ！！\n……あっ！！ てっぺんでキラッと光ってるあれは……！',
        background: 'castle-interior',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'surprised' },
        ],
      },
      {
        type: 'narration',
        text:
          'ケーキのいちばんてっぺんでまぶしく輝いていたのは、\n' +
          'ずっと探し求めていた『伝説のみかん』だった！',
        background: 'pastel-sky',
        prop: 'legend-mikan',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'ついに見つけたよ、『伝説のみかん』！！\nいただきまーす……もぐもぐ……っ！！',
        background: 'pastel-sky',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
        prop: 'legend-mikan',
      },
      {
        type: 'dialogue',
        speakerName: 'ぺんき',
        speakerSlot: 'center',
        text: 'あまーい！！ ほっぺがとろけそうだよ〜！！\nいろんな世界を冒険して、ほんとうによかったな〜！',
        background: 'pastel-sky',
        characters: [
          { id: 'penki', slot: 'center', facing: 1, emotion: 'happy' },
        ],
      },
      {
        type: 'narration',
        title: '〜 THE END 〜',
        text:
          'こうして、みかん大好きなぺんきのふわふわ大冒険は、\n' +
          '最高に甘くてハッピーな結末を迎えたのでした。\n' +
          'あそんでくれてありがとう！',
        background: 'night-stars',
        prop: 'legend-mikan',
      },
    ],
  },
};

/** ストーリーIDから台本データを取得する */
export function getStoryScript(id: StoryId): StoryScript {
  return STORY_SCRIPTS[id];
}
