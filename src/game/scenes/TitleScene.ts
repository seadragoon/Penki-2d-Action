import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Game } from '../../engine/core/Game';
import { Scene } from '../../engine/core/Scene';
import { getPlayerTextures } from '../assets/playerAssets';
import {
  PenguinSpriteVisual,
  PlaceholderPenguinVisual,
  type ICharacterVisual,
} from '../entities/PlayerVisual';
import { createInitialSaveData } from '../save/SaveData';
import { saveManager as defaultSaveManager, type SaveManager } from '../save/SaveManager';
import { PopButton } from '../ui/PopButton';
import { StoryScene } from './StoryScene';
import { WorldMapScene } from './WorldMapScene';

interface DriftingCloud {
  graphic: Graphics;
  speed: number;
}

export type TitleMenuOption = 'continue' | 'new-game';

/**
 * ポップ＆ファンタジックな世界観のタイトルシーン。
 * - セーブデータがある場合：「つづきから」「はじめから」を表示・選択可能
 * - セーブデータが無い場合：「はじめから」のみ表示
 * - 選択後はワールドマップ画面（WorldMapScene）へ遷移する
 */
export class TitleScene extends Scene {
  private readonly game: Game;
  private readonly saveMgr: SaveManager;
  private readonly enableDebugWorld: boolean | undefined;

  private readonly clouds: DriftingCloud[] = [];
  private mascotVisual!: ICharacterVisual;
  private mascotContainer = new Container();
  private continueBtn: PopButton | null = null;
  private newGameBtn!: PopButton;
  private muteBtn!: PopButton;
  private hintText!: Text;

  private hasSave = false;
  private selectedOption: TitleMenuOption = 'new-game';

  private animTime = 0;
  private lastTouchMode = false;

  constructor(
    game: Game,
    _initialStageIndex = 0,
    saveMgr?: SaveManager,
    enableDebugWorld?: boolean,
  ) {
    super();
    this.game = game;
    this.saveMgr = saveMgr ?? defaultSaveManager;
    this.enableDebugWorld = enableDebugWorld;
  }

  /** セーブデータが存在し「つづきから」が表示されているか */
  public get hasContinueOption(): boolean {
    return this.hasSave;
  }

  /** 現在フォーカスされているメニュー項目 */
  public get selectedMenuOption(): TitleMenuOption {
    return this.selectedOption;
  }

  public onEnter(): void {
    // タイトル画面ではゲーム用仮想パッドを隠し、画面タップで快適に操作できるようにする
    this.game.touch.setGameplayControlsVisible(false);
    this.game.input.clearAll();
    this.game.sound?.setBgmDucked(false);
    this.game.sound?.playBgm('bgm-title');

    this.hasSave = this.saveMgr.hasSaveData();
    this.selectedOption = this.hasSave ? 'continue' : 'new-game';

    this.buildDioramaBackground();
    this.buildMascotStage();
    this.buildTitleUI();
    this.updateMenuSelectionVisual();
  }

  public fixedUpdate(dt: number): void {
    const { input, touch } = this.game;
    this.animTime += dt;

    if (touch.isTouchDevice !== this.lastTouchMode) {
      this.lastTouchMode = touch.isTouchDevice;
      this.updateHintText();
    }

    // 雲のゆっくりとした横スクロール
    for (const cloud of this.clouds) {
      cloud.graphic.x += cloud.speed * dt;
      if (cloud.graphic.x > this.game.width + 120) {
        cloud.graphic.x = -120;
      }
    }

    // マスコット（ぺんき）のご機嫌な待機〜時々ジャンプ演出
    const hopCycle = this.animTime % 2.8;
    const isHopping = hopCycle > 2.15 && hopCycle < 2.65;
    let mascotOffsetY = 0;
    let fakeVy = 0;
    if (isHopping) {
      const t = (hopCycle - 2.15) / 0.5; // 0.0 -> 1.0
      mascotOffsetY = -Math.sin(t * Math.PI) * 34;
      fakeVy = t < 0.5 ? -240 : 240;
    }

    this.mascotContainer.position.set(this.game.width * 0.5, 422 + mascotOffsetY);
    this.mascotVisual.update(
      {
        facing: 1,
        vx: 0,
        vy: fakeVy,
        grounded: !isHopping,
        state: isHopping ? (fakeVy < 0 ? 'jump' : 'fall') : 'idle',
      },
      dt,
    );

    if (input.isJustPressed('toggleMute')) {
      this.toggleMute();
    }

    // セーブデータがある場合のみ「つづきから」と「はじめから」を切り替え
    if (this.hasSave) {
      if (
        input.isJustPressed('up') ||
        input.isJustPressed('down') ||
        input.isJustPressed('left') ||
        input.isJustPressed('right')
      ) {
        this.selectedOption =
          this.selectedOption === 'continue' ? 'new-game' : 'continue';
        this.updateMenuSelectionVisual();
        this.game.sound?.playSe('ui-select');
      }
    }

    if (input.isJustPressed('confirm') || input.isJustPressed('jump')) {
      if (this.selectedOption === 'continue' && this.hasSave) {
        this.startContinue();
      } else {
        this.startNewGame();
      }
    }
  }

  private toggleMute(): void {
    if (!this.game.sound) return;
    const muted = this.game.sound.toggleMute();
    this.muteBtn.setLabel(muted ? '🔇 サウンド: OFF' : '🔊 サウンド: ON');
  }

  private startContinue(): void {
    const loaded = this.saveMgr.load();
    if (!loaded) {
      this.startNewGame();
      return;
    }
    this.game.sound?.playSe('ui-confirm');
    this.game.scenes.changeScene(
      new WorldMapScene(this.game, {
        saveData: loaded,
        isNewGameSession: false,
        saveManager: this.saveMgr,
        enableDebugWorld: this.enableDebugWorld,
      }),
    );
  }

  private startNewGame(): void {
    this.game.sound?.playSe('ui-confirm');
    const initialSave = createInitialSaveData();
    this.game.scenes.changeScene(
      new StoryScene(this.game, {
        storyId: 'opening',
        onComplete: () => {
          this.game.scenes.changeScene(
            new WorldMapScene(this.game, {
              saveData: initialSave,
              isNewGameSession: true,
              saveManager: this.saveMgr,
              enableDebugWorld: this.enableDebugWorld,
            }),
          );
        },
      }),
    );
  }

  private updateMenuSelectionVisual(): void {
    this.continueBtn?.setSelected(this.selectedOption === 'continue');
    this.newGameBtn.setSelected(this.selectedOption === 'new-game');
  }

  private buildDioramaBackground(): void {
    const w = this.game.width;
    const h = this.game.height;

    const bg = new Graphics();
    bg.rect(0, 0, w, h).fill(0x7dd3fc);
    bg.rect(0, h * 0.48, w, h * 0.52).fill({ color: 0xe0f2fe, alpha: 0.45 });
    bg.rect(0, h * 0.7, w, h * 0.3).fill({ color: 0xfef9c3, alpha: 0.35 });

    // きらきらダイヤ星
    const starPositions = [
      [140, 96, 8],
      [310, 66, 5],
      [520, 110, 6],
      [780, 74, 8],
      [990, 108, 5],
      [1130, 86, 7],
    ] as const;
    for (const [sx, sy, sr] of starPositions) {
      this.drawDiamondStar(bg, sx, sy, sr, 0xfef08a);
    }

    // パッチワーク風の丸い丘
    bg.ellipse(240, h - 40, 340, 210).fill({ color: 0xf9a8d4, alpha: 0.45 });
    bg.ellipse(1040, h - 30, 360, 225).fill({ color: 0xc4b5fd, alpha: 0.45 });
    bg.ellipse(640, h + 20, 480, 210).fill({ color: 0x86efac, alpha: 0.5 });

    this.root.addChild(bg);

    // 流れるぷっくり綿雲レイヤー
    const cloudsLayer = new Container();
    const cloudConfigs = [
      { x: 180, y: 150, scale: 1.05, speed: 18 },
      { x: 560, y: 105, scale: 0.85, speed: 13 },
      { x: 960, y: 165, scale: 1.15, speed: 21 },
    ];
    for (const cfg of cloudConfigs) {
      const cg = new Graphics();
      cg.roundRect(-48, -4, 96, 26, 13).fill({ color: 0xffffff, alpha: 0.88 });
      cg.circle(-22, -4, 20).fill({ color: 0xffffff, alpha: 0.88 });
      cg.circle(4, -13, 26).fill({ color: 0xffffff, alpha: 0.88 });
      cg.circle(28, -2, 18).fill({ color: 0xffffff, alpha: 0.88 });
      cg.position.set(cfg.x, cfg.y);
      cg.scale.set(cfg.scale);
      cloudsLayer.addChild(cg);
      this.clouds.push({ graphic: cg, speed: cfg.speed });
    }
    this.root.addChild(cloudsLayer);

    // 手前の可愛いキルト大地＆ミントフロスティングステージ床
    const floor = new Graphics();
    const floorY = 636;
    floor.rect(0, floorY, w, h - floorY).fill(0xb97a56);
    floor.rect(0, floorY, w, 18).fill(0x5eead4);
    for (let sx = 16; sx < w; sx += 28) {
      floor.circle(sx, floorY + 17, 8).fill(0x5eead4);
    }
    floor.rect(0, floorY + 3, w, 4).fill(0xccfbf1);
    this.root.addChild(floor);
  }

  private buildMascotStage(): void {
    const cx = this.game.width * 0.5;

    // マスコットが乗るマカロン風ステージ台座
    const podium = new Graphics();
    podium.roundRect(cx - 86, 422, 172, 28, 12).fill(0xf472b6);
    podium.roundRect(cx - 82, 424, 164, 10, 6).fill(0xfce7f3);
    this.root.addChild(podium);

    const textures = getPlayerTextures();
    this.mascotVisual = textures
      ? new PenguinSpriteVisual(textures, 96)
      : new PlaceholderPenguinVisual();

    this.mascotContainer.addChild(this.mascotVisual.view);
    this.mascotContainer.position.set(cx, 422);
    this.root.addChild(this.mascotContainer);
  }

  private buildTitleUI(): void {
    const cx = this.game.width * 0.5;

    // タイトルロゴ看板（パステルリボン＆クッキーカード風）
    const card = new Graphics();
    card.roundRect(cx - 350, 74, 700, 188, 28).fill({ color: 0x0f172a, alpha: 0.16 });
    card
      .roundRect(cx - 350, 66, 700, 188, 28)
      .fill({ color: 0xffffff, alpha: 0.92 })
      .stroke({ color: 0xf9a8d4, width: 5 });

    const subBadge = new Text({
      text: '★ PLUSH SIDE-SCROLLING ACTION ★',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 15,
        fontWeight: 'bold',
        letterSpacing: 2,
        fill: 0xec4899,
      }),
    });
    subBadge.anchor.set(0.5);
    subBadge.position.set(cx, 108);

    const mainTitle = new Text({
      text: 'ぺんきのふわふわ大冒険',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 48,
        fontWeight: 'bold',
        fill: 0x1e293b,
        dropShadow: {
          color: 0xfbcfe8,
          blur: 0,
          distance: 4,
          angle: Math.PI * 0.5,
        },
      }),
    });
    mainTitle.anchor.set(0.5);
    mainTitle.position.set(cx, 164);

    const catchCopy = new Text({
      text: 'パステルと雲の世界をぴょこぴょこ進んでお星さまゴールを目指そう！',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 15,
        fill: 0x475569,
      }),
    });
    catchCopy.anchor.set(0.5);
    catchCopy.position.set(cx, 218);

    const menuButtons: Container[] = [];

    if (this.hasSave) {
      // セーブデータあり：「つづきから」「はじめから」を並べて表示
      this.continueBtn = new PopButton({
        label: '★  つづきから  ★',
        width: 280,
        height: 60,
        fontSize: 22,
        variant: 'primary',
        onClick: () => this.startContinue(),
      });
      this.continueBtn.view.position.set(cx - 156, 548);

      this.newGameBtn = new PopButton({
        label: 'はじめから',
        width: 260,
        height: 60,
        fontSize: 21,
        variant: 'secondary',
        onClick: () => this.startNewGame(),
      });
      this.newGameBtn.view.position.set(cx + 150, 548);

      menuButtons.push(this.continueBtn.view, this.newGameBtn.view);
    } else {
      // セーブデータ無し：「はじめから」のみ表示
      this.continueBtn = null;
      this.newGameBtn = new PopButton({
        label: '★  はじめから  ★',
        width: 320,
        height: 62,
        fontSize: 23,
        variant: 'primary',
        onClick: () => this.startNewGame(),
      });
      this.newGameBtn.view.position.set(cx, 548);

      menuButtons.push(this.newGameBtn.view);
    }

    // 操作ヒント
    this.hintText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 14,
        fontWeight: 'bold',
        fill: 0x0f172a,
      }),
    });
    this.hintText.anchor.set(0.5);
    this.hintText.position.set(cx, 668);
    this.lastTouchMode = this.game.touch.isTouchDevice;
    this.updateHintText();

    const isMuted = this.game.sound?.isMuted ?? false;
    this.muteBtn = new PopButton({
      label: isMuted ? '🔇 サウンド: OFF' : '🔊 サウンド: ON',
      width: 158,
      height: 40,
      fontSize: 14,
      variant: 'ghost',
      onClick: () => this.toggleMute(),
    });
    this.muteBtn.view.position.set(100, 38);

    this.root.addChild(
      card,
      subBadge,
      mainTitle,
      catchCopy,
      ...menuButtons,
      this.muteBtn.view,
      this.hintText,
    );
  }

  private updateHintText(): void {
    if (this.hasSave) {
      this.hintText.text = this.lastTouchMode
        ? '「つづきから」または「はじめから」をタップしてマップへ出発！'
        : '← → キーで選択   Enter / Space / Z キーまたはクリックでマップへ出発！';
    } else {
      this.hintText.text = this.lastTouchMode
        ? '「はじめから」をタップしてマップへ出発！'
        : 'Enter / Space / Z キーまたはクリックでマップへ出発！';
    }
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
