import { useRef, useState } from "react";
import { STORAGE_NOTE } from "../repo";
import { PageHead } from "../components/ui";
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
      <section className="callout info" role="note">
        <strong>Almacenamiento.</strong> {STORAGE_NOTE} Exporta el archivo JSON
        para compartir o respaldar la bitácora; impórtalo en otro equipo para
        continuar.
      </section>
      <div className="row no-print">
        <button
          type="button"
          className="btn"
          onClick={() =>
            download(`brecha-bitacora-${TODAY}.json`, exportLoop())
          }
        >
          Exportar JSON
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => fileRef.current?.click()}
        >
          Importar JSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => void onImport(e.target.files?.[0])}
        />
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (
              window.confirm(
                "¿Borrar toda la bitácora y el estado de las decisiones en este navegador?",
              )
            ) {
              clear();
              setMsg("Bitácora vaciada.");
            }
          }}
        >
          Vaciar
        </button>
        {msg && (
          <span role="status" className="small">
            {msg}
          </span>
        )}
      </div>

      <section className="card stack" aria-labelledby="state">
        <h2 id="state">Estado de cada decisión</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Decisión</th>
                <th scope="col">Decisión tomada</th>
                <th scope="col">Intervención</th>
                <th scope="col">Medición</th>
                <th scope="col">Aprendizaje</th>
              </tr>
            </thead>
            <tbody>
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
                  <tr key={id}>
                    <td>
                      <a href={`#/decision/${id}`}>
                        {decisionFor(id).question}
                      </a>
                    </td>
                    <td>
                      {l?.decision
                        ? `${DECISION_LABEL[l.decision.verdict]} (${l.decision.date})`
                        : "pendiente"}
                    </td>
                    <td>
                      {l?.intervention
                        ? `${l.intervention.from} a ${l.intervention.to}`
                        : "—"}
                    </td>
                    <td>
                      {l?.measurement
                        ? l.measurement.comparison.verdictLabel
                        : "esperando datos"}
                    </td>
                    <td>{l?.learning ? l.learning.verdict : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack" aria-labelledby="all">
        <h2 id="all">Registros</h2>
        {log.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Cuándo</th>
                  <th scope="col">Quién</th>
                  <th scope="col">Caso</th>
                  <th scope="col">Etapa</th>
                  <th scope="col">Qué</th>
                  <th scope="col">Por qué</th>
                </tr>
              </thead>
              <tbody>
                {[...log].reverse().map((e) => (
                  <tr key={e.id}>
                    <td>{e.when.slice(0, 16).replace("T", " ")}</td>
                    <td>{roleById(e.role).name}</td>
                    <td>{caseById(e.caseId)?.number}</td>
                    <td>{STAGES.find((s) => s.id === e.stage)?.label}</td>
                    <td>{e.what}</td>
                    <td>{e.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="small muted">
            Sin registros todavía. Registra una decisión desde cualquier caso.
          </p>
        )}
      </section>
    </>
  );
}
