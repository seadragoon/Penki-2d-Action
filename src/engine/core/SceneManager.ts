import type { Container } from 'pixi.js';
import type { Scene } from './Scene';

/**
 * アクティブなシーンの切り替えと更新を管理するクラス。
 */
export class SceneManager {
  private readonly stage: Container;
  private currentScene: Scene | null = null;

  constructor(stage: Container) {
    this.stage = stage;
  }

  public changeScene(nextScene: Scene): void {
    if (this.currentScene) {
      this.currentScene.onExit();
      this.stage.removeChild(this.currentScene.root);
      this.currentScene.root.destroy({ children: true });
    }

    this.currentScene = nextScene;
    this.stage.addChild(this.currentScene.root);
    this.currentScene.onEnter();
  }

  public fixedUpdate(dt: number): void {
    this.currentScene?.fixedUpdate(dt);
  }

  public renderUpdate(alpha: number): void {
    this.currentScene?.renderUpdate(alpha);
  }
}
