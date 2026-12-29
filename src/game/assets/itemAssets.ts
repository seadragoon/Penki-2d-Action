import { Assets, type Texture } from 'pixi.js';

/** ステージアイテム用テクスチャセット */
export interface ItemTextures {
  mikan: Texture;
}

let loadedItemTextures: ItemTextures | null = null;

/**
 * アイテム用透過PNG（みかん等）を PixiJS v8 Assets API でプリロードする。
 */
export async function loadItemTextures(): Promise<ItemTextures> {
  if (loadedItemTextures) {
    return loadedItemTextures;
  }

  const baseUrl = import.meta.env.BASE_URL;
  const mikanUrl = `${baseUrl}assets/items/mikan.png`;
  const mikan = await Assets.load<Texture>(mikanUrl);

  loadedItemTextures = { mikan };
  return loadedItemTextures;
}

/** プリロード済みのアイテムテクスチャを取得する（単体テスト等の未ロード時は null） */
export function getItemTextures(): ItemTextures | null {
  return loadedItemTextures;
}
