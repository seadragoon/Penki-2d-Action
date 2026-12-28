import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { Camera2D } from '../../engine/camera/Camera2D';
import type { Game } from '../../engine/core/Game';
import { Scene } from '../../engine/core/Scene';
import { intersectsAABB, type Rect } from '../../engine/physics/AABB';
import { Player } from '../entities/Player';
import { isOneWayPlatform, type StageData } from '../level/StageTypes';
import { STAGES } from '../level/stages';
import { StageView } from '../level/StageView';
import { PopButton } from '../ui/PopButton';
import { ResultScene } from './ResultScene';
import { TitleScene } from './TitleScene';

type GamePhase = 'playing' | 'miss' | 'stage-clear' | 'all-clear-transition';

/** 秒数を MM:SS.d 形式の文字列へ整形する */
export function formatPlayTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

/**
 * 横スクロールアクション本編シーン。
 * - worldContainer: カメラ追従でスクロールするステージ＆エンティティ空間
 * - uiContainer: 画面固定のステージ名・タイム・状態バッジ・落下ミス通知・ステージクリアモーダル
 */
export class GameScene extends Scene {
  private readonly game: Game;
  private readonly camera: Camera2D;

  private readonly worldContainer = new Container();
  private readonly uiContainer = new Container();

  private stageIndex: number;
  private currentStage!: StageData;
  private solidPlatforms: Rect[] = [];
  private oneWayPlatforms: Rect[] = [];
  private stageView: StageView | null = null;
  private readonly player = new Player();

  /** ステージ別および通しプレイの計測値 */
  private stageElapsedSec = 0;
  private stageRetries = 0;
  private completedTimeSec = 0;
  private completedRetries = 0;
  private clearedStagesCount = 0;

  /** シーン内の進行フェーズ */
  private phase: GamePhase = 'playing';
  private phaseTimer = 0;
  private clearMenuIndex: 0 | 1 | 2 = 0;

  /** HUD 要素 */
  private stageTitleText!: Text;
  private timerAndRetryText!: Text;
  private stateBadgeText!: Text;
  private helpText!: Text;
  private lastTouchMode = false;

  /** 落下ミス＆最終ステージクリア演出用の通知バナー */
  private noticeBanner = new Container();
  private noticeBannerBg = new Graphics();
  private noticeBannerTitle!: Text;
  private noticeBannerSub!: Text;

  /** ステージクリア時の選択モーダル（次ステージ / リトライ / タイトル） */
  private clearModal = new Container();
  private clearModalTitle!: Text;
  private clearModalStats!: Text;
  private nextStageBtn!: PopButton;
  private retryModalBtn!: PopButton;
  private titleModalBtn!: PopButton;

  constructor(game: Game, initialStageIndex = 0) {
    super();
    this.game = game;
    this.stageIndex = initialStageIndex;
    this.camera = new Camera2D(game.width, game.height);
  }

  public onEnter(): void {
    this.game.touch.setGameplayControlsVisible(true);
    this.game.input.clearAll();

    this.root.addChild(this.worldContainer, this.uiContainer);
    this.buildHUD();
    this.buildNoticeBanner();
    this.buildStageClearModal();
    this.loadStage(this.stageIndex, true);
  }

  public fixedUpdate(dt: number): void {
    const { input, touch } = this.game;

    if (touch.isTouchDevice !== this.lastTouchMode) {
      this.lastTouchMode = touch.isTouchDevice;
      this.updateHelpText();
    }

    // 1. 落下ミス演出中の更新
    if (this.phase === 'miss') {
      this.phaseTimer -= dt;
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

    // 2. 中間ステージクリア選択モーダル中の更新
    if (this.phase === 'stage-clear') {
      this.updateStageClearModalInput();
      return;
    }

    // 3. 最終ステージクリア → リザルト画面への遷移演出中
    if (this.phase === 'all-clear-transition') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0 || input.isJustPressed('confirm')) {
        this.goToResultScene();
      }
      return;
    }

    // ===== 通常プレイ中（phase === 'playing'） =====

    // Escape キーでタイトル画面へ戻る
    if (input.isJustPressed('back')) {
      this.returnToTitle();
      return;
    }

    // Rキーで現在ステージを最初からやり直す
    if (input.isJustPressed('reset')) {
      this.stageRetries++;
      this.loadStage(this.stageIndex, false);
      return;
    }

    // Nキーで次ステージへスキップ（動作確認ショートカット）
    if (input.isJustPressed('nextStage')) {
      this.advanceToNextStage();
      return;
    }

    this.stageElapsedSec += dt;
    this.updateTimerDisplay();

    // プレイヤー物理＆ステート更新
    this.player.fixedUpdate(dt, input, this.solidPlatforms, this.oneWayPlatforms);
    this.updateStateBadge();

    // ステージ下端より下へ落下したら落下ミス演出へ移行
    if (this.player.y > this.currentStage.height + 80) {
      this.onFallMiss();
      return;
    }

    // ゴール到達判定
    if (intersectsAABB(this.player.bounds, this.currentStage.goal)) {
      this.onReachGoal();
    }

    // カメラ追従
    this.camera.follow(this.player.centerX, this.player.centerY, dt);
    this.camera.applyTo(this.worldContainer);
  }

  /** 指定インデックスのステージを構築・リセットする */
  private loadStage(index: number, resetStageStats: boolean): void {
    const safeIndex = ((index % STAGES.length) + STAGES.length) % STAGES.length;
    const stageData = STAGES[safeIndex];
    if (!stageData) return;

    this.stageIndex = safeIndex;
    this.currentStage = stageData;
    this.phase = 'playing';
    this.phaseTimer = 0;
    this.noticeBanner.visible = false;
    this.clearModal.visible = false;
    this.game.touch.setGameplayControlsVisible(true);

    if (resetStageStats) {
      this.stageElapsedSec = 0;
      this.stageRetries = 0;
    }

    // 地形コライダーをソリッド床とすり抜け床に事前分類
    this.solidPlatforms = [];
    this.oneWayPlatforms = [];
    for (const plat of this.currentStage.platforms) {
      if (isOneWayPlatform(plat)) {
        this.oneWayPlatforms.push(plat);
      } else {
        this.solidPlatforms.push(plat);
      }
    }

    // 既存ステージ描画の破棄
    if (this.stageView) {
      this.worldContainer.removeChild(this.stageView.container);
      this.stageView.container.destroy({ children: true });
    }
    if (this.player.container.parent === this.worldContainer) {
      this.worldContainer.removeChild(this.player.container);
    }

    // 新ステージ描画とプレイヤー配置
    this.stageView = new StageView(this.currentStage);
    this.worldContainer.addChild(this.stageView.container, this.player.container);

    this.camera.setWorldBounds(this.currentStage.width, this.currentStage.height);
    this.respawnPlayer();

    this.stageTitleText.text = `${this.currentStage.name}  (${this.stageIndex + 1}/${STAGES.length})`;
    this.updateTimerDisplay();
  }

  private respawnPlayer(): void {
    this.player.spawnAt(this.currentStage.spawn.x, this.currentStage.spawn.y);
    this.updateStateBadge();
    this.camera.snapTo(this.player.centerX, this.player.centerY);
    this.camera.applyTo(this.worldContainer);
  }

  /** 穴や画面下へ落下した際のミス通知開始 */
  private onFallMiss(): void {
    this.stageRetries++;
    this.phase = 'miss';
    this.phaseTimer = 0.8;
    this.updateTimerDisplay();

    this.showNoticeBanner(
      'あれれ… 落下ミス！',
      'スタート地点からリトライします',
      0xfb7185,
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
    this.completedTimeSec += this.stageElapsedSec;
    this.completedRetries += this.stageRetries;
    this.clearedStagesCount++;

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

    // 中間ステージクリア時はモーダルを表示
    this.phase = 'stage-clear';
    this.clearMenuIndex = 0;
    this.game.touch.setGameplayControlsVisible(false);
    this.game.input.clearAll();

    this.clearModalTitle.text = `★  STAGE ${this.stageIndex + 1} CLEAR!  ★`;
    this.clearModalStats.text =
      `${this.currentStage.name}\n` +
      `クリアタイム: ${formatPlayTime(this.stageElapsedSec)}    ミス回数: ${this.stageRetries} 回`;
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
    // 直前に加算したクリア集計を巻き戻して同ステージを再挑戦
    this.completedTimeSec = Math.max(0, this.completedTimeSec - this.stageElapsedSec);
    this.completedRetries = Math.max(0, this.completedRetries - this.stageRetries);
    this.clearedStagesCount = Math.max(0, this.clearedStagesCount - 1);
    this.loadStage(this.stageIndex, true);
  }

  private advanceToNextStage(): void {
    const nextIndex = this.stageIndex + 1;
    if (nextIndex >= STAGES.length) {
      this.goToResultScene();
      return;
    }
    this.loadStage(nextIndex, true);
  }

  private goToResultScene(): void {
    this.game.scenes.changeScene(
      new ResultScene(this.game, {
        totalTimeSec: this.completedTimeSec,
        totalRetries: this.completedRetries,
        clearedStages: Math.max(1, this.clearedStagesCount),
      }),
    );
  }

  private returnToTitle(): void {
    this.game.scenes.changeScene(new TitleScene(this.game, this.stageIndex));
  }

  /** 画面左上のステージ情報・タイム・状態バッジ・クイック操作ボタンを構築 */
  private buildHUD(): void {
    const hudPanel = new Graphics();
    hudPanel
      .roundRect(16, 16, 620, 82, 14)
      .fill({ color: 0x0f172a, alpha: 0.74 })
      .stroke({ color: 0xffffff, width: 2, alpha: 0.28 });

    this.stageTitleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 19,
        fontWeight: 'bold',
        fill: 0xf8fafc,
      }),
    });
    this.stageTitleText.position.set(30, 24);

    this.timerAndRetryText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 13.5,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    this.timerAndRetryText.anchor.set(1, 0);
    this.timerAndRetryText.position.set(480, 28);

    this.stateBadgeText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 13,
        fontWeight: 'bold',
        fill: 0x7dd3fc,
      }),
    });
    this.stateBadgeText.anchor.set(1, 0);
    this.stateBadgeText.position.set(622, 28);

    this.helpText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        fill: 0xe2e8f0,
      }),
    });
    this.helpText.position.set(30, 62);
    this.lastTouchMode = this.game.touch.isTouchDevice;
    this.updateHelpText();

    // スマホでもワンタップで使える HUD 横のミニボタン（右上フルスクリーンボタンと干渉しない位置）
    const quickRetryBtn = new PopButton({
      label: '↻ リトライ',
      width: 112,
      height: 38,
      fontSize: 14,
      variant: 'ghost',
      onClick: () => {
        if (this.phase === 'playing') {
          this.stageRetries++;
          this.loadStage(this.stageIndex, false);
        }
      },
    });
    quickRetryBtn.view.position.set(706, 37);

    const quickTitleBtn = new PopButton({
      label: '⌂ タイトル',
      width: 112,
      height: 38,
      fontSize: 14,
      variant: 'ghost',
      onClick: () => this.returnToTitle(),
    });
    quickTitleBtn.view.position.set(828, 37);

    this.uiContainer.addChild(
      hudPanel,
      this.stageTitleText,
      this.timerAndRetryText,
      this.stateBadgeText,
      this.helpText,
      quickRetryBtn.view,
      quickTitleBtn.view,
    );
  }

  /** 落下ミスおよび最終ステージ到達時の中央ポップ通知バナー */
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
      .roundRect(cx - 270, cy - 56, 540, 112, 22)
      .fill({ color: 0x0f172a, alpha: 0.88 })
      .stroke({ color: accentColor, width: 4 });

    this.noticeBannerTitle.text = title;
    this.noticeBannerTitle.style.fill = accentColor;
    this.noticeBannerSub.text = sub;
    this.noticeBanner.visible = true;
  }

  /** 中間ステージクリア時の選択モーダルを構築 */
  private buildStageClearModal(): void {
    const cx = this.game.width * 0.5;
    const cy = this.game.height * 0.5;

    this.clearModal.visible = false;

    const backdrop = new Graphics();
    backdrop.rect(0, 0, this.game.width, this.game.height).fill({
      color: 0x0f172a,
      alpha: 0.48,
    });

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

  private updateTimerDisplay(): void {
    this.timerAndRetryText.text = `TIME ${formatPlayTime(this.stageElapsedSec)}  MISS ${this.stageRetries}`;
  }

  private updateStateBadge(): void {
    const surfaceTag = this.player.groundedOnOneWay ? ' [1WAY]' : '';
    const stateLabel = (this.player.state ?? 'idle').toUpperCase();
    this.stateBadgeText.text = `${stateLabel}${surfaceTag}`;
  }

  private updateHelpText(): void {
    this.helpText.text = this.lastTouchMode
      ? '左スティック: 移動   JUMP(長押しで高): ジャンプ   下+JUMP: 床すり抜け'
      : '移動: ←→/AD   ジャンプ(長押し): Space/Z/W   下+ジャンプ: すり抜け   R: リトライ   Esc: タイトル';
  }
}
