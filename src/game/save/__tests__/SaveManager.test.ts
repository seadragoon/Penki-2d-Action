import { describe, expect, it } from 'vitest';
import {
  createInitialSaveData,
  sanitizeSaveData,
  SAVE_DATA_VERSION,
} from '../SaveData';
import { SaveManager, type StorageLike } from '../SaveManager';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('SaveManager / SaveData', () => {
  it('未保存時は hasSaveData が false、load が null を返す', () => {
    const manager = new SaveManager({ storage: createMemoryStorage() });
    expect(manager.hasSaveData()).toBe(false);
    expect(manager.load()).toBeNull();
  });

  it('残機・HP・MP・能力解放状況・進行度を軽量JSONとして保存・復元できる', () => {
    const storage = createMemoryStorage();
    const manager = new SaveManager({ storage });

    const data = createInitialSaveData(1000);
    data.lives = 5;
    data.hp = 2;
    data.mp = 7;
    data.unlockedSpecialSlots = ['special1'];
    data.swordEquipped = true;
    data.score = 12300;
    data.clearedStageIds = ['1-1', '1-2'];
    data.currentStageNodeId = '1-3';

    expect(manager.save(data)).toBe(true);
    expect(manager.hasSaveData()).toBe(true);

    const loaded = manager.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.version).toBe(SAVE_DATA_VERSION);
    expect(loaded?.lives).toBe(5);
    expect(loaded?.hp).toBe(2);
    expect(loaded?.mp).toBe(7);
    expect(loaded?.unlockedSpecialSlots).toEqual(['special1']);
    expect(loaded?.swordEquipped).toBe(true);
    expect(loaded?.score).toBe(12300);
    expect(loaded?.clearedStageIds).toEqual(['1-1', '1-2']);
    expect(loaded?.currentWorldId).toBe('world-1');
    expect(loaded?.currentStageNodeId).toBe('1-3');

    manager.clear();
    expect(manager.hasSaveData()).toBe(false);
    expect(manager.load()).toBeNull();
  });

  it('破損した JSON や不正な値を安全にフォールバック・クランプする', () => {
    const storage = createMemoryStorage();
    storage.setItem('test-key', '{broken-json');
    const manager = new SaveManager({ storageKey: 'test-key', storage });
    expect(manager.load()).toBeNull();

    // 範囲外の数値・重複スロット・不正なワールドIDを正規化
    const sanitized = sanitizeSaveData({
      version: 1,
      lives: -5,
      hp: 999,
      maxHp: 3,
      mp: 999,
      maxMp: 10,
      unlockedSpecialSlots: ['special1', 'invalid', 'special1'],
      swordEquipped: 1,
      clearedStageIds: ['1-1', '', '1-1'],
      unlockedWorldIds: [],
      currentWorldId: 'unknown-world',
      currentStageNodeId: '1-2',
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized?.lives).toBe(1);
    expect(sanitized?.hp).toBe(3);
    expect(sanitized?.mp).toBe(10);
    expect(sanitized?.unlockedSpecialSlots).toEqual(['special1']);
    expect(sanitized?.swordEquipped).toBe(true);
    expect(sanitized?.clearedStageIds).toEqual(['1-1']);
    expect(sanitized?.unlockedWorldIds).toEqual(['world-1']);
    expect(sanitized?.currentWorldId).toBe('world-1');
  });
});
