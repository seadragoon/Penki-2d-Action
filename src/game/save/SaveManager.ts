import {
  cloneSaveData,
  sanitizeSaveData,
  SAVE_DATA_VERSION,
  SAVE_STORAGE_KEY,
  type SaveData,
} from './SaveData';

/** localStorage 互換の最小ストレージインターフェース（テスト差し替え用） */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // プライベートブラウジングや権限制限でアクセス不可の場合は null
  }
  return null;
}

/**
 * ブラウザ保存領域（localStorage）への軽量セーブ／ロードを管理するクラス。
 */
export class SaveManager {
  private readonly storageKey: string;
  private readonly customStorage: StorageLike | null;

  constructor(options?: { storageKey?: string; storage?: StorageLike | null }) {
    this.storageKey = options?.storageKey ?? SAVE_STORAGE_KEY;
    this.customStorage = options?.storage ?? null;
  }

  private getStorage(): StorageLike | null {
    return this.customStorage ?? resolveDefaultStorage();
  }

  /** 有効なセーブデータが存在するかを返す */
  public hasSaveData(): boolean {
    return this.load() !== null;
  }

  /** 保存済みのセーブデータを読み込む（未保存または破損時は null） */
  public load(): SaveData | null {
    const storage = this.getStorage();
    if (!storage) return null;

    try {
      const raw = storage.getItem(this.storageKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return sanitizeSaveData(parsed);
    } catch {
      return null;
    }
  }

  /** セーブデータを JSON 形式で保存する */
  public save(data: SaveData): boolean {
    const storage = this.getStorage();
    if (!storage) return false;

    const normalized = sanitizeSaveData({
      ...cloneSaveData(data),
      version: SAVE_DATA_VERSION,
      updatedAt: Date.now(),
    });
    if (!normalized) return false;

    try {
      storage.setItem(this.storageKey, JSON.stringify(normalized));
      return true;
    } catch {
      return false;
    }
  }

  /** セーブデータを削除する */
  public clear(): void {
    const storage = this.getStorage();
    if (!storage) return;
    try {
      storage.removeItem(this.storageKey);
    } catch {
      // noop
    }
  }
}

/** ゲーム全体で共有するデフォルトのセーブマネージャー */
export const saveManager = new SaveManager();
