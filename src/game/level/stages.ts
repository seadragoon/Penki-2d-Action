import type { StageData } from './StageTypes';

/**
 * 複数ステージ定義リスト。
 * Phase 1 では横スクロール・段差ジャンプ・ゴール遷移を確認できる2ステージを収録。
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
      // 左端の見えない/見える外壁
      { x: 0, y: 0, width: 32, height: 800, kind: 'stone' },
      // スタート地点の地面
      { x: 32, y: 600, width: 760, height: 200, kind: 'ground' },
      // 段差ブロック
      { x: 420, y: 500, width: 160, height: 28, kind: 'ice' },
      { x: 640, y: 410, width: 160, height: 28, kind: 'ice' },
      // 最初の谷を越えた中盤地面
      { x: 930, y: 600, width: 820, height: 200, kind: 'ground' },
      // 中盤の立体足場
      { x: 1120, y: 510, width: 140, height: 90, kind: 'stone' },
      { x: 1340, y: 440, width: 180, height: 28, kind: 'ice' },
      { x: 1580, y: 360, width: 160, height: 28, kind: 'ice' },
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
      // スタート地面
      { x: 32, y: 700, width: 560, height: 200, kind: 'ground' },
      // 階段状に登る氷の足場
      { x: 680, y: 630, width: 150, height: 28, kind: 'ice' },
      { x: 910, y: 550, width: 150, height: 28, kind: 'ice' },
      { x: 1140, y: 470, width: 180, height: 28, kind: 'ice' },
      // 中継の広い台地
      { x: 1420, y: 520, width: 520, height: 380, kind: 'ground' },
      { x: 1620, y: 400, width: 140, height: 28, kind: 'ice' },
      // 高所へ渡る後半パート
      { x: 2050, y: 470, width: 150, height: 28, kind: 'ice' },
      { x: 2290, y: 410, width: 150, height: 28, kind: 'ice' },
      // 山頂のゴール大地と右端壁
      { x: 2540, y: 440, width: 428, height: 460, kind: 'ground' },
      { x: 2968, y: 0, width: 32, height: 900, kind: 'stone' },
    ],
  },
];
