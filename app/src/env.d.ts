/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Optional base URL of the read-only Brecha API (GET only). Unset: the app uses the bundled data snapshot; decisions and actions stay in localStorage. */
  readonly VITE_API_URL?: string;
  /** Optional token sent as X-Brecha-Token on the local-only discovery POSTs. */
  readonly VITE_BRECHA_LOCAL_TOKEN?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
