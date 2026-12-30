import { Container, Graphics, Text, TextStyle } from 'pixi.js';

export interface DebugAbilityState {
  hasSword: boolean;
  fireUnlocked: boolean;
  iceUnlocked: boolean;
  thunderUnlocked: boolean;
}

export interface DebugAbilityPanelCallbacks {
  onToggleSword: () => void;
  onToggleFire: () => void;
  onToggleIce: () => void;
  onToggleThunder: () => void;
  onUnlockAllAndRefill: () => void;
}

interface ToggleRow {
  readonly root: Container;
  readonly bg: Graphics;
  readonly label: Text;
  readonly badge: Text;
}

/**
 * 開発ビルド（BUILD_CONFIG.enableDebugTools = true）限定の画面左上デバッグ能力切替パネル。
 * - 左上 HUD の直下にコンパクトな「🛠 DEBUG」トグルボタンを表示
 * - 展開すると「剣 / 炎 / 氷 / 雷」の解放 ON/OFF および「全解放＆MP満タン」をワンタップで操作可能
 */
export class DebugAbilityPanel {
  public readonly view = new Container();

  private readonly toggleBtn = new Container();
  private readonly toggleBtnBg = new Graphics();
  private readonly toggleBtnText: Text;

  private readonly drawer = new Container();
  private readonly rows: {
    sword: ToggleRow;
    fire: ToggleRow;
    ice: ToggleRow;
    thunder: ToggleRow;
  };
  private readonly unlockAllBtn = new Container();

  private expanded = false;
  private lastState: DebugAbilityState = {
    hasSword: false,
    fireUnlocked: false,
    iceUnlocked: false,
    thunderUnlocked: false,
  };

  constructor(callbacks: DebugAbilityPanelCallbacks) {
    // 左上 HUD（および MP ゲージ）直下に配置
    this.view.position.set(16, 138);

    // 1. トグルボタン（「🛠 DEBUG」）
    this.toggleBtn.eventMode = 'static';
    this.toggleBtn.cursor = 'pointer';
    this.toggleBtnText = new Text({
      text: '🛠 DEBUG ▾',
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: 13,
        fontWeight: '800',
        fill: 0xfef08a,
      }),
    });
    this.toggleBtnText.position.set(10, 6);
    this.toggleBtn.addChild(this.toggleBtnBg, this.toggleBtnText);
    this.toggleBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      this.setExpanded(!this.expanded);
    });
    this.redrawToggleButton();

    // 2. 展開パネル本体
    this.drawer.position.set(0, 34);
    this.drawer.visible = false;

    const panelBg = new Graphics();
    panelBg
      .roundRect(0, 0, 198, 184, 12)
      .fill({ color: 0x0f172a, alpha: 0.9 })
      .stroke({ color: 0xfacc15, width: 1.8, alpha: 0.72 });
    this.drawer.addChild(panelBg);

    this.rows = {
      sword: this.createToggleRow('⚔ 剣（3連撃）', 10, callbacks.onToggleSword),
      fire: this.createToggleRow('🔥 炎（火炎放射）', 42, callbacks.onToggleFire),
      ice: this.createToggleRow('❄ 氷（凍結槍）', 74, callbacks.onToggleIce),
      thunder: this.createToggleRow('⚡ 雷（連鎖落雷）', 106, callbacks.onToggleThunder),
    };
    this.drawer.addChild(
      this.rows.sword.root,
      this.rows.fire.root,
      this.rows.ice.root,
      this.rows.thunder.root,
    );

    // 3. 「全解放 & MP満タン」ワンクリックボタン
    this.unlockAllBtn.position.set(10, 144);
    this.unlockAllBtn.eventMode = 'static';
    this.unlockAllBtn.cursor = 'pointer';
    const allBg = new Graphics();
    allBg
      .roundRect(0, 0, 178, 30, 8)
      .fill({ color: 0x0284c7, alpha: 0.92 })
      .stroke({ color: 0x7dd3fc, width: 1.5 });
    const allText = new Text({
      text: '✨ 全解放 & MP満タン',
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: 12.5,
        fontWeight: '800',
        fill: 0xffffff,
      }),
    });
    allText.anchor.set(0.5, 0.5);
    allText.position.set(89, 15);
    this.unlockAllBtn.addChild(allBg, allText);
    this.unlockAllBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      callbacks.onUnlockAllAndRefill();
    });
    this.drawer.addChild(this.unlockAllBtn);

    this.view.addChild(this.toggleBtn, this.drawer);
    this.syncState(this.lastState);
  }

  public get isExpanded(): boolean {
    return this.expanded;
  }

  public setExpanded(next: boolean): void {
    this.expanded = next;
    this.drawer.visible = next;
    this.redrawToggleButton();
  }

  public syncState(state: DebugAbilityState): void {
    this.lastState = { ...state };
    this.updateRowVisual(this.rows.sword, state.hasSword, 0x38bdf8);
    this.updateRowVisual(this.rows.fire, state.fireUnlocked, 0xf97316);
    this.updateRowVisual(this.rows.ice, state.iceUnlocked, 0x0ea5e9);
    this.updateRowVisual(this.rows.thunder, state.thunderUnlocked, 0xa855f7);
  }

  private redrawToggleButton(): void {
    this.toggleBtnBg.clear();
    this.toggleBtnBg
      .roundRect(0, 0, 108, 28, 10)
      .fill({ color: this.expanded ? 0x1e293b : 0x0f172a, alpha: 0.86 })
      .stroke({ color: 0xfacc15, width: 1.6, alpha: this.expanded ? 0.95 : 0.7 });
    this.toggleBtnText.text = this.expanded ? '🛠 DEBUG ▴' : '🛠 DEBUG ▾';
  }

  private createToggleRow(
    title: string,
    y: number,
    onClick: () => void,
  ): ToggleRow {
    const root = new Container();
    root.position.set(10, y);
    root.eventMode = 'static';
    root.cursor = 'pointer';

    const bg = new Graphics();
    const label = new Text({
      text: title,
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: 12,
        fontWeight: '700',
        fill: 0xf8fafc,
      }),
    });
    label.position.set(8, 6);

    const badge = new Text({
      text: 'OFF',
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: 11,
        fontWeight: '800',
        fill: 0x94a3b8,
      }),
    });
    badge.anchor.set(1, 0.5);
    badge.position.set(170, 14);

    root.addChild(bg, label, badge);
    root.on('pointerdown', (e) => {
      e.stopPropagation();
      onClick();
    });

    return { root, bg, label, badge };
  }

  private updateRowVisual(row: ToggleRow, enabled: boolean, activeColor: number): void {
    row.bg.clear();
    row.bg
      .roundRect(0, 0, 178, 27, 7)
      .fill({ color: enabled ? activeColor : 0x1e293b, alpha: enabled ? 0.32 : 0.82 })
      .stroke({
        color: enabled ? activeColor : 0x475569,
        width: 1.4,
        alpha: enabled ? 0.92 : 0.65,
      });
    row.badge.text = enabled ? 'ON' : 'OFF';
    row.badge.style.fill = enabled ? 0xfef08a : 0x94a3b8;
  }
}
