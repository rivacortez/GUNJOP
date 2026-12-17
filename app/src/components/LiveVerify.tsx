/* "Verificar con los datos de la base": the primary way to get the «después» period.
   Asks the read-only API (GET /verify/range, then GET /verify) and shows the comparison. The caller
   decides the default periods (`suggest`) and what to do with a result (`renderResult`). */
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Callout, Disclosure, OptionSelect } from "./brecha";
import { ComparisonView } from "./Comparison";
import { API_URL } from "../data/source";
import {
  fetchVerify,
  fetchVerifyRange,
  verifyErrorMessage,
  type Meta,
  type VerifyRangeInfo,
} from "../data/remote";
import { fmt0 } from "../lib/format";
import { plainWords } from "../lib/plain";
import { fmtRange } from "../lib/range";
import { METRICS, type Comparison, type MetricId } from "../verify/compare";
import {
  validPeriods,
  type DayRange,
  type Periods,
  type Suggestion,
} from "../verify/periods";

type RangeState =
  | { status: "loading" }
  | { status: "ready"; info: VerifyRangeInfo }
  | { status: "error"; message: string };

export function LiveVerify({
  metrics,
  suggest,
  suggestKey = "",
  renderResult,
  onResult,
}: {
  /** One entry fixes the indicator; several show a selector. */
  metrics: MetricId[];
  suggest: (available: DayRange) => Suggestion;
  /** Changes when the inputs behind `suggest` change: manual date edits are dropped. */
  suggestKey?: string;
  /** Rendered under the comparison, e.g. a «Guardar medición» button. */
  renderResult?: (c: Comparison, meta: Meta | null) => ReactNode;
  /** Called with the new comparison, or null when it no longer applies. */
  onResult?: (c: Comparison | null) => void;
}) {
  const [range, setRange] = useState<RangeState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [metric, setMetric] = useState<MetricId>(metrics[0] as MetricId);
  const [edit, setEdit] = useState<{ key: string; p: Periods } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [out, setOut] = useState<{ c: Comparison; meta: Meta | null } | null>(
    null,
  );
  const ids = useId();
  const clear = () => {
    setOut(null);
    onResult?.(null);
  };

  useEffect(() => {
    let live = true;
    fetchVerifyRange(API_URL)
      .then((info) => live && setRange({ status: "ready", info }))
      .catch((e: unknown) => {
        if (live) setRange({ status: "error", message: verifyErrorMessage(e) });
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const suggestion = useMemo<Suggestion | null>(
    () =>
      range.status === "ready"
        ? suggest({ from: range.info.first, to: range.info.last })
        : null,
    [range, suggest],
  );
  const periods: Periods | null =
    edit && edit.key === suggestKey
      ? edit.p
      : suggestion && "periods" in suggestion
        ? suggestion.periods
        : null;
  const valid = !!periods && validPeriods(periods);

  const setDate = (
    part: "base" | "next",
    end: "from" | "to",
    value: string,
  ) => {
    if (!periods) return;
    clear();
    setEdit({
      key: suggestKey,
      p: { ...periods, [part]: { ...periods[part], [end]: value } },
    });
  };

  const run = async () => {
    if (!periods || !valid) return;
    setBusy(true);
    setError("");
    try {
      const { comparison, meta } = await fetchVerify(API_URL, {
        kpi: metric,
        base_start: periods.base.from,
        base_end: periods.base.to,
        new_start: periods.next.from,
        new_end: periods.next.to,
      });
      const c = comparison as Comparison;
      if (c?.schema !== "brecha.compare.v1") throw new Error("schema");
      setOut({ c, meta });
      onResult?.(c);
    } catch (e) {
      clear();
      setError(verifyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const dateInput = (
    part: "base" | "next",
    end: "from" | "to",
    label: string,
  ) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`${ids}-${part}-${end}`}>{label}</Label>
      <Input
        id={`${ids}-${part}-${end}`}
        type="date"
        value={periods?.[part][end] ?? ""}
        onChange={(e) => setDate(part, end, e.target.value)}
      />
    </div>
  );

  return (
    <div className="grid gap-3">
      {metrics.length > 1 && (
        <div className="grid max-w-xl gap-1.5">
          <Label>Indicador</Label>
          <OptionSelect
            ariaLabel="Indicador a verificar"
            value={metric}
            onChange={(v) => {
              setMetric(v as MetricId);
              clear();
            }}
            options={metrics.map((m) => ({
              value: m,
              label: plainWords(METRICS[m].label),
            }))}
          />
        </div>
      )}

      {range.status === "loading" && (
        <p role="status" className="small muted">
          Consultando qué fechas tiene la base…
        </p>
      )}
      {range.status === "error" && (
        <div className="flex flex-wrap items-center gap-3">
          <span role="alert" className="small font-medium text-destructive">
            {range.message}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setRange({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            Reintentar
          </Button>
        </div>
      )}
      {range.status === "ready" && (
        <>
          <p className="small muted">
            La base tiene datos del{" "}
            {fmtRange(range.info.first, range.info.last)} (
            {fmt0(range.info.n_cycles)} ciclos).
          </p>
          {periods ? (
            <p className="tnum text-sm">
              <strong>Antes:</strong>{" "}
              {fmtRange(periods.base.from, periods.base.to)}
              {" · "}
              <strong>Después:</strong>{" "}
              {fmtRange(periods.next.from, periods.next.to)}
            </p>
          ) : (
            suggestion &&
            "problem" in suggestion && (
              <p role="status" className="small">
                {suggestion.problem}
              </p>
            )
          )}
          {periods && (
            <Disclosure title="Cambiar fechas">
              <div className="grid gap-3 sm:grid-cols-2">
                {dateInput("base", "from", "Antes: desde")}
                {dateInput("base", "to", "Antes: hasta")}
                {dateInput("next", "from", "Después: desde")}
                {dateInput("next", "to", "Después: hasta")}
              </div>
              {!valid && (
                <p className="small mt-2 text-muted-foreground">
                  Completa las fechas y revisa que «desde» no sea posterior a
                  «hasta».
                </p>
              )}
            </Disclosure>
          )}
        </>
      )}

      <div className="row">
        <Button
          type="button"
          className="min-h-11"
          disabled={busy || !valid}
          onClick={() => void run()}
        >
          {busy ? "Calculando…" : "Verificar"}
        </Button>
      </div>

      {error && (
        <Callout tone="warn">
          <span role="alert" className="font-medium text-destructive">
            {error}
          </span>
        </Callout>
      )}
      {out && (
        <div className="grid gap-4" aria-live="polite">
          <p className="small muted">
            Calculado en la base, solo lectura
            {out.meta?.source === "live" ? " · datos en vivo" : ""}.
          </p>
          <ComparisonView c={out.c} />
          {renderResult?.(out.c, out.meta)}
        </div>
      )}
    </div>
  );
}
