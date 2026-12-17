/* Honest indicator of where the numbers come from. Mounted once in the app header or footer. */
import { DATA_SOURCE } from "../data";
import { Status } from "./brecha";

function hhmm(iso: string | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false })
    : "";
}

const EXPLAIN =
  "El servidor entrega datos. Tus decisiones, acciones y bitácora se quedan en este navegador; solo la retroalimentación de Descubrimientos se envía al servidor local.";

export function SourceBadge({ className }: { className?: string }) {
  const { mode, generatedAt } = DATA_SOURCE;
  const time = hhmm(generatedAt);
  const label =
    mode === "live"
      ? `Datos en vivo · base del reto${time ? ` · consultado ${time}` : ""}`
      : mode === "snapshot"
        ? "Foto fija de los agregados"
        : "Datos incluidos en la app";
  const note =
    mode === "bundled"
      ? "Los datos van dentro de la app; no hay servidor. Tus decisiones se quedan en este navegador."
      : EXPLAIN;
  return (
    <span className={className} title={note} data-source={mode}>
      <Status tone={mode === "live" ? "good" : "neutral"}>{label}</Status>
      <span className="sr-only">. {note}</span>
    </span>
  );
}
