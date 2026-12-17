/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Optional base URL of the read-only Brecha API (GET only). Unset: the app uses the bundled data snapshot; decisions and actions stay in localStorage. */
  readonly VITE_API_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
