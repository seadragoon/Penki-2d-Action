import { Assets, type Texture } from 'pixi.js';

/** プレイヤースプライト用テクスチャセット */
export interface PlayerTextures {
  wingDown: Texture;
  wingUp: Texture;
}

let loadedPlayerTextures: PlayerTextures | null = null;

/**
 * プレイヤー用の透過PNGスプライト2枚を PixiJS v8 Assets API でプリロードする。
 */
export async function loadPlayerTextures(): Promise<PlayerTextures> {
  if (loadedPlayerTextures) {
    return loadedPlayerTextures;
  }

  const baseUrl = import.meta.env.BASE_URL;
  const wingDownUrl = `${baseUrl}assets/player/penki_wing_down.png`;
  const wingUpUrl = `${baseUrl}assets/player/penki_wing_up.png`;

  const [wingDown, wingUp] = await Promise.all([
    Assets.load<Texture>(wingDownUrl),
    Assets.load<Texture>(wingUpUrl),
  ]);

  loadedPlayerTextures = { wingDown, wingUp };
  return loadedPlayerTextures;
}

/** プリロード済みのプレイヤーテクスチャを取得する */
export function getPlayerTextures(): PlayerTextures | null {
  return loadedPlayerTextures;
}
