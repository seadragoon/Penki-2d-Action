import type { Container } from 'pixi.js';

/**
 * 横スクロール・2Dステージ用の追従カメラ。
 * worldContainer の座標を逆方向にオフセットさせることでスクロールを表現する。
 */
export class Camera2D {
  public x = 0;
  public y = 0;

  private viewportWidth: number;
  private viewportHeight: number;
  private worldWidth: number;
  private worldHeight: number;

  /** カメラ中心からターゲットを少し先読み/オフセットする量 */
  public offsetX = 0;
  public offsetY = -40;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
    this.worldWidth = viewportWidth;
    this.worldHeight = viewportHeight;
  }

  /** ステージ全体のサイズを設定（カメラがステージ外を映さないようにクランプ） */
  public setWorldBounds(worldWidth: number, worldHeight: number): void {
    this.worldWidth = Math.max(worldWidth, this.viewportWidth);
    this.worldHeight = Math.max(worldHeight, this.viewportHeight);
    this.clamp();
  }

  /** 指定ワールド座標が画面中心付近に来るよう即座に移動する */
  public snapTo(targetX: number, targetY: number): void {
    this.x = targetX + this.offsetX - this.viewportWidth * 0.5;
    this.y = targetY + this.offsetY - this.viewportHeight * 0.5;
    this.clamp();
  }

  /** 指定ワールド座標へ滑らかに追従する */
  public follow(targetX: number, targetY: number, dt: number, smoothSpeed = 8): void {
    const desiredX = targetX + this.offsetX - this.viewportWidth * 0.5;
    const desiredY = targetY + this.offsetY - this.viewportHeight * 0.5;

    const factor = 1 - Math.exp(-smoothSpeed * dt);
    this.x += (desiredX - this.x) * factor;
    this.y += (desiredY - this.y) * factor;
    this.clamp();
  }

  /** ワールド空間の Container にカメラ座標を反映する */
  public applyTo(worldContainer: Container): void {
    worldContainer.position.set(-this.x, -this.y);
  }

  private clamp(): void {
    const maxX = Math.max(0, this.worldWidth - this.viewportWidth);
    const maxY = Math.max(0, this.worldHeight - this.viewportHeight);

    if (this.x < 0) this.x = 0;
    else if (this.x > maxX) this.x = maxX;

    if (this.y < 0) this.y = 0;
    else if (this.y > maxY) this.y = maxY;
  }
}
