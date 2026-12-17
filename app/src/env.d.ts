/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Base URL of the future Brecha API. Unset: localStorage only. */
  readonly VITE_API_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
