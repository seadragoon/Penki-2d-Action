import type { Container } from 'pixi.js';

/**
 * 横スクロール・2Dステージ用の追従カメラ。
 * - ターゲットへのスムーズ補間追従（Lerp）とステージ境界クランプ
 * - ヒット・被弾時の減衰カメラシェイク（論理座標 x, y を汚さず描画反映時のみオフセット合成）
 */
export class Camera2D {
  public x = 0;
  public y = 0;

  private viewportWidth: number;
  private viewportHeight: number;
  private worldWidth: number;
  private worldHeight: number;

  /** ボス戦アリーナ等で一時的にカメラ移動範囲を固定する境界 */
  private lockedBounds: {
    minX: number;
    maxX: number;
    minY?: number;
    maxY?: number;
  } | null = null;

  /** カメラ中心からターゲットを少し先読み/オフセットする量 */
  public offsetX = 0;
  public offsetY = -40;

  /** カメラシェイク状態 */
  private shakeIntensity = 0;
  private shakeDuration = 0;
  private shakeElapsed = 0;
  private shakeSeedPhase = 0;
  private currentShakeX = 0;
  private currentShakeY = 0;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
    this.worldWidth = viewportWidth;
    this.worldHeight = viewportHeight;
  }

  /** 現在カメラシェイク演出中か */
  public get isShaking(): boolean {
    return this.shakeDuration > 0 && this.shakeElapsed < this.shakeDuration;
  }

  /** ボス戦アリーナ等でカメラ移動範囲が固定中か */
  public get isLocked(): boolean {
    return this.lockedBounds !== null;
  }

  /**
   * ボス戦アリーナ等の指定ワールド範囲へカメラを固定する。
   * 指定幅がビューポート幅以下の場合は範囲中央へ固定され、follow() で滑らかにパン移動する。
   */
  public lockBounds(
    minX: number,
    maxX: number,
    minY?: number,
    maxY?: number,
  ): void {
    this.lockedBounds = {
      minX: Math.min(minX, maxX),
      maxX: Math.max(minX, maxX),
      minY,
      maxY,
    };
  }

  /** カメラの範囲固定を解除し、ステージ全体の通常追従へ戻す */
  public unlockBounds(): void {
    this.lockedBounds = null;
    this.clamp();
  }

  /** 現在のシェイクXオフセット (px) */
  public get shakeOffsetX(): number {
    return this.currentShakeX;
  }

  /** 現在のシェイクYオフセット (px) */
  public get shakeOffsetY(): number {
    return this.currentShakeY;
  }

  /** ステージ全体のサイズを設定（カメラがステージ外を映さないようにクランプ） */
  public setWorldBounds(worldWidth: number, worldHeight: number): void {
    this.worldWidth = Math.max(worldWidth, this.viewportWidth);
    this.worldHeight = Math.max(worldHeight, this.viewportHeight);
    this.clamp();
  }

  /** 指定ワールド座標が画面中心付近に来るよう即座に移動し、シェイクもリセットする */
  public snapTo(targetX: number, targetY: number): void {
    this.x = targetX + this.offsetX - this.viewportWidth * 0.5;
    this.y = targetY + this.offsetY - this.viewportHeight * 0.5;
    this.clearShake();
    this.clamp();
  }

  /**
   * カメラシェイクを発動する。
   * 既にそれより強いシェイクが再生中の場合は強い方を優先して維持する。
   */
  public shake(intensity: number, durationSec: number): void {
    if (intensity <= 0 || durationSec <= 0) return;

    const currentRemainingStrength = this.isShaking
      ? this.shakeIntensity * (1 - this.shakeElapsed / this.shakeDuration)
      : 0;

    if (intensity >= currentRemainingStrength) {
      this.shakeIntensity = intensity;
      this.shakeDuration = durationSec;
      this.shakeElapsed = 0;
      this.shakeSeedPhase += 1.7;
    }
  }

  /** カメラシェイクを即座に停止する */
  public clearShake(): void {
    this.shakeIntensity = 0;
    this.shakeDuration = 0;
    this.shakeElapsed = 0;
    this.currentShakeX = 0;
    this.currentShakeY = 0;
  }

  /** ヒットストップ中など追従を止めたままシェイク減衰だけを進める */
  public updateShake(dt: number): void {
    if (!this.isShaking) {
      this.currentShakeX = 0;
      this.currentShakeY = 0;
      return;
    }

    this.shakeElapsed += dt;
    if (this.shakeElapsed >= this.shakeDuration) {
      this.clearShake();
      return;
    }

    const progress = this.shakeElapsed / this.shakeDuration;
    const decay = (1 - progress) * (1 - progress);
    const amp = this.shakeIntensity * decay;
    const t = this.shakeElapsed * 58 + this.shakeSeedPhase;

    this.currentShakeX = Math.sin(t * 1.13) * amp;
    this.currentShakeY = Math.cos(t * 1.47) * amp * 0.85;
  }

  /** 指定ワールド座標へ滑らかに追従し、シェイクも更新する */
  public follow(targetX: number, targetY: number, dt: number, smoothSpeed = 8): void {
    let desiredX = targetX + this.offsetX - this.viewportWidth * 0.5;
    let desiredY = targetY + this.offsetY - this.viewportHeight * 0.5;

    if (this.lockedBounds) {
      const { camMinX, camMaxX, camMinY, camMaxY } = this.computeLockedCameraRange();
      desiredX = Math.max(camMinX, Math.min(camMaxX, desiredX));
      if (camMinY !== undefined && camMaxY !== undefined) {
        desiredY = Math.max(camMinY, Math.min(camMaxY, desiredY));
      }
    }

    const factor = 1 - Math.exp(-smoothSpeed * dt);
    this.x += (desiredX - this.x) * factor;
    this.y += (desiredY - this.y) * factor;
    this.clampWorldOnly();
    this.updateShake(dt);
  }

  /** ワールド空間の Container にカメラ座標＋シェイクオフセットを反映する */
  public applyTo(worldContainer: Container): void {
    worldContainer.position.set(
      -this.x + this.currentShakeX,
      -this.y + this.currentShakeY,
    );
  }

  private computeLockedCameraRange(): {
    camMinX: number;
    camMaxX: number;
    camMinY?: number;
    camMaxY?: number;
  } {
    const lb = this.lockedBounds!;
    const worldMaxX = Math.max(0, this.worldWidth - this.viewportWidth);
    const spanX = lb.maxX - lb.minX;
    let camMinX: number;
    let camMaxX: number;

    if (spanX <= this.viewportWidth) {
      const centered = lb.minX + (spanX - this.viewportWidth) * 0.5;
      const clamped = Math.max(0, Math.min(worldMaxX, centered));
      camMinX = clamped;
      camMaxX = clamped;
    } else {
      camMinX = Math.max(0, Math.min(worldMaxX, lb.minX));
      camMaxX = Math.max(camMinX, Math.min(worldMaxX, lb.maxX - this.viewportWidth));
    }

    let camMinY: number | undefined;
    let camMaxY: number | undefined;
    if (lb.minY !== undefined) {
      const worldMaxY = Math.max(0, this.worldHeight - this.viewportHeight);
      const maxYVal = lb.maxY ?? lb.minY;
      const spanY = Math.max(0, maxYVal - lb.minY);
      if (spanY <= this.viewportHeight) {
        const centeredY = lb.minY + (spanY - this.viewportHeight) * 0.5;
        const clampedY = Math.max(0, Math.min(worldMaxY, centeredY));
        camMinY = clampedY;
        camMaxY = clampedY;
      } else {
        camMinY = Math.max(0, Math.min(worldMaxY, lb.minY));
        camMaxY = Math.max(camMinY, Math.min(worldMaxY, maxYVal - this.viewportHeight));
      }
    }

    return { camMinX, camMaxX, camMinY, camMaxY };
  }

  private clampWorldOnly(): void {
    const maxX = Math.max(0, this.worldWidth - this.viewportWidth);
    const maxY = Math.max(0, this.worldHeight - this.viewportHeight);

    if (this.x < 0) this.x = 0;
    else if (this.x > maxX) this.x = maxX;

    if (this.y < 0) this.y = 0;
    else if (this.y > maxY) this.y = maxY;
  }

  private clamp(): void {
    if (this.lockedBounds) {
      const { camMinX, camMaxX, camMinY, camMaxY } = this.computeLockedCameraRange();
      if (this.x < camMinX) this.x = camMinX;
      else if (this.x > camMaxX) this.x = camMaxX;
      if (camMinY !== undefined && camMaxY !== undefined) {
        if (this.y < camMinY) this.y = camMinY;
        else if (this.y > camMaxY) this.y = camMaxY;
      }
    }
    this.clampWorldOnly();
  }
}
