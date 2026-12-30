import { PLAYER_CONFIG } from '../config/constants';

/** セーブデータのスキーマバージョン */
export const SAVE_DATA_VERSION = 1;

/** ブラウザ localStorage に保存する際のキー */
export const SAVE_STORAGE_KEY = 'penki-2d-action:save-v1';

/** 保存対象となる特殊攻撃スロットID（special1: 炎, special2: 氷, special3: 雷） */
export type SavedSpecialSlotId = 'special1' | 'special2' | 'special3';

/**
 * ブラウザの保存領域（localStorage）に軽量保存するゲーム進行データ。
 * 残機・体力・MP・能力解放状況・ゲーム進行度（クリア済みステージ＆解放済みワールド）を保持する。
 */
export interface SaveData {
  version: number;
  /** 残機数 */
  lives: number;
  /** 現在HP */
  hp: number;
  /** 最大HP */
  maxHp: number;
  /** 現在MP */
  mp: number;
  /** 最大MP */
  maxMp: number;
  /** 習得済みの特殊攻撃スロット一覧 */
  unlockedSpecialSlots: SavedSpecialSlotId[];
  /** 剣を装備中か */
  swordEquipped: boolean;
  /** 累計スコア */
  score: number;
  /** クリア済みステージノードID一覧（例: ['1-1', '1-2']） */
  clearedStageIds: string[];
  /** 解放済みワールドID一覧（例: ['world-1']） */
  unlockedWorldIds: string[];
  /** マップ上で現在選択しているワールドID */
  currentWorldId: string;
  /** マップ上で現在位置しているステージノードID */
  currentStageNodeId: string;
  /** 視聴済みのストーリーID一覧（例: ['world1-clear']） */
  viewedStoryIds: string[];
  /** 最終保存タイムスタンプ (epoch ms) */
  updatedAt: number;
}

/** 初期ワールド・初期ノード定数 */
export const INITIAL_WORLD_ID = 'world-1';
export const INITIAL_STAGE_NODE_ID = '1-1';

/** 新規プレイ（「はじめから」）用の初期セーブデータを生成する */
export function createInitialSaveData(now = Date.now()): SaveData {
  return {
    version: SAVE_DATA_VERSION,
    lives: PLAYER_CONFIG.initialLives,
    hp: PLAYER_CONFIG.maxHp,
    maxHp: PLAYER_CONFIG.maxHp,
    mp: 0,
    maxMp: PLAYER_CONFIG.maxMp,
    unlockedSpecialSlots: [],
    swordEquipped: false,
    score: 0,
    clearedStageIds: [],
    unlockedWorldIds: [INITIAL_WORLD_ID],
    currentWorldId: INITIAL_WORLD_ID,
    currentStageNodeId: INITIAL_STAGE_NODE_ID,
    viewedStoryIds: [],
    updatedAt: now,
  };
}

/** セーブデータのディープコピーを返す */
export function cloneSaveData(data: SaveData): SaveData {
  return {
    ...data,
    unlockedSpecialSlots: [...data.unlockedSpecialSlots],
    clearedStageIds: [...data.clearedStageIds],
    unlockedWorldIds: [...data.unlockedWorldIds],
    viewedStoryIds: [...data.viewedStoryIds],
  };
}

function isValidSpecialSlot(value: unknown): value is SavedSpecialSlotId {
  return value === 'special1' || value === 'special2' || value === 'special3';
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string' && item.trim().length > 0) {
      unique.add(item);
    }
  }
  return Array.from(unique);
}

/**
 * 読み込んだ JSON オブジェクトを検証・正規化して安全な SaveData へ復元する。
 * 破損データや必須構造が欠落している場合は null を返す。
 */
export function sanitizeSaveData(raw: unknown): SaveData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  if (typeof obj.version !== 'number' || !Number.isFinite(obj.version)) {
    return null;
  }

  const maxHp = clampInt(obj.maxHp, 1, 99, PLAYER_CONFIG.maxHp);
  const hp = clampInt(obj.hp, 1, maxHp, maxHp);
  const maxMp = clampInt(obj.maxMp, 1, 999, PLAYER_CONFIG.maxMp);
  const mp = clampInt(obj.mp, 0, maxMp, 0);
  const lives = clampInt(obj.lives, 1, 99, PLAYER_CONFIG.initialLives);
  const score = clampInt(obj.score, 0, 99_999_999, 0);

  const unlockedSpecialSlots: SavedSpecialSlotId[] = [];
  if (Array.isArray(obj.unlockedSpecialSlots)) {
    const slotSet = new Set<SavedSpecialSlotId>();
    for (const slot of obj.unlockedSpecialSlots) {
      if (isValidSpecialSlot(slot)) {
        slotSet.add(slot);
      }
    }
    unlockedSpecialSlots.push(...slotSet);
  }

  const clearedStageIds = sanitizeStringList(obj.clearedStageIds);
  const unlockedWorldIds = sanitizeStringList(obj.unlockedWorldIds);
  const viewedStoryIds = sanitizeStringList(obj.viewedStoryIds);
  if (!unlockedWorldIds.includes(INITIAL_WORLD_ID)) {
    unlockedWorldIds.unshift(INITIAL_WORLD_ID);
  }

  const currentWorldId =
    typeof obj.currentWorldId === 'string' && unlockedWorldIds.includes(obj.currentWorldId)
      ? obj.currentWorldId
      : INITIAL_WORLD_ID;

  const currentStageNodeId =
    typeof obj.currentStageNodeId === 'string' && obj.currentStageNodeId.trim().length > 0
      ? obj.currentStageNodeId
      : INITIAL_STAGE_NODE_ID;

  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt >= 0
      ? obj.updatedAt
      : Date.now();

  return {
    version: SAVE_DATA_VERSION,
    lives,
    hp,
    maxHp,
    mp,
    maxMp,
    unlockedSpecialSlots,
    swordEquipped: Boolean(obj.swordEquipped),
    score,
    clearedStageIds,
    unlockedWorldIds,
    currentWorldId,
    currentStageNodeId,
    viewedStoryIds,
    updatedAt,
  };
}
