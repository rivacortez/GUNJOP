import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EmptyState,
  Panel,
  Callout,
  ConfirmButton,
  PageHead,
} from "../components/brecha";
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
import { download } from "../lib/store";

const WHEN = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeStyle: "short",
});
function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : WHEN.format(d);
}

const DAY = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeZone: "UTC",
});
function formatDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : DAY.format(d);
}

// Read once at load: render must stay pure.
const TODAY = new Date().toISOString().slice(0, 10);

export default function Logbook() {
  const { loops, log, replaceAll, clear } = useLoop();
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
    <>
      <PageHead
        eyebrow="Bitácora de decisiones"
        title="Quién decidió qué, por qué y cuándo"
        lede="Cada decisión, intervención, medición y aprendizaje queda registrado. La bitácora es la memoria operacional: también guarda lo que no funcionó."
      />
      <Callout tone="info">
        <strong>Almacenamiento.</strong> {STORAGE_NOTE} Exporta el archivo JSON
        para compartir o respaldar la bitácora; impórtalo en otro equipo para
        continuar.
      </Callout>
      <div className="row no-print">
        <Button
          type="button"
          onClick={() =>
            download(`brecha-bitacora-${TODAY}.json`, exportLoop())
          }
        >
          Exportar JSON
        </Button>
        <Button
          variant="outline"
          type="button"
          onClick={() => fileRef.current?.click()}
        >
          Importar JSON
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
          onConfirm={() => {
            clear();
            setMsg("Bitácora vaciada.");
          }}
        />
        {msg && (
          <span role="status" className="small">
            {msg}
          </span>
        )}
      </div>

      <Panel variant="plain" aria-labelledby="state">
        <h2 id="state">Estado de cada decisión</h2>
        <div className="table-wrap">
          <Table>
            <TableCaption className="sr-only">
              Estado de cada decisión: decisión tomada, intervención, medición y
              aprendizaje
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Decisión</TableHead>
                <TableHead scope="col">Decisión tomada</TableHead>
                <TableHead scope="col">Intervención</TableHead>
                <TableHead scope="col">Medición</TableHead>
                <TableHead scope="col">Aprendizaje</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(
                [
                  "registro",
                  "relevo",
                  "carga",
                  "telemetria",
                  "higiene",
                ] as const
              ).map((id) => {
                const l = loops[id];
                return (
                  <TableRow key={id}>
                    <TableCell>
                      <a href={`#/decision/${id}`}>
                        {decisionFor(id).question}
                      </a>
                    </TableCell>
                    <TableCell>
                      {l?.decision
                        ? `${DECISION_LABEL[l.decision.verdict]} (${formatDay(l.decision.date)})`
                        : "pendiente"}
                    </TableCell>
                    <TableCell>
                      {l?.intervention
                        ? `${l.intervention.from} a ${l.intervention.to}`
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {l?.measurement
                        ? l.measurement.comparison.verdictLabel
                        : "esperando datos"}
                    </TableCell>
                    <TableCell>
                      {l?.learning ? l.learning.verdict : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Panel>

      <Panel variant="plain" aria-labelledby="all">
        <h2 id="all">Registros</h2>
        {log.length ? (
          <div className="table-wrap">
            <Table>
              <TableCaption className="sr-only">
                Registros de la bitácora, del más reciente al más antiguo
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Cuándo</TableHead>
                  <TableHead scope="col">Quién</TableHead>
                  <TableHead scope="col">Caso</TableHead>
                  <TableHead scope="col">Etapa</TableHead>
                  <TableHead scope="col">Qué</TableHead>
                  <TableHead scope="col">Por qué</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...log].reverse().map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      <time dateTime={e.when}>{formatWhen(e.when)}</time>
                    </TableCell>
                    <TableCell>{roleById(e.role).name}</TableCell>
                    <TableCell>{caseById(e.caseId)?.number}</TableCell>
                    <TableCell>
                      {STAGES.find((s) => s.id === e.stage)?.label}
                    </TableCell>
                    <TableCell>{e.what}</TableCell>
                    <TableCell>{e.why}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState title="Aún no hay registros">
            Cada decisión, intervención, medición y aprendizaje que registres
            aparecerá aquí. Empieza registrando una decisión desde cualquier
            caso.
          </EmptyState>
        )}
      </Panel>
    </>
  );
}
