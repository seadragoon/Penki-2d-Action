import { BUILD_CONFIG } from '../config/buildConfig';
import { cloneSaveData, INITIAL_WORLD_ID, type SaveData } from '../save/SaveData';
import type { WorldMapData, WorldStageNode } from './WorldMapTypes';

/** 開発ビルド限定デバッグワールドのID */
export const DEBUG_WORLD_ID = 'world-debug';

/**
 * 開発ビルド限定のデバッグワールド（WORLD 0: デバッグランド）。
 * 退避した既存検証ステージ（debug-stage1 / debug-stage2）をいつでもテストできる。
 * セーブデータには保存せず、全ステージが最初から解放されている。
 */
export const DEBUG_WORLD: WorldMapData = {
  id: DEBUG_WORLD_ID,
  worldNumber: 0,
  name: 'デバッグランド',
  subtitle: '開発ビルド限定：退避済み検証ステージでアクション・ギミック確認',
  theme: 'debug-grid',
  isDebugWorld: true,
  nodes: [
    {
      id: 'D-1',
      label: 'D-1',
      name: 'デバッグステージ1（パステル草原・全要素）',
      x: 430,
      y: 420,
      stageIndex: 0,
      pathControlPoint: { x: 615, y: 360 },
    },
    {
      id: 'D-2',
      label: 'D-2',
      name: 'デバッグステージ2（ゆめいろトワイライト・全要素）',
      x: 640,
      y: 355,
      stageIndex: 1,
      pathControlPoint: { x: 745, y: 310 },
    },
    {
      id: 'D-3',
      label: 'D-3',
      name: 'ボス戦アリーナ検証（中ボス＆大ボス）',
      x: 830,
      y: 255,
      stageIndex: 2,
      isFinalStage: true,
    },
  ],
};

/**
 * 全ワールドマップ定義。
 * 1マップにつき5ステージ（X-1 〜 X-5）をすごろくルートで配置し、X-5クリアで次のマップが解放される。
 * ※ ステージ本編は未作成のため、仮で既存ステージ（0 / 1）を割り当てている。
 */
export const WORLDS: readonly WorldMapData[] = [
  {
    id: 'world-1',
    worldNumber: 1,
    name: 'ふわふわランド',
    subtitle: '青空に浮かぶ雲の島々をめぐる最初のぼうけん',
    theme: 'fluffy-sky',
    nextWorldId: 'world-2',
    nodes: [
      {
        id: '1-1',
        label: '1-1',
        name: 'くもくも草原',
        x: 335,
        y: 462,
        stageIndex: 0,
        pathControlPoint: { x: 470, y: 496 },
      },
      {
        id: '1-2',
        label: '1-2',
        name: 'そよかぜ綿雲',
        x: 605,
        y: 472,
        stageIndex: 1,
        pathControlPoint: { x: 770, y: 465 },
      },
      {
        id: '1-3',
        label: '1-3',
        name: 'にじいろジャンプ台',
        x: 845,
        y: 405,
        stageIndex: 2,
        pathControlPoint: { x: 735, y: 360 },
      },
      {
        id: '1-4',
        label: '1-4',
        name: 'ふわふわ雲海ロード',
        x: 585,
        y: 328,
        stageIndex: 3,
        pathControlPoint: { x: 640, y: 242 },
        pathStyle: 'stairs',
      },
      {
        id: '1-5',
        label: '1-5',
        name: 'おおぞら雲のお城',
        x: 795,
        y: 196,
        stageIndex: 4,
        isFinalStage: true,
      },
    ],
  },
  {
    id: 'world-2',
    worldNumber: 2,
    name: 'もりもりフォレスト',
    subtitle: '木漏れ日と巨木の森を剣で切りひらく冒険',
    theme: 'morimori-forest',
    nextWorldId: 'world-3',
    nodes: [
      {
        id: '2-1',
        label: '2-1',
        name: 'そよかぜ木漏れ日ロード',
        x: 235,
        y: 295,
        stageIndex: 5,
        pathControlPoint: { x: 245, y: 430 },
      },
      {
        id: '2-2',
        label: '2-2',
        name: 'ちくちくイバラの小道',
        x: 385,
        y: 495,
        stageIndex: 6,
        pathControlPoint: { x: 525, y: 530 },
      },
      {
        id: '2-3',
        label: '2-3',
        name: 'こもれび巨木アスレチック',
        x: 665,
        y: 485,
        stageIndex: 7,
        pathControlPoint: { x: 810, y: 470 },
      },
      {
        id: '2-4',
        label: '2-4',
        name: 'もりもり大樹タワー',
        x: 885,
        y: 380,
        stageIndex: 8,
        pathControlPoint: { x: 935, y: 280 },
        pathStyle: 'stairs',
      },
      {
        id: '2-5',
        label: '2-5',
        name: 'もりのおくの古代城',
        x: 905,
        y: 178,
        stageIndex: 9,
        isFinalStage: true,
      },
    ],
  },
  {
    id: 'world-3',
    worldNumber: 3,
    name: 'ひんやりスノー山',
    subtitle: '氷の山をぐるっと登り山頂の氷城をめざす冒険',
    theme: 'snow-mountain',
    nodes: [
      {
        id: '3-1',
        label: '3-1',
        name: 'ふわふわ雪原ゲレンデ',
        x: 255,
        y: 485,
        stageIndex: 10,
        pathControlPoint: { x: 350, y: 515 },
      },
      {
        id: '3-2',
        label: '3-2',
        name: 'つるつる氷の洞窟',
        x: 465,
        y: 455,
        stageIndex: 11,
        pathControlPoint: { x: 695, y: 478 },
      },
      {
        id: '3-3',
        label: '3-3',
        name: 'ひんやり氷山のふもと道',
        x: 825,
        y: 385,
        stageIndex: 12,
        pathControlPoint: { x: 645, y: 360 },
      },
      {
        id: '3-4',
        label: '3-4',
        name: 'ぎりぎり氷山リフト絶壁',
        x: 475,
        y: 290,
        stageIndex: 13,
        pathControlPoint: { x: 525, y: 205 },
        pathStyle: 'stairs',
      },
      {
        id: '3-5',
        label: '3-5',
        name: '山頂のクリスタル氷城',
        x: 640,
        y: 178,
        stageIndex: 14,
        isFinalStage: true,
      },
    ],
  },
];

/** ワールドIDから定義を取得する（デバッグワールド含む。存在しない場合はワールド1へフォールバック） */
export function getWorldById(worldId: string): WorldMapData {
  if (worldId === DEBUG_WORLD_ID) return DEBUG_WORLD;
  return WORLDS.find((w) => w.id === worldId) ?? WORLDS[0]!;
}

/** 指定ワールド内でノードIDに一致するインデックスを返す（見つからない場合は0） */
export function getStageNodeIndex(world: WorldMapData, nodeId: string): number {
  const idx = world.nodes.findIndex((n) => n.id === nodeId);
  return idx >= 0 ? idx : 0;
}

/** 指定ノードがクリア済みかを判定する */
export function isStageNodeCleared(
  nodeId: string,
  clearedStageIds: readonly string[],
): boolean {
  return clearedStageIds.includes(nodeId);
}

/**
 * 指定ワールド内の特定ステージノードが挑戦可能（解放済み）かを判定する。
 * - デバッグワールドは全ノードが常に解放済み
 * - 先頭ノード（X-1）はワールド解放済みであれば常に挑戦可能
 * - 2番目以降は直前のステージノードがクリア済みであれば解放される
 */
export function isStageNodeUnlocked(
  world: WorldMapData,
  nodeIndex: number,
  clearedStageIds: readonly string[],
): boolean {
  if (nodeIndex < 0 || nodeIndex >= world.nodes.length) return false;
  if (world.isDebugWorld) return true;
  if (nodeIndex === 0) return true;
  const prevNode = world.nodes[nodeIndex - 1];
  return prevNode ? clearedStageIds.includes(prevNode.id) : false;
}

/** 指定ワールドの最終ステージ（例: 1-5）をクリア済みかを判定する */
export function isWorldCleared(
  world: WorldMapData,
  clearedStageIds: readonly string[],
): boolean {
  const finalNode =
    world.nodes.find((n) => n.isFinalStage) ?? world.nodes[world.nodes.length - 1];
  return finalNode ? clearedStageIds.includes(finalNode.id) : false;
}

/**
 * マップ1（ふわふわランド: 1-5）をクリア済みかを判定する。
 * マップ選択UIはマップ1クリア後に表示される。
 */
export function hasClearedWorld1(clearedStageIds: readonly string[]): boolean {
  const world1 = getWorldById(INITIAL_WORLD_ID);
  return isWorldCleared(world1, clearedStageIds);
}

/**
 * マップ選択UIを表示すべきかを判定する。
 * - 本番ビルド: マップ1（1-5）クリア後に表示
 * - 開発ビルド: デバッグワールド（WORLD 0）へいつでも切り替えられるよう常時表示
 */
export function canShowWorldSelect(
  clearedStageIds: readonly string[],
  includeDebugWorld = BUILD_CONFIG.enableDebugWorld,
): boolean {
  return includeDebugWorld || hasClearedWorld1(clearedStageIds);
}

/** セーブデータ上で解放済みのワールド一覧を返す（開発ビルド時はデバッグランドを含む） */
export function getUnlockedWorlds(
  unlockedWorldIds: readonly string[],
  includeDebugWorld = BUILD_CONFIG.enableDebugWorld,
): WorldMapData[] {
  const unlocked = WORLDS.filter((w) => unlockedWorldIds.includes(w.id));
  const base = unlocked.length > 0 ? unlocked : [WORLDS[0]!];
  return includeDebugWorld ? [...base, DEBUG_WORLD] : base;
}

/** 指定ワールド内のノードを検索する */
export function findStageNode(
  worldId: string,
  nodeId: string,
): { world: WorldMapData; node: WorldStageNode; nodeIndex: number } {
  const world = getWorldById(worldId);
  const nodeIndex = getStageNodeIndex(world, nodeId);
  return {
    world,
    node: world.nodes[nodeIndex]!,
    nodeIndex,
  };
}

/**
 * クリア済みステージ（clearedStageIds）と現行の WORLDS 定義を突き合わせ、
 * 新ワールド追加前に X-5 をクリアしていた既存セーブデータでも
 * 次ワールドおよび対応する永続能力が解放されるよう補完する。
 */
export function reconcileUnlockedWorlds(data: SaveData): SaveData {
  const nextData = cloneSaveData(data);

  for (const world of WORLDS) {
    if (!world.nextWorldId) continue;
    if (!isWorldCleared(world, nextData.clearedStageIds)) continue;

    const nextWorld = WORLDS.find((w) => w.id === world.nextWorldId);
    if (!nextWorld) continue;

    if (!nextData.unlockedWorldIds.includes(nextWorld.id)) {
      nextData.unlockedWorldIds.push(nextWorld.id);
    }
    if (nextWorld.worldNumber >= 2) {
      nextData.swordEquipped = true;
    }
    if (
      nextWorld.worldNumber >= 3 &&
      !nextData.unlockedSpecialSlots.includes('special1')
    ) {
      nextData.unlockedSpecialSlots.push('special1');
    }
  }

  return nextData;
}

/**
 * ステージクリア時の進行度更新（クリア記録・次ノードへのカーソル移動・X-5クリア時の次マップ解放）を
 * セーブデータへ適用して新しい SaveData を返す。
 */
export function applyStageClearToSaveData(
  data: SaveData,
  worldId: string,
  nodeId: string,
): { nextData: SaveData; unlockedNextWorldId: string | null } {
  const nextData = cloneSaveData(data);
  const { world, node, nodeIndex } = findStageNode(worldId, nodeId);

  if (!nextData.clearedStageIds.includes(node.id)) {
    nextData.clearedStageIds.push(node.id);
  }

  let unlockedNextWorldId: string | null = null;
  const isFinal = Boolean(node.isFinalStage) || nodeIndex === world.nodes.length - 1;

  if (isFinal && world.nextWorldId) {
    const nextWorld = WORLDS.find((w) => w.id === world.nextWorldId);
    if (nextWorld) {
      if (!nextData.unlockedWorldIds.includes(nextWorld.id)) {
        nextData.unlockedWorldIds.push(nextWorld.id);
        unlockedNextWorldId = nextWorld.id;
      }
      // X-5クリア時は次のマップへ自動でフォーカスを移し、進行に応じた永続能力を付与する
      nextData.currentWorldId = nextWorld.id;
      nextData.currentStageNodeId = nextWorld.nodes[0]!.id;
      if (nextWorld.worldNumber >= 2) {
        nextData.swordEquipped = true;
      }
      if (
        nextWorld.worldNumber >= 3 &&
        !nextData.unlockedSpecialSlots.includes('special1')
      ) {
        nextData.unlockedSpecialSlots.push('special1');
      }
    } else {
      nextData.currentWorldId = world.id;
      nextData.currentStageNodeId = node.id;
    }
  } else {
    const nextNode = world.nodes[Math.min(world.nodes.length - 1, nodeIndex + 1)]!;
    nextData.currentWorldId = world.id;
    nextData.currentStageNodeId = nextNode.id;
  }

  return { nextData, unlockedNextWorldId };
}
