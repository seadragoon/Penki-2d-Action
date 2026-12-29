/** ビルド種別（.env.development / .env.production の VITE_BUILD_MODE で切替） */
export type BuildMode = 'development' | 'production';

/**
 * 開発ビルド／本番ビルドの挙動を一元管理する設定オブジェクト型。
 * 今後、画面上で操作するデバッグUIやデバッグコマンドを増やす際もこの設定で制御する。
 */
export interface BuildConfig {
  /** 現在のビルドモード */
  readonly mode: BuildMode;
  /** 開発ビルドか（本番ビルド時は false） */
  readonly isDevBuild: boolean;
  /** マップ画面に「WORLD 0: デバッグランド」を表示するか */
  readonly enableDebugWorld: boolean;
  /** 今後の画面上デバッグUI・デバッグ操作を有効化するか */
  readonly enableDebugTools: boolean;
}

/**
 * 指定されたモード文字列から BuildConfig を解決する（テスト検証用にも公開）。
 */
export function resolveBuildConfig(rawMode?: string): BuildConfig {
  const mode: BuildMode = rawMode === 'production' ? 'production' : 'development';
  const isDevBuild = mode === 'development';
  return {
    mode,
    isDevBuild,
    enableDebugWorld: isDevBuild,
    enableDebugTools: isDevBuild,
  };
}

function detectCurrentBuildMode(): string {
  const env = (import.meta as { env?: Record<string, unknown> }).env;
  const explicit = env?.VITE_BUILD_MODE;
  if (typeof explicit === 'string' && explicit.length > 0) {
    return explicit;
  }
  if (env?.PROD === true || env?.MODE === 'production') {
    return 'production';
  }
  return 'development';
}

/** アプリ全体で参照する現在のビルド設定 */
export const BUILD_CONFIG: BuildConfig = resolveBuildConfig(detectCurrentBuildMode());
