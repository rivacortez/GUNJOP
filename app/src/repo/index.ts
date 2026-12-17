/* Persistence is local only: everything the user creates lives in this browser's
   localStorage. The backend is read-only (GET), so there is no write path, no queue
   and no sync. See app/README.md. */
import { DATA_SOURCE } from "../data/source";
import { LocalStorageRepository } from "./localRepository";
import type { Repository } from "./repository";

export const repository: Repository = new LocalStorageRepository();

/** Footer/About claim, accurate for the active data mode (fixed once data/ is bootstrapped). */
export const PROCESSING_NOTE =
  DATA_SOURCE.mode === "live"
    ? "Los agregados se leen en vivo de la base del reto a través de un servidor local. Solo la retroalimentación de Descubrimientos (aprobar, pedir cambios o descartar) se envía a ese servidor; tus CSV crudos nunca salen de este navegador."
    : DATA_SOURCE.mode === "snapshot"
      ? "Los agregados vienen de una foto fija servida por un servidor de solo lectura, que no guarda nada tuyo. Tus CSV crudos nunca salen de este navegador."
      : "Procesamiento local, sin backend ni llamadas externas. Tus CSV crudos nunca salen de este navegador.";

/** Copy for the UI: where user records are kept. */
export const STORAGE_NOTE =
  DATA_SOURCE.mode === "bundled"
    ? "Todo se guarda solo en este navegador (localStorage); nada se envía a un servidor."
    : "Todo lo que registras se guarda en este navegador (localStorage); al servidor solo llega la retroalimentación de Descubrimientos, y solo si es local.";
