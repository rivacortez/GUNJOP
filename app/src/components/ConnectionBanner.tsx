/* Server connection state, shown only in API mode (VITE_API_URL set). */
import { useSyncExternalStore } from "react";
import { connection } from "../repo";

const noop = () => () => {};
const none = () => null;

export function ConnectionBanner() {
  const status = useSyncExternalStore(
    connection ? connection.onStatus : noop,
    connection ? connection.getStatus : none,
  );
  if (!status || status.state === "online") return null;
  return (
    <div
      className={`conn-banner no-print ${status.state}`}
      role="status"
      aria-live="polite"
    >
      {status.state === "waking" ? (
        <>
          <span className="conn-dot" aria-hidden="true" /> Despertando
          servidor… la primera conexión puede tardar hasta un minuto. Puedes
          seguir trabajando: lo que hagas se guarda en este equipo.
        </>
      ) : (
        <>
          <span className="conn-dot" aria-hidden="true" /> Sin conexión con el
          servidor: guardando en este equipo.
          {status.pending > 0 && " Se sincronizará cuando vuelva la conexión."}
        </>
      )}
    </div>
  );
}
