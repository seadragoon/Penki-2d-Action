/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BUILD_MODE?: 'development' | 'production';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
