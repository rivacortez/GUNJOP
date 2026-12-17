/* The «Medir» step of a decision: the «después» comes from the base (read-only API) by default;
   a CSV of cycles is the collapsed alternative. Shared by the case flow and the discovery flow. */
import { useCallback, useId, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Disclosure, EmptyState } from "./brecha";
import { Field } from "./form";
import { ComparisonView } from "./Comparison";
import { LiveVerify } from "./LiveVerify";
import { baseline, DATA_SOURCE } from "../data";
import { fmtDate } from "../lib/format";
import { runAsync } from "../verify/client";
import type { Comparison, MetricId } from "../verify/compare";
import { afterIntervention, type DayRange } from "../verify/periods";

export interface SavedMeasurement {
  comparison: Comparison;
  source: string;
  date: string;
}

const sameWindow = (a: Comparison, b: Comparison | undefined) =>
  !!b &&
  a.metric === b.metric &&
  a.base.from === b.base.from &&
  a.base.to === b.base.to &&
  a.next.from === b.next.from &&
  a.next.to === b.next.to;

export function MeasureBlock({
  metric,
  cutoff,
  onCutoff,
  saved,
  saveLabel,
  onSave,
}: {
  metric: MetricId;
  /** Day the change started (the «after» begins here). */
  cutoff: string;
  onCutoff: (day: string) => void;
  saved?: SavedMeasurement;
  saveLabel: string;
  onSave: (c: Comparison, source: string, why: string) => void;
}) {
  const live = DATA_SOURCE.mode === "live";
  const [csvOpen, setCsvOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [csv, setCsv] = useState<{ c: Comparison; name: string } | null>(null);
  const [liveOut, setLiveOut] = useState<Comparison | null>(null);
  const cutoffId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  const suggest = useCallback(
    (available: DayRange) =>
      afterIntervention(available, baseline.period, cutoff),
    [cutoff],
  );

  const load = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError("");
    try {
      const c = await runAsync<Comparison>({
        kind: "compare",
        text: await f.text(),
        name: f.name,
        cutoff,
        metric,
      });
      setCsv({ c, name: f.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <div className="max-w-xs">
        <Field label="Inicio de la intervención" htmlFor={cutoffId}>
          <Input
            id={cutoffId}
            type="date"
            value={cutoff}
            onChange={(e) => onCutoff(e.target.value)}
          />
        </Field>
      </div>

      {live ? (
        <LiveVerify
          metrics={[metric]}
          suggest={suggest}
          suggestKey={cutoff}
          onResult={setLiveOut}
          renderResult={(c) => (
            <div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onSave(c, "Base en vivo", `base en vivo, desde ${cutoff}`)
                }
              >
                {saveLabel}
              </Button>
              {saved && sameWindow(c, saved.comparison) && (
                <span className="small muted ml-3">
                  Guardada el {fmtDate(saved.date)}
                </span>
              )}
            </div>
          )}
        />
      ) : (
        <p className="small muted">
          Para medir directo con la base se necesita la conexión en vivo;
          mientras tanto, carga un CSV de ciclos.
        </p>
      )}

      <Disclosure
        title={
          live
            ? "¿No tienes conexión a la base? Carga un CSV"
            : "Medir con un CSV de ciclos"
        }
        open={csvOpen || !live || !!csv}
        onOpenChange={setCsvOpen}
      >
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => fileRef.current?.click()}
            >
              <Upload aria-hidden="true" />
              Cargar ciclos
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              tabIndex={-1}
              aria-label="Archivo CSV de ciclos"
              onChange={(e) => {
                void load(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <p className="small muted">
              Se calcula en este navegador; el archivo no se envía a ningún
              servidor.
            </p>
          </div>
          <p className="small max-w-[68ch]">
            Brecha separa el CSV en la fecha de inicio y compara el antes y el
            después en condiciones comparables: misma franja horaria, rutas,
            volquetes activos y mezcla de material.
          </p>
          {busy && (
            <p role="status" className="small">
              Comparando…
            </p>
          )}
          {error && (
            <p role="alert" className="small font-medium text-destructive">
              {error}
            </p>
          )}
          {csv && (
            <div className="grid gap-4">
              <h3>Resultado con {csv.name}</h3>
              <ComparisonView c={csv.c} />
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    onSave(csv.c, csv.name, `${csv.name}, corte ${cutoff}`)
                  }
                >
                  {saveLabel}
                </Button>
                {saved && sameWindow(csv.c, saved.comparison) && (
                  <span className="small muted ml-3">
                    Guardada el {fmtDate(saved.date)}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </Disclosure>

      {saved && !csv && !liveOut && (
        <div className="grid gap-4">
          <h3>
            Medición guardada ({saved.source}, {fmtDate(saved.date)})
          </h3>
          <ComparisonView c={saved.comparison} />
        </div>
      )}
      {!saved && !csv && !liveOut && (
        <EmptyState
          title={
            live
              ? "Aún no hay medición: verifica con la base para ver el «después»."
              : "Aún no hay medición: carga un CSV de ciclos para ver el «después»."
          }
        />
      )}
    </div>
  );
}
