import { Assets, type Texture } from 'pixi.js';

/** プレイヤースプライト用テクスチャセット（右向き2枚＋左向き専用2枚＋正面1枚） */
export interface PlayerTextures {
  wingDown: Texture;
  wingUp: Texture;
  leftWingDown?: Texture;
  leftWingUp?: Texture;
  front?: Texture;
}

let loadedPlayerTextures: PlayerTextures | null = null;

/**
 * プレイヤー用の透過PNGスプライト4枚（右向き羽下げ・羽上げ、左向き羽下げ・羽上げ）を
 * PixiJS v8 Assets API でプリロードする。
 */
export async function loadPlayerTextures(): Promise<PlayerTextures> {
  if (loadedPlayerTextures) {
    return loadedPlayerTextures;
  }

  const baseUrl = import.meta.env.BASE_URL;
  const wingDownUrl = `${baseUrl}assets/player/penki_wing_down.png`;
  const wingUpUrl = `${baseUrl}assets/player/penki_wing_up.png`;
  const leftWingDownUrl = `${baseUrl}assets/player/penki_left_wing_down.png`;
  const leftWingUpUrl = `${baseUrl}assets/player/penki_left_wing_up.png`;
  const frontUrl = `${baseUrl}assets/player/penki_front.png`;

  const [wingDown, wingUp, leftWingDown, leftWingUp, front] = await Promise.all([
    Assets.load<Texture>(wingDownUrl),
    Assets.load<Texture>(wingUpUrl),
    Assets.load<Texture>(leftWingDownUrl),
    Assets.load<Texture>(leftWingUpUrl),
    Assets.load<Texture>(frontUrl),
  ]);

  loadedPlayerTextures = { wingDown, wingUp, leftWingDown, leftWingUp, front };
  return loadedPlayerTextures;
}

/** プリロード済みのプレイヤーテクスチャを取得する */
export function getPlayerTextures(): PlayerTextures | null {
  return loadedPlayerTextures;
}
