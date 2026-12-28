import type { StageData } from './StageTypes';

/**
 * 複数ステージ定義リスト。
 * Phase 2 Step 1: 可変ジャンプ・コヨーテタイム・すり抜け床（下からの飛び乗り＆下＋ジャンプでの降下）を
 * すぐに試せる木製桟橋（kind: 'bridge'）を追加。
 */
export const STAGES: readonly StageData[] = [
  {
    id: 'stage-1',
    name: 'Stage 1: はじまりの氷原',
    width: 2800,
    height: 800,
    skyColor: 0x1e3a5f,
    spawn: { x: 120, y: 520 },
    goal: { x: 2580, y: 516, width: 48, height: 84 },
    platforms: [
      // 左端の外壁
      { x: 0, y: 0, width: 32, height: 800, kind: 'stone' },
      // スタート地点の地面
      { x: 32, y: 600, width: 760, height: 200, kind: 'ground' },
      // スタート直後の2段すり抜け桟橋（下から飛び乗り／↓＋ジャンプで降下テスト可能）
      { x: 210, y: 510, width: 190, height: 16, kind: 'bridge', oneWay: true },
      { x: 235, y: 420, width: 140, height: 16, kind: 'bridge', oneWay: true },
      // 段差ブロック
      { x: 450, y: 500, width: 160, height: 28, kind: 'ice' },
      { x: 640, y: 410, width: 160, height: 28, kind: 'ice' },
      // 最初の谷を越えた中盤地面
      { x: 930, y: 600, width: 820, height: 200, kind: 'ground' },
      // 中盤の立体足場（柱＋上下ルートを選べるすり抜け桟橋）
      { x: 1100, y: 510, width: 120, height: 90, kind: 'stone' },
      { x: 1260, y: 510, width: 380, height: 16, kind: 'bridge', oneWay: true },
      { x: 1340, y: 420, width: 220, height: 16, kind: 'bridge', oneWay: true },
      { x: 1580, y: 340, width: 160, height: 28, kind: 'ice' },
      // 後半の飛び石足場
      { x: 1890, y: 550, width: 150, height: 32, kind: 'ice' },
      { x: 2130, y: 480, width: 150, height: 32, kind: 'ice' },
      // ゴール前の地面と右端壁
      { x: 2380, y: 600, width: 388, height: 200, kind: 'ground' },
      { x: 2768, y: 0, width: 32, height: 800, kind: 'stone' },
    ],
  },
  {
    id: 'stage-2',
    name: 'Stage 2: ステップ氷山',
    width: 3000,
    height: 900,
    skyColor: 0x172554,
    spawn: { x: 120, y: 620 },
    goal: { x: 2780, y: 356, width: 48, height: 84 },
    platforms: [
      { x: 0, y: 0, width: 32, height: 900, kind: 'stone' },
      // スタート地面と導入のすり抜け足場
      { x: 32, y: 700, width: 560, height: 200, kind: 'ground' },
      { x: 320, y: 615, width: 210, height: 16, kind: 'bridge', oneWay: true },
      // 階段状に登る氷の足場
      { x: 680, y: 630, width: 150, height: 28, kind: 'ice' },
      { x: 910, y: 550, width: 150, height: 28, kind: 'ice' },
      { x: 1140, y: 470, width: 180, height: 28, kind: 'ice' },
      // 中継の広い台地と3段すり抜け櫓（やぐら）
      { x: 1420, y: 520, width: 520, height: 380, kind: 'ground' },
      { x: 1510, y: 435, width: 340, height: 16, kind: 'bridge', oneWay: true },
      { x: 1570, y: 350, width: 220, height: 16, kind: 'bridge', oneWay: true },
      // 高所へ渡る後半パート
      { x: 2050, y: 470, width: 150, height: 28, kind: 'ice' },
      { x: 2290, y: 410, width: 150, height: 28, kind: 'ice' },
      // 山頂のゴール大地と右端壁
      { x: 2540, y: 440, width: 428, height: 460, kind: 'ground' },
      { x: 2968, y: 0, width: 32, height: 900, kind: 'stone' },
    ],
  },
];
