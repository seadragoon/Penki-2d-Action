import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { Camera2D } from '../../engine/camera/Camera2D';
import type { Game } from '../../engine/core/Game';
import { Scene } from '../../engine/core/Scene';
import { intersectsAABB } from '../../engine/physics/AABB';
import { Player } from '../entities/Player';
import type { StageData } from '../level/StageTypes';
import { STAGES } from '../level/stages';
import { StageView } from '../level/StageView';

/**
 * 横スクロールアクション本編シーン（Phase 1 最小構成）。
 * - worldContainer: カメラ追従でスクロールするステージ＆エンティティ空間
 * - uiContainer: 画面固定のステージ名・操作ガイド・クリア通知表示
 */
export class GameScene extends Scene {
  private readonly game: Game;
  private readonly camera: Camera2D;

  private readonly worldContainer = new Container();
  private readonly uiContainer = new Container();

  private stageIndex: number;
  private currentStage!: StageData;
  private stageView: StageView | null = null;
  private readonly player = new Player();

  private stageTitleText!: Text;
  private helpText!: Text;
  private lastTouchMode = false;
  private bannerContainer!: Container;
  private bannerText!: Text;

  /** ゴール到達後の次ステージ遷移タイマー（秒） */
  private clearTransitionTimer = 0;
  private isStageCleared = false;

  constructor(game: Game, initialStageIndex = 0) {
    super();
    this.game = game;
    this.stageIndex = initialStageIndex;
    this.camera = new Camera2D(game.width, game.height);
  }

  public onEnter(): void {
    this.root.addChild(this.worldContainer, this.uiContainer);
    this.buildHUD();
    this.loadStage(this.stageIndex);
  }

  public fixedUpdate(dt: number): void {
    const { input, touch } = this.game;

    if (touch.isTouchDevice !== this.lastTouchMode) {
      this.lastTouchMode = touch.isTouchDevice;
      this.updateHelpText();
    }

    // Rキーで現在ステージをリトライ
    if (input.isJustPressed('reset')) {
      this.loadStage(this.stageIndex);
      return;
    }

    // Nキーで次ステージへ切り替え（複数ステージ動作確認用ショートカット）
    if (input.isJustPressed('nextStage')) {
      this.advanceToNextStage();
      return;
    }

    // ゴール演出待機中
    if (this.isStageCleared) {
      this.clearTransitionTimer -= dt;
      if (this.clearTransitionTimer <= 0) {
        this.advanceToNextStage();
      }
      return;
    }

    // プレイヤー更新
    this.player.fixedUpdate(dt, input, this.currentStage.platforms);

    // ステージ下端より下へ落下したらスタート地点へリスポーン
    if (this.player.y > this.currentStage.height + 120) {
      this.respawnPlayer();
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
  private loadStage(index: number): void {
    const safeIndex = ((index % STAGES.length) + STAGES.length) % STAGES.length;
    const stageData = STAGES[safeIndex];
    if (!stageData) return;

    this.stageIndex = safeIndex;
    this.currentStage = stageData;
    this.isStageCleared = false;
    this.clearTransitionTimer = 0;
    this.bannerContainer.visible = false;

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
  }

  private respawnPlayer(): void {
    this.player.spawnAt(this.currentStage.spawn.x, this.currentStage.spawn.y);
    this.camera.snapTo(this.player.centerX, this.player.centerY);
    this.camera.applyTo(this.worldContainer);
  }

  private onReachGoal(): void {
    this.isStageCleared = true;
    this.clearTransitionTimer = 1.2;

    const isLastStage = this.stageIndex === STAGES.length - 1;
    this.bannerText.text = isLastStage
      ? 'ALL STAGES CLEAR!  (Stage 1 へ戻ります)'
      : 'STAGE CLEAR!  次のステージへ...';
    this.bannerContainer.visible = true;
  }

  private advanceToNextStage(): void {
    const nextIndex = (this.stageIndex + 1) % STAGES.length;
    this.loadStage(nextIndex);
  }

  /** 画面左上のステージ情報・操作説明と中央クリアバナーを構築 */
  private buildHUD(): void {
    const hudPanel = new Graphics();
    hudPanel.roundRect(16, 16, 470, 74, 10).fill({ color: 0x0f172a, alpha: 0.72 });

    const titleStyle = new TextStyle({
      fontFamily: 'sans-serif',
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xf8fafc,
    });
    this.stageTitleText = new Text({ text: '', style: titleStyle });
    this.stageTitleText.position.set(30, 26);

    const helpStyle = new TextStyle({
      fontFamily: 'sans-serif',
      fontSize: 14,
      fill: 0xcbd5e1,
    });
    this.helpText = new Text({
      text: '',
      style: helpStyle,
    });
    this.helpText.position.set(30, 56);
    this.lastTouchMode = this.game.touch.isTouchDevice;
    this.updateHelpText();

    // ゴール時の中央バナー
    this.bannerContainer = new Container();
    this.bannerContainer.visible = false;

    const bannerBg = new Graphics();
    bannerBg
      .roundRect(this.game.width * 0.5 - 260, this.game.height * 0.5 - 44, 520, 88, 14)
      .fill({ color: 0x0f172a, alpha: 0.88 });

    this.bannerText = new Text({
      text: 'STAGE CLEAR!',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 26,
        fontWeight: 'bold',
        fill: 0xfacc15,
      }),
    });
    this.bannerText.anchor.set(0.5);
    this.bannerText.position.set(this.game.width * 0.5, this.game.height * 0.5);

    this.bannerContainer.addChild(bannerBg, this.bannerText);
    this.uiContainer.addChild(hudPanel, this.stageTitleText, this.helpText, this.bannerContainer);
  }

  private updateHelpText(): void {
    this.helpText.text = this.lastTouchMode
      ? '左スティック: 移動   左下(JUMP): ジャンプ   右上(ATK): 攻撃(未実装)'
      : '移動: ←→ / A・D   ジャンプ: Space / Z / W   リトライ: R   次ステージ: N';
  }
}
