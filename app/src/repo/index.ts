/* Picks the persistence backend once, at build time:
   - VITE_API_URL unset -> LocalStorageRepository only (static build, no backend).
   - VITE_API_URL set   -> ResilientRepository: the Brecha API (ApiRepository) with
     a local mirror, a persisted write queue and automatic fallback when the server
     is asleep or unreachable. See app/README.md.
   Example: VITE_API_URL=https://brecha-api.onrender.com npm run build */
import { ApiRepository } from "./apiRepository";
import { LocalStorageRepository } from "./localRepository";
import type { Repository } from "./repository";
import { PendingQueue, ResilientRepository } from "./resilient";

const apiUrl = import.meta.env.VITE_API_URL?.trim();

export const connection: ResilientRepository | null = apiUrl
  ? new ResilientRepository(
      new ApiRepository(apiUrl),
      new LocalStorageRepository(),
      new PendingQueue(typeof localStorage === "undefined" ? null : localStorage),
    )
  : null;

export const repository: Repository = connection ?? new LocalStorageRepository();

/** Footer/About claim, true for the active mode. */
export const PROCESSING_NOTE = connection
  ? "Las decisiones, acciones y resúmenes de verificación se guardan en el servidor de Brecha; los CSV crudos nunca salen de este navegador. El estado de la demo es compartido por todos los visitantes."
  : "Procesamiento local, sin backend ni llamadas externas.";

/** Copy for the UI: where user records are kept. */
export const STORAGE_NOTE = connection
  ? "Se guarda en el servidor de Brecha y en este navegador; si no hay conexión, se guarda aquí y se sincroniza al volver."
  : "Todo se guarda solo en este navegador (localStorage); nada se envía a un servidor.";
