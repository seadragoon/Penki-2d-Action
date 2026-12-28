import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { Scene } from '../Scene';
import { SceneManager } from '../SceneManager';

class DummyScene extends Scene {
  public events: string[] = [];
  public totalDt = 0;
  public lastAlpha = -1;

  public onEnter(): void {
    this.events.push('enter');
  }

  public fixedUpdate(dt: number): void {
    this.totalDt += dt;
  }

  public override renderUpdate(alpha: number): void {
    this.lastAlpha = alpha;
  }

  public override onExit(): void {
    this.events.push('exit');
  }
}

describe('SceneManager', () => {
  it('シーン切り替え時に旧シーンの onExit と破棄を行い、新シーンの onEnter を呼ぶ', () => {
    const stage = new Container();
    const manager = new SceneManager(stage);

    const first = new DummyScene();
    const second = new DummyScene();

    manager.changeScene(first);
    expect(manager.activeScene).toBe(first);
    expect(first.events).toEqual(['enter']);
    expect(stage.children).toContain(first.root);

    manager.fixedUpdate(1 / 60);
    manager.renderUpdate(0.5);
    expect(first.totalDt).toBeCloseTo(1 / 60);
    expect(first.lastAlpha).toBe(0.5);

    manager.changeScene(second);
    expect(first.events).toEqual(['enter', 'exit']);
    expect(first.root.destroyed).toBe(true);
    expect(manager.activeScene).toBe(second);
    expect(second.events).toEqual(['enter']);
    expect(stage.children).toContain(second.root);
  });
});
