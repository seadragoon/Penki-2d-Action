/** ワールドマップの背景・島ビジュアルテーマ */
export type WorldThemeId =
  | 'fluffy-sky'
  | 'morimori-forest'
  | 'snow-mountain'
  | 'starry-sky'
  | 'debug-grid';

/** ワールドマップ上の1ステージノード定義 */
export interface WorldStageNode {
  /** 一意なステージノードID（例: '1-1', '1-5'） */
  id: string;
  /** マップ上に表示する短縮番号（例: '1-1'） */
  label: string;
  /** ステージ名（仮名称含む） */
  name: string;
  /** マップ論理座標 X (1280x720 基準) */
  x: number;
  /** マップ論理座標 Y (1280x720 基準) */
  y: number;
  /** 遷移先となる STAGES 配列インデックス（新規ステージ未作成の間は既存ステージへ仮割当） */
  stageIndex: number;
  /** そのワールドの最終ステージ（例: 1-5、お城の外観ポイント）か */
  isFinalStage?: boolean;
  /** 次のノードへ繋がる道のカーブ制御点（見下ろし島マップのうねり道用） */
  pathControlPoint?: { x: number; y: number };
  /** 次のノードへ繋がる道の見た目（既定 'road'、高台へ登る階段・アスレチックは 'stairs'） */
  pathStyle?: 'road' | 'stairs';
}

/** 1つのワールドマップ（1マップ5ステージ構成）の定義 */
export interface WorldMapData {
  /** ワールドID（例: 'world-1'） */
  id: string;
  /** ワールド番号 (1, 2, ...) */
  worldNumber: number;
  /** ワールド名（例: 'ふわふわランド'） */
  name: string;
  /** ワールドのキャッチコピー */
  subtitle: string;
  /** ビジュアルテーマ */
  theme: WorldThemeId;
  /** このワールドの最終ステージクリア時に解放される次のワールドID */
  nextWorldId?: string;
  /** 開発ビルド限定のデバッグワールドか（全ノード初期解放＆セーブ非対象） */
  isDebugWorld?: boolean;
  /** すごろく状に並ぶステージノード群 */
  nodes: readonly WorldStageNode[];
}
