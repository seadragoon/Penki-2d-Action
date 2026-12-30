import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Game } from '../../engine/core/Game';
import { Scene } from '../../engine/core/Scene';
import { getPlayerTextures } from '../assets/playerAssets';
import { BUILD_CONFIG } from '../config/buildConfig';
import {
  PenguinSpriteVisual,
  PlaceholderPenguinVisual,
  type ICharacterVisual,
} from '../entities/PlayerVisual';
import { cloneSaveData, type SaveData } from '../save/SaveData';
import { saveManager as defaultSaveManager, type SaveManager } from '../save/SaveManager';
import { PopButton } from '../ui/PopButton';
import type { WorldMapData, WorldStageNode } from '../world/WorldMapTypes';
import {
  canShowWorldSelect,
  getStageNodeIndex,
  getUnlockedWorlds,
  isStageNodeCleared,
  isStageNodeUnlocked,
  reconcileUnlockedWorlds,
} from '../world/worlds';
import { GameScene } from './GameScene';
import { TitleScene } from './TitleScene';

export interface WorldMapSceneOptions {
  /** 現在の進行セーブデータ */
  saveData: SaveData;
  /** 「はじめから」開始直後でまだ一度も保存していないセッションか */
  isNewGameSession?: boolean;
  /** テスト用の SaveManager 差し替え */
  saveManager?: SaveManager;
  /** 新ワールド解放時などの一時バナー通知 */
  unlockNotice?: string | null;
  /** デバッグワールドを有効化するか（省略時は BUILD_CONFIG.enableDebugWorld） */
  enableDebugWorld?: boolean;
  /** 初期表示するワールドIDの上書き（デバッグワールドから帰還した時など） */
  initialWorldId?: string;
}

interface DriftingBgCloud {
  graphic: Graphics;
  speed: number;
}

interface NodeViewEntry {
  node: WorldStageNode;
  index: number;
  container: Container;
  ring: Graphics;
  circle: Graphics;
}

/**
 * マリオ風のすごろく状ワールドマップシーン。
 * - 1マップ5ステージ（1-1 〜 1-5）を雲の島＆すごろくルート上に配置
 * - 1-5クリアで次のワールドが解放され、マップ選択UIが表示される
 * - ステージに挑戦ボタン・右上「タイトルに戻る」ボタンを備える
 */
export class WorldMapScene extends Scene {
  private readonly game: Game;
  private readonly saveData: SaveData;
  private readonly isNewGameSession: boolean;
  private readonly saveMgr: SaveManager;
  private readonly unlockNotice: string | null;
  private readonly enableDebugWorld: boolean;
  private readonly initialWorldId: string | null;

  private currentWorld!: WorldMapData;
  private selectedNodeIndex = 0;

  private readonly bgLayer = new Container();
  private readonly mapLayer = new Container();
  private readonly uiLayer = new Container();
  private readonly clouds: DriftingBgCloud[] = [];
  private nodeViews: NodeViewEntry[] = [];

  /** マップ上のぺんきアイコン＆ノード間カーブ移動補間状態 */
  private playerVisual!: ICharacterVisual;
  private readonly playerContainer = new Container();
  private playerX = 0;
  private playerY = 0;
  private moveFromX = 0;
  private moveFromY = 0;
  private moveCtrlX = 0;
  private moveCtrlY = 0;
  private moveTargetX = 0;
  private moveTargetY = 0;
  private moveProgress = 1;
  private playerFacing: 1 | -1 = 1;

  /** UI コンポーネント */
  private worldTitleText!: Text;
  private worldSubText!: Text;
  private statusSummaryText!: Text;
  private stageInfoTitle!: Text;
  private stageInfoSub!: Text;
  private challengeBtn!: PopButton;
  private backTitleBtn!: PopButton;
  private muteBtn!: PopButton;
  private hintText!: Text;

  /** マップ選択UI（マップ1クリア後のみ表示） */
  private readonly worldSelectContainer = new Container();
  private worldSelectLabel!: Text;
  private prevWorldBtn!: PopButton;
  private nextWorldBtn!: PopButton;

  /** 新ワールド解放通知バナー */
  private readonly noticeContainer = new Container();
  private noticeTimer = 0;

  private animTime = 0;
  private lastTouchMode = false;

  constructor(game: Game, options: WorldMapSceneOptions) {
    super();
    this.game = game;
    this.saveData = reconcileUnlockedWorlds(options.saveData);
    this.isNewGameSession = options.isNewGameSession ?? false;
    this.saveMgr = options.saveManager ?? defaultSaveManager;
    this.unlockNotice = options.unlockNotice ?? null;
    this.enableDebugWorld = options.enableDebugWorld ?? BUILD_CONFIG.enableDebugWorld;
    this.initialWorldId = options.initialWorldId ?? null;
  }

  /** 現在表示中のワールドID（テスト・デバッグ参照用） */
  public get activeWorldId(): string {
    return this.currentWorld.id;
  }

  /** 現在選択中のステージノードID（テスト・デバッグ参照用） */
  public get selectedStageNodeId(): string {
    return this.currentWorld.nodes[this.selectedNodeIndex]?.id ?? '1-1';
  }

  /** マップ選択UIが表示されているか（マップ1クリア後に true） */
  public get isWorldSelectVisible(): boolean {
    return this.worldSelectContainer.visible;
  }

  public onEnter(): void {
    this.game.touch.setGameplayControlsVisible(false);
    this.game.input.clearAll();
    this.game.sound?.setBgmDucked(false);
    this.game.sound?.playBgm('bgm-title');

    this.root.addChild(this.bgLayer, this.mapLayer, this.uiLayer);

    // 初期ワールド＆選択ノードを決定
    const unlockedWorlds = getUnlockedWorlds(
      this.saveData.unlockedWorldIds,
      this.enableDebugWorld,
    );
    const targetWorldId = this.initialWorldId ?? this.saveData.currentWorldId;
    const matchedWorld = unlockedWorlds.find((w) => w.id === targetWorldId);
    this.currentWorld = matchedWorld ?? unlockedWorlds[0]!;

    const candidateIdx = this.currentWorld.isDebugWorld
      ? 0
      : getStageNodeIndex(this.currentWorld, this.saveData.currentStageNodeId);
    this.selectedNodeIndex = isStageNodeUnlocked(
      this.currentWorld,
      candidateIdx,
      this.saveData.clearedStageIds,
    )
      ? candidateIdx
      : 0;

    this.buildPlayerIcon();
    this.buildUiLayer();
    this.rebuildWorldView(true);

    if (this.unlockNotice) {
      this.showUnlockNotice(this.unlockNotice);
    }
  }

  public fixedUpdate(dt: number): void {
    const { input, touch } = this.game;
    this.animTime += dt;

    if (touch.isTouchDevice !== this.lastTouchMode) {
      this.lastTouchMode = touch.isTouchDevice;
      this.updateHintText();
    }

    // 背景のふわふわ雲を流す
    for (const cloud of this.clouds) {
      cloud.graphic.x += cloud.speed * dt;
      if (cloud.graphic.x > this.game.width + 150) {
        cloud.graphic.x = -150;
      }
    }

    // 選択中ノードのパルスリング演出
    const pulse = 1 + Math.sin(this.animTime * 5.2) * 0.1;
    for (const entry of this.nodeViews) {
      const isSelected = entry.index === this.selectedNodeIndex;
      entry.ring.visible = isSelected;
      if (isSelected) {
        entry.ring.scale.set(pulse);
      }
    }

    // プレイヤーアイコンの道沿い移動アニメーション（2次ベジェ曲線＋軽やかな足取り）
    let arcOffsetY = 0;
    let isMoving = false;
    if (this.moveProgress < 1) {
      isMoving = true;
      this.moveProgress = Math.min(1, this.moveProgress + dt / 0.28);
      const t = 1 - Math.pow(1 - this.moveProgress, 2);
      const inv = 1 - t;
      this.playerX =
        inv * inv * this.moveFromX +
        2 * inv * t * this.moveCtrlX +
        t * t * this.moveTargetX;
      this.playerY =
        inv * inv * this.moveFromY +
        2 * inv * t * this.moveCtrlY +
        t * t * this.moveTargetY;
      arcOffsetY = -Math.abs(Math.sin(this.moveProgress * Math.PI * 2)) * 10;
    } else {
      // 待機時の小さなぴょこぴょこ呼吸演出
      arcOffsetY = -Math.abs(Math.sin(this.animTime * 3.1)) * 4;
    }

    const activeNode = this.currentWorld.nodes[this.selectedNodeIndex];
    const standOffsetY = activeNode?.isFinalStage && !isMoving ? -14 : -22;
    this.playerContainer.position.set(this.playerX, this.playerY + standOffsetY + arcOffsetY);
    this.playerVisual.update(
      {
        facing: this.playerFacing,
        vx: isMoving ? this.playerFacing * 180 : 0,
        vy: isMoving ? (this.moveProgress < 0.5 ? -180 : 180) : 0,
        grounded: !isMoving,
        state: isMoving ? (this.moveProgress < 0.5 ? 'jump' : 'fall') : 'idle',
        hasSword: this.saveData.swordEquipped,
      },
      dt,
    );

    // 解放通知バナーのフェードアウト
    if (this.noticeTimer > 0) {
      this.noticeTimer = Math.max(0, this.noticeTimer - dt);
      if (this.noticeTimer <= 0) {
        this.noticeContainer.visible = false;
      }
    }

    // キーボード入力
    if (input.isJustPressed('toggleMute')) {
      this.toggleMute();
    }

    if (input.isJustPressed('back')) {
      this.returnToTitle();
      return;
    }

    if (input.isJustPressed('left')) {
      this.moveSelection(-1);
    } else if (input.isJustPressed('right')) {
      this.moveSelection(1);
    }

    // マップ1クリア後は上下キーでワールド切替も可能
    let handledWorldCycle = false;
    if (this.isWorldSelectVisible) {
      if (input.isJustPressed('up')) {
        this.cycleWorld(-1);
        handledWorldCycle = true;
      } else if (input.isJustPressed('down')) {
        this.cycleWorld(1);
        handledWorldCycle = true;
      }
    }

    // 上キー（KeyW / ArrowUp）は jump アクションにも割り当てられているため、ワールド切替時の同時誤爆を防ぐ
    if (
      !handledWorldCycle &&
      (input.isJustPressed('confirm') ||
        (input.isJustPressed('jump') && !input.isJustPressed('up')))
    ) {
      this.challengeSelectedStage();
    }
  }

  /** 解放済みノード間で選択を左右に移動する */
  public moveSelection(delta: -1 | 1): void {
    const nextIdx = this.selectedNodeIndex + delta;
    if (nextIdx < 0 || nextIdx >= this.currentWorld.nodes.length) return;
    if (
      !isStageNodeUnlocked(
        this.currentWorld,
        nextIdx,
        this.saveData.clearedStageIds,
      )
    ) {
      return;
    }
    this.selectNode(nextIdx, true);
  }

  /** 指定ワールドへ切り替える（マップ選択UI用） */
  public cycleWorld(delta: -1 | 1): void {
    const unlockedWorlds = getUnlockedWorlds(
      this.saveData.unlockedWorldIds,
      this.enableDebugWorld,
    );
    if (unlockedWorlds.length <= 1) return;

    const curIdx = unlockedWorlds.findIndex((w) => w.id === this.currentWorld.id);
    const nextIdx = ((curIdx + delta) % unlockedWorlds.length + unlockedWorlds.length) % unlockedWorlds.length;
    const nextWorld = unlockedWorlds[nextIdx]!;
    if (nextWorld.id === this.currentWorld.id) return;

    this.currentWorld = nextWorld;
    this.selectedNodeIndex = 0;
    if (!nextWorld.isDebugWorld) {
      this.saveData.currentWorldId = nextWorld.id;
      this.saveData.currentStageNodeId = nextWorld.nodes[0]!.id;
    }
    this.game.sound?.playSe('ui-select');
    this.rebuildWorldView(true);
  }

  /** 現在選択中のステージに挑戦し、GameScene へ遷移する */
  public challengeSelectedStage(): void {
    const node = this.currentWorld.nodes[this.selectedNodeIndex];
    if (!node) return;
    if (
      !isStageNodeUnlocked(
        this.currentWorld,
        this.selectedNodeIndex,
        this.saveData.clearedStageIds,
      )
    ) {
      return;
    }

    if (!this.currentWorld.isDebugWorld) {
      this.saveData.currentWorldId = this.currentWorld.id;
      this.saveData.currentStageNodeId = node.id;
    }

    this.game.sound?.playSe('ui-confirm');
    this.game.scenes.changeScene(
      new GameScene(this.game, node.stageIndex, {
        saveData: cloneSaveData(this.saveData),
        worldId: this.currentWorld.id,
        stageNodeId: node.id,
        isNewGameSession: this.isNewGameSession,
        saveManager: this.saveMgr,
        enableDebugWorld: this.enableDebugWorld,
      }),
    );
  }

  /** 右上ボタンまたは Esc でタイトル画面へ戻る */
  public returnToTitle(): void {
    this.game.sound?.playSe('ui-confirm');
    this.game.scenes.changeScene(new TitleScene(this.game, 0, this.saveMgr));
  }

  private selectNode(index: number, animate: boolean): void {
    const node = this.currentWorld.nodes[index];
    if (!node) return;

    const prevNode = this.currentWorld.nodes[this.selectedNodeIndex];
    if (prevNode && node.x !== prevNode.x) {
      this.playerFacing = node.x >= prevNode.x ? 1 : -1;
    }

    const changed = index !== this.selectedNodeIndex;
    this.selectedNodeIndex = index;
    if (!this.currentWorld.isDebugWorld) {
      this.saveData.currentWorldId = this.currentWorld.id;
      this.saveData.currentStageNodeId = node.id;
    }

    if (animate) {
      this.moveFromX = this.playerX;
      this.moveFromY = this.playerY;
      this.moveTargetX = node.x;
      this.moveTargetY = node.y;

      // 隣接ノード間は定義された道のカーブ制御点に沿って移動する
      const prevIdx = prevNode ? this.currentWorld.nodes.indexOf(prevNode) : -1;
      if (prevIdx >= 0 && Math.abs(index - prevIdx) === 1) {
        const lowerNode = this.currentWorld.nodes[Math.min(index, prevIdx)]!;
        const cp = lowerNode.pathControlPoint;
        this.moveCtrlX = cp ? cp.x : (this.moveFromX + this.moveTargetX) * 0.5;
        this.moveCtrlY = cp ? cp.y : (this.moveFromY + this.moveTargetY) * 0.5;
      } else {
        this.moveCtrlX = (this.moveFromX + this.moveTargetX) * 0.5;
        this.moveCtrlY = (this.moveFromY + this.moveTargetY) * 0.5 - 24;
      }

      this.moveProgress = 0;
      if (changed) {
        this.game.sound?.playSe('ui-select');
      }
    } else {
      this.playerX = node.x;
      this.playerY = node.y;
      this.moveFromX = node.x;
      this.moveFromY = node.y;
      this.moveCtrlX = node.x;
      this.moveCtrlY = node.y;
      this.moveTargetX = node.x;
      this.moveTargetY = node.y;
      this.moveProgress = 1;
    }

    this.refreshStageInfoPanel();
  }

  private rebuildWorldView(snapPlayer: boolean): void {
    this.buildBackgroundForWorld(this.currentWorld);
    this.buildMapBoard(this.currentWorld);

    const node = this.currentWorld.nodes[this.selectedNodeIndex] ?? this.currentWorld.nodes[0]!;
    this.selectNode(this.selectedNodeIndex, !snapPlayer);
    this.playerContainer.position.set(node.x, node.y - 26);

    this.refreshHeaderAndWorldSelect();
    this.refreshStageInfoPanel();
  }

  private buildPlayerIcon(): void {
    const textures = getPlayerTextures();
    this.playerVisual = textures
      ? new PenguinSpriteVisual(textures, 72)
      : new PlaceholderPenguinVisual();
    this.playerContainer.addChild(this.playerVisual.view);
  }

  /** ワールドごとの周囲背景（上空から見下ろした空・雲海パターン）を構築する */
  private buildBackgroundForWorld(world: WorldMapData): void {
    this.bgLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.clouds.length = 0;

    const w = this.game.width;
    const h = this.game.height;
    const isStarry = world.theme === 'starry-sky';
    const isForest = world.theme === 'morimori-forest';
    const isSnow = world.theme === 'snow-mountain';
    const isDebug = world.theme === 'debug-grid';

    const sky = new Graphics();
    if (isDebug) {
      // デバッグランド：開発用ブループリント方眼グリッド背景
      sky.rect(0, 0, w, h).fill(0x0f172a);
      for (let gx = 0; gx <= w; gx += 40) {
        sky
          .moveTo(gx, 0)
          .lineTo(gx, h)
          .stroke({ color: 0x38bdf8, width: gx % 160 === 0 ? 1.5 : 1, alpha: gx % 160 === 0 ? 0.28 : 0.12 });
      }
      for (let gy = 0; gy <= h; gy += 40) {
        sky
          .moveTo(0, gy)
          .lineTo(w, gy)
          .stroke({ color: 0x38bdf8, width: gy % 160 === 0 ? 1.5 : 1, alpha: gy % 160 === 0 ? 0.28 : 0.12 });
      }
    } else if (isSnow) {
      // ひんやりスノー山：マップ外も含めて画面全体を雪原で覆う白銀の世界
      sky.rect(0, 0, w, h).fill(0xdbeafe);
      sky.rect(0, 0, w, h * 0.45).fill({ color: 0xe0f2fe, alpha: 0.72 });
      sky.rect(0, h * 0.42, w, h * 0.58).fill({ color: 0xf8fafc, alpha: 0.85 });

      // マップ外周をふんわり覆う雪だまり・雪丘のうねり
      const snowDrifts: ReadonlyArray<readonly [number, number, number, number, number]> = [
        [140, 140, 230, 105, 0xf0f9ff],
        [1140, 150, 240, 110, 0xf0f9ff],
        [95, 355, 195, 115, 0xffffff],
        [1185, 360, 210, 120, 0xffffff],
        [185, 585, 290, 125, 0xffffff],
        [1095, 590, 295, 125, 0xffffff],
        [640, 625, 420, 115, 0xf0f9ff],
        // 3-1 地上ゲレンデ周辺の開けた明るい雪原
        [265, 490, 200, 92, 0xffffff],
      ];
      for (const [dx, dy, rx, ry, col] of snowDrifts) {
        sky.ellipse(dx, dy + 6, rx, ry).fill({ color: 0xbae6fd, alpha: 0.35 });
        sky.ellipse(dx, dy, rx, ry).fill({ color: col, alpha: 0.92 });
      }
    } else if (isForest) {
      // もりもりフォレスト：動ける場所（道・ノード周辺）は明るい芝地、周囲を深い森の塊で包む見やすい構成
      sky.rect(0, 0, w, h).fill(0x22c55e);
      sky.rect(0, h * 0.45, w, h * 0.55).fill({ color: 0x4ade80, alpha: 0.42 });

      // 2-1〜2-3 の動けるルート沿い・ノード周辺を明るく開けた木漏れ日芝地にする
      sky.ellipse(235, 305, 135, 88).fill({ color: 0x86efac, alpha: 0.62 });
      sky.ellipse(385, 495, 165, 86).fill({ color: 0x86efac, alpha: 0.52 });
      sky.ellipse(665, 485, 175, 88).fill({ color: 0x86efac, alpha: 0.56 });
      sky.ellipse(525, 505, 165, 68).fill({ color: 0x4ade80, alpha: 0.48 });

      // 2-1〜2-2 のあいだを横切る小川
      sky
        .moveTo(430, 120)
        .quadraticCurveTo(380, 275, 240, 385)
        .quadraticCurveTo(140, 460, 40, 550)
        .stroke({ color: 0x0ea5e9, width: 28, alpha: 0.55 });
      sky
        .moveTo(430, 120)
        .quadraticCurveTo(380, 275, 240, 385)
        .quadraticCurveTo(140, 460, 40, 550)
        .stroke({ color: 0x7dd3fc, width: 11, alpha: 0.55 });
    } else if (isStarry) {
      sky.rect(0, 0, w, h).fill(0x1e1b4b);
      sky.rect(0, h * 0.35, w, h * 0.65).fill({ color: 0x4c1d95, alpha: 0.45 });
    } else {
      // ふわふわランド：上空から見下ろした広大な青空＆淡い雲海のさざなみ模様
      sky.rect(0, 0, w, h).fill(0x38bdf8);
      sky.rect(0, h * 0.45, w, h * 0.55).fill({ color: 0x7dd3fc, alpha: 0.45 });

      // 見下ろしマップらしい規則的な雲波・気流パターン
      for (let row = 0; row < 12; row++) {
        const py = 36 + row * 62;
        const offsetX = (row % 2) * 56;
        for (let col = 0; col < 13; col++) {
          const px = offsetX + col * 112;
          sky
            .arc(px, py, 16, Math.PI * 1.15, Math.PI * 1.85)
            .stroke({ color: 0xe0f2fe, width: 3, alpha: 0.38 });
        }
      }
    }

    // きらきら星
    const stars = [
      [110, 155, 6],
      [220, 620, 5],
      [1080, 145, 7],
      [1160, 290, 5],
      [1135, 520, 6],
      [130, 415, 6],
    ] as const;
    for (const [sx, sy, sr] of stars) {
      this.drawDiamondStar(
        sky,
        sx,
        sy,
        sr,
        isStarry ? 0xfef08a : isForest ? 0xd9f99d : isSnow ? 0x38bdf8 : 0xffffff,
      );
    }

    this.bgLayer.addChild(sky);

    // 島の周囲の空をゆっくり流れる小さな浮遊雲（森マップは木漏れ日、雪山マップは舞い散る粉雪）
    if (isSnow) {
      const snowConfigs = [
        { x: 120, y: 170, scale: 1.0, speed: 18 },
        { x: 340, y: 240, scale: 0.75, speed: 14 },
        { x: 560, y: 145, scale: 0.9, speed: 20 },
        { x: 890, y: 190, scale: 0.85, speed: 16 },
        { x: 1120, y: 290, scale: 1.05, speed: 19 },
        { x: 210, y: 420, scale: 0.8, speed: 15 },
        { x: 1020, y: 470, scale: 0.9, speed: 17 },
      ];
      for (const cfg of snowConfigs) {
        const sg = new Graphics();
        sg.circle(0, 0, 8).fill({ color: 0xffffff, alpha: 0.45 });
        sg.circle(0, 0, 4).fill({ color: 0xffffff, alpha: 0.92 });
        sg.moveTo(-6, 0).lineTo(6, 0).stroke({ color: 0xbae6fd, width: 1.4, alpha: 0.85 });
        sg.moveTo(0, -6).lineTo(0, 6).stroke({ color: 0xbae6fd, width: 1.4, alpha: 0.85 });
        sg.position.set(cfg.x, cfg.y);
        sg.scale.set(cfg.scale);
        this.bgLayer.addChild(sg);
        this.clouds.push({ graphic: sg, speed: cfg.speed });
      }
    } else if (isForest) {
      const moteConfigs = [
        { x: 160, y: 230, scale: 0.9, speed: 9 },
        { x: 520, y: 195, scale: 0.75, speed: 12 },
        { x: 740, y: 310, scale: 0.85, speed: 10 },
        { x: 1080, y: 420, scale: 0.8, speed: 8 },
      ];
      for (const cfg of moteConfigs) {
        const mg = new Graphics();
        mg.circle(0, 0, 9).fill({ color: 0xfef08a, alpha: 0.28 });
        mg.circle(0, 0, 4).fill({ color: 0xfef9c3, alpha: 0.7 });
        mg.position.set(cfg.x, cfg.y);
        mg.scale.set(cfg.scale);
        this.bgLayer.addChild(mg);
        this.clouds.push({ graphic: mg, speed: cfg.speed });
      }
    } else {
      const cloudConfigs = [
        { x: 110, y: 215, scale: 0.85, speed: 11 },
        { x: 1090, y: 190, scale: 0.9, speed: 13 },
        { x: 140, y: 515, scale: 0.95, speed: 14 },
        { x: 1120, y: 490, scale: 0.85, speed: 10 },
      ];
      for (const cfg of cloudConfigs) {
        const cg = new Graphics();
        const cloudColor = isStarry ? 0xe9d5ff : 0xffffff;
        const alpha = isStarry ? 0.32 : 0.72;
        cg.roundRect(-44, -4, 88, 22, 11).fill({ color: cloudColor, alpha });
        cg.circle(-20, -4, 18).fill({ color: cloudColor, alpha });
        cg.circle(4, -11, 22).fill({ color: cloudColor, alpha });
        cg.circle(24, -2, 16).fill({ color: cloudColor, alpha });
        cg.position.set(cfg.x, cfg.y);
        cg.scale.set(cfg.scale);
        this.bgLayer.addChild(cg);
        this.clouds.push({ graphic: cg, speed: cfg.speed });
      }
    }
  }

  /**
   * ヨッシーアイランド風・上空見下ろしジオラマ島マップを描画する。
   * - 中央に立体的な厚みを持つ1つの大きな島（ふわふわランド＝雲の島）
   * - 島の上にうねる太い道、丘・看板・おうち等の装飾、丸いステージポイント（X-1〜X-4）
   * - 最終ステージ（X-5）はお城の外観ポイント
   */
  private buildMapBoard(world: WorldMapData): void {
    if (this.playerContainer.parent === this.mapLayer) {
      this.mapLayer.removeChild(this.playerContainer);
    }
    this.mapLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.nodeViews = [];

    const isStarry = world.theme === 'starry-sky';
    const isForest = world.theme === 'morimori-forest';
    const isSnow = world.theme === 'snow-mountain';

    // 1. 1つの大きな島（立体的な側面・上面・ジオラマ装飾）
    const islandLayer = new Graphics();
    if (isForest) {
      this.drawForestIsland(islandLayer);
    } else if (isSnow) {
      this.drawSnowMountainMap(islandLayer);
    } else {
      this.drawOverheadIsland(islandLayer, isStarry);
    }

    // 2. 島の上を通る太いカーブ道
    const roadsLayer = new Graphics();
    this.drawIslandRoads(roadsLayer, world, isStarry, isForest, isSnow);

    // 3. 島の前景装飾（道や丘に重なるふわふわ小雲・木漏れ日リーフ・氷結晶など）
    const fgDecorLayer = new Graphics();
    this.drawIslandForegroundDecor(fgDecorLayer, isStarry, isForest, isSnow);

    this.mapLayer.addChild(islandLayer, roadsLayer);

    // 4. 各ステージノード（X-1〜X-4 は道上の丸ポイント、X-5 はお城ポイント）
    for (let i = 0; i < world.nodes.length; i++) {
      const node = world.nodes[i]!;
      const unlocked = isStageNodeUnlocked(world, i, this.saveData.clearedStageIds);
      const cleared = isStageNodeCleared(node.id, this.saveData.clearedStageIds);
      const isCastle = Boolean(node.isFinalStage);

      const nodeContainer = new Container();
      nodeContainer.position.set(node.x, node.y);

      const ring = new Graphics();
      const circle = new Graphics();

      if (isCastle) {
        // 1-5: お城の外観ポイント
        ring
          .ellipse(0, 6, 48, 22)
          .stroke({ color: 0xfacc15, width: 5, alpha: 0.95 });
        ring.visible = i === this.selectedNodeIndex;
        this.drawCastleNode(circle, unlocked, cleared, isStarry, isForest, isSnow);
        nodeContainer.addChild(ring, circle);

        // お城の番号看板（ヨッシーアイランドの白い看板風）
        const signBg = new Graphics();
        signBg
          .roundRect(30, -34, 42, 24, 6)
          .fill(0xffffff)
          .stroke({ color: 0x334155, width: 2.5 });
        const signText = new Text({
          text: node.label,
          style: new TextStyle({
            fontFamily: 'sans-serif',
            fontSize: 13,
            fontWeight: 'bold',
            fill: unlocked ? 0x1e293b : 0x94a3b8,
          }),
        });
        signText.anchor.set(0.5);
        signText.position.set(51, -22);
        nodeContainer.addChild(signBg, signText);
      } else {
        // 1-1 〜 1-4: 道の上に配置された丸いステージポイント
        const rx = 22;
        const ry = 16;
        ring
          .ellipse(0, 0, rx + 9, ry + 8)
          .stroke({ color: 0xfacc15, width: 4.5, alpha: 0.95 });
        ring.visible = i === this.selectedNodeIndex;

        const fillColor = !unlocked
          ? 0x94a3b8
          : cleared
            ? 0x34d399
            : 0xfacc15;
        const innerColor = !unlocked
          ? 0xcbd5e1
          : cleared
            ? 0x6ee7b7
            : 0xfef08a;

        circle
          .ellipse(0, 3, rx, ry)
          .fill({ color: 0x1e293b, alpha: 0.25 });
        circle
          .ellipse(0, 0, rx, ry)
          .fill(fillColor)
          .stroke({ color: 0x1e293b, width: 3 });
        circle.ellipse(0, -2, rx * 0.62, ry * 0.56).fill(innerColor);

        nodeContainer.addChild(ring, circle);

        if (!unlocked) {
          const lockIcon = new Text({
            text: '🔒',
            style: new TextStyle({ fontFamily: 'sans-serif', fontSize: 14 }),
          });
          lockIcon.anchor.set(0.5);
          lockIcon.position.set(0, -1);
          nodeContainer.addChild(lockIcon);
        } else if (cleared) {
          const starBadge = new Text({
            text: '★',
            style: new TextStyle({
              fontFamily: 'sans-serif',
              fontSize: 17,
              fontWeight: 'bold',
              fill: 0xfacc15,
              stroke: { color: 0x0f172a, width: 3 },
            }),
          });
          starBadge.anchor.set(0.5);
          starBadge.position.set(17, -14);
          nodeContainer.addChild(starBadge);
        }

        // ポイント下の番号ピル
        const plateBg = new Graphics();
        plateBg
          .roundRect(-22, 18, 44, 20, 10)
          .fill({ color: 0xffffff, alpha: 0.92 })
          .stroke({ color: unlocked ? 0x334155 : 0x94a3b8, width: 2 });
        const plate = new Text({
          text: node.label,
          style: new TextStyle({
            fontFamily: 'sans-serif',
            fontSize: 12,
            fontWeight: 'bold',
            fill: unlocked ? 0x1e293b : 0x64748b,
          }),
        });
        plate.anchor.set(0.5);
        plate.position.set(0, 28);
        nodeContainer.addChild(plateBg, plate);
      }

      if (unlocked) {
        nodeContainer.eventMode = 'static';
        nodeContainer.cursor = 'pointer';
        nodeContainer.on('pointertap', () => {
          if (this.selectedNodeIndex === i) {
            this.challengeSelectedStage();
          } else {
            this.selectNode(i, true);
          }
        });
      }

      this.mapLayer.addChild(nodeContainer);
      this.nodeViews.push({
        node,
        index: i,
        container: nodeContainer,
        ring,
        circle,
      });
    }

    // 浮遊小雲などの前景デコレーション＋最前面にプレイヤーアイコン
    this.mapLayer.addChild(fgDecorLayer, this.playerContainer);
  }

  /**
   * 画面中央に浮かぶ「1つの大きな島」（ふわふわランド＝雲の島）を上空見下ろし視点で描画する。
   */
  private drawOverheadIsland(g: Graphics, isStarry: boolean): void {
    // 島を構成するもこもこ輪郭の円群（1つの大きな塊になるように重ねる）
    const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
      [345, 430, 155, 92],
      [560, 462, 190, 92],
      [790, 430, 170, 92],
      [870, 325, 145, 86],
      [755, 225, 165, 84],
      [530, 240, 175, 86],
      [360, 315, 145, 84],
      [615, 345, 250, 125],
    ];

    const shadowColor = isStarry ? 0x0f172a : 0x0284c7;
    const cliffSideColor = isStarry ? 0x5b21b6 : 0x93c5fd;
    const cliffDeepColor = isStarry ? 0x4c1d95 : 0x60a5fa;
    const outlineColor = isStarry ? 0x2e1065 : 0x0369a1;
    const surfaceBase = isStarry ? 0xe9d5ff : 0xffffff;
    const surfaceInner = isStarry ? 0xd8b4fe : 0xf0f9ff;
    const meadowPatch = isStarry ? 0xc084fc : 0xdcfce7;

    // 1. 空（海）へ落ちる大きな影
    for (const [cx, cy, rx, ry] of lobes) {
      g.ellipse(cx, cy + 56, rx + 6, ry + 2).fill({ color: shadowColor, alpha: 0.28 });
    }

    // 2. 島の立体的な側面（雲の厚い断崖・下層）
    for (const [cx, cy, rx, ry] of lobes) {
      g.ellipse(cx, cy + 36, rx + 3, ry).fill(outlineColor);
    }
    for (const [cx, cy, rx, ry] of lobes) {
      g.ellipse(cx, cy + 32, rx, ry - 2).fill(cliffDeepColor);
    }
    for (const [cx, cy, rx, ry] of lobes) {
      g.ellipse(cx, cy + 19, rx, ry - 3).fill(cliffSideColor);
    }

    // 3. 島の上面（雲の大地の外枠＋真っ白な雲の地表）
    for (const [cx, cy, rx, ry] of lobes) {
      g.ellipse(cx, cy, rx + 3, ry + 3).fill(outlineColor);
    }
    for (const [cx, cy, rx, ry] of lobes) {
      g.ellipse(cx, cy, rx, ry).fill(surfaceBase);
    }

    // 4. 雲の大地のやわらかな陰影パッチ＆パステル原っぱエリア
    g.ellipse(615, 355, 290, 130).fill({ color: surfaceInner, alpha: 0.8 });
    g.ellipse(425, 420, 115, 58).fill({ color: meadowPatch, alpha: 0.55 });
    g.ellipse(760, 240, 125, 54).fill({ color: isStarry ? 0xa78bfa : 0xfce7f3, alpha: 0.55 });

    // 5. お城が建つ北東（1-5）の高い「雲の断崖高台」（立体的な段差＆崖の側面＋下の島への影）
    const plateauX = 795;
    const plateauTopY = 202;
    const plateauRx = 122;
    const plateauRy = 46;
    const plateauCliffH = 54;

    // 高台が下の雲の大地へ落とす影
    g.ellipse(
      plateauX,
      plateauTopY + plateauCliffH + 14,
      plateauRx + 10,
      plateauRy * 0.85,
    ).fill({ color: shadowColor, alpha: 0.24 });

    // 高台の立体的な断崖側面（縦にせり上がる雲の壁）
    g.roundRect(
      plateauX - plateauRx - 2,
      plateauTopY,
      (plateauRx + 2) * 2,
      plateauCliffH + plateauRy * 0.45,
      36,
    ).fill(outlineColor);
    g.roundRect(
      plateauX - plateauRx + 1,
      plateauTopY,
      (plateauRx - 1) * 2,
      plateauCliffH + plateauRy * 0.36,
      34,
    ).fill(cliffDeepColor);
    g.ellipse(
      plateauX,
      plateauTopY + plateauCliffH * 0.55,
      plateauRx - 2,
      plateauRy * 0.85,
    ).fill(cliffSideColor);

    // 崖の側面に縦の立体ハイライト筋
    for (const sx of [-70, -24, 24, 70]) {
      g.roundRect(plateauX + sx - 4, plateauTopY + 18, 8, plateauCliffH - 12, 4).fill({
        color: surfaceBase,
        alpha: 0.25,
      });
    }

    // 高台の上面（雲のテラス＋パステル縁取り）
    g.ellipse(plateauX, plateauTopY, plateauRx + 3, plateauRy + 3).fill(outlineColor);
    g.ellipse(plateauX, plateauTopY, plateauRx, plateauRy).fill(
      isStarry ? 0xf3e8ff : 0xffffff,
    );
    g.ellipse(plateauX, plateauTopY + 2, plateauRx * 0.86, plateauRy * 0.74).fill({
      color: isStarry ? 0xd8b4fe : 0xfce7f3,
      alpha: 0.45,
    });

    // 1-4 付近の中腹テラス（高台へ登るアスレチックの足場）
    g.ellipse(585, 338, 66, 26).fill({ color: cliffDeepColor, alpha: 0.45 });
    g.ellipse(585, 328, 64, 25)
      .fill(surfaceBase)
      .stroke({ color: outlineColor, width: 2.2 });

    // 6. 島の上のジオラマ装飾（ヨッシーアイランド風の可愛い丘・雲の塔・おうち・看板）
    // 左側のぽっこり雲の丘（かわいい縦目つき）
    this.drawCuteCloudHill(g, 285, 355, 44, 34, isStarry);
    this.drawCuteCloudHill(g, 415, 255, 32, 54, isStarry);
    this.drawCuteCloudHill(g, 458, 270, 26, 40, isStarry);

    // 中央のふわふわ丘群（道の内側のランドマーク）
    this.drawCuteCloudHill(g, 675, 402, 26, 42, isStarry);
    this.drawCuteCloudHill(g, 718, 412, 22, 30, isStarry);
    this.drawCuteCloudHill(g, 505, 405, 22, 22, isStarry);

    // 右奥の小さな雲の山
    this.drawCuteCloudHill(g, 946, 315, 26, 44, isStarry);
    this.drawCuteCloudHill(g, 974, 355, 20, 24, isStarry);

    // スタート地点（1-1付近）の小さなおうち（青い屋根のペンギンハウス）
    const hx = 435;
    const hy = 446;
    g.rect(hx - 14, hy - 10, 28, 16)
      .fill(0xfef3c7)
      .stroke({ color: 0x334155, width: 2 });
    g.rect(hx - 4, hy - 2, 8, 8).fill(0x92400e);
    g.roundRect(hx - 18, hy - 20, 36, 12, 5)
      .fill(0x38bdf8)
      .stroke({ color: 0x1e293b, width: 2 });

    // パステル小花・小さな柵ドット
    const flowers: ReadonlyArray<readonly [number, number, number]> = [
      [388, 492, 0xf472b6],
      [414, 496, 0xfacc15],
      [442, 494, 0x38bdf8],
      [718, 466, 0xf472b6],
      [742, 458, 0xfacc15],
      [475, 315, 0x34d399],
      [690, 252, 0xf472b6],
    ];
    for (const [fx, fy, color] of flowers) {
      g.circle(fx, fy, 4.5).fill(color).stroke({ color: 0x1e293b, width: 1.5 });
    }
  }

  /** ヨッシーアイランド風の丸い丘／背の高い雲の柱を描画する */
  private drawCuteCloudHill(
    g: Graphics,
    cx: number,
    baseY: number,
    rx: number,
    height: number,
    isStarry: boolean,
  ): void {
    const bodyColor = isStarry ? 0xa78bfa : 0xbae6fd;
    const highlightColor = isStarry ? 0xc4b5fd : 0xe0f2fe;
    const strokeColor = isStarry ? 0x3b0764 : 0x0369a1;

    // 影
    g.ellipse(cx, baseY + 3, rx * 0.95, rx * 0.35).fill({ color: strokeColor, alpha: 0.18 });

    // 本体（丸天井の丘／柱）
    g.roundRect(cx - rx, baseY - height, rx * 2, height + rx * 0.32, rx)
      .fill(bodyColor)
      .stroke({ color: strokeColor, width: 2.5 });
    // 光のハイライト
    g.roundRect(cx - rx * 0.65, baseY - height + 5, rx * 0.7, height * 0.55, rx * 0.4)
      .fill({ color: highlightColor, alpha: 0.75 });

    // ちょこんとした可愛い縦目
    const eyeY = baseY - height + Math.min(18, height * 0.42);
    g.roundRect(cx - 5, eyeY, 3, 7, 1.5).fill(strokeColor);
    g.roundRect(cx + 2, eyeY, 3, 7, 1.5).fill(strokeColor);
  }

  /**
   * ワールド2「もりもりフォレスト」の陸地マップ（外周を木立で囲み、右奥にそびえる超巨大な大樹へ登る構図）を0から描画する。
   */
  private drawForestIsland(g: Graphics): void {
    const w = this.game.width;
    const h = this.game.height;

    // 1. 外周から中央内側まで一体化した「深い森の樹冠ブロック」を描画
    //    円ごとの境界線をなくし（影→外枠→ベース塗り→やわらかいハイライトの順に一括描画）、
    //    ごちゃごちゃしないシンプルなシルエットで 2-1, 2-2, 2-3 を囲む
    const forestMass: ReadonlyArray<readonly [number, number, number]> = [
      // 上辺〜中央内側（2-1の上・2-1〜2-3のカーブ内側を広く覆う森の海）
      [55, 86, 86],
      [165, 80, 84],
      [280, 78, 86],
      [395, 86, 86],
      [515, 94, 88],
      [635, 108, 84],
      [720, 145, 70],
      // 中央内側へ張り出す森の塊（道の内側の空き地をすっきり埋める）
      [385, 195, 78],
      [495, 205, 86],
      [605, 215, 84],
      [690, 245, 72],
      [415, 295, 72],
      [525, 305, 80],
      [630, 310, 74],
      [475, 375, 62],
      [575, 380, 62],
      // 左辺の森の壁（2-1・2-2の左側をしっかり覆う）
      [42, 185, 82],
      [36, 295, 84],
      [48, 405, 82],
      [44, 515, 86],
      [118, 470, 64],
      [125, 565, 74],
      // 右辺の森の壁（大樹の右側）
      [w - 40, 145, 80],
      [w - 30, 260, 86],
      [w - 36, 375, 82],
      [w - 42, 495, 86],
      [w - 60, 600, 84],
      // 下辺の森の縁（道の手前をシンプルに縁取る）
      [220, h - 62, 76],
      [350, h - 54, 72],
      [485, h - 52, 74],
      [620, h - 54, 74],
      [760, h - 58, 76],
      [910, h - 62, 78],
      [1055, h - 64, 80],
    ];

    // 1a. 森が明るい芝地へ落とすやわらかい影
    for (const [cx, cy, r] of forestMass) {
      g.circle(cx, cy + 10, r + 4).fill({ color: 0x052e16, alpha: 0.28 });
    }
    // 1b. 外周の一体シルエット輪郭
    for (const [cx, cy, r] of forestMass) {
      g.circle(cx, cy, r + 3.5).fill(0x052e16);
    }
    // 1c. 深い森のベース塗り（継ぎ目のない1枚の樹冠）
    for (const [cx, cy, r] of forestMass) {
      g.circle(cx, cy, r).fill(0x14532d);
    }
    // 1d. 上面のもこもこ感を出す控えめな段差ハイライト
    for (let i = 0; i < forestMass.length; i++) {
      const [cx, cy, r] = forestMass[i]!;
      const hlColor = i % 2 === 0 ? 0x166534 : 0x15803d;
      g.circle(cx - r * 0.14, cy - r * 0.16, r * 0.66).fill({
        color: hlColor,
        alpha: 0.72,
      });
    }

    // 2. 小川（2-1〜2-2間）にかかる小さな丸太橋
    g.roundRect(226, 372, 46, 26, 5)
      .fill(0x92400e)
      .stroke({ color: 0x451a03, width: 2.5 });
    for (const bx of [235, 246, 257]) {
      g.moveTo(bx, 374).lineTo(bx, 396).stroke({ color: 0x451a03, width: 1.8 });
    }

    // 3. 左下（2-2付近）のイバラ茂み（シンプルに2箇所のみ）
    const brambles: ReadonlyArray<readonly [number, number, number]> = [
      [305, 525, 24],
      [460, 535, 24],
    ];
    for (const [bx, by, br] of brambles) {
      g.ellipse(bx, by, br, br * 0.6)
        .fill(0x14532d)
        .stroke({ color: 0x052e16, width: 2 });
      g.poly([bx - 9, by - 3, bx - 5, by - 11, bx - 1, by - 3]).fill(0x84cc16);
      g.poly([bx + 3, by - 2, bx + 7, by - 10, bx + 11, by - 2]).fill(0x84cc16);
    }

    // 4. ランドマーク用のアクセント木を数本だけ配置
    const innerTrees: ReadonlyArray<readonly [number, number, number, number]> = [
      [155, 265, 24, 0x16a34a],
      [325, 255, 25, 0x15803d],
      [735, 395, 24, 0x16a34a],
      [1095, 365, 26, 0x15803d],
    ];
    for (const [tx, ty, r, leafColor] of innerTrees) {
      this.drawCuteForestTree(g, tx, ty, r, leafColor);
    }

    // 5. 右側にそびえ立つ超巨大な「大樹」（根元 2-3 → 太い幹の中腹 2-4 → てっぺんの樹冠 2-5）
    const treeX = 895;
    const baseRootY = 505;
    const crownY = 185;
    const trunkHalfW = 72;

    // 大樹が地面へ落とす大きな影
    g.ellipse(treeX, baseRootY + 26, 175, 48).fill({ color: 0x052e16, alpha: 0.34 });

    // 地表に広がる太い根っこ（左・中央・右へ力強く伸びる）
    g.poly([
      treeX - trunkHalfW - 8,
      baseRootY - 30,
      treeX - trunkHalfW - 76,
      baseRootY + 26,
      treeX - trunkHalfW - 32,
      baseRootY + 38,
      treeX - 18,
      baseRootY + 6,
    ])
      .fill(0x78350f)
      .stroke({ color: 0x451a03, width: 3 });
    g.poly([
      treeX + trunkHalfW + 8,
      baseRootY - 28,
      treeX + trunkHalfW + 72,
      baseRootY + 24,
      treeX + trunkHalfW + 26,
      baseRootY + 36,
      treeX + 18,
      baseRootY + 6,
    ])
      .fill(0x78350f)
      .stroke({ color: 0x451a03, width: 3 });

    // 背の高い大樹の主幹（根元 y=515 から樹冠 y=200 まで約315px そびえ立つ！）
    g.poly([
      treeX - trunkHalfW - 14,
      baseRootY + 14,
      treeX - trunkHalfW + 10,
      crownY + 18,
      treeX + trunkHalfW - 10,
      crownY + 18,
      treeX + trunkHalfW + 14,
      baseRootY + 14,
    ])
      .fill(0x854d0e)
      .stroke({ color: 0x451a03, width: 3.5 });

    // 幹の縦木目ハイライト＆陰影ライン
    for (const sx of [-42, -14, 16, 44]) {
      g.roundRect(treeX + sx - 4, crownY + 36, 8, baseRootY - crownY - 34, 4).fill({
        color: sx < 0 ? 0xb45309 : 0x451a03,
        alpha: sx < 0 ? 0.48 : 0.3,
      });
    }

    // 2-4 の中腹・幹に突き出た枝テラス（ここが 2-4「もりもり大樹タワー」の拠点！）
    g.ellipse(885, 392, 62, 22).fill({ color: 0x451a03, alpha: 0.45 });
    g.ellipse(885, 382, 58, 20)
      .fill(0xb45309)
      .stroke({ color: 0x451a03, width: 2.5 });
    g.ellipse(885, 379, 48, 15).fill(0xd97706);

    // 幹の脇から突き出るアクセント小枝＆葉っぱ
    g.ellipse(treeX - trunkHalfW - 18, 305, 38, 22)
      .fill(0x16a34a)
      .stroke({ color: 0x14532d, width: 2.5 });
    g.ellipse(treeX + trunkHalfW + 22, 330, 34, 20)
      .fill(0x22c55e)
      .stroke({ color: 0x14532d, width: 2.5 });

    // 2-5 が載る大樹てっぺんの大きな樹冠テラス（もこもこ葉っぱの雲）
    const crownLobes: ReadonlyArray<readonly [number, number, number, number]> = [
      [treeX - 108, crownY + 12, 66, 44],
      [treeX + 108, crownY + 14, 68, 44],
      [treeX - 58, crownY - 22, 74, 48],
      [treeX + 58, crownY - 20, 74, 48],
      [treeX, crownY + 2, 132, 54],
    ];
    for (const [lx, ly, rx, ry] of crownLobes) {
      g.ellipse(lx, ly, rx + 3, ry + 3).fill(0x14532d);
    }
    for (const [lx, ly, rx, ry] of crownLobes) {
      g.ellipse(lx, ly, rx, ry).fill(0x16a34a);
    }
    g.ellipse(treeX + 5, crownY - 4, 118, 44).fill(0x4ade80);
    g.ellipse(treeX + 10, crownY - 4, 92, 33).fill({ color: 0xbbf7d0, alpha: 0.45 });

    // 6. 2-1入口の切り株＆赤キノコ・森の小花
    g.ellipse(185, 326, 15, 7).fill(0x78350f).stroke({ color: 0x451a03, width: 2 });
    g.ellipse(185, 319, 14, 6).fill(0xfde68a).stroke({ color: 0x78350f, width: 1.8 });
    g.circle(285, 324, 6).fill(0xef4444).stroke({ color: 0x7f1d1d, width: 1.5 });
    g.circle(283, 322, 2).fill(0xffffff);
    g.circle(615, 515, 6.5).fill(0xef4444).stroke({ color: 0x7f1d1d, width: 1.5 });
    g.circle(613, 513, 2).fill(0xffffff);

    const flowers: ReadonlyArray<readonly [number, number, number]> = [
      [210, 245, 0xfef08a],
      [275, 265, 0xf472b6],
      [315, 340, 0xffffff],
      [545, 520, 0xfef08a],
      [690, 535, 0xf97316],
      [755, 445, 0xfef08a],
    ];
    for (const [fx, fy, color] of flowers) {
      g.circle(fx, fy, 4.5).fill(color).stroke({ color: 0x14532d, width: 1.5 });
    }
  }

  /** 森マップ用の可愛いもこもこ木（幹＋2段葉冠）を描画する */
  private drawCuteForestTree(
    g: Graphics,
    cx: number,
    baseY: number,
    r: number,
    leafColor: number,
  ): void {
    g.ellipse(cx, baseY + 3, r * 0.9, r * 0.32).fill({ color: 0x14532d, alpha: 0.22 });
    g.roundRect(cx - r * 0.24, baseY - r * 0.9, r * 0.48, r * 0.95, 3)
      .fill(0x92400e)
      .stroke({ color: 0x451a03, width: 2 });
    g.circle(cx, baseY - r * 1.15, r)
      .fill(leafColor)
      .stroke({ color: 0x14532d, width: 2.2 });
    g.circle(cx - r * 0.25, baseY - r * 1.38, r * 0.48).fill({
      color: 0x86efac,
      alpha: 0.55,
    });
  }

  /**
   * ワールド3「ひんやりスノー山」の雪山ジオラママップを描画する。
   * - 中央にそびえ立つ巨大な氷の山、頂上（3-5）にクリスタル氷城
   * - 3-1 は左下の地上ゲレンデ、3-2 は山の麓の氷の洞窟入口、3-3・3-4 は山の中腹をぐるぐる登る配置
   * - マップ外は全面雪景色（雪をかぶったモミの木・雪だるま・氷晶）
   */
  private drawSnowMountainMap(g: Graphics): void {
    const cx = 640;
    const baseY = 500;
    const summitY = 184;

    // 1. 外周（マップ外）の雪の針葉樹（モミの木）群：UI領域とルートを避けて周囲を囲む
    const outerPines: ReadonlyArray<readonly [number, number, number]> = [
      // 左上〜左辺
      [92, 195, 26],
      [152, 235, 22],
      [78, 305, 28],
      [135, 355, 24],
      [84, 435, 26],
      [115, 555, 25],
      // 右上〜右辺
      [1175, 165, 26],
      [1105, 220, 23],
      [1190, 285, 28],
      [1135, 360, 25],
      [1182, 445, 27],
      [1095, 495, 24],
      [1155, 555, 25],
      // 山の左右の遠景・裾野わき
      [255, 225, 21],
      [320, 270, 20],
      [985, 235, 22],
      [1035, 315, 23],
      [995, 455, 22],
    ];
    for (const [px, py, size] of outerPines) {
      this.drawSnowyPineTree(g, px, py, size);
    }

    // 2. 3-1（地上ゲレンデ）の演出：緩やかなシュプール線・スラローム旗・可愛い雪だるま
    // シュプール（スキーの滑走跡カーブ）
    g.moveTo(155, 458)
      .quadraticCurveTo(220, 442, 275, 472)
      .quadraticCurveTo(320, 496, 365, 488)
      .stroke({ color: 0xbae6fd, width: 3, alpha: 0.7 });
    g.moveTo(148, 470)
      .quadraticCurveTo(214, 454, 269, 484)
      .quadraticCurveTo(314, 508, 359, 500)
      .stroke({ color: 0xbae6fd, width: 2.5, alpha: 0.55 });

    // ゲレンデのポール旗（赤・青）
    const slalomFlags: ReadonlyArray<readonly [number, number, number]> = [
      [196, 465, 0xf43f5e],
      [318, 458, 0x0284c7],
      [295, 526, 0xf43f5e],
    ];
    for (const [fx, fy, flagColor] of slalomFlags) {
      g.moveTo(fx, fy).lineTo(fx, fy - 28).stroke({ color: 0x334155, width: 2.5 });
      g.poly([fx, fy - 28, fx + 15, fy - 23, fx, fy - 18])
        .fill(flagColor)
        .stroke({ color: 0x1e293b, width: 1.5 });
    }
    this.drawSnowman(g, 178, 514);

    // 3. 中央の巨大な「氷の山」
    // 3a. 山が雪原へ落とす大きな氷影
    g.ellipse(cx, baseY + 14, 345, 72).fill({ color: 0x0284c7, alpha: 0.22 });

    // 3b. 左右の副峰（氷の岩峰シルエットで山脈の迫力を出す）
    g.poly([310, 488, 388, 315, 472, 415])
      .fill(0xbae6fd)
      .stroke({ color: 0x0369a1, width: 3 });
    g.poly([388, 315, 430, 405, 472, 415]).fill(0x7dd3fc);

    g.poly([968, 488, 892, 310, 804, 412])
      .fill(0x38bdf8)
      .stroke({ color: 0x0369a1, width: 3 });
    g.poly([892, 310, 848, 404, 804, 412]).fill(0x0284c7);

    // 3c. 主峰（中央の巨大なクリスタル氷山）の外枠＆ベース塗り
    g.poly([
      332,
      baseY + 4,
      442,
      304,
      562,
      summitY + 4,
      718,
      summitY + 4,
      838,
      304,
      948,
      baseY + 4,
    ])
      .fill(0x7dd3fc)
      .stroke({ color: 0x0369a1, width: 4 });

    // 山の裾野を丸く雪原になじませるベース曲面
    g.ellipse(cx, baseY + 2, 308, 48)
      .fill(0x7dd3fc)
      .stroke({ color: 0x0369a1, width: 3 });

    // 左斜面（光を受ける明るいアイスホワイト〜ペールブルー面）
    g.poly([
      336,
      baseY,
      445,
      305,
      565,
      summitY + 6,
      628,
      summitY + 6,
      610,
      baseY + 44,
      415,
      baseY + 34,
    ]).fill(0xe0f2fe);

    // 中央正面のクリスタル面（淡い透明ブルー）
    g.poly([
      565,
      summitY + 6,
      668,
      summitY + 6,
      756,
      baseY + 38,
      542,
      baseY + 42,
    ]).fill(0xbae6fd);

    // 右斜面（立体感を出す濃いアイスブルーの影面）
    g.poly([
      668,
      summitY + 6,
      716,
      summitY + 6,
      835,
      305,
      944,
      baseY,
      862,
      baseY + 34,
      746,
      baseY + 40,
    ]).fill(0x38bdf8);

    // 右端の深い氷影エッジ
    g.poly([
      716,
      summitY + 6,
      835,
      305,
      944,
      baseY,
      885,
      baseY + 24,
      795,
      320,
    ]).fill({ color: 0x0284c7, alpha: 0.45 });

    // 山肌の氷稜線ハイライト（クリスタルらしいシャープな光の筋）
    g.moveTo(596, summitY + 22)
      .lineTo(525, 340)
      .lineTo(568, 452)
      .stroke({ color: 0xffffff, width: 3.5, alpha: 0.8 });
    g.moveTo(676, summitY + 24)
      .lineTo(740, 336)
      .lineTo(790, 442)
      .stroke({ color: 0xe0f2fe, width: 2.5, alpha: 0.65 });

    // 4. 3-2（つるつる氷の洞窟）の入口デザイン：山の正面麓にぽっかり開いた氷の洞窟アーチ
    const caveX = 465;
    const caveY = 446;
    // 洞窟入口の盛り上がった氷アーチ外枠
    g.roundRect(caveX - 42, caveY - 52, 84, 58, 34)
      .fill(0xbae6fd)
      .stroke({ color: 0x0369a1, width: 3.2 });
    // 洞窟内部の深い闇（外側→奥の2段階グラデーション）
    g.roundRect(caveX - 31, caveY - 41, 62, 46, 26).fill(0x0c4a6e);
    g.roundRect(caveX - 21, caveY - 31, 42, 34, 18).fill(0x082f49);
    // 洞窟の奥からチラッと光るシアン結晶
    g.poly([caveX - 9, caveY - 4, caveX - 4, caveY - 19, caveX + 1, caveY - 4]).fill({
      color: 0x38bdf8,
      alpha: 0.78,
    });
    g.poly([caveX + 3, caveY - 4, caveX + 8, caveY - 15, caveX + 12, caveY - 4]).fill({
      color: 0x7dd3fc,
      alpha: 0.72,
    });
    // アーチ上縁から垂れ下がる白い氷柱（つらら）
    const icicles: ReadonlyArray<readonly [number, number, number]> = [
      [caveX - 20, caveY - 36, 13],
      [caveX - 6, caveY - 39, 17],
      [caveX + 9, caveY - 38, 14],
      [caveX + 21, caveY - 34, 11],
    ];
    for (const [ix, iy, ih] of icicles) {
      g.poly([ix - 4.5, iy, ix + 4.5, iy, ix, iy + ih])
        .fill(0xe0f2fe)
        .stroke({ color: 0x0369a1, width: 1.4 });
    }
    // 洞窟入口の足元雪だまり
    g.ellipse(caveX, caveY + 6, 46, 13).fill({ color: 0xffffff, alpha: 0.92 });

    // 5. 山の中腹テラス（3-3 右中腹・3-4 左上部中腹）
    // 3-3: 右中腹の雪テラス
    g.ellipse(825, 396, 62, 22).fill({ color: 0x0369a1, alpha: 0.36 });
    g.ellipse(825, 386, 58, 20)
      .fill(0xffffff)
      .stroke({ color: 0x0369a1, width: 2.5 });
    g.ellipse(825, 384, 46, 13).fill({ color: 0xe0f2fe, alpha: 0.75 });

    // 3-4: 左上部中腹の絶壁氷テラス（下に小さなつらら付き）
    for (const tx of [444, 464, 484, 502]) {
      g.poly([tx - 4, 304, tx + 4, 304, tx, 319])
        .fill(0xbae6fd)
        .stroke({ color: 0x0369a1, width: 1.4 });
    }
    g.ellipse(475, 300, 62, 22).fill({ color: 0x0369a1, alpha: 0.38 });
    g.ellipse(475, 290, 58, 20)
      .fill(0xffffff)
      .stroke({ color: 0x0369a1, width: 2.5 });
    g.ellipse(475, 288, 46, 13).fill({ color: 0xe0f2fe, alpha: 0.8 });

    // 6. 3-5（山頂・クリスタル氷城）の山頂テラス
    for (const tx of [560, 592, 624, 656, 688, 718]) {
      g.poly([tx - 5, summitY + 20, tx + 5, summitY + 20, tx, summitY + 35])
        .fill(0xbae6fd)
        .stroke({ color: 0x0369a1, width: 1.5 });
    }
    g.ellipse(cx, summitY + 12, 108, 32).fill({ color: 0x0284c7, alpha: 0.32 });
    g.ellipse(cx, summitY + 2, 104, 30)
      .fill(0xffffff)
      .stroke({ color: 0x0369a1, width: 3 });
    g.ellipse(cx, summitY + 1, 86, 22).fill({ color: 0xe0f2fe, alpha: 0.72 });

    // 7. 氷の結晶クラスタ装飾（山裾・中腹に彩り）
    this.drawIceCrystalCluster(g, 358, 430, 0.9);
    this.drawIceCrystalCluster(g, 745, 458, 1.0);
    this.drawIceCrystalCluster(g, 920, 425, 0.85);
    this.drawIceCrystalCluster(g, 610, 295, 0.78);
  }

  /** 雪をかぶった針葉樹（モミの木）を描画する */
  private drawSnowyPineTree(g: Graphics, cx: number, baseY: number, size: number): void {
    // 雪上の影
    g.ellipse(cx, baseY + 3, size * 0.85, size * 0.28).fill({ color: 0x0284c7, alpha: 0.18 });
    // 幹
    g.roundRect(cx - size * 0.18, baseY - size * 0.45, size * 0.36, size * 0.5, 2)
      .fill(0x78350f)
      .stroke({ color: 0x451a03, width: 1.8 });
    // 下段の葉＋雪冠
    g.poly([cx - size * 0.85, baseY - size * 0.35, cx, baseY - size * 1.3, cx + size * 0.85, baseY - size * 0.35])
      .fill(0x0f766e)
      .stroke({ color: 0x134e4a, width: 2 });
    // 上段の葉＋真っ白な積雪
    g.poly([cx - size * 0.65, baseY - size * 0.88, cx, baseY - size * 1.78, cx + size * 0.65, baseY - size * 0.88])
      .fill(0x14b8a6)
      .stroke({ color: 0x134e4a, width: 2 });
    g.poly([cx - size * 0.38, baseY - size * 1.24, cx, baseY - size * 1.78, cx + size * 0.38, baseY - size * 1.24])
      .fill(0xffffff);
  }

  /** ゲレンデ用の可愛い雪だるまを描画する */
  private drawSnowman(g: Graphics, cx: number, baseY: number): void {
    g.ellipse(cx, baseY + 3, 16, 6).fill({ color: 0x0284c7, alpha: 0.2 });
    // 体・頭
    g.circle(cx, baseY - 9, 13)
      .fill(0xffffff)
      .stroke({ color: 0x334155, width: 2 });
    g.circle(cx, baseY - 26, 9.5)
      .fill(0xffffff)
      .stroke({ color: 0x334155, width: 2 });
    // 赤いマフラー
    g.roundRect(cx - 10, baseY - 19, 20, 4.5, 2).fill(0xef4444);
    g.roundRect(cx + 4, baseY - 17, 4, 9, 2).fill(0xef4444);
    // 目と人参鼻
    g.circle(cx - 3.5, baseY - 28, 1.4).fill(0x0f172a);
    g.circle(cx + 3.5, baseY - 28, 1.4).fill(0x0f172a);
    g.poly([cx, baseY - 26, cx + 6, baseY - 24.5, cx, baseY - 23]).fill(0xf97316);
    // 赤いミニバケツ帽
    g.poly([cx - 6, baseY - 34, cx - 4, baseY - 43, cx + 5, baseY - 43, cx + 7, baseY - 34])
      .fill(0xef4444)
      .stroke({ color: 0x7f1d1d, width: 1.5 });
  }

  /** キラリと光る氷の結晶クラスタを描画する */
  private drawIceCrystalCluster(g: Graphics, cx: number, baseY: number, scale: number): void {
    const s = scale;
    g.ellipse(cx, baseY + 2, 16 * s, 5 * s).fill({ color: 0x0369a1, alpha: 0.2 });
    g.poly([cx - 12 * s, baseY, cx - 8 * s, baseY - 18 * s, cx - 1 * s, baseY])
      .fill(0x38bdf8)
      .stroke({ color: 0x0369a1, width: 1.8 });
    g.poly([cx + 1 * s, baseY, cx + 9 * s, baseY - 15 * s, cx + 13 * s, baseY])
      .fill(0x7dd3fc)
      .stroke({ color: 0x0369a1, width: 1.8 });
    g.poly([cx - 6 * s, baseY + 1, cx, baseY - 24 * s, cx + 6 * s, baseY + 1])
      .fill(0xe0f2fe)
      .stroke({ color: 0x0369a1, width: 2 });
  }

  /** 島の上をうねる太い道（2次ベジェ曲線）を描画する */
  private drawIslandRoads(
    g: Graphics,
    world: WorldMapData,
    isStarry: boolean,
    isForest = false,
    isSnow = false,
  ): void {
    const borderColor = isStarry
      ? 0x3b0764
      : isForest
        ? 0x78350f
        : isSnow
          ? 0x0369a1
          : 0x94a3b8;
    const unlockedRoadColor = isForest
      ? 0xfde68a
      : isSnow
        ? 0xfef08a
        : 0xfef3c7;
    const lockedRoadColor = isStarry
      ? 0xc4b5fd
      : isForest
        ? 0xd6d3d1
        : isSnow
          ? 0xcbd5e1
          : 0xe2e8f0;

    for (let i = 0; i < world.nodes.length - 1; i++) {
      const a = world.nodes[i]!;
      const b = world.nodes[i + 1]!;
      const cp = a.pathControlPoint ?? {
        x: (a.x + b.x) * 0.5,
        y: (a.y + b.y) * 0.5,
      };
      const unlocked = isStageNodeUnlocked(world, i + 1, this.saveData.clearedStageIds);

      const steps = 22;
      const points: Array<{ x: number; y: number }> = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const inv = 1 - t;
        points.push({
          x: inv * inv * a.x + 2 * inv * t * cp.x + t * t * b.x,
          y: inv * inv * a.y + 2 * inv * t * cp.y + t * t * b.y,
        });
      }

      // 高台へ登るアスレチック階段（pathStyle === 'stairs'）
      if (a.pathStyle === 'stairs') {
        const stairOutline = isSnow ? 0x0c4a6e : 0x1e293b;
        const railColor = unlocked ? (isSnow ? 0x38bdf8 : 0xf59e0b) : 0x94a3b8;
        const rungColor = unlocked ? (isSnow ? 0xfef08a : 0xfef08a) : 0xe2e8f0;
        const stepCount = 11;

        // 階段の両サイドのレール
        for (const side of [-1, 1]) {
          for (let s = 0; s < steps; s++) {
            const p0 = points[s]!;
            const p1 = points[s + 1]!;
            const dx = p1.x - p0.x;
            const dy = p1.y - p0.y;
            const len = Math.hypot(dx, dy) || 1;
            const nx = (-dy / len) * 11 * side;
            const ny = (dx / len) * 11 * side;
            g.moveTo(p0.x + nx, p0.y + ny)
              .lineTo(p1.x + nx, p1.y + ny)
              .stroke({ color: stairOutline, width: 5, alpha: unlocked ? 0.92 : 0.45 });
            g.moveTo(p0.x + nx, p0.y + ny)
              .lineTo(p1.x + nx, p1.y + ny)
              .stroke({ color: railColor, width: 2.5, alpha: unlocked ? 1 : 0.55 });
          }
        }

        // アスレチックの段板（横木ステップ）を一定間隔で配置
        for (let k = 1; k < stepCount; k++) {
          const idx = Math.min(steps - 1, Math.round((k / stepCount) * steps));
          const p0 = points[idx]!;
          const p1 = points[Math.min(steps, idx + 1)]!;
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * 11;
          const ny = (dx / len) * 11;

          // 段板の影＋本体（アスレチックのはしご／階段感）
          g.moveTo(p0.x - nx, p0.y - ny + 2)
            .lineTo(p0.x + nx, p0.y + ny + 2)
            .stroke({ color: stairOutline, width: 7.5, alpha: unlocked ? 0.85 : 0.4 });
          g.moveTo(p0.x - nx, p0.y - ny)
            .lineTo(p0.x + nx, p0.y + ny)
            .stroke({ color: rungColor, width: 4.5, alpha: unlocked ? 1 : 0.65 });
        }
        continue;
      }

      // 道の外枠（濃い輪郭）
      for (const p of points) {
        g.circle(p.x, p.y, 11.5).fill({ color: borderColor, alpha: unlocked ? 0.9 : 0.45 });
      }
      // 道の本体（太いクリーム色の舗装道）
      for (const p of points) {
        g.circle(p.x, p.y, 8.5).fill({
          color: unlocked ? unlockedRoadColor : lockedRoadColor,
          alpha: unlocked ? 1 : 0.72,
        });
      }
    }
  }

  /** 島の輪郭や丘にふんわり重なる前景の白い小雲を描画する（森マップは木漏れ日、雪山マップは氷のきらめき） */
  private drawIslandForegroundDecor(
    g: Graphics,
    isStarry: boolean,
    isForest = false,
    isSnow = false,
  ): void {
    if (isSnow) {
      const sparkles: ReadonlyArray<readonly [number, number, number]> = [
        [540, 225, 6],
        [735, 240, 5.5],
        [420, 345, 5],
        [865, 330, 5.5],
        [595, 420, 4.5],
      ];
      for (const [x, y, r] of sparkles) {
        this.drawDiamondStar(g, x, y, r, 0xffffff);
      }
      return;
    }
    if (isForest) {
      // 森マップの前景：視認性を妨げない淡い木漏れ日ドットのみ
      const glints: ReadonlyArray<readonly [number, number, number]> = [
        [240, 240, 5],
        [430, 445, 4],
        [780, 270, 5],
        [980, 230, 4],
      ];
      for (const [x, y, r] of glints) {
        g.circle(x, y, r * 2).fill({ color: 0xfef08a, alpha: 0.16 });
        g.circle(x, y, r).fill({ color: 0xfef9c3, alpha: 0.55 });
      }
      return;
    }
    const c = isStarry ? 0xf3e8ff : 0xffffff;
    const puffs: ReadonlyArray<readonly [number, number, number]> = [
      [255, 395, 0.8],
      [500, 220, 0.7],
      [925, 255, 0.75],
      [750, 345, 0.65],
    ];
    for (const [x, y, s] of puffs) {
      g.roundRect(x - 22 * s, y - 4 * s, 44 * s, 14 * s, 7 * s).fill({ color: c, alpha: 0.88 });
      g.circle(x - 10 * s, y - 4 * s, 10 * s).fill({ color: c, alpha: 0.88 });
      g.circle(x + 6 * s, y - 7 * s, 12 * s).fill({ color: c, alpha: 0.88 });
    }
  }

  /** 最終ステージ（1-5 / 2-5 / 3-5 等）のお城外観ポイントを描画する */
  private drawCastleNode(
    g: Graphics,
    unlocked: boolean,
    cleared: boolean,
    isStarry: boolean,
    isForest = false,
    isSnow = false,
  ): void {
    const wallColor = !unlocked
      ? 0x94a3b8
      : isSnow
        ? 0xe0f2fe
        : isForest
          ? 0xd6d3d1
          : isStarry
            ? 0xe9d5ff
            : 0xf1f5f9;
    const wallShade = !unlocked
      ? 0x64748b
      : isSnow
        ? 0x7dd3fc
        : isForest
          ? 0xa8a29e
          : isStarry
            ? 0xc4b5fd
            : 0xcbd5e1;
    const roofColor = !unlocked
      ? 0x64748b
      : cleared
        ? 0xf59e0b
        : isSnow
          ? 0x0284c7
          : isForest
            ? 0x15803d
            : isStarry
              ? 0x7c3aed
              : 0xec4899;
    const stroke = isSnow ? 0x0c4a6e : 0x1e293b;

    // 足元の広場＆影
    g.ellipse(0, 6, 38, 15).fill({ color: stroke, alpha: 0.24 });
    g.ellipse(0, 3, 34, 13)
      .fill(cleared ? 0x6ee7b7 : unlocked ? 0xfef3c7 : 0xcbd5e1)
      .stroke({ color: stroke, width: 2.5 });

    // 左右の小塔
    for (const tx of [-22, 22]) {
      g.rect(tx - 8, -32, 16, 32)
        .fill(wallShade)
        .stroke({ color: stroke, width: 2.2 });
      // とんがり屋根
      g.poly([tx - 10, -32, tx, -47, tx + 10, -32])
        .fill(roofColor)
        .stroke({ color: stroke, width: 2.2 });
    }

    // 中央の主城壁
    g.rect(-17, -26, 34, 28)
      .fill(wallColor)
      .stroke({ color: stroke, width: 2.4 });

    // 中央の主塔＆ギザギザ胸壁
    g.rect(-12, -46, 24, 22)
      .fill(wallColor)
      .stroke({ color: stroke, width: 2.4 });
    for (const bx of [-11, -3, 5]) {
      g.rect(bx, -52, 6, 6)
        .fill(wallColor)
        .stroke({ color: stroke, width: 2 });
    }

    // 城門（アーチ型の入口）
    g.roundRect(-7, -14, 14, 16, 6)
      .fill(0x334155)
      .stroke({ color: stroke, width: 2 });
    // 小窓
    g.rect(-3, -38, 6, 8).fill(unlocked ? 0xfef08a : 0x475569);

    // 城のてっぺんにはためく旗（クリア後は金色＋★）
    g.moveTo(0, -52).lineTo(0, -68).stroke({ color: stroke, width: 2.5 });
    g.poly([0, -68, 16, -63, 0, -58])
      .fill(cleared ? 0xfacc15 : unlocked ? 0xf43f5e : 0x94a3b8)
      .stroke({ color: stroke, width: 1.8 });
  }

  /** ヘッダー・マップ選択UI・右上タイトルボタン・下部ステージ挑戦パネルを構築する */
  private buildUiLayer(): void {
    const w = this.game.width;
    const cx = w * 0.5;

    // 1. 左上：ワールド名＆ステータスカード
    const headerCard = new Graphics();
    headerCard
      .roundRect(24, 18, 360, 96, 20)
      .fill({ color: 0xffffff, alpha: 0.92 })
      .stroke({ color: 0xf9a8d4, width: 3.5 });

    this.worldTitleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 22,
        fontWeight: 'bold',
        fill: 0x1e293b,
      }),
    });
    this.worldTitleText.position.set(42, 28);

    this.worldSubText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 12,
        fill: 0x64748b,
      }),
    });
    this.worldSubText.position.set(42, 57);

    this.statusSummaryText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        fontWeight: 'bold',
        fill: 0xdb2777,
      }),
    });
    this.statusSummaryText.position.set(42, 82);

    this.uiLayer.addChild(
      headerCard,
      this.worldTitleText,
      this.worldSubText,
      this.statusSummaryText,
    );

    // 2. 右上：「タイトルに戻る」ボタン＆ミュートボタン
    this.backTitleBtn = new PopButton({
      label: 'タイトルに戻る',
      width: 170,
      height: 44,
      fontSize: 15,
      variant: 'ghost',
      onClick: () => this.returnToTitle(),
    });
    this.backTitleBtn.view.position.set(w - 110, 44);

    const isMuted = this.game.sound?.isMuted ?? false;
    this.muteBtn = new PopButton({
      label: isMuted ? '🔇 OFF' : '🔊 ON',
      width: 98,
      height: 44,
      fontSize: 14,
      variant: 'ghost',
      onClick: () => this.toggleMute(),
    });
    this.muteBtn.view.position.set(w - 254, 44);

    this.uiLayer.addChild(this.muteBtn.view, this.backTitleBtn.view);

    // 3. 上部中央：マップ選択UI（マップ1クリア後に表示）
    const wsCard = new Graphics();
    wsCard
      .roundRect(cx - 210, 20, 420, 50, 25)
      .fill({ color: 0xffffff, alpha: 0.92 })
      .stroke({ color: 0x38bdf8, width: 3 });

    this.worldSelectLabel = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 16,
        fontWeight: 'bold',
        fill: 0x0f172a,
      }),
    });
    this.worldSelectLabel.anchor.set(0.5);
    this.worldSelectLabel.position.set(cx, 45);

    this.prevWorldBtn = new PopButton({
      label: '◀',
      width: 48,
      height: 36,
      fontSize: 16,
      variant: 'secondary',
      onClick: () => this.cycleWorld(-1),
    });
    this.prevWorldBtn.view.position.set(cx - 178, 45);

    this.nextWorldBtn = new PopButton({
      label: '▶',
      width: 48,
      height: 36,
      fontSize: 16,
      variant: 'secondary',
      onClick: () => this.cycleWorld(1),
    });
    this.nextWorldBtn.view.position.set(cx + 178, 45);

    this.worldSelectContainer.addChild(
      wsCard,
      this.worldSelectLabel,
      this.prevWorldBtn.view,
      this.nextWorldBtn.view,
    );
    this.worldSelectContainer.visible = false;
    this.uiLayer.addChild(this.worldSelectContainer);

    // 4. 下部中央：ステージ情報＆「ステージに挑戦」ボタンパネル
    const bottomCard = new Graphics();
    bottomCard
      .roundRect(cx - 320, 560, 640, 114, 24)
      .fill({ color: 0xffffff, alpha: 0.94 })
      .stroke({ color: 0xf9a8d4, width: 4 });

    this.stageInfoTitle = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 22,
        fontWeight: 'bold',
        fill: 0x1e293b,
      }),
    });
    this.stageInfoTitle.position.set(cx - 294, 578);

    this.stageInfoSub = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 14,
        fontWeight: 'bold',
        fill: 0x64748b,
      }),
    });
    this.stageInfoSub.position.set(cx - 294, 614);

    this.challengeBtn = new PopButton({
      label: '★ ステージに挑戦 ★',
      width: 236,
      height: 58,
      fontSize: 19,
      variant: 'primary',
      onClick: () => this.challengeSelectedStage(),
    });
    this.challengeBtn.setSelected(true);
    this.challengeBtn.view.position.set(cx + 180, 617);

    this.hintText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        fontWeight: 'bold',
        fill: 0x0f172a,
      }),
    });
    this.hintText.anchor.set(0.5);
    this.hintText.position.set(cx, 694);
    this.lastTouchMode = this.game.touch.isTouchDevice;
    this.updateHintText();

    this.uiLayer.addChild(
      bottomCard,
      this.stageInfoTitle,
      this.stageInfoSub,
      this.challengeBtn.view,
      this.hintText,
    );

    // 5. 新ワールド解放通知バナー
    this.noticeContainer.visible = false;
    this.uiLayer.addChild(this.noticeContainer);
  }

  private refreshHeaderAndWorldSelect(): void {
    const clearedInWorld = this.currentWorld.nodes.filter((n) =>
      this.saveData.clearedStageIds.includes(n.id),
    ).length;

    this.worldTitleText.text = `WORLD ${this.currentWorld.worldNumber}  ${this.currentWorld.name}`;
    this.worldSubText.text = `${this.currentWorld.subtitle}（クリア ${clearedInWorld}/${this.currentWorld.nodes.length}）`;

    const mpText =
      this.saveData.unlockedSpecialSlots.length > 0
        ? `  MP ${this.saveData.mp}/${this.saveData.maxMp}`
        : '';
    const skills: string[] = [];
    if (this.saveData.unlockedSpecialSlots.includes('special1')) skills.push('🔥炎');
    if (this.saveData.unlockedSpecialSlots.includes('special2')) skills.push('❄氷');
    if (this.saveData.unlockedSpecialSlots.includes('special3')) skills.push('⚡雷');
    const skillText = skills.length > 0 ? `  ${skills.join(' ')}` : '';
    const swordText = this.saveData.swordEquipped ? '  ⚔剣' : '';

    this.statusSummaryText.text =
      `残機 ×${this.saveData.lives}   ♥ ${this.saveData.hp}/${this.saveData.maxHp}${mpText}${skillText}${swordText}`;

    // マップ1（1-5）クリア後、または開発ビルド（デバッグワールド有効時）にマップ選択UIを表示
    const showWorldSelect = canShowWorldSelect(
      this.saveData.clearedStageIds,
      this.enableDebugWorld,
    );
    this.worldSelectContainer.visible = showWorldSelect;
    if (showWorldSelect) {
      const unlockedWorlds = getUnlockedWorlds(
        this.saveData.unlockedWorldIds,
        this.enableDebugWorld,
      );
      const devPrefix = this.currentWorld.isDebugWorld ? '🛠 ' : '';
      this.worldSelectLabel.text = `マップ選択: ${devPrefix}W${this.currentWorld.worldNumber} ${this.currentWorld.name}`;
      const canSwitch = unlockedWorlds.length > 1;
      this.prevWorldBtn.view.visible = canSwitch;
      this.nextWorldBtn.view.visible = canSwitch;
    }
  }

  private refreshStageInfoPanel(): void {
    const node = this.currentWorld.nodes[this.selectedNodeIndex];
    if (!node) return;

    const cleared = isStageNodeCleared(node.id, this.saveData.clearedStageIds);
    this.stageInfoTitle.text = `STAGE ${node.label}  ${node.name}`;
    this.stageInfoSub.text = this.currentWorld.isDebugWorld
      ? '🛠 デバッグ用ステージ（プレイ結果はセーブデータに保存されません）'
      : cleared
        ? '★ クリア済み！ 何度でもちょうせんできるよ'
        : node.isFinalStage
          ? '👑 ワールド最終ステージ！ クリアで次のマップへ'
          : '✨ あたらしいステージにちょうせんしよう！';
    this.stageInfoSub.style.fill = this.currentWorld.isDebugWorld
      ? 0x0284c7
      : cleared
        ? 0x059669
        : 0x64748b;
  }

  private showUnlockNotice(message: string): void {
    this.noticeContainer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const cx = this.game.width * 0.5;

    const bg = new Graphics();
    bg.roundRect(cx - 260, 90, 520, 54, 18)
      .fill({ color: 0x0f172a, alpha: 0.88 })
      .stroke({ color: 0xfacc15, width: 3 });

    const label = new Text({
      text: message,
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 18,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    label.anchor.set(0.5);
    label.position.set(cx, 117);

    this.noticeContainer.addChild(bg, label);
    this.noticeContainer.visible = true;
    this.noticeTimer = 3.2;
  }

  private toggleMute(): void {
    if (!this.game.sound) return;
    const muted = this.game.sound.toggleMute();
    this.muteBtn.setLabel(muted ? '🔇 OFF' : '🔊 ON');
  }

  private updateHintText(): void {
    this.hintText.text = this.lastTouchMode
      ? 'ステージの丸をタップして移動・下の「ステージに挑戦」ボタンで出発！'
      : '← → キーでステージ選択   Enter / Space / Z でステージに挑戦   Esc でタイトルへ戻る';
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
    ]).fill({ color, alpha: 0.9 });
  }
}
