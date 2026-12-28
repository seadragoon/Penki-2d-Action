import { Container } from 'pixi.js';

/**
 * 各ゲームシーン（タイトル、本編、リザルト等）の基底クラス。
 */
export abstract class Scene {
  /** このシーンのルートコンテナ */
  public readonly root = new Container();

  /** シーン開始時の初期化処理 */
  public abstract onEnter(): void;

  /** 固定タイムステップ（例: 1/60秒）ごとの物理・ロジック更新 */
  public abstract fixedUpdate(dt: number): void;

  /** 描画フレームごとの見た目補正・カメラ反映（任意） */
  public renderUpdate(_alpha: number): void {
    // サブクラスで必要に応じてオーバーライド
  }

  /** シーン終了時のクリーンアップ処理 */
  public onExit(): void {
    // サブクラスで必要に応じてオーバーライド
  }
}
