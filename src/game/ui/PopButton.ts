import { Container, Graphics, Text, TextStyle } from 'pixi.js';

export type PopButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface PopButtonOptions {
  label: string;
  width?: number;
  height?: number;
  fontSize?: number;
  variant?: PopButtonVariant;
  onClick: () => void;
}

interface VariantColors {
  fill: number;
  fillHover: number;
  shadow: number;
  border: number;
  text: number;
}

const VARIANT_STYLES: Record<PopButtonVariant, VariantColors> = {
  primary: {
    fill: 0xf472b6,
    fillHover: 0xfb7185,
    shadow: 0xbe185d,
    border: 0xfce7f3,
    text: 0xffffff,
  },
  secondary: {
    fill: 0x38bdf8,
    fillHover: 0x7dd3fc,
    shadow: 0x0284c7,
    border: 0xe0f2fe,
    text: 0x0f172a,
  },
  ghost: {
    fill: 0x1e293b,
    fillHover: 0x334155,
    shadow: 0x0f172a,
    border: 0x94a3b8,
    text: 0xf8fafc,
  },
};

/**
 * マウスクリックとスマホタップの両方に対応したポップ＆ファンタジー調の丸角ボタン。
 * 原点 (0, 0) はボタン中心に設定されるため、スケール演出時も位置がズレない。
 */
export class PopButton {
  public readonly view = new Container();

  private readonly bg = new Graphics();
  private readonly labelText: Text;
  private readonly btnWidth: number;
  private readonly btnHeight: number;
  private readonly colors: VariantColors;

  private hovered = false;
  private selected = false;

  constructor(options: PopButtonOptions) {
    this.btnWidth = options.width ?? 240;
    this.btnHeight = options.height ?? 54;
    this.colors = VARIANT_STYLES[options.variant ?? 'primary'];

    this.labelText = new Text({
      text: options.label,
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: options.fontSize ?? 20,
        fontWeight: 'bold',
        fill: this.colors.text,
      }),
    });
    this.labelText.anchor.set(0.5);

    this.view.addChild(this.bg, this.labelText);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';

    this.redraw();

    this.view.on('pointerover', () => {
      this.hovered = true;
      this.view.scale.set(1.04);
      this.redraw();
    });

    this.view.on('pointerout', () => {
      this.hovered = false;
      this.view.scale.set(this.selected ? 1.03 : 1);
      this.redraw();
    });

    this.view.on('pointerdown', () => {
      this.view.scale.set(0.95);
    });

    this.view.on('pointerup', () => {
      this.view.scale.set(this.hovered ? 1.04 : 1);
    });

    this.view.on('pointertap', () => {
      options.onClick();
    });
  }

  /** ボタンラベルを動的に変更する */
  public setLabel(nextLabel: string): void {
    this.labelText.text = nextLabel;
  }

  /** キーボード選択中のフォーカス強調を切り替える */
  public setSelected(isSelected: boolean): void {
    if (this.selected === isSelected) return;
    this.selected = isSelected;
    if (!this.hovered) {
      this.view.scale.set(isSelected ? 1.03 : 1);
    }
    this.redraw();
  }

  private redraw(): void {
    const w = this.btnWidth;
    const h = this.btnHeight;
    const halfW = w * 0.5;
    const halfH = h * 0.5;
    const radius = Math.min(24, halfH);

    this.bg.clear();

    // 下部の立体ドロップシャドウ
    this.bg.roundRect(-halfW, -halfH + 4, w, h, radius).fill(this.colors.shadow);

    // 本体
    const fill = this.hovered || this.selected ? this.colors.fillHover : this.colors.fill;
    const borderColor = this.selected ? 0xfef08a : this.colors.border;
    const borderWidth = this.selected ? 3.5 : 2.5;

    this.bg
      .roundRect(-halfW, -halfH, w, h, radius)
      .fill(fill)
      .stroke({ color: borderColor, width: borderWidth });

    // 上部のツヤハイライト
    this.bg
      .roundRect(-halfW + 10, -halfH + 5, Math.max(0, w - 20), 6, 3)
      .fill({ color: 0xffffff, alpha: 0.32 });
  }
}
