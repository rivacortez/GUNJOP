/* Hand-rolled SVG charts. One axis per chart, tooltips on hover AND focus, and a
   table view for every chart (ChartFrame). Colors come from CSS tokens so light
   and dark are each chosen, not inverted. */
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
  Panel,
  Src,
} from "./brecha";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { niceTicks } from "../lib/scale";
import type { SourceKey } from "../lib/sources";

/* ---------- shared helpers ---------- */
function useWidth<T extends HTMLElement>(): [
  React.RefObject<T | null>,
  number,
] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(640);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setW(Math.max(260, Math.floor(e.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}
function useTooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const show = (e: React.MouseEvent | React.FocusEvent, content: ReactNode) => {
    if ("clientX" in e) setTip({ x: e.clientX, y: e.clientY, content });
    else {
      const r = (e.target as Element).getBoundingClientRect();
      setTip({ x: r.left + r.width / 2, y: r.top, content });
    }
  };
  const hide = () => setTip(null);
  const node = tip ? (
    <div
      className="tooltip"
      role="status"
      style={{
        left: Math.min(tip.x + 14, window.innerWidth - 310),
        top: Math.max(8, tip.y - 12),
        transform: "translateY(-100%)",
      }}
    >
      {tip.content}
    </div>
  ) : null;
  return { show, hide, node };
}

/* One tab stop per chart: arrow keys, Home and End move between the data marks. */
function useRoving() {
  const [idx, setIdx] = useState(0);
  const onKeyDown = (e: React.KeyboardEvent<SVGSVGElement>, onEscape?: () => void) => {
    if (e.key === "Escape") {
      onEscape?.();
      return;
    }
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(e.key)) return;
    const marks = [...e.currentTarget.querySelectorAll<SVGElement>(".hit")];
    const cur = marks.indexOf(document.activeElement as SVGElement);
    if (cur < 0) return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? marks.length - 1
          : Math.max(0, Math.min(marks.length - 1, cur + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1)));
    setIdx(next);
    marks[next]?.focus();
  };
  return { idx, setIdx, onKeyDown };
}

/** Display name for category labels that come from data keys ("BOTADERO_R7" -> "BOTADERO R7"). */
const displayName = (label: string) => label.replace(/_/g, " ");

/* ---------- frame: title, legend, chart/table toggle ---------- */
export interface LegendItem {
  label: string;
  color?: string;
  kind?: "bar" | "line" | "ref";
}
export interface TableSpec {
  columns: { label: string; numeric?: boolean }[];
  rows: (string | number)[][];
}

export function ChartFrame(props: {
  title: string;
  sub?: ReactNode;
  legend?: LegendItem[];
  table: TableSpec;
  children: ReactNode;
  note?: ReactNode;
  as?: "h2" | "h3";
  src?: SourceKey[];
  /** Controls shown in the header, next to the table toggle (e.g. an indicator select). */
  actions?: ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const id = useId();
  const H = props.as ?? "h3";
  return (
    <Panel role="group" aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <H id={id}>{props.title}</H>
          {props.sub && <div className="sub">{props.sub}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {props.actions}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="no-print -mr-2 text-primary"
          onClick={() => setView(view === "chart" ? "table" : "chart")}
        >
          {view === "chart" ? "Ver tabla" : "Ver gráfico"}
        </Button>
        </div>
      </div>
      {view === "chart" ? (
        <>
          {props.legend && props.legend.length > 0 && (
            <div className="legend" aria-hidden="true">
              {props.legend.map((l) => (
                <span key={l.label}>
                  <span
                    className={`key ${l.kind === "line" ? "line" : l.kind === "ref" ? "ref" : ""}`}
                    style={
                      l.kind === "ref" ? undefined : { background: l.color }
                    }
                  />
                  {l.label}
                </span>
              ))}
            </div>
          )}
          {props.children}
        </>
      ) : (
        <DataTable spec={props.table} caption={props.title} />
      )}
      {props.note && <p className="sub">{props.note}</p>}
      {props.src && <Src k={props.src} />}
    </Panel>
  );
}

export function DataTable({
  spec,
  caption,
}: {
  spec: TableSpec;
  caption?: string;
}) {
  return (
    <div className="table-wrap">
      <Table>
        {caption && <TableCaption className="sr-only">{caption}</TableCaption>}
        <TableHeader>
          <TableRow>
            {spec.columns.map((c) => (
              <TableHead
                key={c.label}
                className={c.numeric ? "n" : undefined}
                scope="col"
              >
                {c.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {spec.rows.map((r, i) => (
            <TableRow key={i}>
              {r.map((v, j) => (
                <TableCell
                  key={j}
                  className={spec.columns[j]?.numeric ? "n" : undefined}
                >
                  {v}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/* ---------- horizontal bars (one or two series) ---------- */
export interface BarRow {
  label: string;
  values: number[];
  /** Optional per-row override of the first series color (e.g. a status). */
  tone?: string;
  note?: string;
}
export function HBars(props: {
  rows: BarRow[];
  series: { name: string; color: string }[];
  format: (v: number) => string;
  ariaLabel: string;
  reference?: { value: number; label: string };
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tip = useTooltip();
  const roving = useRoving();
  const n = props.series.length;
  const bar = n === 1 ? 20 : 14;
  const rowH = n * bar + (n - 1) * 2 + 14;
  const labelW = Math.min(170, Math.round(width * 0.34));
  const valueW = 74;
  const all = props.rows.flatMap((r) => r.values);
  if (props.reference) all.push(props.reference.value);
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const plotW = Math.max(60, width - labelW - valueW - 8);
  const x = (v: number) => labelW + ((v - lo) / (hi - lo || 1)) * plotW;
  const top = props.reference ? 20 : 4;
  const height = top + props.rows.length * rowH + 4;
  return (
    <div className="chart" ref={ref}>
      <svg
        width={width}
        height={height}
        role="group"
        aria-label={props.ariaLabel}
        onKeyDown={(e) => roving.onKeyDown(e, tip.hide)}
      >
        {lo < 0 && (
          <line
            x1={x(0)}
            x2={x(0)}
            y1={top - 4}
            y2={height}
            stroke="var(--axis)"
            strokeWidth={1}
          />
        )}
        {props.rows.map((r, i) => {
          const y0 = top + i * rowH + 7;
          return (
            <g key={r.label}>
              <text
                x={labelW - 10}
                y={y0 + (n * bar + (n - 1) * 2) / 2}
                dominantBaseline="middle"
                textAnchor="end"
              >
                {displayName(r.label).length > 24 && width < 500
                  ? `${displayName(r.label).slice(0, 22)}…`
                  : displayName(r.label)}
              </text>
              {r.values.map((v, j) => {
                const y = y0 + j * (bar + 2);
                const a = x(Math.min(0, v));
                const b = x(Math.max(0, v));
                const w = Math.max(1, b - a);
                const color =
                  j === 0 && r.tone ? r.tone : props.series[j]?.color;
                const radius = Math.min(4, w / 2);
                // Rounded on the data end only.
                const d =
                  v >= 0
                    ? `M${a},${y}h${w - radius}a${radius},${radius} 0 0 1 ${radius},${radius}v${bar - 2 * radius}a${radius},${radius} 0 0 1 -${radius},${radius}h-${w - radius}z`
                    : `M${b},${y}h-${w - radius}a${radius},${radius} 0 0 0 -${radius},${radius}v${bar - 2 * radius}a${radius},${radius} 0 0 0 ${radius},${radius}h${w - radius}z`;
                const content = (
                  <>
                    <b>{r.label}</b>
                    <br />
                    {props.series[j]?.name}: {props.format(v)}
                    {r.note && (
                      <>
                        <br />
                        {r.note}
                      </>
                    )}
                  </>
                );
                return (
                  <g key={j}>
                    <path d={d} fill={color} />
                    <rect
                      className="hit"
                      x={labelW}
                      y={y - 1}
                      width={plotW}
                      height={bar + 2}
                      fill="transparent"
                      tabIndex={i * n + j === roving.idx ? 0 : -1}
                      aria-label={`${displayName(r.label)}, ${props.series[j]?.name}: ${props.format(v)}`}
                      onMouseMove={(e) => tip.show(e, content)}
                      onMouseLeave={tip.hide}
                      onFocus={(e) => {
                        roving.setIdx(i * n + j);
                        tip.show(e, content);
                      }}
                      onBlur={tip.hide}
                    />
                    <text
                      x={b + 6}
                      y={y + bar / 2}
                      dominantBaseline="middle"
                      textAnchor="start"
                      className={j === 0 ? "lbl" : undefined}
                    >
                      {props.format(v)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
        {props.reference && (
          <g>
            <line
              x1={x(props.reference.value)}
              x2={x(props.reference.value)}
              y1={14}
              y2={height}
              stroke="var(--text-secondary)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            <text x={x(props.reference.value)} y={10} textAnchor="middle">
              {props.reference.label}
            </text>
          </g>
        )}
      </svg>
      {tip.node}
    </div>
  );
}

/* ---------- line chart over categories (weeks, hours, deciles) ---------- */
export interface LineSeries {
  name: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
}
export function LineChart(props: {
  categories: string[];
  series: LineSeries[];
  format: (v: number) => string;
  ariaLabel: string;
  target?: { value: number; label: string };
  reference?: { value: number; label: string };
  /** Categories drawn hollow and labelled (e.g. partial weeks). */
  hollow?: boolean[];
  height?: number;
  yMin?: number;
  yMax?: number;
  /** Shade a category band (e.g. the shift-change hours). */
  highlight?: number[];
  /** Visible text label drawn on the highlighted bands. */
  highlightLabel?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tip = useTooltip();
  const [hover, setHover] = useState<number | null>(null);
  const roving = useRoving();
  const height = props.height ?? (props.categories.length <= 8 ? 200 : 240);
  const m = { t: props.highlightLabel ? 26 : 14, r: 16, b: 28, l: 52 };
  const vals = props.series
    .flatMap((s) => s.values)
    .filter((v): v is number => v != null);
  if (props.target) vals.push(props.target.value);
  if (props.reference) vals.push(props.reference.value);
  const ticks = niceTicks(
    props.yMin ?? Math.min(...vals),
    props.yMax ?? Math.max(...vals),
    4,
  );
  const y0 = ticks[0]!;
  const y1 = ticks[ticks.length - 1]!;
  const n = props.categories.length;
  const plotW = width - m.l - m.r;
  const plotH = height - m.t - m.b;
  const step = plotW / Math.max(1, n);
  const x = (i: number) => m.l + step * (i + 0.5);
  const y = (v: number) => m.t + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH;
  const every = Math.max(1, Math.ceil(n / Math.floor(plotW / 54)));
  const refLine = (r: { value: number; label: string }, strong: boolean) => (
    <g>
      <line
        x1={m.l}
        x2={width - m.r}
        y1={y(r.value)}
        y2={y(r.value)}
        stroke={strong ? "var(--good)" : "var(--text-secondary)"}
        strokeWidth={1.5}
        strokeDasharray="5 4"
      />
      <text
        x={width - m.r}
        y={y(r.value) - 5}
        textAnchor="end"
        style={
          strong ? { fill: "var(--good-text)", fontWeight: 600 } : undefined
        }
      >
        {r.label}
      </text>
    </g>
  );
  return (
    <div className="chart" ref={ref}>
      <svg
        width={width}
        height={height}
        role="group"
        aria-label={props.ariaLabel}
        onKeyDown={(e) =>
          roving.onKeyDown(e, () => {
            setHover(null);
            tip.hide();
          })
        }
      >
        {props.highlight?.map((i) => (
          <g key={`h${i}`}>
            <rect
              x={x(i) - step / 2}
              y={m.t}
              width={step}
              height={plotH}
              fill="var(--accent-wash)"
            />
            {props.highlightLabel && (
              <text x={x(i)} y={m.t - 8} textAnchor="middle" className="lbl">
                {props.highlightLabel}
              </text>
            )}
          </g>
        ))}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={m.l}
              x2={width - m.r}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--grid)"
              strokeWidth={1}
            />
            <text
              x={m.l - 8}
              y={y(t)}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {props.format(t)}
            </text>
          </g>
        ))}
        {props.categories.map((c, i) =>
          i % every === 0 ? (
            <text key={c} x={x(i)} y={height - 8} textAnchor="middle">
              {c}
            </text>
          ) : null,
        )}
        {hover != null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={m.t}
            y2={m.t + plotH}
            stroke="var(--foreground)"
            strokeWidth={1}
            strokeOpacity={0.5}
          />
        )}
        {props.reference && refLine(props.reference, false)}
        {props.target && refLine(props.target, true)}
        {props.series.map((s) => {
          let d = "";
          let pen = false;
          s.values.forEach((v, i) => {
            if (v == null) {
              pen = false;
              return;
            }
            d += `${pen ? "L" : "M"}${x(i)},${y(v)}`;
            pen = true;
          });
          let last = -1;
          s.values.forEach((v, i) => {
            if (v != null) last = i;
          });
          return (
            <g key={s.name}>
              {props.series.length > 1 && last >= 0 && (
                <text
                  x={x(last)}
                  y={y(s.values[last]!) - 11}
                  textAnchor={last === n - 1 ? "end" : "middle"}
                  className="lbl"
                >
                  {s.name}
                </text>
              )}
              <path
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "6 4" : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {s.values.map((v, i) =>
                v == null ? null : (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(v)}
                    r={hover === i ? 6 : 4}
                    fill={props.hollow?.[i] ? "var(--surface-1)" : s.color}
                    stroke={s.color}
                    strokeWidth={2}
                  />
                ),
              )}
            </g>
          );
        })}
        {props.categories.map((c, i) => {
          const content = (
            <>
              <b>
                {c}
                {props.hollow?.[i] ? " (semana parcial)" : ""}
              </b>
              {props.series.map((s) => (
                <div key={s.name}>
                  {s.name}:{" "}
                  {s.values[i] == null
                    ? "sin dato"
                    : props.format(s.values[i]!)}
                </div>
              ))}
              {props.target && <div>{props.target.label}</div>}
            </>
          );
          const label = `${c}: ${props.series.map((s) => `${s.name} ${s.values[i] == null ? "sin dato" : props.format(s.values[i]!)}`).join(", ")}`;
          return (
            <rect
              key={c}
              className="hit"
              x={x(i) - step / 2}
              y={m.t}
              width={step}
              height={plotH}
              fill="transparent"
              tabIndex={i === roving.idx ? 0 : -1}
              aria-label={label}
              onMouseMove={(e) => {
                setHover(i);
                tip.show(e, content);
              }}
              onMouseLeave={() => {
                setHover(null);
                tip.hide();
              }}
              onFocus={(e) => {
                roving.setIdx(i);
                setHover(i);
                tip.show(e, content);
              }}
              onBlur={() => {
                setHover(null);
                tip.hide();
              }}
            />
          );
        })}
      </svg>
      {tip.node}
    </div>
  );
}
