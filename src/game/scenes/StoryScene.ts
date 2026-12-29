import { CanvasTextMetrics, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { Game } from '../../engine/core/Game';
import { Scene } from '../../engine/core/Scene';
import { getItemTextures } from '../assets/itemAssets';
import type { GameBgmId } from '../audio/gameSounds';
import { getStoryScript } from '../story/stories';
import { StoryCharacterView } from '../story/StoryCharacterView';
import type {
  DialogueStep,
  NarrationStep,
  StoryBackgroundId,
  StoryCharacterSlot,
  StoryId,
  StoryPropId,
  StoryScript,
} from '../story/StoryTypes';
import { PopButton } from '../ui/PopButton';

export interface StorySceneOptions {
  /** 再生するストーリーID（script を直接渡す場合は省略可） */
  storyId?: StoryId;
  /** 任意の台本データ（テストやカスタムイベント用） */
  script?: StoryScript;
  /** ストーリー終了またはスキップ完了時に呼ばれる遷移コールバック */
  onComplete: () => void;
}

/** 1秒あたりのタイプライター表示文字数 */
const CHARS_PER_SECOND = 16;

const SLOT_X_RATIO: Record<StoryCharacterSlot, number> = {
  left: 0.25,
  center: 0.5,
  right: 0.75,
};

/**
 * あらすじ文章（ナレーション）とキャラクター＋吹き出し会話の2パターンを
 * タップ／決定キーで読み進めるアドベンチャー風ストーリーシーン。
 */
export class StoryScene extends Scene {
  private readonly game: Game;
  private readonly script: StoryScript;
  private readonly onCompleteCallback: () => void;

  private readonly bgLayer = new Container();
  private readonly tapArea = new Graphics();
  private readonly stageContentLayer = new Container();
  private readonly narrationLayer = new Container();
  private readonly dialogueLayer = new Container();
  private readonly characterLayer = new Container();
  private readonly uiLayer = new Container();

  /** 背景要素 */
  private readonly bgGraphics = new Graphics();
  private readonly driftingClouds: Array<{ graphic: Graphics; speed: number }> = [];
  private activeBackground: StoryBackgroundId | null = null;
  private activeBgm: GameBgmId | null = null;

  /** あらすじ（narration）用要素 */
  private readonly narrationCard = new Graphics();
  private readonly narrationTitleBg = new Graphics();
  private readonly narrationTitleText: Text;
  private readonly narrationBodyStyle: TextStyle;
  private readonly narrationBodyContainer = new Container();
  private narrationLines: Array<{ textObj: Text; fullLine: string }> = [];
  private readonly narrationPropHolder = new Container();

  /** 会話（dialogue）用要素 */
  private readonly speechBubbleBg = new Graphics();
  private readonly speakerBadgeBg = new Graphics();
  private readonly speakerNameText: Text;
  private readonly dialogueBodyText: Text;
  private activeCharacters: StoryCharacterView[] = [];

  /** 共通UI */
  private readonly progressText: Text;
  private readonly nextPromptText: Text;
  private skipBtn!: PopButton;

  /** 進行ステート */
  private stepIndex = 0;
  private fullText = '';
  private shownChars = 0;
  private charTimer = 0;
  private animTime = 0;
  private stepFadeAlpha = 0;
  private completed = false;
  private lastTouchMode = false;

  constructor(game: Game, options: StorySceneOptions) {
    super();
    this.game = game;
    this.script = options.script ?? getStoryScript(options.storyId ?? 'opening');
    this.onCompleteCallback = options.onComplete;

    this.narrationTitleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 22,
        fontWeight: 'bold',
        letterSpacing: 1.5,
        fill: 0xffffff,
      }),
    });
    this.narrationTitleText.anchor.set(0.5);

    this.narrationBodyStyle = new TextStyle({
      fontFamily: 'sans-serif',
      fontSize: 27,
      fontWeight: 'bold',
      align: 'left',
      lineHeight: 46,
      fill: 0x1e293b,
      wordWrap: true,
      wordWrapWidth: 800,
    });

    this.speakerNameText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0xffffff,
      }),
    });
    this.speakerNameText.anchor.set(0.5);

    this.dialogueBodyText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 27,
        fontWeight: 'bold',
        align: 'left',
        lineHeight: 44,
        fill: 0x1e293b,
        wordWrap: true,
        wordWrapWidth: 740,
      }),
    });
    this.dialogueBodyText.anchor.set(0, 0);

    this.progressText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 15,
        fontWeight: 'bold',
        fill: 0xffffff,
      }),
    });
    this.progressText.anchor.set(0.5);

    this.nextPromptText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 16,
        fontWeight: 'bold',
        fill: 0xffffff,
        stroke: { color: 0x0f172a, width: 4 },
      }),
    });
    this.nextPromptText.anchor.set(0.5);
  }

  /** 再生中のストーリーID */
  public get storyId(): StoryId {
    return this.script.id;
  }

  /** 現在のステップ番号（0始まり） */
  public get currentStepIndex(): number {
    return this.stepIndex;
  }

  /** 全ステップ数 */
  public get totalSteps(): number {
    return this.script.steps.length;
  }

  /** 現在ステップの全文表示が完了しているか */
  public get isCurrentStepTextComplete(): boolean {
    return this.shownChars >= this.fullText.length;
  }

  /** 現在画面に表示されているテキスト（テスト確認用） */
  public get visibleText(): string {
    return this.fullText.slice(0, this.shownChars);
  }

  /** ストーリーが完了（またはスキップ）済みか */
  public get isCompleted(): boolean {
    return this.completed;
  }

  public onEnter(): void {
    this.game.touch.setGameplayControlsVisible(false);
    this.game.input.clearAll();
    this.game.sound?.setBgmDucked(false);

    this.buildBaseLayout();

    if (this.script.steps.length === 0) {
      this.finishStory();
      return;
    }

    this.applyStep(0);
  }

  public fixedUpdate(dt: number): void {
    if (this.completed) return;

    const { input, touch } = this.game;
    this.animTime += dt;

    if (touch.isTouchDevice !== this.lastTouchMode) {
      this.lastTouchMode = touch.isTouchDevice;
      this.updateNextPromptLabel();
    }

    // 背景の雲アニメーション
    for (const cloud of this.driftingClouds) {
      cloud.graphic.x += cloud.speed * dt;
      if (cloud.graphic.x > this.game.width + 140) {
        cloud.graphic.x = -140;
      }
    }

    // ステップ切替時の軽いフェードイン
    if (this.stepFadeAlpha < 1) {
      this.stepFadeAlpha = Math.min(1, this.stepFadeAlpha + dt * 5.5);
      this.stageContentLayer.alpha = this.stepFadeAlpha;
    }

    // 小道具（伝説のみかん等）のふわふわ浮遊演出
    if (this.narrationPropHolder.visible) {
      this.narrationPropHolder.y = 228 + Math.sin(this.animTime * 3.4) * 7;
    }

    // キャラクターの待機・感情アニメーション更新
    for (const charView of this.activeCharacters) {
      charView.update(dt);
    }

    // タイプライター文字送り
    if (!this.isCurrentStepTextComplete) {
      this.charTimer += dt;
      const charsToAdd = Math.floor(this.charTimer * CHARS_PER_SECOND);
      if (charsToAdd > 0) {
        this.charTimer -= charsToAdd / CHARS_PER_SECOND;
        this.shownChars = Math.min(this.fullText.length, this.shownChars + charsToAdd);
        this.refreshDisplayedText();
      }
    }

    // 「つぎへ」インジケーターの点滅
    if (this.isCurrentStepTextComplete) {
      this.nextPromptText.visible = true;
      this.nextPromptText.alpha = 0.6 + Math.sin(this.animTime * 5.2) * 0.4;
      this.nextPromptText.y = this.game.height - 34 + Math.sin(this.animTime * 5.2) * 3;
    } else {
      this.nextPromptText.visible = false;
    }

    // ミュート切替
    if (input.isJustPressed('toggleMute')) {
      this.game.sound?.toggleMute();
    }

    // スキップ（Esc / back）
    if (input.isJustPressed('back')) {
      this.skip();
      return;
    }

    // 次へ進む（Enter / Space / Z）
    if (input.isJustPressed('confirm') || input.isJustPressed('jump')) {
      this.advance();
    }
  }

  /**
   * 進行入力（画面タップ・決定キー共通）：
   * - 文字送り中なら全文を一気に表示
   * - 全文表示済みなら次のステップへ進む（最終ステップなら終了）
   */
  public advance(): void {
    if (this.completed) return;

    if (!this.isCurrentStepTextComplete) {
      this.shownChars = this.fullText.length;
      this.refreshDisplayedText();
      return;
    }

    this.game.sound?.playSe('ui-select');
    const nextIndex = this.stepIndex + 1;
    if (nextIndex >= this.script.steps.length) {
      this.finishStory();
      return;
    }

    this.applyStep(nextIndex);
  }

  /** ストーリーをスキップして即座に終了コールバックを実行する */
  public skip(): void {
    if (this.completed) return;
    this.game.sound?.playSe('ui-confirm');
    this.finishStory();
  }

  private finishStory(): void {
    if (this.completed) return;
    this.completed = true;
    this.onCompleteCallback();
  }

  private buildBaseLayout(): void {
    const w = this.game.width;
    const h = this.game.height;

    this.bgLayer.addChild(this.bgGraphics);

    // 画面全体のタップ受付領域（スキップボタンより背面に配置）
    this.tapArea.rect(0, 0, w, h).fill({ color: 0x000000, alpha: 0.001 });
    this.tapArea.eventMode = 'static';
    this.tapArea.cursor = 'pointer';
    this.tapArea.on('pointertap', () => {
      this.advance();
    });

    // あらすじレイヤー
    this.narrationLayer.addChild(
      this.narrationCard,
      this.narrationTitleBg,
      this.narrationTitleText,
      this.narrationPropHolder,
      this.narrationBodyContainer,
    );

    // 会話レイヤー
    this.dialogueLayer.addChild(
      this.characterLayer,
      this.speechBubbleBg,
      this.speakerBadgeBg,
      this.speakerNameText,
      this.dialogueBodyText,
    );

    this.stageContentLayer.addChild(this.narrationLayer, this.dialogueLayer);

    // 左上ページ番号ピル
    const progressBg = new Graphics();
    progressBg
      .roundRect(24, 22, 92, 34, 17)
      .fill({ color: 0x0f172a, alpha: 0.52 })
      .stroke({ color: 0xffffff, width: 2, alpha: 0.45 });
    this.progressText.position.set(70, 39);

    // 右上スキップボタン
    this.skipBtn = new PopButton({
      label: 'スキップ ▶▶',
      width: 156,
      height: 42,
      fontSize: 15,
      variant: 'ghost',
      onClick: () => this.skip(),
    });
    this.skipBtn.view.position.set(w - 98, 40);

    // 下部「つぎへ」ガイド
    this.nextPromptText.position.set(w * 0.5, h - 34);
    this.lastTouchMode = this.game.touch.isTouchDevice;
    this.updateNextPromptLabel();

    this.uiLayer.addChild(
      progressBg,
      this.progressText,
      this.skipBtn.view,
      this.nextPromptText,
    );

    this.root.addChild(
      this.bgLayer,
      this.stageContentLayer,
      this.tapArea,
      this.uiLayer,
    );
  }

  private applyStep(index: number): void {
    const step = this.script.steps[index];
    if (!step) return;

    this.stepIndex = index;
    this.fullText = step.text;
    this.shownChars = 0;
    this.charTimer = 0;
    this.stepFadeAlpha = 0.2;
    this.stageContentLayer.alpha = this.stepFadeAlpha;

    // 背景テーマ更新
    const nextBg = step.background ?? this.activeBackground ?? this.script.defaultBackground;
    if (nextBg !== this.activeBackground) {
      this.activeBackground = nextBg;
      this.renderBackground(nextBg);
    }

    // BGM更新
    const nextBgm = step.bgm ?? this.activeBgm ?? this.script.defaultBgm;
    if (nextBgm !== this.activeBgm) {
      this.activeBgm = nextBgm;
      this.game.sound?.playBgm(nextBgm);
    }

    // 進捗表示
    this.progressText.text = `${index + 1} / ${this.script.steps.length}`;
    this.updateNextPromptLabel();

    // パターン別レイアウト切替
    if (step.type === 'narration') {
      this.setupNarrationStep(step);
    } else {
      this.setupDialogueStep(step);
    }

    this.refreshDisplayedText();
  }

  private setupNarrationStep(step: NarrationStep): void {
    this.narrationLayer.visible = true;
    this.dialogueLayer.visible = false;
    this.clearCharacters();

    const cx = this.game.width * 0.5;
    const cy = this.game.height * 0.5;
    const cardW = 920;
    const cardH = step.prop ? 410 : 320;
    const cardX = cx - cardW * 0.5;
    const cardY = cy - cardH * 0.5 + 10;

    // 絵本風パステルカード
    this.narrationCard.clear();
    this.narrationCard
      .roundRect(cardX, cardY + 8, cardW, cardH, 30)
      .fill({ color: 0x0f172a, alpha: 0.22 });
    this.narrationCard
      .roundRect(cardX, cardY, cardW, cardH, 30)
      .fill({ color: 0xfffbeb, alpha: 0.95 })
      .stroke({ color: 0xf9a8d4, width: 5 });
    // 内側の飾り枠
    this.narrationCard
      .roundRect(cardX + 14, cardY + 14, cardW - 28, cardH - 28, 22)
      .stroke({ color: 0xfde68a, width: 2.5, alpha: 0.9 });

    // 見出しリボン（任意）
    this.narrationTitleBg.clear();
    if (step.title) {
      const badgeW = Math.max(300, step.title.length * 24 + 68);
      this.narrationTitleBg
        .roundRect(cx - badgeW * 0.5, cardY - 26, badgeW, 50, 25)
        .fill(0xf472b6)
        .stroke({ color: 0xffffff, width: 3.5 });
      this.narrationTitleText.text = step.title;
      this.narrationTitleText.position.set(cx, cardY - 1);
      this.narrationTitleText.visible = true;
    } else {
      this.narrationTitleText.visible = false;
    }

    // 小道具アイコン（任意）
    this.renderNarrationProp(step.prop);
    this.narrationPropHolder.position.set(cx, cardY + 96);

    // 本文テキスト：各行の最終幅・全体高さから座標を事前固定し、文字送り中に横・縦ズレしない中央揃えを実現
    const bodyCenterY = step.prop ? cardY + cardH * 0.66 : cardY + cardH * 0.52;
    this.buildFixedCenteredNarrationLines(step.text, cx, bodyCenterY);
  }

  /**
   * 全文のメトリクスから各行の最終位置（中央揃え時の左端X・行Y）を事前確定して生成する。
   * 文字送り中に1文字ずつ増えても横方向・縦方向に一切ズレない。
   */
  private buildFixedCenteredNarrationLines(text: string, centerX: number, centerY: number): void {
    const removed = this.narrationBodyContainer.removeChildren();
    for (const child of removed) {
      child.destroy();
    }
    this.narrationLines = [];

    const { lines, lineWidths, lineHeight } = this.measureNarrationLines(text);
    const totalHeight = lines.length * lineHeight;
    const startY = centerY - totalHeight * 0.5;

    for (let i = 0; i < lines.length; i++) {
      const fullLine = lines[i] ?? '';
      const lineWidth = lineWidths[i] ?? 0;
      const lineText = new Text({
        text: '',
        style: this.narrationBodyStyle,
      });
      lineText.anchor.set(0, 0);
      lineText.position.set(centerX - lineWidth * 0.5, startY + i * lineHeight);
      this.narrationBodyContainer.addChild(lineText);
      this.narrationLines.push({ textObj: lineText, fullLine });
    }
  }

  /**
   * ブラウザ環境では PixiJS CanvasTextMetrics でピクセル精度の行分割・行幅を計測し、
   * テスト環境（CanvasRenderingContext2D 非対応）では安全なフォールバック計測を行う。
   */
  private measureNarrationLines(text: string): {
    lines: string[];
    lineWidths: number[];
    lineHeight: number;
  } {
    const fallbackLineHeight = this.narrationBodyStyle.lineHeight || 46;
    if (typeof CanvasRenderingContext2D !== 'undefined') {
      try {
        const metrics = CanvasTextMetrics.measureText(text, this.narrationBodyStyle);
        return {
          lines: metrics.lines,
          lineWidths: metrics.lineWidths,
          lineHeight: metrics.lineHeight || fallbackLineHeight,
        };
      } catch {
        // フォールバックへ
      }
    }

    const lines = text.split('\n');
    const approxCharWidth = Number(this.narrationBodyStyle.fontSize) || 27;
    const lineWidths = lines.map((line) => line.length * approxCharWidth);
    return { lines, lineWidths, lineHeight: fallbackLineHeight };
  }

  private setupDialogueStep(step: DialogueStep): void {
    this.narrationLayer.visible = false;
    this.dialogueLayer.visible = true;
    this.clearCharacters();

    const w = this.game.width;
    const floorY = 612;

    // キャラクター配置
    for (const placement of step.characters) {
      const charView = new StoryCharacterView(placement.id);
      charView.configure({
        facing: placement.facing ?? 1,
        emotion: placement.emotion ?? 'normal',
        isSpeaking: placement.slot === step.speakerSlot,
      });
      charView.container.position.set(w * SLOT_X_RATIO[placement.slot], floorY);
      this.characterLayer.addChild(charView.container);
      this.activeCharacters.push(charView);
    }

    // 吹き出し（しっぽ付き）の描画
    const bubbleW = 840;
    const bubbleH = 204;
    const bubbleX = (w - bubbleW) * 0.5;
    const bubbleY = 122;
    const tailTipX = w * SLOT_X_RATIO[step.speakerSlot];
    const tailBaseX = Math.max(bubbleX + 76, Math.min(bubbleX + bubbleW - 76, tailTipX));
    const tailBottomY = bubbleY + bubbleH + 34;

    this.speechBubbleBg.clear();
    // ドロップシャドウ
    this.speechBubbleBg
      .roundRect(bubbleX, bubbleY + 8, bubbleW, bubbleH, 32)
      .fill({ color: 0x0f172a, alpha: 0.18 });
    // 吹き出し本体
    this.speechBubbleBg
      .roundRect(bubbleX, bubbleY, bubbleW, bubbleH, 32)
      .fill({ color: 0xffffff, alpha: 0.96 })
      .stroke({ color: 0xf472b6, width: 5 });
    // しっぽ（話者方向を指す三角形）
    this.speechBubbleBg
      .poly([
        tailBaseX - 24,
        bubbleY + bubbleH - 4,
        tailBaseX + 24,
        bubbleY + bubbleH - 4,
        tailTipX,
        tailBottomY,
      ])
      .fill({ color: 0xffffff, alpha: 0.96 })
      .stroke({ color: 0xf472b6, width: 5 });
    // しっぽ付け根の枠線を白でなじませるカバー
    this.speechBubbleBg
      .rect(tailBaseX - 22, bubbleY + bubbleH - 10, 44, 12)
      .fill({ color: 0xffffff, alpha: 0.96 });

    // 話者名プレート
    const badgeW = Math.max(150, step.speakerName.length * 24 + 56);
    const badgeX = bubbleX + 34;
    const badgeY = bubbleY - 24;
    this.speakerBadgeBg.clear();
    this.speakerBadgeBg
      .roundRect(badgeX, badgeY, badgeW, 44, 22)
      .fill(0xec4899)
      .stroke({ color: 0xffffff, width: 3 });
    this.speakerNameText.text = step.speakerName;
    this.speakerNameText.position.set(badgeX + badgeW * 0.5, badgeY + 22);

    // セリフ本文位置
    this.dialogueBodyText.position.set(bubbleX + 48, bubbleY + 46);
  }

  private renderNarrationProp(prop?: StoryPropId): void {
    const removed = this.narrationPropHolder.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }

    if (!prop) {
      this.narrationPropHolder.visible = false;
      return;
    }

    this.narrationPropHolder.visible = true;

    // 背面オーラ（きらきら光輪）
    const glow = new Graphics();
    glow.circle(0, 0, 52).fill({ color: 0xfef08a, alpha: 0.45 });
    glow.circle(0, 0, 38).fill({ color: 0xfde047, alpha: 0.55 });
    this.drawDiamondStar(glow, -56, -24, 10, 0xfacc15);
    this.drawDiamondStar(glow, 58, -18, 8, 0xf9a8d4);
    this.drawDiamondStar(glow, 48, 28, 7, 0x38bdf8);
    this.narrationPropHolder.addChild(glow);

    if (prop === 'legend-mikan') {
      const mikanTexture = getItemTextures()?.mikan;
      if (mikanTexture) {
        const sprite = new Sprite(mikanTexture);
        sprite.anchor.set(0.5);
        const targetSize = 74;
        const scale = targetSize / Math.max(1, mikanTexture.width, mikanTexture.height);
        sprite.scale.set(scale);
        this.narrationPropHolder.addChild(sprite);
      } else {
        // テクスチャ未ロード時の仮みかんイラスト
        const fallback = new Graphics();
        fallback.circle(0, 4, 28).fill(0xf97316).stroke({ color: 0xfff7ed, width: 3 });
        fallback.ellipse(0, -24, 10, 5).fill(0x22c55e);
        this.narrationPropHolder.addChild(fallback);
      }
    } else if (prop === 'sparkle-map') {
      // 新しい島のシルエットアイコン
      const island = new Graphics();
      island.ellipse(0, 14, 44, 16).fill(0x38bdf8);
      island.ellipse(0, 6, 36, 16).fill(0x86efac);
      island.circle(-12, -2, 10).fill(0x4ade80);
      island.circle(12, -4, 12).fill(0x4ade80);
      this.drawDiamondStar(island, 0, -24, 11, 0xfef08a);
      this.narrationPropHolder.addChild(island);
    }
  }

  private renderBackground(bgId: StoryBackgroundId): void {
    const w = this.game.width;
    const h = this.game.height;
    const g = this.bgGraphics;
    g.clear();

    // 既存の流れる雲を片付け
    for (const c of this.driftingClouds) {
      if (c.graphic.parent === this.bgLayer) {
        this.bgLayer.removeChild(c.graphic);
      }
      c.graphic.destroy();
    }
    this.driftingClouds.length = 0;

    if (bgId === 'night-stars') {
      g.rect(0, 0, w, h).fill(0x1e1b4b);
      g.rect(0, h * 0.42, w, h * 0.58).fill({ color: 0x312e81, alpha: 0.65 });
      g.rect(0, h * 0.72, w, h * 0.28).fill({ color: 0x4c1d95, alpha: 0.45 });

      // 三日月
      g.circle(1060, 128, 44).fill(0xfef08a);
      g.circle(1078, 118, 38).fill(0x1e1b4b);

      // きらきら星空
      const stars = [
        [130, 95, 8],
        [270, 160, 5],
        [410, 82, 7],
        [590, 130, 5],
        [770, 88, 9],
        [920, 152, 6],
        [1160, 210, 7],
        [190, 280, 5],
        [1100, 320, 5],
      ] as const;
      for (const [sx, sy, sr] of stars) {
        this.drawDiamondStar(g, sx, sy, sr, 0xfef08a);
      }

      // 下部のふんわり夜雲
      g.ellipse(240, h + 10, 380, 150).fill({ color: 0x6366f1, alpha: 0.35 });
      g.ellipse(980, h + 10, 420, 160).fill({ color: 0xa855f7, alpha: 0.3 });
    } else if (bgId === 'dream-twilight') {
      g.rect(0, 0, w, h).fill(0xfda4af);
      g.rect(0, 0, w, h * 0.45).fill({ color: 0x818cf8, alpha: 0.55 });
      g.rect(0, h * 0.62, w, h * 0.38).fill({ color: 0xfde68a, alpha: 0.48 });

      // 夕焼けの丘と星
      g.ellipse(260, h - 30, 380, 200).fill({ color: 0xc084fc, alpha: 0.45 });
      g.ellipse(1040, h - 20, 400, 220).fill({ color: 0xf9a8d4, alpha: 0.45 });

      const stars = [
        [160, 92, 7],
        [480, 76, 6],
        [860, 98, 8],
        [1120, 82, 6],
      ] as const;
      for (const [sx, sy, sr] of stars) {
        this.drawDiamondStar(g, sx, sy, sr, 0xfef9c3);
      }

      this.drawFloor(g, w, h, 0x9d74b0, 0xf9a8d4, 0xfce7f3);
      this.spawnDriftingClouds(0xfff1f2, 0.72);
    } else if (bgId === 'castle-interior') {
      // 雲のお城の明るい天守閣
      g.rect(0, 0, w, h).fill(0xe0e7ff);
      g.rect(0, 0, w, h * 0.25).fill({ color: 0xc7d2fe, alpha: 0.7 });

      // 大きなアーチ窓（外に青空が見える）
      for (const wx of [290, 640, 990]) {
        g.roundRect(wx - 76, 108, 152, 240, 76)
          .fill(0x7dd3fc)
          .stroke({ color: 0xffffff, width: 8 });
        g.circle(wx - 18, 220, 26).fill({ color: 0xffffff, alpha: 0.8 });
        g.circle(wx + 16, 230, 22).fill({ color: 0xffffff, alpha: 0.8 });
      }

      // お城の柱と床
      for (const px of [90, 465, 815, 1190]) {
        g.rect(px - 22, 0, 44, 620).fill({ color: 0xf8fafc, alpha: 0.85 });
      }
      this.drawFloor(g, w, h, 0x94a3b8, 0xfbcfe8, 0xffffff);
    } else {
      // pastel-sky（デフォルト）
      g.rect(0, 0, w, h).fill(0x7dd3fc);
      g.rect(0, h * 0.48, w, h * 0.52).fill({ color: 0xe0f2fe, alpha: 0.45 });
      g.rect(0, h * 0.72, w, h * 0.28).fill({ color: 0xfef9c3, alpha: 0.35 });

      g.ellipse(240, h - 40, 340, 210).fill({ color: 0xf9a8d4, alpha: 0.42 });
      g.ellipse(1040, h - 30, 360, 220).fill({ color: 0xc4b5fd, alpha: 0.42 });
      g.ellipse(640, h + 20, 480, 200).fill({ color: 0x86efac, alpha: 0.48 });

      this.drawFloor(g, w, h, 0xb97a56, 0x5eead4, 0xccfbf1);
      this.spawnDriftingClouds(0xffffff, 0.86);
    }
  }

  private drawFloor(
    g: Graphics,
    w: number,
    h: number,
    baseColor: number,
    topColor: number,
    highlightColor: number,
  ): void {
    const floorY = 612;
    g.rect(0, floorY, w, h - floorY).fill(baseColor);
    g.rect(0, floorY, w, 18).fill(topColor);
    for (let sx = 16; sx < w; sx += 28) {
      g.circle(sx, floorY + 17, 8).fill(topColor);
    }
    g.rect(0, floorY + 3, w, 4).fill(highlightColor);
  }

  private spawnDriftingClouds(color: number, alpha: number): void {
    const configs = [
      { x: 180, y: 120, scale: 1.0, speed: 16 },
      { x: 620, y: 88, scale: 0.85, speed: 12 },
      { x: 1020, y: 144, scale: 1.1, speed: 19 },
    ];
    for (const cfg of configs) {
      const cg = new Graphics();
      cg.roundRect(-48, -4, 96, 26, 13).fill({ color, alpha });
      cg.circle(-22, -4, 20).fill({ color, alpha });
      cg.circle(4, -13, 26).fill({ color, alpha });
      cg.circle(28, -2, 18).fill({ color, alpha });
      cg.position.set(cfg.x, cfg.y);
      cg.scale.set(cfg.scale);
      this.bgLayer.addChild(cg);
      this.driftingClouds.push({ graphic: cg, speed: cfg.speed });
    }
  }

  private clearCharacters(): void {
    const removed = this.characterLayer.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
    this.activeCharacters = [];
  }

  private refreshDisplayedText(): void {
    const currentStep = this.script.steps[this.stepIndex];
    if (!currentStep) return;

    const text = this.visibleText;
    if (currentStep.type === 'narration') {
      if (this.isCurrentStepTextComplete) {
        for (const entry of this.narrationLines) {
          entry.textObj.text = entry.fullLine;
        }
        return;
      }
      // 改行を除いた表示文字数を事前配置済みの各行へ順番に流し込む
      let remaining = text.replace(/\n/g, '').length;
      for (const entry of this.narrationLines) {
        if (remaining <= 0) {
          entry.textObj.text = '';
        } else if (remaining >= entry.fullLine.length) {
          entry.textObj.text = entry.fullLine;
          remaining -= entry.fullLine.length;
        } else {
          entry.textObj.text = entry.fullLine.slice(0, remaining);
          remaining = 0;
        }
      }
    } else {
      this.dialogueBodyText.text = text;
    }
  }

  private updateNextPromptLabel(): void {
    const isLast = this.stepIndex >= this.script.steps.length - 1;
    const actionLabel = isLast ? 'ぼうけんへ！' : 'つぎへ';
    this.nextPromptText.text = this.lastTouchMode
      ? `▼ タップで ${actionLabel}`
      : `▼ クリック / Enter で ${actionLabel}`;
  }

  private drawDiamondStar(
    g: Graphics,
    cx: number,
    cy: number,
    r: number,
    color: number,
  ): void {
    const inner = r * 0.35;
    g.poly([
      cx,
      cy - r,
      cx + inner,
      cy - inner,
      cx + r,
      cy,
      cx + inner,
      cy + inner,
      cx,
      cy + r,
      cx - inner,
      cy + inner,
      cx - r,
      cy,
      cx - inner,
      cy - inner,
    ]).fill(color);
  }
}
