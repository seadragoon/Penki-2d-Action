import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { Camera2D } from '../../engine/camera/Camera2D';
import type { Game } from '../../engine/core/Game';
import { Scene } from '../../engine/core/Scene';
import {
  intersectsAABB,
  resolveHighestPlatformCarry,
  type DynamicPlatformCarrier,
  type OneWayPlatformRect,
  type Rect,
} from '../../engine/physics/AABB';
import {
  resolveCombatHits,
  type Hitbox,
  type Hurtbox,
} from '../../engine/physics/Combat';
import { ParticleSystem } from '../../engine/vfx/ParticleSystem';
import { getBgmIdForTheme } from '../audio/gameSounds';
import { BUILD_CONFIG } from '../config/buildConfig';
import { GIMMICK_CONFIG, PLAYER_CONFIG, SCORE_CONFIG } from '../config/constants';
import { BaseBossEnemy, BigBossEnemy } from '../entities/BossEnemy';
import { Enemy } from '../entities/Enemy';
import { EnemyProjectile } from '../entities/EnemyProjectile';
import { createEnemy, ShooterEnemy } from '../entities/EnemyTypes';
import { FlameBreath } from '../entities/FlameBreath';
import { IceAttack } from '../entities/IceAttack';
import { ThunderAttack } from '../entities/ThunderAttack';
import {
  Checkpoint,
  FallingIcePlatform,
  IceWall,
  MovingPlatform,
  SpikeHazard,
  TreasureChest,
} from '../entities/Gimmicks';
import { Player } from '../entities/Player';
import {
  createStageItem,
  DroppedSword,
  type BaseStageItem,
  type StageItemKind,
} from '../entities/StageItem';
import { SwordShockwave } from '../entities/SwordShockwave';
import {
  isOneWayPlatform,
  type BossArenaData,
  type StageData,
} from '../level/StageTypes';
import { DEBUG_STAGES, STAGES } from '../level/stages';
import { StageView } from '../level/StageView';
import { DebugAbilityPanel } from '../ui/DebugAbilityPanel';
import { formatHudTime, formatScore, GameHud } from '../ui/GameHud';
import { GameOverModal, type GameOverAction } from '../ui/GameOverModal';
import { PauseModal, type PauseMenuAction } from '../ui/PauseModal';
import { PopButton } from '../ui/PopButton';
import { FloatingTextSystem } from '../vfx/FloatingTextSystem';
import {
  emitAttackHitEffect,
  emitCelebrationSparkles,
  emitFlameBreathParticles,
  emitFootDust,
  emitIceBurstEffect,
  emitIceTrailParticles,
  emitPlayerHurtEffect,
  emitStompBounceEffect,
  emitSwordFinisherHitEffect,
  emitThunderCastEffect,
  emitThunderImpactEffect,
} from '../vfx/gameEffects';
import {
  cloneSaveData,
  type SavedSpecialSlotId,
  type SaveData,
} from '../save/SaveData';
import {
  saveManager as defaultSaveManager,
  type SaveManager,
} from '../save/SaveManager';
import {
  applyStageClearToSaveData,
  DEBUG_WORLD_ID,
  findStageNode,
  getWorldById,
} from '../world/worlds';
import type { StoryId } from '../story/StoryTypes';
import { ResultScene } from './ResultScene';
import { StoryScene } from './StoryScene';
import { TitleScene } from './TitleScene';
import { WorldMapScene } from './WorldMapScene';

/**
 * ステージの進行割合（0〜1）を算出する。
 * - 縦が横より長いステージ（stage.height > stage.width）の場合は Y 座標（足元基準）で縦方向進捗を計算する。
 *   下から上へ登る構成・上から下へ降りる構成の双方で 0→1 になる。
 * - それ以外の横スクロールステージでは従来通り X 座標で横方向進捗を計算する。
 */
export function computeStageProgressRatio(
  stage: Pick<StageData, 'width' | 'height' | 'spawn' | 'goal'>,
  posX: number,
  posBottomY: number,
  playerHeight: number = PLAYER_CONFIG.hitboxHeight,
): number {
  if (stage.height > stage.width) {
    const startBottomY = stage.spawn.y + playerHeight;
    const goalBottomY = stage.goal.y + stage.goal.height;
    const spanY = goalBottomY - startBottomY;
    if (Math.abs(spanY) < 1) return 0;
    return Math.max(0, Math.min(1, (posBottomY - startBottomY) / spanY));
  }

  const startX = stage.spawn.x;
  const goalX = Math.max(startX + 1, stage.goal.x);
  return Math.max(0, Math.min(1, (posX - startX) / (goalX - startX)));
}

/** ステージ初回クリア後に自動再生するストーリーのマッピング */
const STAGE_CLEAR_STORIES: Partial<Record<string, StoryId>> = {
  '1-5': 'world1-clear',
  '2-5': 'world2-clear',
  '3-5': 'world3-clear',
  '4-5': 'world4-clear',
  '5-5': 'world5-clear',
  '6-5': 'ending',
};

export { formatHudTime as formatPlayTime };

/** ワールドマップおよびセーブデータ連携用の GameScene 起動オプション */
export interface GameSceneOptions {
  /** 引き継ぐセーブデータ（残機・HP・MP・能力解放・進行度） */
  saveData?: SaveData;
  /** 挑戦元のワールドID（例: 'world-1'） */
  worldId?: string;
  /** 挑戦元のステージノードID（例: '1-1'） */
  stageNodeId?: string;
  /** 「はじめから」開始直後でまだ一度も保存していないセッションか */
  isNewGameSession?: boolean;
  /** テスト用の SaveManager 差し替え */
  saveManager?: SaveManager;
  /** ワールドマップ帰還時に引き継ぐデバッグワールド有効フラグ */
  enableDebugWorld?: boolean;
}

type GamePhase =
  | 'playing'
  | 'paused'
  | 'miss'
  | 'game-over'
  | 'stage-clear'
  | 'all-clear-transition';

interface BossArenaRuntimeState {
  readonly data: BossArenaData;
  status: 'pending' | 'active' | 'cleared';
  enemies: Enemy[];
}

/**
 * 横スクロールアクション本編シーン。
 * - worldContainer: カメラ追従でスクロールするステージ＆ギミック＆アイテム＆エンティティ空間
 * - uiContainer: カメラから独立した固定レイヤー（GameHud・通知バナー・ポーズ画面・クリア／ゲームオーバーモーダル）
 */
export class GameScene extends Scene {
  private readonly game: Game;
  private readonly camera: Camera2D;

  private readonly worldContainer = new Container();
  private readonly gimmickLayer = new Container();
  private readonly itemLayer = new Container();
  private readonly enemyLayer = new Container();
  private readonly particles = new ParticleSystem();
  private readonly floatingTexts = new FloatingTextSystem();
  private readonly arenaBarrierOverlay = new Graphics();
  private readonly debugOverlay = new Graphics();
  private readonly uiContainer = new Container();

  private stageIndex: number;
  private currentStage!: StageData;
  private staticSolidPlatforms: Rect[] = [];
  private staticOneWayPlatforms: OneWayPlatformRect[] = [];
  private activeSolidPlatforms: Rect[] = [];
  private activeOneWayPlatforms: OneWayPlatformRect[] = [];
  private stageView: StageView | null = null;
  private readonly player = new Player();

  private spikes: SpikeHazard[] = [];
  private spikeHazardRects: Rect[] = [];
  private movingPlatforms: MovingPlatform[] = [];
  private iceWalls: IceWall[] = [];
  private fallingIcePlatforms: FallingIcePlatform[] = [];
  private checkpoints: Checkpoint[] = [];
  private chests: TreasureChest[] = [];
  private items: BaseStageItem[] = [];
  private droppedSwords: DroppedSword[] = [];
  private shockwaves: SwordShockwave[] = [];
  private shockwaveCounter = 0;
  private flameBreaths: FlameBreath[] = [];
  private flameBreathCounter = 0;
  private iceAttacks: IceAttack[] = [];
  private iceAttackCounter = 0;
  private thunderAttacks: ThunderAttack[] = [];
  private thunderAttackCounter = 0;
  private enemyProjectiles: EnemyProjectile[] = [];
  private enemyProjectileCounter = 0;
  private enemies: Enemy[] = [];
  private readonly enemyById = new Map<string, Enemy>();
  private bossArenas: BossArenaRuntimeState[] = [];
  private activeBossArena: BossArenaRuntimeState | null = null;
  private arenaAnimTime = 0;
  /** MP 自動回復（探索時は最大MPまで、ボス戦中は最低保証2まで 2.0秒ごとに +1） */
  private mpRegenTimer = 0;
  private isMpAutoRegening = false;

  /** 現在のミス復帰地点（初期スポーン地点、または通過済みチェックポイント地点） */
  private activeRespawnPos: { x: number; y: number } = { x: 0, y: 0 };
  private hasReachedCheckpoint = false;

  /** ステージ上の敵・ギミックが提供する Hitbox / Hurtbox */
  private stageHitboxes: Hitbox[] = [];
  private stageHurtboxes: Hurtbox[] = [];

  /** Hitbox / Hurtbox / 地形AABB の可視化デバッグフラグ（F2キーでON/OFF） */
  private showDebugColliders = false;

  /** ワールドマップ・セーブデータ連携状態 */
  private worldSaveData: SaveData | null;
  private readonly worldId: string | null;
  private readonly stageNodeId: string | null;
  private isNewGameSession: boolean;
  private readonly saveMgr: SaveManager;
  private readonly enableDebugWorld: boolean | undefined;
  private pendingUnlockNotice: string | null = null;
  private pendingClearStoryId: StoryId | null = null;

  /** 残機・スコア・タイム・リトライ計測値 */
  private lives: number = PLAYER_CONFIG.initialLives;
  private score = 0;
  private stageStartScore = 0;
  private stageElapsedSec = 0;
  private stageRetries = 0;
  private completedTimeSec = 0;
  private completedRetries = 0;
  private clearedStagesCount = 0;

  /** シーン内の進行フェーズとヒットストップ・足音砂埃タイマー */
  private phase: GamePhase = 'playing';
  private phaseTimer = 0;
  private hitstopTimer = 0;
  private runDustTimer = 0;
  private clearMenuIndex: 0 | 1 | 2 = 0;

  /** UI / HUD コンポーネント群 */
  private hud!: GameHud;
  private debugAbilityPanel: DebugAbilityPanel | null = null;
  private pauseModal!: PauseModal;
  private gameOverModal!: GameOverModal;

  /** 落下ミス＆戦闘不能＆最終ステージクリア演出用の通知バナー */
  private readonly noticeBanner = new Container();
  private readonly noticeBannerBg = new Graphics();
  private noticeBannerTitle!: Text;
  private noticeBannerSub!: Text;

  /** ステージクリア時の選択モーダル */
  private readonly clearModal = new Container();
  private clearModalTitle!: Text;
  private clearModalStats!: Text;
  private nextStageBtn!: PopButton;
  private retryModalBtn!: PopButton;
  private titleModalBtn!: PopButton;

  constructor(game: Game, initialStageIndex = 0, options?: GameSceneOptions) {
    super();
    this.game = game;
    this.stageIndex = initialStageIndex;
    this.camera = new Camera2D(game.width, game.height);
    this.worldSaveData = options?.saveData ? cloneSaveData(options.saveData) : null;
    this.worldId = options?.worldId ?? null;
    this.stageNodeId = options?.stageNodeId ?? null;
    this.isNewGameSession = options?.isNewGameSession ?? false;
    this.saveMgr = options?.saveManager ?? defaultSaveManager;
    this.enableDebugWorld = options?.enableDebugWorld;
  }

  /** ワールドマップ連携モードで起動されているか */
  private get isWorldMapMode(): boolean {
    return this.worldSaveData !== null && this.worldId !== null && this.stageNodeId !== null;
  }

  /** デバッグワールド（セーブ非対象）から起動されているか */
  private get isDebugWorldMode(): boolean {
    return this.worldId === DEBUG_WORLD_ID;
  }

  /** 現在ポーズ画面を開いて一時停止中か */
  public get isPaused(): boolean {
    return this.phase === 'paused';
  }

  /** 現在の残機数 */
  public get currentLives(): number {
    return this.lives;
  }

  /** 現在の累計スコア */
  public get currentScore(): number {
    return this.score;
  }

  /** 現在戦闘中のボスアリーナID（戦闘中でなければ null） */
  public get activeBossArenaId(): string | null {
    return this.activeBossArena?.data.id ?? null;
  }

  /** カメラのスクロールがボスアリーナ等で固定中か */
  public get isCameraLocked(): boolean {
    return this.camera.isLocked;
  }

  public onEnter(): void {
    this.game.touch.setGameplayControlsVisible(true);
    this.game.input.clearAll();

    this.root.addChild(this.worldContainer, this.uiContainer);

    this.hud = new GameHud({
      onPauseClick: () => {
        if (this.phase === 'playing') {
          this.openPauseMenu();
        }
      },
    });

    this.pauseModal = new PauseModal({
      screenWidth: this.game.width,
      screenHeight: this.game.height,
      onAction: (action) => this.executePauseAction(action),
      onToggleMute: () => this.game.sound?.toggleMute() ?? false,
    });

    this.gameOverModal = new GameOverModal({
      screenWidth: this.game.width,
      screenHeight: this.game.height,
      onAction: (action) => this.executeGameOverAction(action),
    });

    this.uiContainer.addChild(this.hud.view);

    // 開発ビルド限定：左上に各能力（剣・炎・氷・雷）の解放 ON/OFF デバッグパネルを配置
    if (BUILD_CONFIG.enableDebugTools) {
      this.debugAbilityPanel = new DebugAbilityPanel({
        onToggleSword: () => {
          if (this.player.hasSword) {
            this.player.unequipSword();
          } else {
            this.player.equipSword();
          }
          this.refreshHud(0);
        },
        onToggleFire: () => {
          const next = !this.player.isSpecial1Unlocked;
          this.player.setSpecialSlotUnlocked('special1', next);
          if (next && this.player.mp < PLAYER_CONFIG.flameBreathMpCost) {
            this.player.mp = this.player.maxMp;
          }
          this.refreshHud(0);
        },
        onToggleIce: () => {
          const next = !this.player.isSpecial2Unlocked;
          this.player.setSpecialSlotUnlocked('special2', next);
          if (next && this.player.mp < PLAYER_CONFIG.iceAttackMpCost) {
            this.player.mp = this.player.maxMp;
          }
          this.refreshHud(0);
        },
        onToggleThunder: () => {
          const next = !this.player.isSpecial3Unlocked;
          this.player.setSpecialSlotUnlocked('special3', next);
          if (next && this.player.mp < PLAYER_CONFIG.thunderAttackMpCost) {
            this.player.mp = this.player.maxMp;
          }
          this.refreshHud(0);
        },
        onUnlockAllAndRefill: () => {
          this.player.equipSword();
          this.player.setSpecialSlotUnlocked('special1', true);
          this.player.setSpecialSlotUnlocked('special2', true);
          this.player.setSpecialSlotUnlocked('special3', true);
          this.player.mp = this.player.maxMp;
          this.player.hp = this.player.maxHp;
          this.refreshHud(0);
        },
      });
      this.uiContainer.addChild(this.debugAbilityPanel.view);
    }

    this.buildNoticeBanner();
    this.buildStageClearModal();
    this.uiContainer.addChild(this.pauseModal.view, this.gameOverModal.view);

    this.loadStage(this.stageIndex, true);

    if (this.worldSaveData) {
      this.applySavedStateToScene(this.worldSaveData);
      // ステージ開始時の保存（「はじめから」開始直後の初回プレイおよびデバッグワールドを除く）
      if (!this.isNewGameSession && !this.isDebugWorldMode) {
        this.saveCurrentProgress();
      }
    }
  }

  public fixedUpdate(dt: number): void {
    const { input } = this.game;

    // Mキーでサウンドミュート切り替え
    if (input.isJustPressed('toggleMute') && this.game.sound) {
      const muted = this.game.sound.toggleMute();
      this.pauseModal.setMutedState(muted);
    }

    // F2キーで Hitbox / Hurtbox / 地形AABB のデバッグ表示を切り替え
    if (input.isJustPressed('toggleDebug')) {
      this.showDebugColliders = !this.showDebugColliders;
      if (!this.showDebugColliders) {
        this.debugOverlay.clear();
      }
      this.refreshHud(0);
    }

    // 1. ポーズ画面表示中（ワールド物理・タイマー停止）
    if (this.phase === 'paused') {
      const action = this.pauseModal.handleInput(input);
      if (action) {
        this.executePauseAction(action);
      }
      return;
    }

    // 2. ゲームオーバー選択モーダル中
    if (this.phase === 'game-over') {
      this.particles.update(dt);
      const action = this.gameOverModal.handleInput(input);
      if (action) {
        this.executeGameOverAction(action);
      }
      return;
    }

    // 3. 落下ミス・HP0ミス演出中の更新
    if (this.phase === 'miss') {
      this.phaseTimer -= dt;
      this.particles.update(dt);
      this.floatingTexts.update(dt);
      this.camera.updateShake(dt);
      this.camera.applyTo(this.worldContainer);
      this.refreshHud(dt);
      if (
        this.phaseTimer <= 0 ||
        input.isJustPressed('confirm') ||
        input.isJustPressed('jump') ||
        input.isJustPressed('reset')
      ) {
        this.finishMissAndRespawn();
      }
      return;
    }

    // 4. 中間ステージクリア選択モーダル中の更新
    if (this.phase === 'stage-clear') {
      this.particles.update(dt);
      this.floatingTexts.update(dt);
      this.updateStageClearModalInput();
      return;
    }

    // 5. 最終ステージクリア → リザルト画面への遷移演出中
    if (this.phase === 'all-clear-transition') {
      this.phaseTimer -= dt;
      this.particles.update(dt);
      this.floatingTexts.update(dt);
      this.refreshHud(dt);
      if (this.phaseTimer <= 0 || input.isJustPressed('confirm')) {
        this.goToResultScene();
      }
      return;
    }

    // ===== 通常プレイ中（phase === 'playing'） =====

    if (input.isJustPressed('pause')) {
      this.openPauseMenu();
      return;
    }

    if (input.isJustPressed('reset')) {
      this.stageRetries++;
      this.score = this.stageStartScore;
      this.loadStage(this.stageIndex, false);
      return;
    }

    if (input.isJustPressed('nextStage')) {
      this.advanceToNextStage();
      return;
    }

    // ヒットストップ中はエンティティの物理進行を瞬間凍結し、シェイクとパーティクルのみ進める
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.particles.update(dt);
      this.floatingTexts.update(dt);
      this.camera.updateShake(dt);
      this.camera.applyTo(this.worldContainer);
      this.refreshHud(dt);
      return;
    }

    this.stageElapsedSec += dt;

    // 1. 動く足場の移動と、上に乗っているプレイヤー／敵のライド追従
    this.updateMovingPlatformsAndCarry(dt);

    // 1b. 宝箱マス上でジャンプボタンが押された場合は開封してジャンプ入力を消費する
    this.handleChestInteractions();

    // 2. プレイヤー物理・ステート・攻撃更新＋アクション変化に伴う砂埃・SE・溜め衝撃波発火
    const wasGrounded = this.player.grounded;
    const prevVy = this.player.vy;
    const wasAttacking = this.player.isAttacking;
    const prevAirJumpCount = this.player.currentAirJumpCount;
    const wasChargeReady = this.player.isSwordChargeReady;

    this.player.fixedUpdate(
      dt,
      input,
      this.activeSolidPlatforms,
      this.activeOneWayPlatforms,
    );

    this.handlePlayerMovementFeedback(
      dt,
      wasGrounded,
      prevVy,
      wasAttacking,
      prevAirJumpCount,
      wasChargeReady,
    );
    this.spawnPendingShockwave();
    this.updateShockwaves(dt);
    this.spawnPendingFlameBreath();
    this.updateFlameBreaths(dt);
    this.spawnPendingIceAttack();
    this.updateIceAttacks(dt);
    this.spawnPendingThunderAttack();
    this.updateThunderAttacks(dt);

    // 3. 敵キャラクター群の移動・AI更新および敵弾の更新
    this.updateEnemies(dt);
    this.updateEnemyProjectiles(dt);

    // 3b. ボス戦アリーナの進入トリガー・封鎖バリア描画・ターゲット全滅判定
    this.updateBossArenas(dt);

    // 4. チェックポイント点灯判定と回復アイテム（ケーキ）取得判定
    this.updateCheckpointsAndItems(dt);

    // 5. 踏みつけ＆ Hitbox / Hurtbox（攻撃・敵接触・トゲ）の戦闘衝突解決
    this.resolveStageCombat();

    // 5a. MP自動回復（ソフトロック防止：探索時は最大MPまで、ボス戦中は最低保証2まで 2秒ごとに+1）
    this.updateMpAutoRegen(dt);

    // 5b. 被弾によって手から離れた剣のドロップ生成と、フィールド上のドロップ剣の更新・再装備判定
    this.spawnPendingDroppedSword();
    this.updateDroppedSwords(dt);

    // 6. パーティクル・ポップアップ・HUD 表示の同期
    this.particles.update(dt);
    this.floatingTexts.update(dt);
    this.refreshHud(dt);

    if (this.showDebugColliders) {
      this.renderDebugColliders();
    }

    // HPが0になった場合はダメージミス処理へ移行
    if (this.player.hp <= 0) {
      this.onDefeatMiss();
      return;
    }

    // ステージ下端より下へ落下したら落下ミス処理へ移行
    if (this.player.y > this.currentStage.height + 80) {
      this.onFallMiss();
      return;
    }

    // ゴール到達判定
    if (intersectsAABB(this.player.bounds, this.currentStage.goal)) {
      this.onReachGoal();
    }

    // カメラ追従＆シェイク合成＆パララックス背景更新
    this.camera.follow(this.player.centerX, this.player.centerY, dt);
    this.stageView?.updateParallax(this.camera.x, this.camera.y);
    this.camera.applyTo(this.worldContainer);
  }

  /** スコアを加算する */
  public addScore(points: number): void {
    if (points <= 0) return;
    this.score += points;
  }

  /** ポーズメニューを開き、ゲーム進行およびタッチパッドを一時停止する */
  public openPauseMenu(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.game.touch.setGameplayControlsVisible(false);
    this.game.input.clearAll();
    this.game.sound?.setBgmDucked(true);
    this.game.sound?.playSe('ui-select');
    this.pauseModal.open({
      stageName: `${this.currentStage.name} (${this.stageIndex + 1}/${STAGES.length})`,
      score: this.score,
      elapsedSec: this.stageElapsedSec,
      lives: this.lives,
      hasReachedCheckpoint: this.hasReachedCheckpoint,
      isTouchDevice: this.game.touch.isTouchDevice,
      isMuted: this.game.sound?.isMuted ?? false,
    });
  }

  private executePauseAction(action: PauseMenuAction): void {
    this.pauseModal.close();
    this.game.sound?.setBgmDucked(false);
    this.game.sound?.playSe('ui-confirm');

    if (action === 'resume') {
      this.phase = 'playing';
      this.game.touch.setGameplayControlsVisible(true);
      this.game.input.clearAll();
      return;
    }

    if (action === 'world-map') {
      this.returnToWorldMap();
      return;
    }

    this.returnToTitle();
  }

  private executeGameOverAction(action: GameOverAction): void {
    this.gameOverModal.close();
    this.game.sound?.playSe('ui-confirm');

    if (action === 'retry-stage') {
      this.lives = PLAYER_CONFIG.initialLives;
      this.score = this.stageStartScore;
      this.loadStage(this.stageIndex, true);
      return;
    }

    this.returnToTitle();
  }

  /** ヒットストップ（瞬間フリーズ演出）を発動する */
  private triggerHitstop(durationSec: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, durationSec);
  }

  /** プレイヤーの離陸・空中再ジャンプ・着地・疾走・攻撃開始に応じた砂埃エフェクトとSEを発火する */
  private handlePlayerMovementFeedback(
    dt: number,
    wasGrounded: boolean,
    prevVy: number,
    wasAttacking: boolean,
    prevAirJumpCount: number,
    wasChargeReady: boolean,
  ): void {
    const footX = this.player.centerX;
    const footY = this.player.y + this.player.height;

    if (!wasChargeReady && this.player.isSwordChargeReady) {
      this.game.sound?.playSe('sword-charge-ready');
    }

    if (this.player.currentAirJumpCount > prevAirJumpCount) {
      // みかんパワー中の空中再ジャンプ：シトラスリング＆お星さま＋少し高めのジャンプSE
      emitFootDust(this.particles, footX, footY, 'air-jump');
      const pitchBoost = Math.min(1.35, 1.06 + this.player.currentAirJumpCount * 0.04);
      this.game.sound?.playSe('jump', { speed: pitchBoost });
      this.runDustTimer = 0;
    } else if (wasGrounded && !this.player.grounded && this.player.state === 'jump') {
      emitFootDust(this.particles, footX, footY, 'takeoff');
      this.game.sound?.playSe('jump');
      this.runDustTimer = 0;
    } else if (!wasGrounded && this.player.grounded && prevVy > 130) {
      emitFootDust(this.particles, footX, footY, 'land');
      this.runDustTimer = 0.08;
    } else if (this.player.grounded && Math.abs(this.player.vx) > 220) {
      this.runDustTimer -= dt;
      if (this.runDustTimer <= 0) {
        emitFootDust(this.particles, footX, footY, 'step');
        this.runDustTimer = 0.18;
      }
    } else {
      this.runDustTimer = 0;
    }

    if (!wasAttacking && this.player.isAttacking) {
      if (this.player.isUsingSwordAttack) {
        const step = this.player.currentSwordComboStep;
        this.game.sound?.playSe(
          step === 3 ? 'sword-attack-3' : step === 2 ? 'sword-attack-2' : 'sword-attack',
        );
      } else {
        this.game.sound?.playSe('attack');
      }
    }
  }

  /**
   * 宝箱との重なりガイド表示更新と、マス上でのジャンプボタン開封処理を行う。
   */
  private handleChestInteractions(): void {
    if (this.chests.length === 0 || this.player.hp <= 0) return;

    const { input } = this.game;
    const playerBox = this.player.bounds;
    const isOneWayDropInput =
      this.player.grounded && this.player.groundedOnOneWay && input.isDown('down');
    let jumpConsumed = false;

    for (const chest of this.chests) {
      const overlapping = !chest.isOpened && intersectsAABB(playerBox, chest.bounds);
      chest.setPlayerNearby(overlapping);

      if (
        overlapping &&
        !jumpConsumed &&
        !isOneWayDropInput &&
        input.isJustPressed('jump')
      ) {
        const acquired = chest.open();
        if (acquired) {
          input.consumeJustPressed('jump');
          jumpConsumed = true;
          this.applyChestReward(chest, acquired);
        }
      }
    }
  }

  /** 宝箱から獲得したアイテムの効果・スコア・演出を適用する */
  private applyChestReward(
    chest: TreasureChest,
    kind: StageItemKind,
  ): void {
    const cx = chest.bounds.x + chest.bounds.width * 0.5;
    const cy = chest.bounds.y;
    this.addScore(SCORE_CONFIG.chestOpenBonus);
    this.game.sound?.playSe('chest-open');

    if (kind === 'sword') {
      this.player.equipSword();
      emitCelebrationSparkles(this.particles, cx, cy, 'sword');
      this.game.sound?.playSe('sword-equip');
      return;
    }

    if (kind === 'mikan') {
      this.player.activateMikanPower();
      emitCelebrationSparkles(this.particles, cx, cy, 'mikan');
      this.game.sound?.playSe('powerup');
      return;
    }

    if (kind === 'doctor-yellow') {
      this.lives += GIMMICK_CONFIG.doctorYellow.extraLives;
      emitCelebrationSparkles(this.particles, cx, cy, 'one-up');
      this.spawnOneUpPopup();
      this.game.sound?.playSe('one-up');
      this.refreshHud(0);
      return;
    }

    if (kind === 'chili') {
      this.player.unlockSpecial1();
      emitCelebrationSparkles(this.particles, cx, cy, 'flame');
      this.spawnSkillLearnPopup('かえんほうしゃ 習得!');
      this.game.sound?.playSe('skill-learn');
      this.refreshHud(0);
      return;
    }

    // ケーキの場合：HPが減っていれば即回復し、満タン時は無駄にならないよう宝箱の上にケーキを出現させる
    emitCelebrationSparkles(this.particles, cx, cy, 'heal');
    if (!this.player.isFullHp) {
      this.player.heal(GIMMICK_CONFIG.cake.healAmount);
      this.game.sound?.playSe('heal');
    } else {
      const spawnedCake = createStageItem(
        `${chest.id}-spawned-cake`,
        {
          kind: 'cake',
          x: Math.round(cx - GIMMICK_CONFIG.cake.width * 0.5),
          y: chest.bounds.y - GIMMICK_CONFIG.cake.height - 8,
        },
      );
      this.items.push(spawnedCake);
      this.itemLayer.addChild(spawnedCake.container);
    }
  }

  /** プレイヤー被弾時に剣を落としていた場合、放物線で飛ぶ DroppedSword を生成する */
  private spawnPendingDroppedSword(): void {
    const dropEvent = this.player.consumePendingSwordDrop();
    if (!dropEvent || this.player.hp <= 0) return;

    const dropped = new DroppedSword(dropEvent);
    this.droppedSwords.push(dropped);
    this.itemLayer.addChild(dropped.container);
    this.game.sound?.playSe('sword-drop');
  }

  /** 飛ばされた剣の物理・点滅更新と、3秒以内の接触による再装備を処理する */
  private updateDroppedSwords(dt: number): void {
    if (this.droppedSwords.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.droppedSwords.length; i++) {
      const sword = this.droppedSwords[i]!;
      sword.fixedUpdate(
        dt,
        this.activeSolidPlatforms,
        this.activeOneWayPlatforms,
        this.currentStage.width,
      );

      if (sword.tryReequipBy(this.player)) {
        emitCelebrationSparkles(
          this.particles,
          this.player.centerX,
          this.player.centerY,
          'sword',
        );
        this.game.sound?.playSe('sword-equip');
      }

      if (sword.isFinished) {
        this.itemLayer.removeChild(sword.container);
        sword.container.destroy({ children: true });
      } else {
        this.droppedSwords[writeIdx++] = sword;
      }
    }
    this.droppedSwords.length = writeIdx;
  }

  /** 溜め攻撃解放時に前方へ飛ぶ剣の衝撃波を生成する */
  private spawnPendingShockwave(): void {
    const ev = this.player.consumePendingShockwave();
    if (!ev || this.player.hp <= 0) return;

    this.shockwaveCounter++;
    const wave = new SwordShockwave({
      id: `${this.currentStage.id}-wave-${this.shockwaveCounter}`,
      x: ev.x,
      y: ev.y,
      direction: ev.direction,
    });
    this.shockwaves.push(wave);
    this.itemLayer.addChild(wave.container);
    this.game.sound?.playSe('sword-shockwave');
    this.camera.shake(2.5, 0.09);
  }

  /** 特殊攻撃1（火炎放射）の発射イベントを受け取って FlameBreath を生成する */
  private spawnPendingFlameBreath(): void {
    const ev = this.player.consumePendingFlameBreath();
    if (!ev || this.player.hp <= 0) return;

    this.flameBreathCounter++;
    const flame = new FlameBreath({
      id: `${this.currentStage.id}-flame-${this.flameBreathCounter}`,
      originX: ev.originX,
      originY: ev.originY,
      direction: ev.direction,
    });
    this.flameBreaths.push(flame);
    this.itemLayer.addChild(flame.container);
    this.game.sound?.playSe('flame-breath');
    this.camera.shake(3.4, 0.16);
  }

  /** 発動中の火炎放射をプレイヤー口元に追従更新し、終了したものを破棄する */
  private updateFlameBreaths(dt: number): void {
    if (this.flameBreaths.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.flameBreaths.length; i++) {
      const flame = this.flameBreaths[i]!;
      const mouthX =
        flame.direction === 1 ? this.player.x + this.player.width - 2 : this.player.x + 2;
      const mouthY = this.player.y + Math.round(this.player.height * 0.25);
      flame.fixedUpdate(dt, mouthX, mouthY);

      if (!flame.isAlive) {
        this.itemLayer.removeChild(flame.container);
        flame.container.destroy({ children: true });
      } else {
        // 火炎放射による氷の壁（IceWall）融解チェック
        let anyWallMelted = false;
        for (const wall of this.iceWalls) {
          if (!wall.isAlive) continue;
          if (intersectsAABB(flame.bounds, wall.bounds)) {
            const hit = wall.applyFlameHit(flame.id);
            if (hit) {
              const cx = wall.bounds.x + wall.bounds.width * 0.5;
              const cy = wall.bounds.y + wall.bounds.height * 0.5;
              emitIceBurstEffect(this.particles, cx, cy, hit.melted);
              this.game.sound?.playSe(hit.melted ? 'ice-shatter' : 'ice-freeze');
              this.camera.shake(hit.melted ? 4.8 : 2.6, hit.melted ? 0.16 : 0.1);
              if (hit.melted) {
                anyWallMelted = true;
              }
            }
          }
        }
        if (anyWallMelted) {
          this.rebuildActivePlatformLists();
        }

        emitFlameBreathParticles(
          this.particles,
          mouthX,
          mouthY,
          flame.direction,
          flame.flameLength,
          flame.flameHalfHeight,
          FlameBreath.TILT_ANGLE_RAD,
        );
        this.flameBreaths[writeIdx++] = flame;
      }
    }
    this.flameBreaths.length = writeIdx;
  }

  /** 特殊攻撃2（氷攻撃：フロストランス）の発射イベントを受け取って IceAttack を生成する */
  private spawnPendingIceAttack(): void {
    const ev = this.player.consumePendingIceAttack();
    if (!ev || this.player.hp <= 0) return;

    this.iceAttackCounter++;
    const ice = new IceAttack({
      id: `${this.currentStage.id}-ice-${this.iceAttackCounter}`,
      originX: ev.originX,
      originY: ev.originY,
      direction: ev.direction,
    });
    this.iceAttacks.push(ice);
    this.itemLayer.addChild(ice.container);
    this.game.sound?.playSe('ice-attack');
    this.camera.shake(2.4, 0.1);
  }

  /** 飛行中の氷攻撃を更新し、トレイル放出＆壁衝突時の氷砕け演出を行う */
  private updateIceAttacks(dt: number): void {
    if (this.iceAttacks.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.iceAttacks.length; i++) {
      const ice = this.iceAttacks[i]!;
      ice.fixedUpdate(dt, this.activeSolidPlatforms);

      if (!ice.isAlive) {
        if (ice.didHitWall) {
          emitIceBurstEffect(this.particles, ice.centerX, ice.centerY, false);
          this.game.sound?.playSe('ice-shatter');
        }
        this.itemLayer.removeChild(ice.container);
        ice.container.destroy({ children: true });
      } else {
        emitIceTrailParticles(this.particles, ice.centerX, ice.centerY, ice.direction);
        this.iceAttacks[writeIdx++] = ice;
      }
    }
    this.iceAttacks.length = writeIdx;
  }

  /** 特殊攻撃3（雷攻撃：サンダーチェイン）の発射イベントを受け取り、周囲＆上空の敵へ即着弾＋連鎖放電する */
  private spawnPendingThunderAttack(): void {
    const ev = this.player.consumePendingThunderAttack();
    if (!ev || this.player.hp <= 0) return;

    // 1. プレイヤー周囲（半径 thunderSearchRadius）内の最も近い生存敵を捕捉
    const candidates = this.enemies.filter((e) => e.isAlive && e.hurtbox.active);
    const chainedEnemies: Enemy[] = [];
    const visited = new Set<string>();

    let firstTarget: Enemy | null = null;
    let bestDist: number = PLAYER_CONFIG.thunderSearchRadius;
    for (const enemy of candidates) {
      const dist = Math.hypot(enemy.centerX - ev.originX, enemy.centerY - ev.originY);
      if (dist <= bestDist) {
        bestDist = dist;
        firstTarget = enemy;
      }
    }

    if (firstTarget) {
      chainedEnemies.push(firstTarget);
      visited.add(firstTarget.entityId);

      // 2. 近くの敵へ最大 thunderMaxTargets 体までチェインライトニング連鎖
      while (chainedEnemies.length < PLAYER_CONFIG.thunderMaxTargets) {
        const last = chainedEnemies[chainedEnemies.length - 1]!;
        let nextTarget: Enemy | null = null;
        let nextDist: number = PLAYER_CONFIG.thunderChainRadius;

        for (const enemy of candidates) {
          if (visited.has(enemy.entityId)) continue;
          const dist = Math.hypot(enemy.centerX - last.centerX, enemy.centerY - last.centerY);
          if (dist <= nextDist) {
            nextDist = dist;
            nextTarget = enemy;
          }
        }
        if (!nextTarget) break;
        chainedEnemies.push(nextTarget);
        visited.add(nextTarget.entityId);
      }
    }

    // 3. 捕捉した敵へダメージ＆感電しびれを即座に適用
    let anyDamaged = false;
    let anyDefeated = false;
    for (const enemy of chainedEnemies) {
      const defense = enemy.checkAttackDefense('thunder-attack', ev.originX);
      if (defense.blocked) {
        emitIceBurstEffect(this.particles, enemy.centerX, enemy.centerY, false);
        continue;
      }
      const wasAlive = enemy.isAlive;
      const wasFrozen = enemy.isFrozen;
      const knockDir: -1 | 1 = enemy.centerX >= ev.originX ? 1 : -1;
      if (enemy.takeDamage(PLAYER_CONFIG.thunderAttackDamage, knockDir, false, 0.55, 0.45)) {
        anyDamaged = true;
        if (wasFrozen) {
          enemy.clearFreeze();
          emitIceBurstEffect(this.particles, enemy.centerX, enemy.centerY, true);
        }
        const defeated = wasAlive && !enemy.isAlive;
        if (defeated) {
          anyDefeated = true;
          this.addScore(SCORE_CONFIG.enemyDefeat[enemy.kind]);
        } else {
          const shockDur = enemy.isBoss
            ? PLAYER_CONFIG.thunderBossShockDuration
            : PLAYER_CONFIG.thunderShockDuration;
          enemy.applyShock(shockDur);
        }
        emitThunderImpactEffect(this.particles, enemy.centerX, enemy.centerY);
      }
    }

    if (anyDamaged) {
      this.syncStageCombatBoxes();
    }

    // 4. 落雷＆連鎖ビジュアル生成（敵不在時も前方へ落雷）
    this.thunderAttackCounter++;
    const thunder = new ThunderAttack({
      id: `${this.currentStage.id}-thunder-${this.thunderAttackCounter}`,
      originX: ev.originX,
      originY: ev.originY,
      direction: ev.direction,
      targets: chainedEnemies.map((e) => ({ x: e.centerX, y: e.centerY })),
    });
    this.thunderAttacks.push(thunder);
    this.itemLayer.addChild(thunder.container);

    emitThunderCastEffect(this.particles, ev.originX, ev.originY);
    if (chainedEnemies.length === 0) {
      const pt = thunder.strikePoints[0]!;
      emitThunderImpactEffect(this.particles, pt.x, pt.y);
    }

    this.game.sound?.playSe('thunder-attack');
    this.camera.shake(anyDefeated ? 5.6 : 4.2, 0.18);
    if (anyDamaged) {
      this.triggerHitstop(anyDefeated ? 0.055 : 0.04);
    }
  }

  /** 発動中の雷攻撃ビジュアルを更新し、終了したものを破棄する */
  private updateThunderAttacks(dt: number): void {
    if (this.thunderAttacks.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.thunderAttacks.length; i++) {
      const thunder = this.thunderAttacks[i]!;
      thunder.fixedUpdate(dt);

      if (!thunder.isAlive) {
        this.itemLayer.removeChild(thunder.container);
        thunder.container.destroy({ children: true });
      } else {
        this.thunderAttacks[writeIdx++] = thunder;
      }
    }
    this.thunderAttacks.length = writeIdx;
  }

  /** 飛行中の剣衝撃波の移動と寿命・壁衝突消滅を更新する */
  private updateShockwaves(dt: number): void {
    if (this.shockwaves.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.shockwaves.length; i++) {
      const wave = this.shockwaves[i]!;
      wave.fixedUpdate(dt, this.activeSolidPlatforms, this.currentStage.width);
      if (!wave.isAlive) {
        this.itemLayer.removeChild(wave.container);
        wave.container.destroy({ children: true });
      } else {
        this.shockwaves[writeIdx++] = wave;
      }
    }
    this.shockwaves.length = writeIdx;
  }

  /** 動く足場を更新し、乗っているエンティティを追従移動させた上で有効コライダー配列を再構築する */
  private updateMovingPlatformsAndCarry(dt: number): void {
    // 1. まずすべての動的ギミックを今フレーム位置へ進める
    for (const mp of this.movingPlatforms) {
      mp.fixedUpdate(dt);
    }

    for (const fi of this.fallingIcePlatforms) {
      fi.triggerIfRiding(this.player.bounds, this.player.grounded);
      fi.fixedUpdate(dt);
    }

    for (const wall of this.iceWalls) {
      wall.fixedUpdate(dt);
    }

    // 2. 更新後の全床コライダー配列を構築しつつ、動的キャリア一覧を揃える
    const carriers: DynamicPlatformCarrier[] = [];
    const carrierColliders: OneWayPlatformRect[] = [];
    const carrierIsOneWay: boolean[] = [];
    const staticSolidsForCarry: Rect[] =
      this.iceWalls.length > 0
        ? [...this.staticSolidPlatforms]
        : this.staticSolidPlatforms;

    this.rebuildActivePlatformLists(
      carriers,
      carrierColliders,
      carrierIsOneWay,
      staticSolidsForCarry,
    );

    if (carriers.length === 0) return;

    // 3. プレイヤー・敵それぞれについて「接している中で最も高い床」を優先してキャリー適用
    const applyCarryToEntity = (
      bounds: Rect,
      grounded: boolean,
      applyFn: (
        dx: number,
        dy: number,
        solids: readonly Rect[],
        oneWays: readonly OneWayPlatformRect[],
      ) => void,
    ): void => {
      const carry = resolveHighestPlatformCarry(
        bounds,
        grounded,
        carriers,
        staticSolidsForCarry,
        this.staticOneWayPlatforms,
      );
      if (!carry) return;

      const chosenCollider = carrierColliders[carry.carrierIndex];
      const chosenOneWay = carrierIsOneWay[carry.carrierIndex];
      const otherSolids = chosenOneWay
        ? this.activeSolidPlatforms
        : this.activeSolidPlatforms.filter((plat) => plat !== chosenCollider);
      const otherOneWays = chosenOneWay
        ? this.activeOneWayPlatforms.filter((plat) => plat !== chosenCollider)
        : this.activeOneWayPlatforms;

      applyFn(carry.dx, carry.dy, otherSolids, otherOneWays);
    };

    applyCarryToEntity(
      this.player.bounds,
      this.player.grounded,
      (dx, dy, solids, oneWays) => {
        this.player.applyPlatformCarry(dx, dy, solids, oneWays);
      },
    );

    for (const enemy of this.enemies) {
      if (!enemy.isAlive) continue;
      applyCarryToEntity(
        enemy.bounds,
        enemy.grounded,
        (dx, dy, solids, oneWays) => {
          enemy.applyPlatformCarry(dx, dy, solids, oneWays);
        },
      );
    }
  }

  private rebuildActivePlatformLists(
    carriers?: DynamicPlatformCarrier[],
    carrierColliders?: OneWayPlatformRect[],
    carrierIsOneWay?: boolean[],
    staticSolidsForCarry?: Rect[],
  ): void {
    const hasDynamic =
      this.movingPlatforms.length > 0 ||
      this.iceWalls.length > 0 ||
      this.fallingIcePlatforms.length > 0;
    if (!hasDynamic) {
      this.activeSolidPlatforms = this.staticSolidPlatforms;
      this.activeOneWayPlatforms = this.staticOneWayPlatforms;
      return;
    }

    this.activeSolidPlatforms = [...this.staticSolidPlatforms];
    this.activeOneWayPlatforms = [...this.staticOneWayPlatforms];

    for (const mp of this.movingPlatforms) {
      const col = mp.collider;
      if (mp.oneWay) {
        this.activeOneWayPlatforms.push(col);
      } else {
        this.activeSolidPlatforms.push(col);
      }
      if (carriers && carrierColliders && carrierIsOneWay) {
        carriers.push({
          x: mp.x,
          y: mp.y,
          width: mp.width,
          height: mp.height,
          prevX: mp.prevX,
          prevY: mp.prevY,
          deltaX: mp.deltaX,
          deltaY: mp.deltaY,
          rideTolerance: 3,
        });
        carrierColliders.push(col);
        carrierIsOneWay.push(mp.oneWay);
      }
    }

    for (const wall of this.iceWalls) {
      const col = wall.collider;
      if (col) {
        this.activeSolidPlatforms.push(col);
        if (staticSolidsForCarry && staticSolidsForCarry !== this.staticSolidPlatforms) {
          staticSolidsForCarry.push(col);
        }
      }
    }

    for (const fi of this.fallingIcePlatforms) {
      const col = fi.collider;
      if (col) {
        if (fi.oneWay) {
          this.activeOneWayPlatforms.push(col);
        } else {
          this.activeSolidPlatforms.push(col);
        }
        if (carriers && carrierColliders && carrierIsOneWay) {
          carriers.push({
            x: fi.x,
            y: fi.y,
            width: fi.width,
            height: fi.height,
            prevX: fi.x,
            prevY: fi.prevY,
            deltaX: 0,
            deltaY: fi.deltaY,
            rideTolerance: 4,
          });
          carrierColliders.push(col);
          carrierIsOneWay.push(fi.oneWay);
        }
      }
    }
  }

  /** チェックポイント通過更新とケーキ取得によるHP回復・スコア加算を行う */
  private updateCheckpointsAndItems(dt: number): void {
    const playerBox = this.player.bounds;

    for (const cp of this.checkpoints) {
      cp.fixedUpdate(dt);
      if (!cp.isActivated && this.player.hp > 0 && intersectsAABB(playerBox, cp.bounds)) {
        if (cp.activate()) {
          this.addScore(SCORE_CONFIG.checkpointBonus);
          emitCelebrationSparkles(
            this.particles,
            cp.bounds.x + cp.bounds.width * 0.5,
            cp.bounds.y + 18,
            'checkpoint',
          );
          this.game.sound?.playSe('checkpoint');
          const nextPos = cp.getRespawnPosition(this.player.width, this.player.height);
          if (!this.hasReachedCheckpoint || nextPos.x >= this.activeRespawnPos.x) {
            this.activeRespawnPos = nextPos;
            this.hasReachedCheckpoint = true;
          }
        }
      }
    }

    for (const chest of this.chests) {
      chest.fixedUpdate(dt);
    }

    for (const item of this.items) {
      item.fixedUpdate(dt);
      if (item.tryCollectBy(this.player)) {
        if (item.kind === 'mikan') {
          this.addScore(SCORE_CONFIG.mikanCollect);
          emitCelebrationSparkles(
            this.particles,
            this.player.centerX,
            this.player.centerY,
            'mikan',
          );
          this.game.sound?.playSe('powerup');
        } else if (item.kind === 'sword') {
          this.addScore(SCORE_CONFIG.swordCollect);
          emitCelebrationSparkles(
            this.particles,
            this.player.centerX,
            this.player.centerY,
            'sword',
          );
          this.game.sound?.playSe('sword-equip');
        } else if (item.kind === 'doctor-yellow') {
          this.lives += GIMMICK_CONFIG.doctorYellow.extraLives;
          this.addScore(SCORE_CONFIG.doctorYellowCollect);
          emitCelebrationSparkles(
            this.particles,
            this.player.centerX,
            this.player.centerY,
            'one-up',
          );
          this.spawnOneUpPopup();
          this.game.sound?.playSe('one-up');
        } else if (item.kind === 'chili') {
          this.addScore(SCORE_CONFIG.chiliCollect);
          emitCelebrationSparkles(
            this.particles,
            this.player.centerX,
            this.player.centerY,
            'flame',
          );
          this.spawnSkillLearnPopup('かえんほうしゃ 習得!');
          this.game.sound?.playSe('skill-learn');
        } else {
          this.addScore(SCORE_CONFIG.cakeCollect);
          emitCelebrationSparkles(
            this.particles,
            this.player.centerX,
            this.player.centerY,
            'heal',
          );
          this.game.sound?.playSe('heal');
        }
      }
    }
  }

  /** ボス戦中にアリーナ外の雑魚敵を一時隔離（更新停止・非表示・判定除外）すべきか判定する */
  private isNonArenaEnemySuspended(enemy: Enemy): boolean {
    return (
      this.activeBossArena !== null &&
      !this.activeBossArena.enemies.includes(enemy)
    );
  }

  /** ボス戦終了・中断時に一時隔離していた非アリーナ敵の表示を復元する */
  private restoreSuspendedNonArenaEnemies(): void {
    for (const enemy of this.enemies) {
      if (!enemy.isRemoved) {
        enemy.container.visible = true;
      }
    }
  }

  /** 敵キャラクター全員の更新と戦闘判定リストの同期を行う */
  private updateEnemies(dt: number): void {
    const activeBounds = this.activeBossArena
      ? {
          minX: this.activeBossArena.data.minX,
          maxX: this.activeBossArena.data.maxX,
        }
      : undefined;
    const context = {
      playerCenterX: this.player.centerX,
      playerCenterY: this.player.centerY,
      hazardRects: this.spikeHazardRects,
      arenaBounds: activeBounds,
    };

    for (const enemy of this.enemies) {
      if (this.isNonArenaEnemySuspended(enemy)) {
        continue;
      }
      const wasAlive = enemy.isAlive;
      enemy.fixedUpdate(
        dt,
        this.activeSolidPlatforms,
        this.activeOneWayPlatforms,
        context,
      );
      // 遠距離ショット型エネミーの発射リクエストを回収して敵弾を生成する
      if (enemy.isAlive && enemy instanceof ShooterEnemy) {
        const req = enemy.consumePendingProjectile();
        if (req) {
          this.enemyProjectileCounter++;
          const projectile = new EnemyProjectile({
            id: `${this.currentStage.id}-eproj-${this.enemyProjectileCounter}`,
            x: req.x,
            y: req.y,
            direction: req.direction,
            speed: req.speed,
            maxRange: req.maxRange,
            damage: req.damage,
          });
          this.enemyProjectiles.push(projectile);
          this.itemLayer.addChild(projectile.container);
          this.game.sound?.playSe('enemy-shoot');
        }
      }

      // ボス（中ボス・大ボス）の飛び道具発射リクエストを回収して氷弾を生成する
      if (enemy.isAlive && enemy instanceof BaseBossEnemy) {
        const bossReqs = enemy.consumePendingProjectiles();
        if (bossReqs.length > 0) {
          for (const req of bossReqs) {
            this.enemyProjectileCounter++;
            const projectile = new EnemyProjectile({
              id: `${this.currentStage.id}-bproj-${this.enemyProjectileCounter}`,
              x: req.x,
              y: req.y,
              direction: req.direction,
              speed: req.speed,
              vx: req.vx,
              vy: req.vy,
              maxRange: req.maxRange,
              damage: req.damage,
              size: req.size,
              style: req.style,
            });
            this.enemyProjectiles.push(projectile);
            this.itemLayer.addChild(projectile.container);
          }
          this.game.sound?.playSe('enemy-shoot');
        }
      }

      // 穴へ落下した敵は撃破扱いにする
      if (enemy.isAlive && enemy.y > this.currentStage.height + 120) {
        enemy.takeDamage(enemy.hp, 1);
      }
      if (wasAlive && !enemy.isAlive) {
        this.addScore(SCORE_CONFIG.enemyDefeat[enemy.kind]);
      }
    }

    this.syncStageCombatBoxes();
  }

  /** 飛行中の敵弾の移動と壁衝突・射程限界消滅を更新する */
  private updateEnemyProjectiles(dt: number): void {
    if (this.enemyProjectiles.length === 0) return;

    let writeIdx = 0;
    for (let i = 0; i < this.enemyProjectiles.length; i++) {
      const proj = this.enemyProjectiles[i]!;
      proj.fixedUpdate(dt, this.activeSolidPlatforms, this.currentStage.width);
      if (!proj.isAlive) {
        this.itemLayer.removeChild(proj.container);
        proj.container.destroy({ children: true });
      } else {
        this.enemyProjectiles[writeIdx++] = proj;
      }
    }
    this.enemyProjectiles.length = writeIdx;
    this.syncStageCombatBoxes();
  }

  /** トゲギミックおよび生存中の敵からアクティブな Hitbox / Hurtbox を収集する */
  private syncStageCombatBoxes(): void {
    this.stageHitboxes = [];
    this.stageHurtboxes = [];

    for (const spike of this.spikes) {
      this.stageHitboxes.push(spike.hitbox);
    }

    for (const proj of this.enemyProjectiles) {
      if (proj.isAlive) {
        this.stageHitboxes.push(proj.hitbox);
      }
    }

    for (const enemy of this.enemies) {
      if (!enemy.isAlive || this.isNonArenaEnemySuspended(enemy)) continue;
      this.stageHurtboxes.push(enemy.hurtbox);
      for (const hb of enemy.getActiveHitboxes()) {
        this.stageHitboxes.push(hb);
      }
    }
  }

  /** プレイヤーとステージ上の敵・ギミック間の踏みつけ＆ Hitbox / Hurtbox 衝突を一括解決する */
  private resolveStageCombat(): void {
    // 1. 落下中の踏みつけ攻撃を接触ダメージより先に判定・解決する
    this.resolveStompAttacks();

    // 2. 羽スイング・剣3連撃・前方衝撃波・火炎放射・氷攻撃および敵接触・トゲダメージの Hitbox / Hurtbox 解決
    const shockwaveHits = this.shockwaves
      .filter((w) => w.isAlive)
      .map((w) => w.hitbox);
    const flameHits = this.flameBreaths
      .filter((f) => f.isAlive)
      .map((f) => f.hitbox);
    const iceHits = this.iceAttacks
      .filter((ic) => ic.isAlive)
      .map((ic) => ic.hitbox);
    const playerHits = [
      ...this.player.getActiveHitboxes(),
      ...shockwaveHits,
      ...flameHits,
      ...iceHits,
    ];
    if (playerHits.length === 0 && this.stageHitboxes.length === 0) {
      return;
    }

    const allHitboxes: Hitbox[] = [...playerHits, ...this.stageHitboxes];
    const allHurtboxes: Hurtbox[] = [this.player.hurtbox, ...this.stageHurtboxes];

    const events = resolveCombatHits(allHitboxes, allHurtboxes);
    if (events.length === 0) return;

    let enemyDamaged = false;
    for (const ev of events) {
      if (ev.hurtbox.entityId === this.player.entityId) {
        if (ev.hitbox.skillId === 'enemy-projectile') {
          const hitProj = this.enemyProjectiles.find(
            (p) => p.isAlive && p.hitbox.instanceId === ev.hitbox.instanceId,
          );
          hitProj?.deactivate();
        }
        if (this.player.takeDamage(ev.damage, ev.knockbackDir)) {
          emitPlayerHurtEffect(
            this.particles,
            this.player.centerX,
            this.player.centerY,
          );
          this.game.sound?.playSe('player-hurt');
          this.camera.shake(7.5, 0.25);
          this.triggerHitstop(0.065);
        }
      } else {
        const targetEnemy = this.enemyById.get(ev.hurtbox.entityId);
        if (targetEnemy) {
          const skillId = ev.hitbox.skillId;
          const attackerCenterX =
            skillId === 'sword-shockwave' || skillId === 'ice-attack'
              ? ev.hitbox.rect.x + ev.hitbox.rect.width * 0.5
              : this.player.centerX;
          const defense = targetEnemy.checkAttackDefense(skillId, attackerCenterX);
          if (defense.blocked) {
            // 氷結アーマー（火炎専用）や正面盾ガードによる弾きフィードバック
            emitIceBurstEffect(
              this.particles,
              targetEnemy.centerX,
              targetEnemy.centerY,
              false,
            );
            this.game.sound?.playSe('ice-freeze');
            continue;
          }

          const wasAlive = targetEnemy.isAlive;
          const wasFrozen = targetEnemy.isFrozen;
          if (
            targetEnemy.takeDamage(
              ev.damage,
              ev.knockbackDir,
              false,
              ev.knockbackScaleX,
              ev.knockbackScaleY,
            )
          ) {
            enemyDamaged = true;
            const isSpecialMagic =
              skillId === 'flame-breath' ||
              skillId === 'ice-attack' ||
              skillId === 'thunder-attack';

            // 通常攻撃（羽スイング・剣3連撃・剣溜め衝撃波）が敵にヒットしたら MP を +1 回復
            if (!isSpecialMagic) {
              this.player.restoreMp(PLAYER_CONFIG.mpGainOnNormalHit);
            }

            const defeated = wasAlive && !targetEnemy.isAlive;
            if (defeated) {
              this.addScore(SCORE_CONFIG.enemyDefeat[targetEnemy.kind]);
            }

            // 氷攻撃ヒット：凍結付与＆氷エフェクト
            if (skillId === 'ice-attack') {
              if (!defeated) {
                const freezeDur = targetEnemy.isBoss
                  ? PLAYER_CONFIG.iceBossFreezeDuration
                  : PLAYER_CONFIG.iceFreezeDuration;
                targetEnemy.applyFreeze(freezeDur);
              }
              emitIceBurstEffect(
                this.particles,
                targetEnemy.centerX,
                targetEnemy.centerY,
                defeated,
              );
              this.game.sound?.playSe(defeated ? 'ice-shatter' : 'ice-freeze');
              this.camera.shake(defeated ? 4.4 : 2.8, 0.12);
              this.triggerHitstop(defeated ? 0.048 : 0.032);
            } else {
              // 凍結中の敵へ他攻撃がヒットしたら氷砕け演出を発生
              if (wasFrozen) {
                targetEnemy.clearFreeze();
                emitIceBurstEffect(
                  this.particles,
                  targetEnemy.centerX,
                  targetEnemy.centerY,
                  true,
                );
                this.game.sound?.playSe('ice-shatter');
              }

              const isSwordFinisher = skillId === 'sword-slash-3';
              if (isSwordFinisher) {
                emitSwordFinisherHitEffect(
                  this.particles,
                  targetEnemy.centerX,
                  targetEnemy.centerY,
                  ev.knockbackDir,
                );
                this.game.sound?.playSe(defeated ? 'enemy-defeat' : 'enemy-hit');
                this.camera.shake(defeated ? 6.0 : 5.2, 0.18);
                this.triggerHitstop(defeated ? 0.065 : 0.056);
              } else {
                emitAttackHitEffect(
                  this.particles,
                  targetEnemy.centerX,
                  targetEnemy.centerY,
                  defeated,
                );
                this.game.sound?.playSe(defeated ? 'enemy-defeat' : 'enemy-hit');
                this.camera.shake(defeated ? 4.8 : 3.2, 0.13);
                this.triggerHitstop(defeated ? 0.052 : 0.036);
              }
            }
          }
        }
      }
    }

    if (enemyDamaged) {
      this.syncStageCombatBoxes();
    }
  }

  /**
   * プレイヤーが敵を上から踏みつけたか判定し、成立時は敵へダメージを与えて小ジャンプさせる。
   */
  private resolveStompAttacks(): void {
    if (!this.player.canStomp() || this.enemies.length === 0) {
      return;
    }

    const stompedEnemies: Enemy[] = [];
    let highestEnemyTop = Number.POSITIVE_INFINITY;

    for (const enemy of this.enemies) {
      if (!enemy.isAlive || enemy.isStompImmune) continue;
      const hurt = enemy.hurtbox;
      if (!hurt.active) continue;

      if (this.player.canStompTarget(hurt.rect)) {
        stompedEnemies.push(enemy);
        if (hurt.rect.y < highestEnemyTop) {
          highestEnemyTop = hurt.rect.y;
        }
      }
    }

    if (stompedEnemies.length === 0) {
      return;
    }

    let anyDefeated = false;
    for (const enemy of stompedEnemies) {
      const wasAlive = enemy.isAlive;
      const knockbackDir: -1 | 1 = enemy.centerX >= this.player.centerX ? 1 : -1;
      enemy.takeDamage(PLAYER_CONFIG.stompDamage, knockbackDir, true);
      // 踏みつけ攻撃でも MP を +1 回復
      this.player.restoreMp(PLAYER_CONFIG.mpGainOnNormalHit);
      const defeated = wasAlive && !enemy.isAlive;
      if (defeated) {
        anyDefeated = true;
        this.addScore(SCORE_CONFIG.enemyDefeat[enemy.kind]);
        emitAttackHitEffect(this.particles, enemy.centerX, enemy.centerY, true);
      }
    }

    this.player.bounceFromStomp(highestEnemyTop);
    emitStompBounceEffect(this.particles, this.player.centerX, highestEnemyTop);
    this.game.sound?.playSe('stomp');
    if (anyDefeated) {
      this.game.sound?.playSe('enemy-defeat');
    }
    this.camera.shake(3.6, 0.12);
    this.triggerHitstop(0.038);
    this.syncStageCombatBoxes();
  }

  /** 指定インデックスのステージを構築・リセットする */
  private loadStage(
    index: number,
    resetStageStats: boolean,
    preserveEquipment = false,
  ): void {
    const stagePool = this.isDebugWorldMode ? DEBUG_STAGES : STAGES;
    const safeIndex = ((index % stagePool.length) + stagePool.length) % stagePool.length;
    const stageData = stagePool[safeIndex];
    if (!stageData) return;

    this.stageIndex = safeIndex;
    this.currentStage = stageData;
    this.phase = 'playing';
    this.phaseTimer = 0;
    this.hitstopTimer = 0;
    this.runDustTimer = 0;
    this.pendingClearStoryId = null;
    this.noticeBanner.visible = false;
    this.clearModal.visible = false;
    this.pauseModal.close();
    this.gameOverModal.close();
    this.game.touch.setGameplayControlsVisible(true);
    this.game.sound?.setBgmDucked(false);
    this.game.sound?.playBgm(getBgmIdForTheme(this.currentStage.theme));

    if (resetStageStats) {
      this.stageElapsedSec = 0;
      this.stageRetries = 0;
      this.stageStartScore = this.score;
    }

    this.staticSolidPlatforms = [];
    this.staticOneWayPlatforms = [];
    for (const plat of this.currentStage.platforms) {
      if (isOneWayPlatform(plat)) {
        this.staticOneWayPlatforms.push(plat);
      } else {
        this.staticSolidPlatforms.push(plat);
      }
    }

    this.activeRespawnPos = { ...this.currentStage.spawn };
    this.hasReachedCheckpoint = false;
    this.clearStageEntities();

    // 既存ステージ描画の破棄
    if (this.stageView) {
      this.worldContainer.removeChild(this.stageView.container);
      this.stageView.container.destroy({ children: true });
    }
    for (const layer of [
      this.gimmickLayer,
      this.itemLayer,
      this.enemyLayer,
      this.player.container,
      this.particles.container,
      this.floatingTexts.container,
      this.arenaBarrierOverlay,
      this.debugOverlay,
    ]) {
      if (layer.parent === this.worldContainer) {
        this.worldContainer.removeChild(layer);
      }
    }

    // 新ステージ描画とギミック・アイテム・敵・プレイヤー・パーティクル・ポップアップ・デバッグレイヤー配置
    this.stageView = new StageView(this.currentStage);
    this.spawnStageGimmicksAndItems();
    this.spawnStageEnemies();
    this.initBossArenas();
    this.rebuildActivePlatformLists();

    this.worldContainer.addChild(
      this.stageView.container,
      this.gimmickLayer,
      this.itemLayer,
      this.enemyLayer,
      this.player.container,
      this.particles.container,
      this.floatingTexts.container,
      this.arenaBarrierOverlay,
      this.debugOverlay,
    );

    this.camera.unlockBounds();
    this.camera.setWorldBounds(this.currentStage.width, this.currentStage.height);
    this.player.setWorldBounds({
      minX: 0,
      maxX: this.currentStage.width,
    });
    this.respawnPlayer(!preserveEquipment);
  }

  private clearStageEntities(): void {
    for (const spike of this.spikes) {
      this.gimmickLayer.removeChild(spike.container);
      spike.container.destroy({ children: true });
    }
    for (const mp of this.movingPlatforms) {
      this.gimmickLayer.removeChild(mp.container);
      mp.container.destroy({ children: true });
    }
    for (const wall of this.iceWalls) {
      this.gimmickLayer.removeChild(wall.container);
      wall.container.destroy({ children: true });
    }
    for (const fi of this.fallingIcePlatforms) {
      this.gimmickLayer.removeChild(fi.container);
      fi.container.destroy({ children: true });
    }
    for (const cp of this.checkpoints) {
      this.gimmickLayer.removeChild(cp.container);
      cp.container.destroy({ children: true });
    }
    for (const chest of this.chests) {
      this.gimmickLayer.removeChild(chest.container);
      chest.container.destroy({ children: true });
    }
    for (const item of this.items) {
      this.itemLayer.removeChild(item.container);
      item.container.destroy({ children: true });
    }
    this.clearDroppedSwords();
    this.clearShockwaves();
    this.clearFlameBreaths();
    this.clearIceAttacks();
    this.clearThunderAttacks();
    this.clearEnemyProjectiles();
    for (const enemy of this.enemies) {
      this.enemyLayer.removeChild(enemy.container);
      enemy.container.destroy({ children: true });
    }

    this.spikes = [];
    this.spikeHazardRects = [];
    this.movingPlatforms = [];
    this.iceWalls = [];
    this.fallingIcePlatforms = [];
    this.checkpoints = [];
    this.chests = [];
    this.items = [];
    this.enemies = [];
    this.enemyById.clear();
    this.bossArenas = [];
    this.activeBossArena = null;
    this.arenaBarrierOverlay.clear();
    this.stageHitboxes = [];
    this.stageHurtboxes = [];
  }

  private spawnStageGimmicksAndItems(): void {
    const spikeSpawns = this.currentStage.spikes ?? [];
    for (let i = 0; i < spikeSpawns.length; i++) {
      const spike = new SpikeHazard(`${this.currentStage.id}-spike-${i + 1}`, spikeSpawns[i]!);
      this.spikes.push(spike);
      this.spikeHazardRects.push(spike.bounds);
      this.gimmickLayer.addChild(spike.container);
    }

    const mpSpawns = this.currentStage.movingPlatforms ?? [];
    for (let i = 0; i < mpSpawns.length; i++) {
      const mp = new MovingPlatform(mpSpawns[i]!);
      this.movingPlatforms.push(mp);
      this.gimmickLayer.addChild(mp.container);
    }

    const iceWallSpawns = this.currentStage.iceWalls ?? [];
    for (let i = 0; i < iceWallSpawns.length; i++) {
      const wall = new IceWall(
        `${this.currentStage.id}-icewall-${i + 1}`,
        iceWallSpawns[i]!,
      );
      this.iceWalls.push(wall);
      this.gimmickLayer.addChild(wall.container);
    }

    const fallingIceSpawns = this.currentStage.fallingIcePlatforms ?? [];
    for (let i = 0; i < fallingIceSpawns.length; i++) {
      const fi = new FallingIcePlatform(
        `${this.currentStage.id}-fice-${i + 1}`,
        fallingIceSpawns[i]!,
      );
      this.fallingIcePlatforms.push(fi);
      this.gimmickLayer.addChild(fi.container);
    }

    const cpSpawns = this.currentStage.checkpoints ?? [];
    for (let i = 0; i < cpSpawns.length; i++) {
      const cp = new Checkpoint(`${this.currentStage.id}-cp-${i + 1}`, cpSpawns[i]!);
      this.checkpoints.push(cp);
      this.gimmickLayer.addChild(cp.container);
    }

    const chestSpawns = this.currentStage.chests ?? [];
    for (let i = 0; i < chestSpawns.length; i++) {
      const chest = new TreasureChest(
        `${this.currentStage.id}-chest-${i + 1}`,
        chestSpawns[i]!,
      );
      this.chests.push(chest);
      this.gimmickLayer.addChild(chest.container);
    }

    const itemSpawns = this.currentStage.items ?? [];
    for (let i = 0; i < itemSpawns.length; i++) {
      const spawnData = itemSpawns[i]!;
      const item = createStageItem(
        `${this.currentStage.id}-item-${i + 1}`,
        spawnData,
      );
      this.items.push(item);
      this.itemLayer.addChild(item.container);
    }
  }

  private spawnStageEnemies(): void {
    const spawns = this.currentStage.enemies ?? [];
    for (let i = 0; i < spawns.length; i++) {
      const spawnData = spawns[i]!;
      const id = `${this.currentStage.id}-enemy-${i + 1}`;
      const enemy = createEnemy(id, spawnData);
      this.enemies.push(enemy);
      this.enemyById.set(id, enemy);
      this.enemyLayer.addChild(enemy.container);
    }
    this.syncStageCombatBoxes();
  }

  /** ステージ定義のボスアリーナ一覧を未突入状態で初期化する */
  private initBossArenas(): void {
    this.bossArenas = (this.currentStage.bossArenas ?? []).map((data) => ({
      data,
      status: 'pending',
      enemies: [],
    }));
    this.activeBossArena = null;
    this.arenaAnimTime = 0;
    this.arenaBarrierOverlay.clear();
  }

  /** ボス戦アリーナの進入トリガー監視・封鎖バリア描画・全滅クリア判定を行う */
  private updateBossArenas(dt: number): void {
    if (this.bossArenas.length === 0) return;

    this.arenaAnimTime += dt;

    if (!this.activeBossArena) {
      const px = this.player.centerX;
      for (const arena of this.bossArenas) {
        if (
          arena.status === 'pending' &&
          px >= arena.data.triggerX &&
          px <= arena.data.maxX
        ) {
          this.startBossArena(arena);
          break;
        }
      }
      return;
    }

    const active = this.activeBossArena;
    this.renderArenaBarriers(active.data);

    // アリーナ内のターゲット敵が全員撃破されたらクリア！
    const anyAlive = active.enemies.some((e) => e.isAlive);
    if (!anyAlive) {
      this.clearBossArena(active);
    }
  }

  /** ボス戦アリーナを開始し、スクロール固定・移動制限・封鎖バリア・ボス出現を行う */
  private startBossArena(arena: BossArenaRuntimeState): void {
    arena.status = 'active';
    this.activeBossArena = arena;

    this.camera.lockBounds(
      arena.data.minX,
      arena.data.maxX,
      arena.data.lockCameraY,
      arena.data.lockCameraY,
    );
    this.player.setWorldBounds({
      minX: arena.data.minX,
      maxX: arena.data.maxX,
    });

    // ボス戦に集中できるよう、既存の雑魚敵は一時非表示・判定無効・更新停止にする
    this.clearEnemyProjectiles();
    for (const existingEnemy of this.enemies) {
      existingEnemy.container.visible = false;
    }

    // ターゲット敵／ボスをスポーン
    arena.enemies = [];
    for (let i = 0; i < arena.data.enemies.length; i++) {
      const spawnData = arena.data.enemies[i]!;
      const id = `${this.currentStage.id}-arena-${arena.data.id}-enemy-${i + 1}`;
      const enemy = createEnemy(id, spawnData);
      arena.enemies.push(enemy);
      this.enemies.push(enemy);
      this.enemyById.set(id, enemy);
      this.enemyLayer.addChild(enemy.container);
    }
    this.syncStageCombatBoxes();

    this.game.sound?.playBgm('bgm-boss');
    this.camera.shake(4.5, 0.24);
    this.floatingTexts.spawn({
      text: arena.data.tier === 'boss' ? `👑 ${arena.data.name} 出現!` : `⚔ ${arena.data.name} 出現!`,
      x: (arena.data.minX + arena.data.maxX) * 0.5,
      y: Math.max(180, this.player.y - 44),
      fill: 0xfef08a,
      strokeColor: 0xbe123c,
      fontSize: 26,
      riseSpeed: 32,
      lifetime: 1.8,
    });
    this.renderArenaBarriers(arena.data);
  }

  /** ボス撃破時にカメラ固定・行動範囲制限・封鎖バリアを解除し、報酬をドロップする */
  private clearBossArena(arena: BossArenaRuntimeState): void {
    arena.status = 'cleared';
    this.activeBossArena = null;
    this.restoreSuspendedNonArenaEnemies();

    this.camera.unlockBounds();
    this.player.setWorldBounds({
      minX: 0,
      maxX: this.currentStage.width,
    });
    this.arenaBarrierOverlay.clear();

    const centerX = (arena.data.minX + arena.data.maxX) * 0.5;
    emitCelebrationSparkles(
      this.particles,
      centerX,
      Math.max(160, this.player.centerY - 30),
      'goal',
    );
    this.camera.shake(6.5, 0.32);
    this.triggerHitstop(0.06);
    this.game.sound?.playSe('stage-clear');
    this.game.sound?.playBgm(getBgmIdForTheme(this.currentStage.theme));

    this.floatingTexts.spawn({
      text: arena.data.tier === 'boss' ? '★ BOSS DEFEATED! ★' : '★ CLEAR! 先へ進めるよ! ★',
      x: centerX,
      y: Math.max(180, this.player.y - 44),
      fill: 0xfef08a,
      strokeColor: 0x059669,
      fontSize: 25,
      riseSpeed: 36,
      lifetime: 1.8,
    });

    // 撃破報酬アイテムがあればアリーナ中央付近へ出現させる
    if (arena.data.rewardItem) {
      const reward = createStageItem(
        `${this.currentStage.id}-arena-${arena.data.id}-reward`,
        {
          kind: arena.data.rewardItem,
          x: Math.round(centerX - 15),
          y: Math.round(this.player.y + this.player.height - 44),
        },
      );
      this.items.push(reward);
      this.itemLayer.addChild(reward.container);
    }
  }

  /** アリーナ左右端の封鎖バリア（光のゲート）を描画する */
  private renderArenaBarriers(data: BossArenaData): void {
    const g = this.arenaBarrierOverlay;
    g.clear();
    const h = this.currentStage.height;
    const pulse = 0.55 + Math.sin(this.arenaAnimTime * 9) * 0.2;
    const color = data.tier === 'boss' ? 0xf43f5e : 0xf59e0b;

    for (const bx of [data.minX, data.maxX - 10]) {
      g.rect(bx, 0, 10, h).fill({ color, alpha: pulse * 0.48 });
      g.rect(bx + 3, 0, 4, h).fill({ color: 0xffffff, alpha: pulse * 0.85 });
    }
  }

  /** アリーナに紐づく敵エンティティをシーン・レイヤーから完全除去する */
  private removeArenaEnemies(arena: BossArenaRuntimeState): void {
    for (const enemy of arena.enemies) {
      this.enemyById.delete(enemy.entityId);
      const idx = this.enemies.indexOf(enemy);
      if (idx >= 0) {
        this.enemies.splice(idx, 1);
      }
      if (enemy.container.parent === this.enemyLayer) {
        this.enemyLayer.removeChild(enemy.container);
      }
      enemy.container.destroy({ children: true });
    }
    arena.enemies = [];
  }

  /**
   * ミス＆リトライ時のボスアリーナ整理：
   * - 戦闘中だったアリーナは未突入（pending）に戻して再挑戦できるようにする
   * - クリア済み、または復帰チェックポイントより左側にあるアリーナは敵を完全除去し、復活させない
   */
  private resetActiveBossArenaOnRespawn(): void {
    if (this.activeBossArena) {
      const active = this.activeBossArena;
      this.removeArenaEnemies(active);
      active.status = 'pending';
      this.activeBossArena = null;
      this.restoreSuspendedNonArenaEnemies();
      this.arenaBarrierOverlay.clear();
      this.camera.unlockBounds();
      this.player.setWorldBounds({
        minX: 0,
        maxX: this.currentStage.width,
      });
      this.game.sound?.playBgm(getBgmIdForTheme(this.currentStage.theme));
    }

    for (const arena of this.bossArenas) {
      if (arena.status === 'cleared' || this.activeRespawnPos.x > arena.data.maxX) {
        this.removeArenaEnemies(arena);
        arena.status = 'cleared';
      }
    }
  }

  private clearDroppedSwords(): void {
    for (const sword of this.droppedSwords) {
      this.itemLayer.removeChild(sword.container);
      sword.container.destroy({ children: true });
    }
    this.droppedSwords = [];
  }

  private clearShockwaves(): void {
    for (const wave of this.shockwaves) {
      this.itemLayer.removeChild(wave.container);
      wave.container.destroy({ children: true });
    }
    this.shockwaves = [];
  }

  private clearFlameBreaths(): void {
    for (const flame of this.flameBreaths) {
      this.itemLayer.removeChild(flame.container);
      flame.container.destroy({ children: true });
    }
    this.flameBreaths = [];
  }

  private clearIceAttacks(): void {
    for (const ice of this.iceAttacks) {
      this.itemLayer.removeChild(ice.container);
      ice.container.destroy({ children: true });
    }
    this.iceAttacks = [];
  }

  private clearThunderAttacks(): void {
    for (const thunder of this.thunderAttacks) {
      this.itemLayer.removeChild(thunder.container);
      thunder.container.destroy({ children: true });
    }
    this.thunderAttacks = [];
  }

  private clearEnemyProjectiles(): void {
    for (const proj of this.enemyProjectiles) {
      this.itemLayer.removeChild(proj.container);
      proj.container.destroy({ children: true });
    }
    this.enemyProjectiles = [];
  }

  /** プレイヤーの頭上に「1UP」ポップアップを表示する */
  private spawnOneUpPopup(): void {
    this.floatingTexts.spawn({
      text: '1UP',
      x: this.player.centerX,
      y: this.player.y - 14,
      fill: 0xfacc15,
      strokeColor: 0x1d4ed8,
      fontSize: 28,
      riseSpeed: 62,
      lifetime: 1.05,
    });
  }

  /** プレイヤーの頭上に技習得ポップアップを表示する */
  private spawnSkillLearnPopup(label: string): void {
    this.floatingTexts.spawn({
      text: label,
      x: this.player.centerX,
      y: this.player.y - 18,
      fill: 0xfef08a,
      strokeColor: 0xb91c1c,
      fontSize: 22,
      riseSpeed: 54,
      lifetime: 1.45,
    });
  }

  /** マップ2以降のステージでは剣をデフォルト永続装備にする */
  private isSwordDefaultStage(): boolean {
    if (this.isDebugWorldMode) return false;
    const match = /^(\d+)-/.exec(this.currentStage?.id ?? '');
    if (match && Number(match[1]) >= 2) return true;
    return this.worldId !== null && this.worldId !== 'world-1';
  }

  private respawnPlayer(resetEquipment = true): void {
    this.hitstopTimer = 0;
    this.mpRegenTimer = 0;
    this.isMpAutoRegening = false;
    this.particles.clear();
    this.floatingTexts.clear();
    this.clearDroppedSwords();
    this.clearShockwaves();
    this.clearFlameBreaths();
    this.clearIceAttacks();
    this.clearThunderAttacks();
    this.clearEnemyProjectiles();
    this.resetActiveBossArenaOnRespawn();
    this.player.spawnAt(
      this.activeRespawnPos.x,
      this.activeRespawnPos.y,
      true,
      resetEquipment,
    );
    if (this.isSwordDefaultStage()) {
      this.player.equipSword();
    }
    for (const mp of this.movingPlatforms) {
      mp.reset();
    }
    for (const wall of this.iceWalls) {
      wall.reset();
    }
    for (const fi of this.fallingIcePlatforms) {
      fi.reset();
    }
    for (const chest of this.chests) {
      chest.reset();
    }
    for (const item of this.items) {
      item.reset();
    }
    for (const enemy of this.enemies) {
      enemy.reset();
    }
    this.rebuildActivePlatformLists();
    this.syncStageCombatBoxes();
    this.refreshHud(0);
    if (this.showDebugColliders) {
      this.renderDebugColliders();
    } else {
      this.debugOverlay.clear();
    }
    this.camera.snapTo(this.player.centerX, this.player.centerY);
    this.stageView?.updateParallax(this.camera.x, this.camera.y);
    this.camera.applyTo(this.worldContainer);
  }

  /** 穴や画面下へ落下した際のミス・残機消費処理 */
  private onFallMiss(): void {
    this.handlePlayerMiss('あれれ… 落下ミス！', 0xfb7185);
  }

  /** ダメージでHPが0になった際のミス・残機消費処理 */
  private onDefeatMiss(): void {
    this.handlePlayerMiss('あいたた… やられちゃった！', 0xf472b6);
  }

  private handlePlayerMiss(title: string, accentColor: number): void {
    this.stageRetries++;
    this.lives = Math.max(0, this.lives - 1);
    this.refreshHud(0);

    if (this.lives <= 0) {
      this.phase = 'game-over';
      this.game.touch.setGameplayControlsVisible(false);
      this.game.input.clearAll();
      this.gameOverModal.open({
        stageName: `${this.currentStage.name} (${this.stageIndex + 1}/${STAGES.length})`,
        score: this.score,
        elapsedSec: this.stageElapsedSec,
      });
      return;
    }

    this.phase = 'miss';
    this.phaseTimer = 0.85;
    const respawnPointLabel = this.hasReachedCheckpoint
      ? 'チェックポイントからリトライします'
      : 'スタート地点からリトライします';
    this.showNoticeBanner(
      title,
      `のこり残機 ×${this.lives}  ・  ${respawnPointLabel}`,
      accentColor,
    );
  }

  private finishMissAndRespawn(): void {
    this.phase = 'playing';
    this.noticeBanner.visible = false;
    this.game.input.clearAll();
    this.respawnPlayer();
  }

  /** ゴールフラッグに到達した際のクリア処理 */
  private onReachGoal(): void {
    this.addScore(SCORE_CONFIG.stageClearBonus);
    this.completedTimeSec += this.stageElapsedSec;
    this.completedRetries += this.stageRetries;
    this.clearedStagesCount++;
    emitCelebrationSparkles(
      this.particles,
      this.player.centerX,
      this.player.y + 12,
      'goal',
    );
    this.game.sound?.playSe('stage-clear');
    this.refreshHud(0);

    // ワールドマップ連携モード：クリア時の進行度・ステータスを保存し、マップへ戻るモーダルを表示
    if (this.isWorldMapMode && this.worldSaveData && this.worldId && this.stageNodeId) {
      const { node } = findStageNode(this.worldId, this.stageNodeId);
      let unlockedNextWorldId: string | null = null;

      if (!this.isDebugWorldMode) {
        const snapshot = this.buildSaveSnapshot(this.worldSaveData);
        const res = applyStageClearToSaveData(
          snapshot,
          this.worldId,
          this.stageNodeId,
        );
        this.worldSaveData = res.nextData;
        unlockedNextWorldId = res.unlockedNextWorldId;
        this.isNewGameSession = false;
        this.saveMgr.save(res.nextData);

        if (unlockedNextWorldId) {
          const nextWorld = getWorldById(unlockedNextWorldId);
          this.pendingUnlockNotice = `★ WORLD ${nextWorld.worldNumber}「${nextWorld.name}」が解放されたよ！ ★`;
        } else {
          this.pendingUnlockNotice = null;
        }

        // 対象ステージ（例: 1-5）の初回クリア時のみクリア後ストーリーを再生する
        const clearStoryId = STAGE_CLEAR_STORIES[this.stageNodeId];
        if (clearStoryId && !this.worldSaveData.viewedStoryIds.includes(clearStoryId)) {
          this.pendingClearStoryId = clearStoryId;
        } else {
          this.pendingClearStoryId = null;
        }
      }

      this.phase = 'stage-clear';
      this.clearMenuIndex = 0;
      this.game.touch.setGameplayControlsVisible(false);
      this.game.input.clearAll();

      this.nextStageBtn.setLabel(
        unlockedNextWorldId ? 'マップ2へすすむ ▶' : 'マップへもどる ▶',
      );
      this.clearModalTitle.text = this.isDebugWorldMode
        ? `🛠  DEBUG ${node.label} CLEAR!  🛠`
        : unlockedNextWorldId
          ? `★  STAGE ${node.label} CLEAR! 次マップ解放！  ★`
          : `★  STAGE ${node.label} CLEAR!  ★`;
      this.clearModalStats.text =
        `${node.name}\n` +
        `SCORE ${formatScore(this.score)}    クリアタイム: ${formatHudTime(this.stageElapsedSec)}    ミス: ${this.stageRetries} 回`;
      this.updateClearModalSelection();
      this.clearModal.visible = true;
      return;
    }

    const isLastStage = this.stageIndex >= STAGES.length - 1;
    if (isLastStage) {
      this.phase = 'all-clear-transition';
      this.phaseTimer = 1.15;
      this.game.touch.setGameplayControlsVisible(false);
      this.showNoticeBanner(
        '★ FINAL STAGE CLEAR! ★',
        'オールクリア！リザルト画面へ進みます...',
        0xfacc15,
      );
      return;
    }

    this.phase = 'stage-clear';
    this.clearMenuIndex = 0;
    this.game.touch.setGameplayControlsVisible(false);
    this.game.input.clearAll();

    this.clearModalTitle.text = `★  STAGE ${this.stageIndex + 1} CLEAR!  ★`;
    this.clearModalStats.text =
      `${this.currentStage.name}\n` +
      `SCORE ${formatScore(this.score)}    クリアタイム: ${formatHudTime(this.stageElapsedSec)}    ミス: ${this.stageRetries} 回`;
    this.updateClearModalSelection();
    this.clearModal.visible = true;
  }

  private updateStageClearModalInput(): void {
    const { input } = this.game;

    if (input.isJustPressed('left')) {
      this.clearMenuIndex = ((this.clearMenuIndex + 2) % 3) as 0 | 1 | 2;
      this.updateClearModalSelection();
    } else if (input.isJustPressed('right')) {
      this.clearMenuIndex = ((this.clearMenuIndex + 1) % 3) as 0 | 1 | 2;
      this.updateClearModalSelection();
    }

    if (input.isJustPressed('reset')) {
      this.retryClearedStage();
      return;
    }
    if (input.isJustPressed('back')) {
      this.returnToTitle();
      return;
    }

    if (input.isJustPressed('confirm') || input.isJustPressed('jump')) {
      if (this.clearMenuIndex === 0) {
        this.advanceToNextStage();
      } else if (this.clearMenuIndex === 1) {
        this.retryClearedStage();
      } else {
        this.returnToTitle();
      }
    }
  }

  private updateClearModalSelection(): void {
    this.nextStageBtn.setSelected(this.clearMenuIndex === 0);
    this.retryModalBtn.setSelected(this.clearMenuIndex === 1);
    this.titleModalBtn.setSelected(this.clearMenuIndex === 2);
  }

  private retryClearedStage(): void {
    this.completedTimeSec = Math.max(0, this.completedTimeSec - this.stageElapsedSec);
    this.completedRetries = Math.max(0, this.completedRetries - this.stageRetries);
    this.clearedStagesCount = Math.max(0, this.clearedStagesCount - 1);
    this.score = this.stageStartScore;
    this.loadStage(this.stageIndex, true);
  }

  private advanceToNextStage(): void {
    if (this.isWorldMapMode) {
      this.returnToWorldMap();
      return;
    }
    const nextIndex = this.stageIndex + 1;
    if (nextIndex >= STAGES.length) {
      this.goToResultScene();
      return;
    }
    // 次ステージへ進む際は装備中の剣をそのまま引き継ぐ
    this.loadStage(nextIndex, true, true);
  }

  private goToResultScene(): void {
    this.game.scenes.changeScene(
      new ResultScene(this.game, {
        totalTimeSec: this.completedTimeSec,
        totalRetries: this.completedRetries,
        clearedStages: Math.max(1, this.clearedStagesCount),
        totalScore: this.score,
      }),
    );
  }

  private returnToWorldMap(): void {
    if (!this.worldSaveData) {
      this.returnToTitle();
      return;
    }

    const saveDataForMap = cloneSaveData(this.worldSaveData);
    const openWorldMap = () => {
      this.game.scenes.changeScene(
        new WorldMapScene(this.game, {
          saveData: cloneSaveData(saveDataForMap),
          isNewGameSession: this.isNewGameSession,
          saveManager: this.saveMgr,
          unlockNotice: this.pendingUnlockNotice,
          enableDebugWorld: this.enableDebugWorld,
          initialWorldId: this.isDebugWorldMode
            ? DEBUG_WORLD_ID
            : saveDataForMap.currentWorldId,
        }),
      );
    };

    const storyId = this.pendingClearStoryId;
    if (storyId && !this.isDebugWorldMode) {
      this.pendingClearStoryId = null;
      if (!saveDataForMap.viewedStoryIds.includes(storyId)) {
        saveDataForMap.viewedStoryIds.push(storyId);
        this.worldSaveData = cloneSaveData(saveDataForMap);
        this.saveMgr.save(saveDataForMap);
      }
      this.game.scenes.changeScene(
        new StoryScene(this.game, {
          storyId,
          onComplete: openWorldMap,
        }),
      );
      return;
    }

    openWorldMap();
  }

  private returnToTitle(): void {
    this.game.scenes.changeScene(new TitleScene(this.game, this.stageIndex, this.saveMgr));
  }

  /** セーブデータの残機・HP・MP・能力解放状況・剣装備をプレイヤーとシーンへ復元する */
  private applySavedStateToScene(data: SaveData): void {
    this.lives = Math.max(1, data.lives);
    this.score = Math.max(0, data.score);
    this.stageStartScore = this.score;

    this.player.hp = Math.max(1, Math.min(this.player.maxHp, data.hp));
    this.player.setSpecialSlotUnlocked('special1', data.unlockedSpecialSlots.includes('special1'));
    this.player.setSpecialSlotUnlocked('special2', data.unlockedSpecialSlots.includes('special2'));
    this.player.setSpecialSlotUnlocked('special3', data.unlockedSpecialSlots.includes('special3'));
    this.player.mp = Math.max(0, Math.min(this.player.maxMp, data.mp));
    if (data.swordEquipped || this.isSwordDefaultStage()) {
      this.player.equipSword();
    } else {
      this.player.unequipSword();
    }
    this.refreshHud(0);
  }

  /** 現在のプレイヤー＆進行状態から保存用 SaveData スナップショットを構築する */
  private buildSaveSnapshot(base: SaveData): SaveData {
    const next = cloneSaveData(base);
    next.lives = Math.max(1, this.lives);
    next.hp = Math.max(1, Math.min(this.player.maxHp, this.player.hp));
    next.maxHp = this.player.maxHp;
    next.mp = Math.max(0, Math.min(this.player.maxMp, this.player.mp));
    next.maxMp = this.player.maxMp;

    const slots: SavedSpecialSlotId[] = [];
    if (this.player.isSpecial1Unlocked) slots.push('special1');
    if (this.player.isSpecial2Unlocked) slots.push('special2');
    if (this.player.isSpecial3Unlocked) slots.push('special3');
    next.unlockedSpecialSlots = slots;
    next.swordEquipped = this.player.hasSword;
    next.score = this.score;
    if (this.worldId) next.currentWorldId = this.worldId;
    if (this.stageNodeId) next.currentStageNodeId = this.stageNodeId;
    return next;
  }

  /** 現在の進行状況を SaveManager へ保存する */
  private saveCurrentProgress(): void {
    if (!this.worldSaveData) return;
    const snapshot = this.buildSaveSnapshot(this.worldSaveData);
    this.worldSaveData = snapshot;
    this.saveMgr.save(snapshot);
  }

  /** HUD へ最新のプレイヤー状態・進行割合・スコア・残機を反映する */
  /** MP の時間経過自動回復を更新する（探索時は最大MPまで、ボス戦中は最低保証値まで） */
  private updateMpAutoRegen(dt: number): void {
    if (!this.player.hasMpGauge || this.player.hp <= 0) {
      this.mpRegenTimer = 0;
      this.isMpAutoRegening = false;
      return;
    }

    const regenCap =
      this.activeBossArena !== null
        ? Math.min(this.player.maxMp, PLAYER_CONFIG.mpBossAutoRegenCap)
        : this.player.maxMp;

    if (this.player.mp >= regenCap) {
      this.mpRegenTimer = 0;
      this.isMpAutoRegening = false;
      return;
    }

    this.isMpAutoRegening = true;
    this.mpRegenTimer += dt;
    const interval = PLAYER_CONFIG.mpAutoRegenInterval;
    if (this.mpRegenTimer >= interval) {
      this.mpRegenTimer -= interval;
      this.player.restoreMp(1);
      if (this.player.mp >= regenCap) {
        this.mpRegenTimer = 0;
        this.isMpAutoRegening = false;
      }
    }
  }

  private refreshHud(dt: number): void {
    const progressRatio = computeStageProgressRatio(
      this.currentStage,
      this.player.x,
      this.player.y + this.player.height,
      this.player.height,
    );
    const checkpointMarkers = this.checkpoints.map((cp) => ({
      ratio: computeStageProgressRatio(
        this.currentStage,
        cp.bounds.x,
        cp.bounds.y + cp.bounds.height,
        this.player.height,
      ),
      activated: cp.isActivated,
    }));

    let debugStateLabel: string | null = null;
    if (this.showDebugColliders) {
      const atkTag = this.player.isAttacking ? ' [ATK]' : '';
      const surfaceTag = !atkTag && this.player.groundedOnOneWay ? ' [1WAY]' : '';
      debugStateLabel = `${(this.player.state ?? 'idle').toUpperCase()}${atkTag}${surfaceTag}`;
    }

    let bossHud: {
      name: string;
      tier: 'mid-boss' | 'boss';
      hp: number;
      maxHp: number;
      enraged?: boolean;
    } | null = null;
    if (this.activeBossArena) {
      let totalHp = 0;
      let totalMaxHp = 0;
      let enraged = false;
      for (const e of this.activeBossArena.enemies) {
        totalHp += Math.max(0, e.hp);
        totalMaxHp += Math.max(1, e.maxHp);
        if (e instanceof BigBossEnemy && e.isEnraged) {
          enraged = true;
        }
      }
      bossHud = {
        name: this.activeBossArena.data.name,
        tier: this.activeBossArena.data.tier,
        hp: totalHp,
        maxHp: Math.max(1, totalMaxHp),
        enraged,
      };
    }

    this.hud.update(
      {
        stageTitle: `${this.currentStage.name} (${this.stageIndex + 1}/${STAGES.length})`,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        lives: this.lives,
        score: this.score,
        elapsedSec: this.stageElapsedSec,
        retries: this.stageRetries,
        progressRatio,
        checkpoints: checkpointMarkers,
        hasReachedCheckpoint: this.hasReachedCheckpoint,
        isTouchDevice: this.game.touch.isTouchDevice,
        hasSword: this.player.hasSword,
        hasMpGauge: this.player.hasMpGauge,
        mp: this.player.mp,
        maxMp: this.player.maxMp,
        mpAutoRegenActive: this.isMpAutoRegening,
        mpAutoRegenProgress: this.isMpAutoRegening
          ? Math.min(1, this.mpRegenTimer / PLAYER_CONFIG.mpAutoRegenInterval)
          : 0,
        mikanPowerRemaining: this.player.mikanPowerRemaining,
        debugStateLabel,
        bossHud,
      },
      dt,
    );

    this.game.touch.setSpecialButtonsState?.({
      special1Unlocked: this.player.isSpecial1Unlocked,
      special1Ready: this.player.mp >= PLAYER_CONFIG.flameBreathMpCost,
      special2Unlocked: this.player.isSpecial2Unlocked,
      special2Ready: this.player.mp >= PLAYER_CONFIG.iceAttackMpCost,
      special3Unlocked: this.player.isSpecial3Unlocked,
      special3Ready: this.player.mp >= PLAYER_CONFIG.thunderAttackMpCost,
    });

    this.debugAbilityPanel?.syncState({
      hasSword: this.player.hasSword,
      fireUnlocked: this.player.isSpecial1Unlocked,
      iceUnlocked: this.player.isSpecial2Unlocked,
      thunderUnlocked: this.player.isSpecial3Unlocked,
    });
  }

  /** Hitbox / Hurtbox / 地形AABB を色分けワイヤーフレームで可視化する（F2デバッグ機能） */
  private renderDebugColliders(): void {
    this.debugOverlay.clear();

    // 1. プレイヤーの地形衝突 AABB（水色）と敵の地形衝突 AABB（オレンジ）
    const b = this.player.bounds;
    this.debugOverlay
      .rect(b.x, b.y, b.width, b.height)
      .stroke({ color: 0x38bdf8, width: 1.5, alpha: 0.75 });

    for (const enemy of this.enemies) {
      if (!enemy.isAlive) continue;
      const eb = enemy.bounds;
      this.debugOverlay
        .rect(eb.x, eb.y, eb.width, eb.height)
        .stroke({ color: 0xfb923c, width: 1.5, alpha: 0.75 });
    }

    // 2. プレイヤーの被弾判定 Hurtbox（有効時は緑、無敵時は黄色半透明）
    const hb = this.player.hurtbox;
    this.debugOverlay
      .rect(hb.rect.x, hb.rect.y, hb.rect.width, hb.rect.height)
      .fill({ color: hb.active ? 0x4ade80 : 0xfacc15, alpha: 0.16 })
      .stroke({ color: hb.active ? 0x22c55e : 0xfacc15, width: 2, alpha: 0.9 });

    // 3. ステージ上の敵 Hurtbox 群
    for (const enemyHb of this.stageHurtboxes) {
      if (!enemyHb.active) continue;
      this.debugOverlay
        .rect(enemyHb.rect.x, enemyHb.rect.y, enemyHb.rect.width, enemyHb.rect.height)
        .fill({ color: 0x4ade80, alpha: 0.16 })
        .stroke({ color: 0x22c55e, width: 2 });
    }

    // 4. 落下中に有効なプレイヤー足元の踏みつけセンサー（水色〜シアン枠）
    if (this.player.canStomp()) {
      const stomp = this.player.stompHitboxRect;
      this.debugOverlay
        .rect(stomp.x, stomp.y, stomp.width, stomp.height)
        .fill({ color: 0x38bdf8, alpha: 0.24 })
        .stroke({ color: 0x0ea5e9, width: 2 });
    }

    // 5. 動く足場・チェックポイント・ケーキアイテムの判定枠
    for (const mp of this.movingPlatforms) {
      const c = mp.collider;
      this.debugOverlay
        .rect(c.x, c.y, c.width, c.height)
        .stroke({ color: 0x38bdf8, width: 2, alpha: 0.85 });
    }
    for (const cp of this.checkpoints) {
      this.debugOverlay
        .rect(cp.bounds.x, cp.bounds.y, cp.bounds.width, cp.bounds.height)
        .stroke({
          color: cp.isActivated ? 0x34d399 : 0x94a3b8,
          width: 1.5,
          alpha: 0.85,
        });
    }
    for (const chest of this.chests) {
      this.debugOverlay
        .rect(chest.bounds.x, chest.bounds.y, chest.bounds.width, chest.bounds.height)
        .stroke({
          color: chest.isOpened ? 0x64748b : 0xfacc15,
          width: 1.8,
          alpha: 0.9,
        });
    }
    for (const item of this.items) {
      if (!item.isActive) continue;
      this.debugOverlay
        .rect(item.bounds.x, item.bounds.y, item.bounds.width, item.bounds.height)
        .stroke({ color: 0xfacc15, width: 1.8, alpha: 0.9 });
    }
    for (const sword of this.droppedSwords) {
      if (!sword.isAlive) continue;
      this.debugOverlay
        .rect(sword.bounds.x, sword.bounds.y, sword.bounds.width, sword.bounds.height)
        .stroke({ color: 0x38bdf8, width: 1.8, alpha: 0.9 });
    }

    // 6. アクティブな攻撃判定・衝撃波・火炎放射・トゲ Hitbox 群（ピンク・マゼンタ）
    const activeShockwaveHits = this.shockwaves
      .filter((w) => w.isAlive)
      .map((w) => w.hitbox);
    const activeFlameHits = this.flameBreaths
      .filter((f) => f.isAlive)
      .map((f) => f.hitbox);
    const activeIceHits = this.iceAttacks
      .filter((ic) => ic.isAlive)
      .map((ic) => ic.hitbox);
    const activeAttacks = [
      ...this.player.getActiveHitboxes(),
      ...activeShockwaveHits,
      ...activeFlameHits,
      ...activeIceHits,
      ...this.stageHitboxes,
    ];
    for (const atk of activeAttacks) {
      this.debugOverlay
        .rect(atk.rect.x, atk.rect.y, atk.rect.width, atk.rect.height)
        .fill({ color: 0xf43f5e, alpha: 0.28 })
        .stroke({ color: 0xfb7185, width: 2.5 });
    }
  }

  private buildNoticeBanner(): void {
    this.noticeBanner.visible = false;

    this.noticeBannerTitle = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 28,
        fontWeight: 'bold',
        fill: 0xfacc15,
      }),
    });
    this.noticeBannerTitle.anchor.set(0.5);
    this.noticeBannerTitle.position.set(this.game.width * 0.5, this.game.height * 0.5 - 14);

    this.noticeBannerSub = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 16,
        fontWeight: 'bold',
        fill: 0xf8fafc,
      }),
    });
    this.noticeBannerSub.anchor.set(0.5);
    this.noticeBannerSub.position.set(this.game.width * 0.5, this.game.height * 0.5 + 22);

    this.noticeBanner.addChild(
      this.noticeBannerBg,
      this.noticeBannerTitle,
      this.noticeBannerSub,
    );
    this.uiContainer.addChild(this.noticeBanner);
  }

  private showNoticeBanner(title: string, sub: string, accentColor: number): void {
    const cx = this.game.width * 0.5;
    const cy = this.game.height * 0.5;

    this.noticeBannerBg.clear();
    this.noticeBannerBg
      .roundRect(cx - 280, cy - 56, 560, 112, 22)
      .fill({ color: 0x0f172a, alpha: 0.88 })
      .stroke({ color: accentColor, width: 4 });

    this.noticeBannerTitle.text = title;
    this.noticeBannerTitle.style.fill = accentColor;
    this.noticeBannerSub.text = sub;
    this.noticeBanner.visible = true;
  }

  private buildStageClearModal(): void {
    const cx = this.game.width * 0.5;
    const cy = this.game.height * 0.5;

    this.clearModal.visible = false;

    const backdrop = new Graphics();
    backdrop.rect(0, 0, this.game.width, this.game.height).fill({
      color: 0x0f172a,
      alpha: 0.48,
    });
    backdrop.eventMode = 'static';

    const card = new Graphics();
    card
      .roundRect(cx - 320, cy - 155, 640, 310, 26)
      .fill({ color: 0xffffff, alpha: 0.96 })
      .stroke({ color: 0xf9a8d4, width: 5 });

    this.clearModalTitle = new Text({
      text: '★ STAGE CLEAR! ★',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 34,
        fontWeight: 'bold',
        fill: 0xdb2777,
      }),
    });
    this.clearModalTitle.anchor.set(0.5);
    this.clearModalTitle.position.set(cx, cy - 98);

    this.clearModalStats = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 17,
        fontWeight: 'bold',
        align: 'center',
        lineHeight: 28,
        fill: 0x334155,
      }),
    });
    this.clearModalStats.anchor.set(0.5);
    this.clearModalStats.position.set(cx, cy - 26);

    this.nextStageBtn = new PopButton({
      label: 'つぎのステージへ ▶',
      width: 220,
      height: 52,
      fontSize: 18,
      variant: 'primary',
      onClick: () => this.advanceToNextStage(),
    });
    this.nextStageBtn.view.position.set(cx - 180, cy + 76);

    this.retryModalBtn = new PopButton({
      label: 'もういちど',
      width: 165,
      height: 52,
      fontSize: 17,
      variant: 'secondary',
      onClick: () => this.retryClearedStage(),
    });
    this.retryModalBtn.view.position.set(cx + 30, cy + 76);

    this.titleModalBtn = new PopButton({
      label: 'タイトルへ',
      width: 165,
      height: 52,
      fontSize: 17,
      variant: 'ghost',
      onClick: () => this.returnToTitle(),
    });
    this.titleModalBtn.view.position.set(cx + 210, cy + 76);

    const hint = new Text({
      text: 'Enter / Space またはタップで決定（← → キーで選択）',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        fill: 0x64748b,
      }),
    });
    hint.anchor.set(0.5);
    hint.position.set(cx, cy + 128);

    this.clearModal.addChild(
      backdrop,
      card,
      this.clearModalTitle,
      this.clearModalStats,
      this.nextStageBtn.view,
      this.retryModalBtn.view,
      this.titleModalBtn.view,
      hint,
    );
    this.uiContainer.addChild(this.clearModal);
  }
}
