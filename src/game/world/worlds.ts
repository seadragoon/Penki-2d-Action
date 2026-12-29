import { cloneSaveData, INITIAL_WORLD_ID, type SaveData } from '../save/SaveData';
import type { WorldMapData, WorldStageNode } from './WorldMapTypes';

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
        name: 'くもくも草原（仮）',
        x: 345,
        y: 458,
        stageIndex: 0,
        pathControlPoint: { x: 475, y: 492 },
      },
      {
        id: '1-2',
        label: '1-2',
        name: 'そよかぜ綿雲（仮）',
        x: 615,
        y: 468,
        stageIndex: 1,
        pathControlPoint: { x: 775, y: 455 },
      },
      {
        id: '1-3',
        label: '1-3',
        name: 'にじいろジャンプ台（仮）',
        x: 845,
        y: 382,
        stageIndex: 0,
        pathControlPoint: { x: 735, y: 318 },
      },
      {
        id: '1-4',
        label: '1-4',
        name: 'ふわふわ雲海ロード（仮）',
        x: 560,
        y: 312,
        stageIndex: 1,
        pathControlPoint: { x: 675, y: 225 },
      },
      {
        id: '1-5',
        label: '1-5',
        name: 'おおぞら雲のお城（仮）',
        x: 825,
        y: 238,
        stageIndex: 1,
        isFinalStage: true,
      },
    ],
  },
  {
    id: 'world-2',
    worldNumber: 2,
    name: 'きらきらスターランド（仮）',
    subtitle: 'マップ1クリア後に開放される次の空のワールド',
    theme: 'starry-sky',
    nodes: [
      {
        id: '2-1',
        label: '2-1',
        name: 'ほしくずプロムナード（仮）',
        x: 355,
        y: 455,
        stageIndex: 1,
        pathControlPoint: { x: 500, y: 495 },
      },
      {
        id: '2-2',
        label: '2-2',
        name: 'みかづきステップ（仮）',
        x: 640,
        y: 455,
        stageIndex: 0,
        pathControlPoint: { x: 795, y: 440 },
      },
      {
        id: '2-3',
        label: '2-3',
        name: 'ながれぼしコース（仮）',
        x: 850,
        y: 365,
        stageIndex: 1,
        pathControlPoint: { x: 720, y: 300 },
      },
      {
        id: '2-4',
        label: '2-4',
        name: 'オーロラ回廊（仮）',
        x: 545,
        y: 305,
        stageIndex: 0,
        pathControlPoint: { x: 675, y: 215 },
      },
      {
        id: '2-5',
        label: '2-5',
        name: 'スターパレス（仮）',
        x: 825,
        y: 235,
        stageIndex: 1,
        isFinalStage: true,
      },
    ],
  },
];

/** ワールドIDから定義を取得する（存在しない場合はワールド1へフォールバック） */
export function getWorldById(worldId: string): WorldMapData {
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
 * - 先頭ノード（X-1）はワールド解放済みであれば常に挑戦可能
 * - 2番目以降は直前のステージノードがクリア済みであれば解放される
 */
export function isStageNodeUnlocked(
  world: WorldMapData,
  nodeIndex: number,
  clearedStageIds: readonly string[],
): boolean {
  if (nodeIndex < 0 || nodeIndex >= world.nodes.length) return false;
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

/** セーブデータ上で解放済みのワールド一覧を返す */
export function getUnlockedWorlds(unlockedWorldIds: readonly string[]): WorldMapData[] {
  const unlocked = WORLDS.filter((w) => unlockedWorldIds.includes(w.id));
  return unlocked.length > 0 ? unlocked : [WORLDS[0]!];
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
      // 1-5クリア時は次のマップへ自動でフォーカスを移す
      nextData.currentWorldId = nextWorld.id;
      nextData.currentStageNodeId = nextWorld.nodes[0]!.id;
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
