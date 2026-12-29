import { Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import { getPlayerTextures } from '../assets/playerAssets';
import {
  PenguinSpriteVisual,
  PlaceholderPenguinVisual,
  type ICharacterVisual,
} from '../entities/PlayerVisual';
import type { StoryCharacterId, StoryEmotion } from './StoryTypes';

/** ストーリー画面での正面スプライト表示高さ (px) */
const STORY_FRONT_HEIGHT = 192;

/**
 * ストーリー画面（ADV表示）用のキャラクター描画アダプター。
 * - `penki` は正面絵（`penki_front.png`）を優先表示し、未ロード時は横向きスプライトまたは仮グラフィックへフォールバックする。
 * - 感情（emotion）に応じたぴょこぴょこ跳ね・首かしげ・感情マーク（！ / ♪ / ★）を添える。
 * - 将来、別キャラクターや専用立ち絵PNGを増やす際はここに分岐を追加する。
 */
export class StoryCharacterView {
  public readonly container = new Container();

  private readonly shadow = new Graphics();
  private readonly bodyHolder = new Container();
  private readonly emotionBadge: Text;
  private readonly frontSprite: Sprite | null = null;
  private readonly frontBaseScale: number = 1;
  private readonly fallbackVisual: ICharacterVisual | null = null;

  private facing: 1 | -1 = 1;
  private emotion: StoryEmotion = 'normal';
  private isSpeaking = true;
  private animTime = 0;

  constructor(_characterId: StoryCharacterId) {
    // 足元のやわらかい影
    this.shadow.ellipse(0, 0, 62, 17).fill({ color: 0x0f172a, alpha: 0.22 });
    this.container.addChild(this.shadow);

    const textures = getPlayerTextures();
    if (textures?.front) {
      const sprite = new Sprite(textures.front);
      sprite.anchor.set(0.5, 1);
      const texH = Math.max(1, textures.front.height);
      this.frontBaseScale = STORY_FRONT_HEIGHT / texH;
      sprite.scale.set(this.frontBaseScale);
      sprite.position.set(0, 6);
      this.frontSprite = sprite;
      this.bodyHolder.addChild(sprite);
    } else {
      const visual = textures
        ? new PenguinSpriteVisual(textures, 164)
        : new PlaceholderPenguinVisual();
      if (!textures) {
        visual.view.scale.set(2.15);
      }
      this.fallbackVisual = visual;
      this.bodyHolder.addChild(visual.view);
    }

    this.container.addChild(this.bodyHolder);

    // 感情アイコン（! / ♪ / ★）
    this.emotionBadge = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 36,
        fontWeight: 'bold',
        fill: 0xfacc15,
        stroke: { color: 0x7c2d12, width: 5 },
      }),
    });
    this.emotionBadge.anchor.set(0.5);
    this.emotionBadge.position.set(74, -172);
    this.emotionBadge.visible = false;
    this.container.addChild(this.emotionBadge);
  }

  /** 向き・感情・話者ハイライトを設定する */
  public configure(options: {
    facing: 1 | -1;
    emotion: StoryEmotion;
    isSpeaking: boolean;
  }): void {
    this.facing = options.facing;
    this.emotion = options.emotion;
    this.isSpeaking = options.isSpeaking;
    this.animTime = 0;

    // 非話者は少し控えめに表示（将来複数キャラが登場した際にも見やすく）
    this.container.alpha = this.isSpeaking ? 1 : 0.72;

    if (this.emotion === 'surprised') {
      this.emotionBadge.text = '！';
      this.emotionBadge.style.fill = 0xfef08a;
      this.emotionBadge.visible = true;
    } else if (this.emotion === 'happy') {
      this.emotionBadge.text = '♪';
      this.emotionBadge.style.fill = 0xf9a8d4;
      this.emotionBadge.visible = true;
    } else if (this.emotion === 'determined') {
      this.emotionBadge.text = '★';
      this.emotionBadge.style.fill = 0x38bdf8;
      this.emotionBadge.visible = true;
    } else {
      this.emotionBadge.visible = false;
    }
  }

  /** 毎フレームのアニメーション更新 */
  public update(dt: number): void {
    this.animTime += dt;

    let offsetY = 0;
    let fakeVy = 0;
    let state: 'idle' | 'jump' | 'fall' = 'idle';
    let tilt = 0;
    let stretchX = 1;
    let stretchY = 1;

    if (this.isSpeaking) {
      if (this.emotion === 'happy' || this.emotion === 'determined') {
        // 楽しそうにぴょこぴょこ跳ねる＋軽い揺れ
        const cycle = this.animTime % 1.1;
        if (cycle < 0.42) {
          const t = cycle / 0.42;
          const jumpSin = Math.sin(t * Math.PI);
          offsetY = -jumpSin * 24;
          fakeVy = t < 0.5 ? -220 : 220;
          state = t < 0.5 ? 'jump' : 'fall';
          stretchX = 1 - jumpSin * 0.04;
          stretchY = 1 + jumpSin * 0.05;
        }
        tilt = Math.sin(this.animTime * 4.2) * (this.emotion === 'happy' ? 0.045 : 0.02);
      } else if (this.emotion === 'surprised') {
        // 登場直後にびくっと小ジャンプ
        if (this.animTime < 0.34) {
          const t = this.animTime / 0.34;
          const jumpSin = Math.sin(t * Math.PI);
          offsetY = -jumpSin * 28;
          fakeVy = t < 0.5 ? -240 : 240;
          state = t < 0.5 ? 'jump' : 'fall';
          stretchX = 1 - jumpSin * 0.05;
          stretchY = 1 + jumpSin * 0.06;
        } else {
          offsetY = -Math.abs(Math.sin(this.animTime * 4.5)) * 4;
        }
      } else {
        offsetY = -Math.abs(Math.sin(this.animTime * 3.2)) * 5;
        tilt = Math.sin(this.animTime * 2.2) * 0.02;
      }
    }

    this.bodyHolder.y = offsetY;
    this.shadow.scale.set(Math.max(0.76, 1 + offsetY * 0.008));

    if (this.frontSprite) {
      this.frontSprite.rotation = tilt;
      this.frontSprite.scale.set(
        this.frontBaseScale * stretchX,
        this.frontBaseScale * stretchY,
      );
    }

    if (this.emotionBadge.visible) {
      this.emotionBadge.y = -172 + offsetY * 0.5 + Math.sin(this.animTime * 6) * 4;
    }

    this.fallbackVisual?.update(
      {
        facing: this.facing,
        vx: 0,
        vy: fakeVy,
        grounded: state === 'idle',
        state,
      },
      dt,
    );
  }
}
