import { Game } from './engine/core/Game';
import { loadPlayerTextures } from './game/assets/playerAssets';
import {
  DEFAULT_KEY_BINDINGS,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
} from './game/config/constants';
import { GameScene } from './game/scenes/GameScene';

async function bootstrap(): Promise<void> {
  const mountElement = document.getElementById('app');
  if (!mountElement) {
    throw new Error('#app mount element was not found.');
  }

  const game = new Game({
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    backgroundColor: 0x0f172a,
    mountElement,
    bindings: DEFAULT_KEY_BINDINGS,
  });

  // PixiJS v8 レンダラー初期化後にキャラクタースプライトをプリロードしてシーン開始
  await game.init();
  await loadPlayerTextures();
  game.scenes.changeScene(new GameScene(game));
}

bootstrap().catch((err: unknown) => {
  console.error('Failed to start game:', err);
});
