import { Game } from './engine/core/Game';
import { loadItemTextures } from './game/assets/itemAssets';
import { loadPlayerTextures } from './game/assets/playerAssets';
import { registerDefaultGameSounds } from './game/audio/gameSounds';
import {
  DEFAULT_KEY_BINDINGS,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
} from './game/config/constants';
import { TitleScene } from './game/scenes/TitleScene';

async function bootstrap(): Promise<void> {
  const mountElement = document.getElementById('app');
  if (!mountElement) {
    throw new Error('#app mount element was not found.');
  }

  const game = new Game({
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    backgroundColor: 0x7dd3fc,
    mountElement,
    bindings: DEFAULT_KEY_BINDINGS,
  });

  // PixiJS v8 レンダラー初期化後にサウンドとキャラクタースプライトを準備してタイトルシーン開始
  await game.init();
  registerDefaultGameSounds(game.sound);
  await Promise.all([loadPlayerTextures(), loadItemTextures()]);
  game.scenes.changeScene(new TitleScene(game));
}

bootstrap().catch((err: unknown) => {
  console.error('Failed to start game:', err);
});
