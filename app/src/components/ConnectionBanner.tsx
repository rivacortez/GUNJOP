/* Shown only when VITE_API_URL is set and the read-only API could not be reached:
   the app keeps working on the data bundled with it. */
import { CloudOff } from "lucide-react";
import { DATA_SOURCE } from "../data";
import { API_URL } from "../data/source";

export function ConnectionBanner() {
  if (!API_URL || !DATA_SOURCE.error) return null;
  return (
    <div className="no-print border-b bg-muted" role="status" aria-live="polite">
      <div className="page flex items-start gap-2 py-2 text-[13px] text-muted-foreground">
        <CloudOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>
          No se pudo conectar con el servidor; se muestran los datos incluidos en la app.
        </p>
      </div>
    </div>
  );
}
