import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { GIMMICK_CONFIG } from '../config/constants';
import { drawKnightSwordGraphic } from '../entities/StageItem';
import { PopButton } from './PopButton';

/** 毎フレームまたは状態変化時に HUD へ渡す表示データ */
export interface GameHudState {
  stageTitle: string;
  hp: number;
  maxHp: number;
  lives: number;
  score: number;
  elapsedSec: number;
  retries: number;
  /** スタートからゴールまでの進行割合 (0.0 ~ 1.0) */
  progressRatio: number;
  /** ステージ内の各チェックポイント位置割合と点灯状態 */
  checkpoints: readonly { ratio: number; activated: boolean }[];
  hasReachedCheckpoint: boolean;
  isTouchDevice: boolean;
  /** 剣を装備中か（ステータスアイコン表示用） */
  hasSword?: boolean;
  /** 特殊攻撃を1つでも習得しており MP ゲージを表示するか */
  hasMpGauge?: boolean;
  /** 現在の MP */
  mp?: number;
  /** 最大 MP（既定 10） */
  maxMp?: number;
  /** MP 自動回復が現在稼働中か（UI の AUTO 表示＆次メモリチャージ描画用） */
  mpAutoRegenActive?: boolean;
  /** 次の +1 MP までの自動回復進捗率 (0.0 ~ 1.0) */
  mpAutoRegenProgress?: number;
  /** みかんパワーアップ（無敵＆空中無限ジャンプ）の残り秒数 */
  mikanPowerRemaining?: number;
  /** F2デバッグON時などに表示するプレイヤー状態タグ */
  debugStateLabel?: string | null;
  /** ボス戦アリーナ戦闘中のみ表示するボス専用HPバー状態 */
  bossHud?: {
    name: string;
    tier: 'mid-boss' | 'boss';
    hp: number;
    maxHp: number;
    enraged?: boolean;
  } | null;
}

interface HeartSlot {
  readonly root: Container;
  readonly emptyGraphic: Graphics;
  readonly filledGraphic: Graphics;
  popTimer: number;
}

/** 秒数を MM:SS.d 形式へ整形する */
export function formatHudTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

/** スコアを6桁ゼロ埋め文字列（999999超はそのまま）に整形する */
export function formatScore(score: number): string {
  const safe = Math.max(0, Math.floor(score));
  return String(safe).padStart(6, '0');
}

/**
 * カメラ追従から独立した画面固定のゲーム本編 HUD コンポーネント。
 * - 左上カード: ミニぺんき残機バッジ、ビジュアルハートHPゲージ、ステージ名、進行度ミニバー（チェックポイント旗＆ゴール星付き）
 * - 右上カード: スコア表示、タイム＆ミス表示、ポーズボタン（右上端の全画面DOMボタンと重ならない配置）
 */
export class GameHud {
  public readonly view = new Container();

  private readonly heartContainer = new Container();
  private heartSlots: HeartSlot[] = [];
  private lastHp = -1;
  private lastMaxHp = -1;

  private readonly livesBadgeContainer = new Container();
  private readonly livesText: Text;
  private lastLives = -1;
  private livesPopTimer = 0;

  /** 剣装備ステータスアイコンバッジ（HPハートの右隣） */
  private readonly swordBadgeContainer = new Container();
  private readonly swordBadgeBg = new Graphics();
  private readonly swordBadgeIcon = new Graphics();
  private readonly swordBadgeText: Text;
  private lastHasSword: boolean | null = null;
  private swordPopTimer = 0;

  private readonly statusTagText: Text;
  private readonly stageTitleText: Text;

  private readonly progressBarGraphics = new Graphics();
  private static readonly PROGRESS_BAR_X = 334;
  private static readonly PROGRESS_BAR_Y = 72;
  private static readonly PROGRESS_BAR_W = 192;

  private readonly scoreValueText: Text;
  private lastScore = -1;
  private scorePopTimer = 0;

  private readonly timeValueText: Text;
  private readonly missValueText: Text;
  private readonly pauseBtn: PopButton;

  private readonly hintContainer = new Container();
  private readonly hintText: Text;

  /** MP ゲージ（特殊攻撃を1つでも習得するまでは非表示） */
  private readonly mpContainer = new Container();
  private readonly mpGaugeGraphics = new Graphics();
  private readonly mpValueText: Text;
  private readonly mpAutoBadgeText: Text;
  private lastMp = -1;
  private mpPopTimer = 0;
  private mpAutoAnimTime = 0;

  /** みかんパワーアップ中の残り時間ゲージバー（右上スコアカード直下） */
  private readonly mikanBuffContainer = new Container();
  private readonly mikanBuffGauge = new Graphics();
  private readonly mikanBuffTimeText: Text;

  /** ボス戦中のみ表示されるボス専用HPゲージ（画面上部中央） */
  private readonly bossHudContainer = new Container();
  private readonly bossHudBg = new Graphics();
  private readonly bossHudBar = new Graphics();
  private readonly bossNameText: Text;
  private readonly bossHpText: Text;
  private bossDisplayRatio = 1;

  private animTime = 0;

  constructor(options: { onPauseClick: () => void }) {
    // ===== 1. 左上ステータス＆ステージ進行パネル =====
    const leftCard = new Graphics();
    leftCard
      .roundRect(16, 14, 530, 82, 16)
      .fill({ color: 0x0f172a, alpha: 0.76 })
      .stroke({ color: 0xffffff, width: 2, alpha: 0.28 });

    // ミニぺんきアイコン＋残機ピル
    const livesPill = new Graphics();
    livesPill
      .roundRect(-42, -15, 88, 30, 15)
      .fill({ color: 0x1e293b, alpha: 0.92 })
      .stroke({ color: 0x7dd3fc, width: 1.5, alpha: 0.7 });

    const miniPenguin = new Graphics();
    miniPenguin
      .circle(-22, 0, 10)
      .fill(0x334155)
      .ellipse(-21, 2, 6.5, 5.5)
      .fill(0xf8fafc)
      .circle(-24.5, -2, 1.6)
      .fill(0x0f172a)
      .circle(-18, -2, 1.6)
      .fill(0x0f172a)
      .poly([-23, 0.5, -19, 0.5, -21, 3.5])
      .fill(0xf59e0b);

    this.livesText = new Text({
      text: '×3',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 16,
        fontWeight: 'bold',
        fill: 0xf8fafc,
      }),
    });
    this.livesText.anchor.set(0.5);
    this.livesText.position.set(12, 0);

    this.livesBadgeContainer.position.set(72, 36);
    this.livesBadgeContainer.addChild(livesPill, miniPenguin, this.livesText);

    // ハートHPコンテナ
    this.heartContainer.position.set(148, 36);

    // 剣装備ステータスアイコン枠（HPハートのすぐ右隣）
    drawKnightSwordGraphic(this.swordBadgeIcon, 0.72);
    this.swordBadgeIcon.position.set(-23, 5);
    this.swordBadgeIcon.rotation = 0.48;

    this.swordBadgeText = new Text({
      text: '---',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 11.5,
        fontWeight: 'bold',
        fill: 0x94a3b8,
      }),
    });
    this.swordBadgeText.anchor.set(0.5);
    this.swordBadgeText.position.set(11, 0);

    this.swordBadgeContainer.position.set(304, 36);
    this.swordBadgeContainer.addChild(
      this.swordBadgeBg,
      this.swordBadgeIcon,
      this.swordBadgeText,
    );
    this.redrawSwordBadge(false);

    // チェックポイント／デバッグ状態タグ（右上寄せ）
    this.statusTagText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 12.5,
        fontWeight: 'bold',
        fill: 0x6ee7b7,
      }),
    });
    this.statusTagText.anchor.set(1, 0.5);
    this.statusTagText.position.set(530, 36);

    // ステージタイトル
    this.stageTitleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 14.5,
        fontWeight: 'bold',
        fill: 0xf1f5f9,
      }),
    });
    this.stageTitleText.position.set(30, 63);

    // PC向けサブ操作ヒントバー（左上カード直下）
    const hintBg = new Graphics();
    hintBg
      .roundRect(16, 102, 530, 24, 8)
      .fill({ color: 0x0f172a, alpha: 0.54 });

    this.hintText = new Text({
      text: '移動: ←→/AD  ジャンプ(B): Space/Z  攻撃(A): X/J  特殊1(X): C/K  ポーズ: Esc/P',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 11.2,
        fill: 0xe2e8f0,
      }),
    });
    this.hintText.position.set(26, 106);
    this.hintContainer.addChild(hintBg, this.hintText);

    // MPゲージ（特殊攻撃習得後に左上カード直下へ出現）
    this.mpContainer.position.set(16, 102);
    this.mpContainer.visible = false;

    const mpBg = new Graphics();
    mpBg
      .roundRect(0, 0, 368, 30, 11)
      .fill({ color: 0x0f172a, alpha: 0.82 })
      .stroke({ color: 0x38bdf8, width: 2, alpha: 0.8 });

    const mpLabel = new Text({
      text: 'MP',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 12.5,
        fontWeight: 'bold',
        fill: 0x7dd3fc,
      }),
    });
    mpLabel.position.set(12, 7);

    this.mpValueText = new Text({
      text: '0/10',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 12.5,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    this.mpValueText.anchor.set(1, 0);
    this.mpValueText.position.set(310, 7);

    this.mpAutoBadgeText = new Text({
      text: '↻AUTO',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 10.5,
        fontWeight: 'bold',
        fill: 0x6ee7b7,
      }),
    });
    this.mpAutoBadgeText.position.set(316, 8);
    this.mpAutoBadgeText.visible = false;

    this.mpContainer.addChild(
      mpBg,
      mpLabel,
      this.mpGaugeGraphics,
      this.mpValueText,
      this.mpAutoBadgeText,
    );

    // ===== 2. 右上スコア・タイム＆ポーズボタン =====
    const rightCard = new Graphics();
    rightCard
      .roundRect(744, 14, 322, 56, 16)
      .fill({ color: 0x0f172a, alpha: 0.76 })
      .stroke({ color: 0xffffff, width: 2, alpha: 0.28 })
      .rect(892, 24, 1.5, 36)
      .fill({ color: 0x94a3b8, alpha: 0.35 });

    const scoreLabel = new Text({
      text: 'SCORE',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 10.5,
        fontWeight: 'bold',
        letterSpacing: 1.2,
        fill: 0x7dd3fc,
      }),
    });
    scoreLabel.position.set(760, 20);

    this.scoreValueText = new Text({
      text: '000000',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 21,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    this.scoreValueText.anchor.set(0.5);
    this.scoreValueText.position.set(818, 49);

    const timeLabel = new Text({
      text: 'TIME',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 10.5,
        fontWeight: 'bold',
        letterSpacing: 1.2,
        fill: 0xcbd5e1,
      }),
    });
    timeLabel.position.set(908, 20);

    this.missValueText = new Text({
      text: 'MISS 0',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 11,
        fontWeight: 'bold',
        fill: 0xfda4af,
      }),
    });
    this.missValueText.anchor.set(1, 0);
    this.missValueText.position.set(1050, 20);

    this.timeValueText = new Text({
      text: '00:00.0',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 19,
        fontWeight: 'bold',
        fill: 0xf8fafc,
      }),
    });
    this.timeValueText.position.set(908, 37);

    // 全画面ボタン（右上端 x≈1218..1264）の左隣にすっきり収まるポーズボタン
    this.pauseBtn = new PopButton({
      label: '⏸ ポーズ',
      width: 110,
      height: 46,
      fontSize: 15,
      variant: 'ghost',
      onClick: options.onPauseClick,
    });
    this.pauseBtn.view.position.set(1136, 42);

    // みかんパワーアップ発動時のみ表示されるカウントダウンピル
    this.mikanBuffContainer.position.set(744, 76);
    this.mikanBuffContainer.visible = false;

    const mikanBg = new Graphics();
    mikanBg
      .roundRect(0, 0, 322, 32, 12)
      .fill({ color: 0x431407, alpha: 0.84 })
      .stroke({ color: 0xfb923c, width: 2 });

    const mikanLabel = new Text({
      text: '🍊 みかん無敵＆無限ジャンプ',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 12.5,
        fontWeight: 'bold',
        fill: 0xffedd5,
      }),
    });
    mikanLabel.position.set(12, 5);

    this.mikanBuffTimeText = new Text({
      text: '8.0s',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 13,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    this.mikanBuffTimeText.anchor.set(1, 0);
    this.mikanBuffTimeText.position.set(310, 5);

    this.mikanBuffContainer.addChild(
      mikanBg,
      this.mikanBuffGauge,
      mikanLabel,
      this.mikanBuffTimeText,
    );

    // ボス戦専用 HP ゲージ（画面上部中央・スマホ仮想パッドにも被らない位置）
    this.bossHudContainer.position.set(370, 108);
    this.bossHudContainer.visible = false;

    this.bossNameText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13.5,
        fontWeight: 'bold',
        fill: 0xfef08a,
      }),
    });
    this.bossNameText.position.set(16, 6);

    this.bossHpText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 12.5,
        fontWeight: 'bold',
        fill: 0xf8fafc,
      }),
    });
    this.bossHpText.anchor.set(1, 0);
    this.bossHpText.position.set(524, 7);

    this.bossHudContainer.addChild(
      this.bossHudBg,
      this.bossHudBar,
      this.bossNameText,
      this.bossHpText,
    );

    this.view.addChild(
      leftCard,
      this.livesBadgeContainer,
      this.heartContainer,
      this.swordBadgeContainer,
      this.statusTagText,
      this.stageTitleText,
      this.progressBarGraphics,
      this.mpContainer,
      this.hintContainer,
      rightCard,
      scoreLabel,
      this.scoreValueText,
      timeLabel,
      this.missValueText,
      this.timeValueText,
      this.pauseBtn.view,
      this.mikanBuffContainer,
      this.bossHudContainer,
    );
  }

  /** 毎フレームの表示更新とアニメーション進行 */
  public update(state: GameHudState, dt: number): void {
    this.animTime += dt;

    // 1. 最大HP変化時のハートスロット再生成
    if (state.maxHp !== this.lastMaxHp) {
      this.rebuildHeartSlots(state.maxHp);
      this.lastMaxHp = state.maxHp;
      this.lastHp = state.hp;
    }

    // 2. HP増減時のハートポップ演出トリガー
    if (state.hp !== this.lastHp) {
      const minChanged = Math.min(state.hp, this.lastHp);
      const maxChanged = Math.max(state.hp, this.lastHp);
      for (let i = Math.max(0, minChanged); i < Math.min(this.heartSlots.length, maxChanged); i++) {
        this.heartSlots[i]!.popTimer = 0.28;
      }
      this.lastHp = state.hp;
    }

    const isLowHp = state.hp === 1 && state.maxHp > 1;
    const lowHpPulse = isLowHp ? 1 + Math.sin(this.animTime * 9) * 0.11 : 1;

    for (let i = 0; i < this.heartSlots.length; i++) {
      const slot = this.heartSlots[i]!;
      const filled = i < state.hp;
      slot.filledGraphic.visible = filled;

      if (slot.popTimer > 0) {
        slot.popTimer = Math.max(0, slot.popTimer - dt);
        const p = 1 - slot.popTimer / 0.28;
        const popScale = 1 + Math.sin(p * Math.PI) * 0.34;
        slot.root.scale.set(popScale, popScale);
      } else if (filled && i === 0 && isLowHp) {
        slot.root.scale.set(lowHpPulse, lowHpPulse);
      } else {
        slot.root.scale.set(1, 1);
      }
    }

    // 3. 残機更新＆ポップアニメーション
    if (state.lives !== this.lastLives) {
      if (this.lastLives !== -1) {
        this.livesPopTimer = 0.26;
      }
      this.lastLives = state.lives;
      this.livesText.text = `×${Math.max(0, state.lives)}`;
      this.livesText.style.fill = state.lives <= 1 ? 0xfda4af : 0xf8fafc;
    }
    if (this.livesPopTimer > 0) {
      this.livesPopTimer = Math.max(0, this.livesPopTimer - dt);
      const p = 1 - this.livesPopTimer / 0.26;
      const s = 1 + Math.sin(p * Math.PI) * 0.22;
      this.livesBadgeContainer.scale.set(s, s);
    } else {
      this.livesBadgeContainer.scale.set(1, 1);
    }

    // 4. スコア更新＆ポップアニメーション
    if (state.score !== this.lastScore) {
      if (this.lastScore !== -1 && state.score > this.lastScore) {
        this.scorePopTimer = 0.22;
      }
      this.lastScore = state.score;
      this.scoreValueText.text = formatScore(state.score);
    }
    if (this.scorePopTimer > 0) {
      this.scorePopTimer = Math.max(0, this.scorePopTimer - dt);
      const p = 1 - this.scorePopTimer / 0.22;
      const s = 1 + Math.sin(p * Math.PI) * 0.2;
      this.scoreValueText.scale.set(s, s);
    } else {
      this.scoreValueText.scale.set(1, 1);
    }

    // 5. タイム・ミス・ステージ名・タグ表示
    this.timeValueText.text = formatHudTime(state.elapsedSec);
    this.missValueText.text = `MISS ${state.retries}`;
    this.stageTitleText.text = state.stageTitle;

    if (state.debugStateLabel) {
      this.statusTagText.text = state.debugStateLabel;
      this.statusTagText.style.fill = 0x7dd3fc;
    } else if (state.hasReachedCheckpoint) {
      this.statusTagText.text = '🚩 CHECKPOINT';
      this.statusTagText.style.fill = 0x6ee7b7;
    } else {
      this.statusTagText.text = '';
    }

    // スマホタッチ操作中は画面を広く使うため下部ヒント帯を隠す（ポーズ画面でいつでも確認可能）
    this.hintContainer.visible = !state.isTouchDevice;

    // 6. ステージ進行度ミニバー描画
    this.renderProgressBar(state.progressRatio, state.checkpoints);

    // 7. みかんパワーアップ残り時間ゲージの更新
    this.updateMikanBuffBar(state.mikanPowerRemaining ?? 0);

    // 8. 剣装備ステータスアイコンの更新
    this.updateSwordBadge(Boolean(state.hasSword), dt);

    // 9. MPゲージ（特殊攻撃習得前は無表示）の更新
    this.updateMpGauge(
      Boolean(state.hasMpGauge),
      state.mp ?? 0,
      state.maxMp ?? 10,
      Boolean(state.mpAutoRegenActive),
      state.mpAutoRegenProgress ?? 0,
      dt,
    );

    // 10. ボス専用HPゲージの更新
    this.updateBossHud(state.bossHud ?? null, dt);
  }

  private updateBossHud(
    bossHud: GameHudState['bossHud'],
    dt: number,
  ): void {
    if (!bossHud) {
      this.bossHudContainer.visible = false;
      this.bossDisplayRatio = 1;
      return;
    }

    this.bossHudContainer.visible = true;
    const safeMax = Math.max(1, bossHud.maxHp);
    const clampedHp = Math.max(0, Math.min(safeMax, bossHud.hp));
    const targetRatio = clampedHp / safeMax;

    if (dt > 0) {
      this.bossDisplayRatio += (targetRatio - this.bossDisplayRatio) * Math.min(1, dt * 10);
    } else {
      this.bossDisplayRatio = targetRatio;
    }

    const badge =
      bossHud.tier === 'boss'
        ? bossHud.enraged
          ? '🔥👑 BOSS'
          : '👑 BOSS'
        : '⚔ MID BOSS';
    this.bossNameText.text = `${badge}  ${bossHud.name}`;
    this.bossHpText.text = `${clampedHp} / ${safeMax}`;

    const borderColor = bossHud.enraged
      ? 0xf43f5e
      : bossHud.tier === 'boss'
        ? 0xfacc15
        : 0xf472b6;
    const fillColor = bossHud.enraged
      ? 0xef4444
      : bossHud.tier === 'boss'
        ? 0xe11d48
        : 0xec4899;

    this.bossHudBg.clear();
    this.bossHudBg
      .roundRect(0, 0, 540, 46, 14)
      .fill({ color: 0x0f172a, alpha: 0.86 })
      .stroke({ color: borderColor, width: 2.5 });

    const barX = 16;
    const barY = 27;
    const barW = 508;
    const barH = 11;

    this.bossHudBar.clear();
    this.bossHudBar
      .roundRect(barX, barY, barW, barH, 5)
      .fill({ color: 0x334155, alpha: 0.9 });

    // 追従ディレイバー（白〜オレンジ）
    const delayedW = Math.max(0, barW * Math.max(targetRatio, this.bossDisplayRatio));
    if (delayedW > 1) {
      this.bossHudBar
        .roundRect(barX, barY, delayedW, barH, 5)
        .fill({ color: 0xfde047, alpha: 0.75 });
    }

    // 実HPバー
    const fillW = Math.max(0, barW * targetRatio);
    if (fillW > 1) {
      this.bossHudBar
        .roundRect(barX, barY, fillW, barH, 5)
        .fill(fillColor);
    }
  }

  private updateMpGauge(
    visible: boolean,
    mp: number,
    maxMp: number,
    autoRegenActive: boolean,
    autoRegenProgress: number,
    dt: number,
  ): void {
    this.mpContainer.visible = visible;
    // MPゲージが出ている間はPC操作ヒント帯を少し下へずらして重なりを防ぐ
    this.hintContainer.position.y = visible ? 36 : 0;

    if (!visible) return;

    const safeMax = Math.max(1, maxMp);
    const clampedMp = Math.max(0, Math.min(safeMax, Math.floor(mp)));
    const clampedProgress = Math.max(0, Math.min(1, autoRegenProgress));

    if (this.lastMp !== clampedMp) {
      if (this.lastMp !== -1 && clampedMp > this.lastMp) {
        this.mpPopTimer = 0.18;
      }
      this.lastMp = clampedMp;
      this.mpValueText.text = `${clampedMp}/${safeMax}`;
    }

    if (this.mpPopTimer > 0) {
      this.mpPopTimer = Math.max(0, this.mpPopTimer - dt);
      const p = 1 - this.mpPopTimer / 0.18;
      const s = 1 + Math.sin(p * Math.PI) * 0.14;
      this.mpValueText.scale.set(s, s);
    } else {
      this.mpValueText.scale.set(1, 1);
    }

    // 自然回復中バッジ（↻AUTO）の脈打ち演出
    this.mpAutoAnimTime += dt;
    this.mpAutoBadgeText.visible = autoRegenActive;
    if (autoRegenActive) {
      this.mpAutoBadgeText.alpha = 0.65 + 0.35 * Math.sin(this.mpAutoAnimTime * 5.2);
    }

    const barX = 44;
    const barY = 9;
    const barW = 212;
    const barH = 12;
    const gap = 3;
    const segW = (barW - gap * (safeMax - 1)) / safeMax;

    this.mpGaugeGraphics.clear();
    for (let i = 0; i < safeMax; i++) {
      const sx = barX + i * (segW + gap);
      const filled = i < clampedMp;
      const isChargingSeg =
        !filled && autoRegenActive && i === clampedMp && clampedProgress > 0.01;

      this.mpGaugeGraphics
        .roundRect(sx, barY, segW, barH, 3)
        .fill(filled ? 0x38bdf8 : 0x1e293b)
        .stroke({
          color: filled ? 0xe0f2fe : isChargingSeg ? 0x6ee7b7 : 0x475569,
          width: 1,
        });

      // 次の1メモリが左から右へじわじわ満たされていく自動チャージバー
      if (isChargingSeg) {
        const fillW = Math.max(2, (segW - 2) * clampedProgress);
        this.mpGaugeGraphics
          .roundRect(sx + 1, barY + 1, fillW, barH - 2, 2)
          .fill({ color: 0x6ee7b7, alpha: 0.85 });
      }
    }
  }

  private updateSwordBadge(equipped: boolean, dt: number): void {
    if (this.lastHasSword !== equipped) {
      if (this.lastHasSword !== null) {
        this.swordPopTimer = 0.28;
      }
      this.lastHasSword = equipped;
      this.redrawSwordBadge(equipped);
    }

    if (this.swordPopTimer > 0) {
      this.swordPopTimer = Math.max(0, this.swordPopTimer - dt);
      const p = 1 - this.swordPopTimer / 0.28;
      const s = 1 + Math.sin(p * Math.PI) * (equipped ? 0.28 : 0.14);
      this.swordBadgeContainer.scale.set(s, s);
    } else {
      this.swordBadgeContainer.scale.set(1, 1);
    }
  }

  private redrawSwordBadge(equipped: boolean): void {
    this.swordBadgeBg.clear();
    if (equipped) {
      this.swordBadgeBg
        .roundRect(-42, -14, 84, 28, 14)
        .fill({ color: 0x0c4a6e, alpha: 0.94 })
        .stroke({ color: 0xfacc15, width: 2 });
      this.swordBadgeIcon.alpha = 1;
      this.swordBadgeText.text = 'SWORD';
      this.swordBadgeText.style.fill = 0xfef08a;
    } else {
      this.swordBadgeBg
        .roundRect(-42, -14, 84, 28, 14)
        .fill({ color: 0x1e293b, alpha: 0.45 })
        .stroke({ color: 0x475569, width: 1.2, alpha: 0.55 });
      this.swordBadgeIcon.alpha = 0.26;
      this.swordBadgeText.text = 'NONE';
      this.swordBadgeText.style.fill = 0x64748b;
    }
  }

  private updateMikanBuffBar(remainingSec: number): void {
    if (remainingSec <= 0) {
      this.mikanBuffContainer.visible = false;
      return;
    }

    this.mikanBuffContainer.visible = true;
    this.mikanBuffTimeText.text = `${remainingSec.toFixed(1)}s`;

    const maxDur = Math.max(0.1, GIMMICK_CONFIG.mikan.powerDuration);
    const ratio = Math.max(0, Math.min(1, remainingSec / maxDur));
    const isWarning = remainingSec <= GIMMICK_CONFIG.mikan.warningThreshold;

    this.mikanBuffContainer.alpha =
      isWarning && Math.floor(remainingSec * 10) % 2 === 0 ? 0.58 : 1;

    this.mikanBuffGauge.clear();
    this.mikanBuffGauge
      .roundRect(12, 23, 298, 5, 2.5)
      .fill({ color: 0x1e293b, alpha: 0.9 });
    if (ratio > 0.01) {
      this.mikanBuffGauge
        .roundRect(12, 23, Math.max(6, 298 * ratio), 5, 2.5)
        .fill(isWarning ? 0xfef08a : 0xf97316);
    }
  }

  private rebuildHeartSlots(maxHp: number): void {
    const removed = this.heartContainer.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
    this.heartSlots = [];

    const safeMax = Math.max(1, maxHp);
    const spacing = 34;

    for (let i = 0; i < safeMax; i++) {
      const root = new Container();
      root.position.set(i * spacing, 0);

      const emptyGraphic = new Graphics();
      this.drawHeartShape(emptyGraphic, 0x1e293b, 0x64748b, false);

      const filledGraphic = new Graphics();
      this.drawHeartShape(filledGraphic, 0xf43f5e, 0xfecdd3, true);

      root.addChild(emptyGraphic, filledGraphic);
      this.heartContainer.addChild(root);
      this.heartSlots.push({
        root,
        emptyGraphic,
        filledGraphic,
        popTimer: 0,
      });
    }
  }

  /** ぷっくり丸みのあるハート図形を描画する */
  private drawHeartShape(
    g: Graphics,
    fillColor: number,
    strokeColor: number,
    withHighlight: boolean,
  ): void {
    // 外枠ベース
    g.circle(-5.5, -4, 7.2)
      .fill(strokeColor)
      .circle(5.5, -4, 7.2)
      .fill(strokeColor)
      .poly([-12.2, -1.2, 12.2, -1.2, 0, 12.5])
      .fill(strokeColor);

    // 内側塗り
    g.circle(-5.2, -4, 5.6)
      .fill(fillColor)
      .circle(5.2, -4, 5.6)
      .fill(fillColor)
      .poly([-10.3, -1.5, 10.3, -1.5, 0, 10.2])
      .fill(fillColor);

    if (withHighlight) {
      g.circle(-6.2, -5.8, 2.1).fill({ color: 0xffffff, alpha: 0.8 });
    }
  }

  /** ステージ進行バー（スタート〜チェックポイント目印〜ゴール星＋現在位置ドット）を描画 */
  private renderProgressBar(
    ratio: number,
    checkpoints: readonly { ratio: number; activated: boolean }[],
  ): void {
    const x = GameHud.PROGRESS_BAR_X;
    const y = GameHud.PROGRESS_BAR_Y;
    const w = GameHud.PROGRESS_BAR_W;
    const clamped = Math.max(0, Math.min(1, ratio));

    this.progressBarGraphics.clear();

    // トラック背景
    this.progressBarGraphics
      .roundRect(x, y - 4, w, 8, 4)
      .fill({ color: 0x1e293b, alpha: 0.95 })
      .stroke({ color: 0x475569, width: 1 });

    // 進行塗りバー
    if (clamped > 0.01) {
      this.progressBarGraphics
        .roundRect(x, y - 4, Math.max(8, w * clamped), 8, 4)
        .fill(0xf472b6);
    }

    // チェックポイント目印ピン
    for (const cp of checkpoints) {
      const cpX = x + w * Math.max(0, Math.min(1, cp.ratio));
      this.progressBarGraphics
        .rect(cpX - 1, y - 8, 2, 14)
        .fill(0xffffff)
        .poly([cpX + 1, y - 8, cpX + 8, y - 5, cpX + 1, y - 2])
        .fill(cp.activated ? 0x34d399 : 0x94a3b8);
    }

    // 右端ゴール星マーカー
    this.progressBarGraphics
      .circle(x + w, y, 5.5)
      .fill(0xfacc15)
      .stroke({ color: 0xffffff, width: 1.2 });

    // プレイヤー現在位置ドット
    const dotX = x + w * clamped;
    this.progressBarGraphics
      .circle(dotX, y, 6)
      .fill(0x38bdf8)
      .stroke({ color: 0xffffff, width: 2 });
  }
}
