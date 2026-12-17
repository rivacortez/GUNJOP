import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState, ConfirmButton, PageHead } from "../components/brecha";
import { STORAGE_NOTE } from "../repo";
import { caseById } from "../domain/cases";
import { decisionFor } from "../domain/decisions";
import {
  DECISION_LABEL,
  STAGES,
  exportLoop,
  parseLoop,
  useLoop,
} from "../domain/loop";
import { roleById } from "../domain/roles";
import { fmtDate } from "../lib/format";
import { download } from "../lib/store";
import { useDiscoveryRecords } from "../domain/discoveryStore";

const WHEN = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeStyle: "short",
});
function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : WHEN.format(d);
}

const formatDay = (iso: string): string => fmtDate(iso);

// Read once at load: render must stay pure.
const TODAY = new Date().toISOString().slice(0, 10);

export default function Logbook() {
  const { loops, log, replaceAll, clear } = useLoop();
  const { store } = useDiscoveryRecords();
  const fromAgent = Object.values(store.records).filter((r) => loops[r.discovery.id]?.decision);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const onImport = async (f: File | undefined) => {
    if (!f) return;
    try {
      const s = parseLoop(await f.text());
      replaceAll(s);
      setMsg(`Se importaron ${s.log.length} registros desde ${f.name}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "No se pudo leer el archivo.");
    }
    if (fileRef.current) fileRef.current.value = "";
  };
  return (
    <div className="stack gap-8">
      <PageHead
        eyebrow="Bitácora de decisiones"
        title="Quién decidió qué, por qué y cuándo"
        lede="La memoria operacional: cada decisión, intervención, medición y aprendizaje, también lo que no funcionó."
      />

      <section aria-labelledby="state" className="grid gap-3">
        <h2 id="state">Estado de cada decisión</h2>
        <ul className="m-0 grid list-none divide-y rounded-lg border bg-card p-0">
          {(
            ["registro", "relevo", "carga", "telemetria", "higiene"] as const
          ).map((id) => {
            const l = loops[id];
            const extra = [
              l?.intervention
                ? `Intervención: ${l.intervention.from} a ${l.intervention.to}`
                : "",
              l?.measurement
                ? `Medición: ${l.measurement.comparison.verdictLabel}`
                : "",
              l?.learning ? `Aprendizaje: ${l.learning.verdict}` : "",
            ].filter(Boolean);
            return (
              <li
                key={id}
                className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6"
              >
                <a href={`#/decision/${id}`} className="font-medium">
                  {decisionFor(id).question}
                </a>
                <span className="text-sm sm:text-right">
                  {l?.decision
                    ? `${DECISION_LABEL[l.decision.verdict]} · ${formatDay(l.decision.date)}`
                    : "Pendiente"}
                </span>
                {extra.length > 0 && (
                  <span className="text-sm text-muted-foreground sm:col-span-2">
                    {extra.join(" · ")}
                  </span>
                )}
              </li>
            );
          })}
          {fromAgent.map((r) => {
            const l = loops[r.discovery.id];
            return (
              <li
                key={r.discovery.id}
                className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6"
              >
                <a href={`#/decision/${r.discovery.id}`} className="font-medium">
                  {r.discovery.question}
                </a>
                <span className="text-sm sm:text-right">
                  {l?.decision
                    ? `${DECISION_LABEL[l.decision.verdict]} · ${formatDay(l.decision.date)}`
                    : "Pendiente"}
                </span>
                <span className="text-sm text-muted-foreground sm:col-span-2">
                  Del agente (rev {r.revision})
                  {l?.intervention ? ` · Intervención: ${l.intervention.from} a ${l.intervention.to}` : ""}
                  {r.learned ? ` · Aprendizaje: ${r.learned.outcome}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="all" className="grid gap-3">
        <h2 id="all">Registros</h2>
        {log.length ? (
          <ul className="m-0 grid list-none divide-y rounded-lg border bg-card p-0">
            {[...log].reverse().map((e) => (
              <li key={e.id} className="grid gap-1 px-4 py-3">
                <p className="m-0 flex flex-wrap gap-x-2 text-sm text-muted-foreground">
                  <time dateTime={e.when} className="whitespace-nowrap">
                    {formatWhen(e.when)}
                  </time>
                  <span aria-hidden="true">·</span>
                  <span>{roleById(e.role).name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">
                    {caseById(e.caseId)
                      ? `Caso ${caseById(e.caseId)?.number}`
                      : "Descubrimiento"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{STAGES.find((s) => s.id === e.stage)?.label}</span>
                </p>
                <p className="m-0 font-medium">{e.what}</p>
                <p className="m-0 text-sm text-muted-foreground">{e.why}</p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Aún no hay registros">
            Registra una decisión desde cualquier caso y aparecerá aquí.
          </EmptyState>
        )}
      </section>

      <section aria-label="Archivo" className="no-print grid gap-2">
        <div className="row">
          <Button
            type="button"
            onClick={() =>
              download(`brecha-bitacora-${TODAY}.json`, exportLoop())
            }
          >
            Exportar bitácora
          </Button>
          <Button
            variant="outline"
            type="button"
            onClick={() => fileRef.current?.click()}
          >
            Importar bitácora
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => void onImport(e.target.files?.[0])}
          />
          <ConfirmButton
            label="Vaciar"
            title="¿Vaciar la bitácora?"
            description="Se borran todos los registros y el estado de las decisiones en este navegador. No se puede deshacer."
            confirmLabel="Vaciar bitácora"
            variant="ghost"
            onConfirm={() => {
              clear();
              setMsg("Bitácora vaciada.");
            }}
          />
        </div>
        <p className="m-0 text-sm text-muted-foreground">
          {STORAGE_NOTE} Exporta el JSON para respaldarla o llevarla a otro
          equipo.
        </p>
        {msg && (
          <p role="status" className="m-0 text-sm">
            {msg}
          </p>
        )}
      </section>
    </div>
  );
}
