"""Build a self-contained local HTML explorer from the CSVs in data/raw/.

Output: data/explorer/index.html (gitignored: it embeds confidential raw data).
Usage:  python -I tools/build_explorer.py
No network access and no third-party packages: stdlib only.
"""

import csv
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "explorer" / "index.html"

NUMERIC = {"ciclo_id", "toneladas", "toneladas_reales"}


def read_csv(name):
    with open(RAW / name, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def to_num(v):
    if v is None or v == "":
        return None
    try:
        return float(v) if "." in v or "e" in v.lower() else int(v)
    except ValueError:
        return v


def main():
    ciclos = read_csv("ciclos.csv")
    cols = list(ciclos[0].keys())
    rows = [
        [to_num(r[c]) if c in NUMERIC else (r[c] if r[c] != "" else None) for c in cols]
        for r in ciclos
    ]
    tele = read_csv("telemetria_resumen_camion.csv")
    esquema = read_csv("esquema.csv")

    data = {
        "ciclos": {"cols": cols, "rows": rows},
        "telemetria": tele,
        "esquema": esquema,
    }
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(
        "</", "<\\/"
    )
    html = TEMPLATE.replace("__DATA__", payload)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"OK -> {OUT} ({OUT.stat().st_size / 1024:.0f} KB, {len(rows)} cycles)")


TEMPLATE = r"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Explorador local · Reto acarreo</title>
<style>
.viz-root {
  color-scheme: light;
  --plane: #f9f9f9; --surface-1: #ffffff;
  --text-primary: #191919; --text-secondary: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --border: rgba(11,11,11,0.10);
  --series-1: #257de0; --series-2: #f47230;
  --warning: #fbb315; --critical: #dc3c3d;
  --wash: rgba(37,125,224,0.08);
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme="light"])) .viz-root {
    color-scheme: dark;
    --plane: #0b0b0b; --surface-1: #191919;
    --text-primary: #efefef; --text-secondary: #9c9c9c;
    --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
    --series-1: #338ced; --series-2: #e76624;
    --wash: rgba(51,140,237,0.12);
  }
}
:root[data-theme="dark"] .viz-root {
  color-scheme: dark;
  --plane: #0b0b0b; --surface-1: #191919;
  --text-primary: #efefef; --text-secondary: #9c9c9c;
  --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
  --series-1: #338ced; --series-2: #e76624;
  --wash: rgba(51,140,237,0.12);
}
* { box-sizing: border-box; }
body { margin: 0; }
.viz-root { background: var(--plane); color: var(--text-primary); min-height: 100vh;
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; padding: 24px; }
.wrap { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.wrap > *, .grid2 > * { min-width: 0; }
header h1 { font-size: 22px; margin: 0 0 4px; font-weight: 650; }
header p { margin: 0; color: var(--text-secondary); }
.notice { border: 1px solid var(--border); background: var(--surface-1); border-radius: 10px;
  padding: 10px 14px; color: var(--text-secondary); }
.notice strong { color: var(--text-primary); }
.filters { display: flex; gap: 12px; flex-wrap: wrap; align-items: end;
  position: sticky; top: 0; z-index: 5; background: var(--plane); padding: 8px 0; }
.filters label { display: grid; gap: 4px; font-size: 12px; color: var(--text-secondary); }
select, input, button { font: inherit; color: var(--text-primary); background: var(--surface-1);
  border: 1px solid var(--border); border-radius: 8px; padding: 6px 10px; }
button { cursor: pointer; }
button:disabled { opacity: .4; cursor: default; }
.card { background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; }
.card h2 { font-size: 16px; margin: 0 0 2px; font-weight: 650; }
.card .sub { margin: 0 0 12px; color: var(--text-secondary); font-size: 13px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.tile { background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
.tile .k { font-size: 12px; color: var(--text-secondary); }
.tile .v { font-size: 26px; font-weight: 650; margin-top: 2px; }
.tile .d { font-size: 12px; color: var(--text-secondary); }
.grid2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
@media (max-width: 900px) { .grid2 { grid-template-columns: 1fr; } }
svg { display: block; width: 100%; height: auto; overflow: visible; }
svg text { fill: var(--text-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
svg .lbl { fill: var(--text-primary); font-weight: 600; }
.legend { display: flex; gap: 16px; font-size: 12px; color: var(--text-secondary); margin-bottom: 6px; }
.legend i { display: inline-block; width: 14px; height: 3px; border-radius: 2px; vertical-align: middle; margin-right: 6px; }
table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
th { color: var(--text-secondary); font-weight: 600; position: sticky; top: 0; background: var(--surface-1); }
td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
.scroll { overflow: auto; max-height: 520px; border: 1px solid var(--grid); border-radius: 8px; }
.flag { font-weight: 600; }
.flag.crit::before { content: "▲ "; color: var(--critical); }
.flag.warn::before { content: "● "; color: var(--warning); }
details summary { cursor: pointer; color: var(--text-secondary); font-size: 12.5px; margin-top: 10px; }
ul.issues { margin: 0; padding-left: 18px; }
ul.issues li { margin: 6px 0; }
code { font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
.pager { display: flex; gap: 8px; align-items: center; margin-top: 10px; color: var(--text-secondary); font-size: 12.5px; }
#tip { position: fixed; pointer-events: none; z-index: 20; background: var(--surface-1); color: var(--text-primary);
  border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 12px;
  box-shadow: 0 4px 16px rgba(0,0,0,.12); display: none; max-width: 280px; }
#tip b { font-weight: 650; }
.hit:focus { outline: none; }
.hit:focus-visible + .mark, .hit:hover + .mark { opacity: .8; }
</style>
</head>
<body>
<div class="viz-root">
<div class="wrap">
  <header>
    <h1>Explorador local · Reto acarreo</h1>
    <p>Base de datos del reto · 2026-08-15 → 2026-09-14 · lectura de solo consulta</p>
  </header>
  <div class="notice"><strong>Archivo local con datos confidenciales.</strong> Vive en <code>data/</code>, que está en <code>.gitignore</code>. No lo subas al repo ni lo publiques.</div>

  <div class="filters">
    <label>Camión <select id="f-camion"></select></label>
    <label>Turno <select id="f-turno"><option value="*">Todos</option><option value="A">A</option><option value="B">B</option></select></label>
  </div>

  <div class="tiles" id="tiles"></div>

  <section class="card">
    <h2>Distribución de la carga real por viaje</h2>
    <p class="sub">Toneladas reales por ciclo (bins de 2 t). Líneas: promedio registrado, 110 % y 120 % de ese registro (regla 10/10/20 de Caterpillar).</p>
    <div id="hist"></div>
    <details><summary>Ver como tabla</summary><div class="scroll" id="hist-table" style="max-height:260px"></div></details>
  </section>

  <section class="card">
    <h2>Toneladas por día: registradas vs reales</h2>
    <p class="sub">Suma diaria según la hora de llegada al carguío. La brecha entre las dos líneas es lo que el registro no ve.</p>
    <div class="legend"><span><i style="background:var(--series-1)"></i>Reales</span><span><i style="background:var(--series-2)"></i>Registradas</span></div>
    <div id="daily"></div>
    <details><summary>Ver como tabla</summary><div class="scroll" id="daily-table" style="max-height:260px"></div></details>
  </section>

  <div class="grid2">
    <section class="card">
      <h2>% de cargas sobre 110 % por camión</h2>
      <p class="sub">La regla 10/10/20 permite como máximo 10 % (línea). Respeta el filtro de turno.</p>
      <div id="bytruck"></div>
      <details><summary>Ver como tabla</summary><div id="bytruck-table"></div></details>
    </section>
    <section class="card">
      <h2>% de cargas sobre 110 % por pala</h2>
      <p class="sub">Siguiente prueba: si varía mucho entre palas, es comportamiento de carguío, no calibración.</p>
      <div id="bypala"></div>
      <details><summary>Ver como tabla</summary><div id="bypala-table"></div></details>
    </section>
  </div>

  <section class="card">
    <h2>Calidad de datos</h2>
    <p class="sub">Problemas detectados en la primera pasada. Conteos calculados sobre el filtro actual donde aplica.</p>
    <ul class="issues" id="issues"></ul>
  </section>

  <section class="card">
    <h2>Telemetría · resumen por camión</h2>
    <p class="sub">2.26 M lecturas en el servidor (no se descargaron completas: 281 MB). Resumen agregado en la base.</p>
    <div class="scroll" id="tele"></div>
  </section>

  <section class="card">
    <h2>Ciclos · datos crudos</h2>
    <p class="sub">Las 8,747 filas de <code>ciclos</code>, con la diferencia real − registrada calculada. Respeta los filtros.</p>
    <div class="filters" style="position:static;padding:0 0 10px">
      <label>Buscar (operador, pala, frente, descarga) <input id="q" placeholder="ej. PH01" size="28"></label>
      <label>Ordenar <select id="sort"><option value="id">ciclo_id</option><option value="delta_desc">diferencia ↓</option><option value="delta_asc">diferencia ↑</option></select></label>
    </div>
    <div class="scroll" id="raw"></div>
    <div class="pager"><button id="prev">← Anterior</button><span id="pageinfo"></span><button id="next">Siguiente →</button></div>
  </section>

  <section class="card">
    <h2>Esquema</h2>
    <p class="sub">Columnas de las dos tablas del servidor.</p>
    <div id="schema"></div>
  </section>
</div>
<div id="tip" role="tooltip"></div>
</div>

<script id="data" type="application/json">__DATA__</script>
<script>
"use strict";
const D = JSON.parse(document.getElementById("data").textContent);
const C = D.ciclos.cols, ROWS = D.ciclos.rows;
const I = Object.fromEntries(C.map((c, i) => [c, i]));
const NF1 = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const NF0 = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
const f1 = v => v == null ? "—" : NF1.format(v), f0 = v => v == null ? "—" : NF0.format(v);
const pct = v => v == null || isNaN(v) ? "—" : NF1.format(v) + " %";
const esc = s => String(s ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const SVGNS = "http://www.w3.org/2000/svg";
const state = { camion: "*", turno: "*", page: 0, q: "", sort: "id" };

// ---------- tooltip ----------
const tip = document.getElementById("tip");
function showTip(html, x, y) {
  tip.innerHTML = html; tip.style.display = "block";
  const r = tip.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  tip.style.left = left + "px"; tip.style.top = top + "px";
}
function hideTip() { tip.style.display = "none"; }
function bindTip(el, htmlFn) {
  el.addEventListener("mousemove", e => showTip(htmlFn(), e.clientX, e.clientY));
  el.addEventListener("mouseleave", hideTip);
  el.addEventListener("focus", () => { const b = el.getBoundingClientRect(); showTip(htmlFn(), b.right, b.top); });
  el.addEventListener("blur", hideTip);
}

// ---------- data helpers ----------
function filtered(ignoreCamion = false) {
  return ROWS.filter(r =>
    (ignoreCamion || state.camion === "*" || r[I.camion] === state.camion) &&
    (state.turno === "*" || r[I.turno] === state.turno));
}
function stats(rows) {
  const v = rows.filter(r => r[I.toneladas_reales] != null && r[I.toneladas] != null);
  const sumReg = v.reduce((a, r) => a + r[I.toneladas], 0);
  const sumReal = v.reduce((a, r) => a + r[I.toneladas_reales], 0);
  const o110 = v.filter(r => r[I.toneladas_reales] > 1.1 * r[I.toneladas]).length;
  const o120 = v.filter(r => r[I.toneladas_reales] > 1.2 * r[I.toneladas]).length;
  return { n: rows.length, nv: v.length, sumReg, sumReal, delta: sumReal - sumReg,
    meanReg: v.length ? sumReg / v.length : null, meanReal: v.length ? sumReal / v.length : null,
    p110: v.length ? 100 * o110 / v.length : null, p120: v.length ? 100 * o120 / v.length : null };
}
function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) { const k = r[I[key]] ?? "(vacío)"; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
}
function niceTicks(min, max, count = 5) {
  const span = max - min || 1, raw = span / count, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => span / s <= count) || mag * 10;
  const out = [], end = Math.ceil(max / step - 1e-9) * step;
  for (let t = Math.ceil(min / step) * step; t <= end + 1e-9; t += step) out.push(+t.toFixed(10));
  return out;
}
function svgEl(tag, attrs, parent) {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(el);
  return el;
}
// bar with 4px rounded top, square on the baseline
function barPath(x, y, w, h, r = 4) {
  if (h <= 0 || w <= 0) return "";
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function table(headers, rows, numericCols = []) {
  return `<table><thead><tr>${headers.map((h, i) => `<th class="${numericCols.includes(i) ? "n" : ""}">${esc(h)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${numericCols.includes(i) ? "n" : ""}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

// ---------- tiles ----------
function renderTiles() {
  const s = stats(filtered());
  const pctDelta = s.sumReg ? 100 * s.delta / s.sumReg : null;
  const tiles = [
    ["Ciclos", f0(s.n), `${f0(s.nv)} con toneladas reales`],
    ["Promedio registrado", f1(s.meanReg) + " t", "columna toneladas"],
    ["Promedio real", f1(s.meanReal) + " t", "columna toneladas_reales"],
    ["Toneladas sin registrar", f0(s.delta) + " t", `${pct(pctDelta)} sobre lo registrado`],
    ["Cargas sobre 110 %", pct(s.p110), "la regla permite 10 %"],
    ["Cargas sobre 120 %", pct(s.p120), "la regla permite 0 %"],
  ];
  document.getElementById("tiles").innerHTML = tiles.map(([k, v, d]) =>
    `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d}</div></div>`).join("");
}

// ---------- histogram ----------
function renderHist() {
  const rows = filtered().filter(r => r[I.toneladas_reales] != null);
  const host = document.getElementById("hist"); host.innerHTML = "";
  if (!rows.length) { host.textContent = "Sin datos para este filtro."; return; }
  const vals = rows.map(r => r[I.toneladas_reales]).sort((a, b) => a - b);
  const q = p => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
  const meanReg = stats(rows).meanReg;
  const BIN = 2;
  const lo = Math.floor(Math.min(q(0.005), meanReg - 4) / BIN) * BIN;
  const hi = Math.ceil(Math.max(q(0.995), 1.2 * meanReg + 4) / BIN) * BIN;
  const nb = Math.round((hi - lo) / BIN), bins = Array(nb).fill(0);
  let under = 0, over = 0;
  for (const v of vals) { if (v < lo) under++; else if (v >= hi) over++; else bins[Math.floor((v - lo) / BIN)]++; }
  const W = 1100, H = 320, m = { t: 44, r: 48, b: 36, l: 48 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Histograma de toneladas reales" }, host);
  const maxC = Math.max(...bins), yT = niceTicks(0, maxC, 4), yMax = yT[yT.length - 1];
  const x = v => m.l + (v - lo) / (hi - lo) * pw, y = c => m.t + ph - c / yMax * ph;
  for (const t of yT) {
    svgEl("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: t === 0 ? "var(--axis)" : "var(--grid)", "stroke-width": 1 }, svg);
    svgEl("text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end" }, svg).textContent = f0(t);
  }
  for (const t of niceTicks(lo, hi, 12)) svgEl("text", { x: x(t), y: H - m.b + 18, "text-anchor": "middle" }, svg).textContent = f0(t);
  svgEl("text", { x: m.l + pw / 2, y: H - 4, "text-anchor": "middle" }, svg).textContent = "toneladas reales por ciclo";
  const bw = pw / nb;
  bins.forEach((c, i) => {
    const x0 = m.l + i * bw, a = lo + i * BIN, b = a + BIN;
    const g = svgEl("g", {}, svg);
    const hit = svgEl("rect", { class: "hit", x: x0, y: m.t, width: bw, height: ph, fill: "transparent", tabindex: 0 }, g);
    svgEl("path", { class: "mark", d: barPath(x0 + 1, y(c), bw - 2, m.t + ph - y(c)), fill: "var(--series-1)" }, g);
    bindTip(hit, () => `<b>${f0(a)}–${f0(b)} t</b><br>${f0(c)} ciclos (${pct(100 * c / vals.length)})`);
  });
  const refs = [[meanReg, "registro " + f1(meanReg), "var(--text-secondary)"],
                [1.1 * meanReg, "110 %", "var(--warning)"], [1.2 * meanReg, "120 %", "var(--critical)"]];
  refs.forEach(([v, label, col], k) => {
    svgEl("line", { x1: x(v), x2: x(v), y1: m.t - 6, y2: m.t + ph, stroke: col, "stroke-width": 2 }, svg);
    const t = svgEl("text", { x: x(v) + 5, y: m.t - 10 + (k % 2 ? 0 : 0), class: "lbl" }, svg); t.textContent = label;
  });
  const note = svgEl("text", { x: m.l, y: 12, "text-anchor": "start" }, svg);
  note.textContent = (under || over) ? `fuera de rango: ${under} < ${lo} t · ${over} ≥ ${hi} t` : "";
  document.getElementById("hist-table").innerHTML = table(["Desde (t)", "Hasta (t)", "Ciclos"],
    bins.map((c, i) => [f0(lo + i * BIN), f0(lo + (i + 1) * BIN), f0(c)]).filter(r => r[2] !== "0"), [0, 1, 2]);
}

// ---------- daily lines ----------
function renderDaily() {
  const rows = filtered().filter(r => r[I.toneladas_reales] != null && r[I.llega_carguio]);
  const host = document.getElementById("daily"); host.innerHTML = "";
  const byDay = new Map();
  for (const r of rows) {
    const d = r[I.llega_carguio].slice(0, 10);
    const o = byDay.get(d) || { reg: 0, real: 0, n: 0 };
    o.reg += r[I.toneladas]; o.real += r[I.toneladas_reales]; o.n++; byDay.set(d, o);
  }
  const days = [...byDay.keys()].sort(), pts = days.map(d => ({ d, ...byDay.get(d) }));
  if (!pts.length) { host.textContent = "Sin datos para este filtro."; return; }
  const W = 1100, H = 300, m = { t: 16, r: 110, b: 36, l: 64 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Toneladas por día" }, host);
  const yT = niceTicks(0, Math.max(...pts.map(p => p.real)), 4), yMax = yT[yT.length - 1];
  const x = i => m.l + (pts.length === 1 ? pw / 2 : i / (pts.length - 1) * pw), y = v => m.t + ph - v / yMax * ph;
  for (const t of yT) {
    svgEl("line", { x1: m.l, x2: m.l + pw, y1: y(t), y2: y(t), stroke: t === 0 ? "var(--axis)" : "var(--grid)" }, svg);
    svgEl("text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end" }, svg).textContent = f0(t);
  }
  pts.forEach((p, i) => { if (i % 3 === 0) svgEl("text", { x: x(i), y: H - m.b + 18, "text-anchor": "middle" }, svg).textContent = p.d.slice(5); });
  const line = key => pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p[key])}`).join("");
  svgEl("path", { d: line("reg"), fill: "none", stroke: "var(--series-2)", "stroke-width": 2, "stroke-linejoin": "round" }, svg);
  svgEl("path", { d: line("real"), fill: "none", stroke: "var(--series-1)", "stroke-width": 2, "stroke-linejoin": "round" }, svg);
  const last = pts.length - 1;
  svgEl("text", { x: x(last) + 8, y: y(pts[last].real) - 2, class: "lbl" }, svg).textContent = "Reales";
  svgEl("text", { x: x(last) + 8, y: y(pts[last].reg) + 12, class: "lbl" }, svg).textContent = "Registradas";
  const cross = svgEl("line", { y1: m.t, y2: m.t + ph, stroke: "var(--axis)", "stroke-width": 1, visibility: "hidden" }, svg);
  const dots = ["series-1", "series-2"].map(s => svgEl("circle", { r: 4, fill: `var(--${s})`, stroke: "var(--surface-1)", "stroke-width": 2, visibility: "hidden" }, svg));
  const overlay = svgEl("rect", { x: m.l, y: m.t, width: pw, height: ph, fill: "transparent" }, svg);
  overlay.addEventListener("mousemove", e => {
    const b = svg.getBoundingClientRect(), sx = (e.clientX - b.left) / b.width * W;
    const i = Math.max(0, Math.min(last, Math.round((sx - m.l) / pw * last))), p = pts[i];
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    dots[0].setAttribute("cx", x(i)); dots[0].setAttribute("cy", y(p.real));
    dots[1].setAttribute("cx", x(i)); dots[1].setAttribute("cy", y(p.reg));
    dots.forEach(d => d.setAttribute("visibility", "visible"));
    showTip(`<b>${p.d}</b> · ${f0(p.n)} ciclos<br>Reales: ${f0(p.real)} t<br>Registradas: ${f0(p.reg)} t<br>Diferencia: ${f0(p.real - p.reg)} t (${pct(100 * (p.real - p.reg) / p.reg)})`, e.clientX, e.clientY);
  });
  overlay.addEventListener("mouseleave", () => { cross.setAttribute("visibility", "hidden"); dots.forEach(d => d.setAttribute("visibility", "hidden")); hideTip(); });
  document.getElementById("daily-table").innerHTML = table(["Día", "Ciclos", "Registradas (t)", "Reales (t)", "Diferencia (t)"],
    pts.map(p => [p.d, f0(p.n), f0(p.reg), f0(p.real), f0(p.real - p.reg)]), [1, 2, 3, 4]);
}

// ---------- category bars ----------
function renderBars(hostId, tableId, key, ignoreCamion, sortDesc) {
  const host = document.getElementById(hostId); host.innerHTML = "";
  let groups = [...groupBy(filtered(ignoreCamion), key)].map(([k, rs]) => ({ k, ...stats(rs) })).filter(g => g.nv > 0);
  groups.sort(sortDesc ? (a, b) => b.p110 - a.p110 : (a, b) => String(a.k).localeCompare(String(b.k)));
  const W = 540, H = 280, m = { t: 20, r: 44, b: 40, l: 40 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Porcentaje de cargas sobre 110 %" }, host);
  const yMax = 100, y = v => m.t + ph - v / yMax * ph;
  for (const t of [0, 25, 50, 75, 100]) {
    svgEl("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: t === 0 ? "var(--axis)" : "var(--grid)" }, svg);
    svgEl("text", { x: m.l - 6, y: y(t) + 4, "text-anchor": "end" }, svg).textContent = t + "%";
  }
  const slot = pw / groups.length, bw = Math.min(44, slot * 0.6);
  groups.forEach((g, i) => {
    const cx = m.l + slot * i + slot / 2, gEl = svgEl("g", {}, svg);
    const hit = svgEl("rect", { class: "hit", x: m.l + slot * i, y: m.t, width: slot, height: ph, fill: "transparent", tabindex: 0 }, gEl);
    svgEl("path", { class: "mark", d: barPath(cx - bw / 2, y(g.p110), bw, y(0) - y(g.p110)), fill: "var(--series-1)" }, gEl);
    svgEl("text", { x: cx, y: H - m.b + 16, "text-anchor": "middle" }, svg).textContent = g.k;
    bindTip(hit, () => `<b>${esc(g.k)}</b> · ${f0(g.nv)} ciclos<br>Sobre 110 %: ${pct(g.p110)}<br>Sobre 120 %: ${pct(g.p120)}<br>Real prom.: ${f1(g.meanReal)} t · registro ${f1(g.meanReg)} t`);
  });
  svgEl("line", { x1: m.l, x2: W - m.r, y1: y(10), y2: y(10), stroke: "var(--warning)", "stroke-width": 2 }, svg);
  svgEl("text", { x: W - m.r + 6, y: y(10) + 4, "text-anchor": "start", class: "lbl" }, svg).textContent = "10 %";
  document.getElementById(tableId).innerHTML = table([key, "Ciclos", "Real prom. (t)", "> 110 %", "> 120 %"],
    groups.map(g => [esc(g.k), f0(g.nv), f1(g.meanReal), pct(g.p110), pct(g.p120)]), [1, 2, 3, 4]);
}

// ---------- quality ----------
function renderIssues() {
  const rows = filtered();
  const blank = k => rows.filter(r => r[I[k]] == null || String(r[I[k]]).trim() === "").length;
  const frentes = new Set(ROWS.map(r => r[I.frente]).filter(Boolean));
  const norm = new Set([...frentes].map(f => f.replace(/[-_\s]/g, "")));
  const items = [
    ["crit", `ID de camión distinto entre tablas: <code>CA01</code> en <code>ciclos</code> y <code>CA-01</code> en <code>telemetria</code>. Hay que normalizar antes de cruzarlas.`],
    ["crit", `<code>combustible</code> no es nivel de tanque: llega a millones. Parece un contador acumulado con saltos (el mismo máximo 11,344,55x aparece en CA-01 y CA-24).`],
    ["warn", `<code>cota</code> está vacía en CA-13 y CA-23, y es negativa en otros camiones (mínimo −1,926).`],
    ["warn", `<code>caudal</code> negativo en CA-13 (−103.6) y un pico de 523.5 en CA-23.`],
    ["warn", `Frecuencia de telemetría muy distinta: 3.3 s (CA-13) frente a 46.3 s (CA-03).`],
    ["warn", `<code>frente</code> con variantes de escritura: ${frentes.size} nombres distintos que se reducen a ${norm.size} al quitar guiones y espacios.`],
    ["warn", `En el filtro actual: ${f0(blank("frente"))} ciclos sin frente, ${f0(blank("operador"))} sin operador y ${f0(blank("toneladas_reales"))} sin toneladas reales.`],
  ];
  document.getElementById("issues").innerHTML = items.map(([lvl, t]) => `<li><span class="flag ${lvl}"></span>${t}</li>`).join("");
}

// ---------- telemetry & schema ----------
function renderTele() {
  const cols = ["camion", "n", "seg_entre_lecturas", "vel_prom", "vel_max", "caudal_min", "caudal_prom", "caudal_max", "comb_min", "comb_max", "cota_min", "cota_max", "cota_nulos", "caudal_nulos"];
  const INT = new Set(["n", "cota_min", "cota_max", "cota_nulos", "caudal_nulos"]);
  const fmt = (v, c) => v === "" || v == null ? "—" : (isNaN(+v) ? esc(v) : (INT.has(c) ? NF0 : NF1).format(+v));
  document.getElementById("tele").innerHTML = table(cols, D.telemetria.map(r => cols.map((c, i) => i === 0 ? esc(r[c]) : fmt(r[c], c))), cols.map((_, i) => i).slice(1));
}
function renderSchema() {
  document.getElementById("schema").innerHTML = table(["Tabla", "Columna", "Tipo"], D.esquema.map(r => [esc(r.tabla), `<code>${esc(r.columna)}</code>`, esc(r.tipo)]));
}

// ---------- raw table ----------
const PAGE = 100;
function renderRaw() {
  const q = state.q.trim().toUpperCase();
  let rows = filtered();
  if (q) rows = rows.filter(r => ["operador", "pala", "frente", "descarga", "carguio"].some(k => String(r[I[k]] ?? "").toUpperCase().includes(q)));
  const delta = r => r[I.toneladas_reales] == null ? null : r[I.toneladas_reales] - r[I.toneladas];
  if (state.sort !== "id") {
    const dir = state.sort === "delta_desc" ? -1 : 1;
    rows = rows.slice().sort((a, b) => (delta(a) ?? -1e9 * dir) * dir - (delta(b) ?? -1e9 * dir) * dir);
  }
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  state.page = Math.min(state.page, pages - 1);
  const slice = rows.slice(state.page * PAGE, (state.page + 1) * PAGE);
  const head = ["ciclo_id", "camion", "operador", "turno", "pala", "carguio", "frente", "descarga", "toneladas", "toneladas_reales", "diferencia", "llega_carguio", "fin"];
  document.getElementById("raw").innerHTML = table(head, slice.map(r => [
    r[I.ciclo_id], esc(r[I.camion]), esc(r[I.operador] ?? "—"), esc(r[I.turno]), esc(r[I.pala]), esc(r[I.carguio]),
    esc(r[I.frente] ?? "—"), esc(r[I.descarga]), f1(r[I.toneladas]), f1(r[I.toneladas_reales]), f1(delta(r)),
    esc((r[I.llega_carguio] || "").slice(0, 19)), esc((r[I.fin] || "").slice(0, 19))]), [0, 8, 9, 10]);
  document.getElementById("pageinfo").textContent = `Página ${state.page + 1} de ${pages} · ${f0(rows.length)} filas`;
  document.getElementById("prev").disabled = state.page === 0;
  document.getElementById("next").disabled = state.page >= pages - 1;
}

// ---------- wiring ----------
function renderAll() {
  renderTiles(); renderHist(); renderDaily();
  renderBars("bytruck", "bytruck-table", "camion", true, false);
  renderBars("bypala", "bypala-table", "pala", false, true);
  renderIssues(); renderRaw();
}
const camSel = document.getElementById("f-camion");
camSel.innerHTML = `<option value="*">Todos</option>` + [...new Set(ROWS.map(r => r[I.camion]))].sort().map(c => `<option>${esc(c)}</option>`).join("");
camSel.onchange = e => { state.camion = e.target.value; state.page = 0; renderAll(); };
document.getElementById("f-turno").onchange = e => { state.turno = e.target.value; state.page = 0; renderAll(); };
document.getElementById("q").oninput = e => { state.q = e.target.value; state.page = 0; renderRaw(); };
document.getElementById("sort").onchange = e => { state.sort = e.target.value; state.page = 0; renderRaw(); };
document.getElementById("prev").onclick = () => { state.page--; renderRaw(); };
document.getElementById("next").onclick = () => { state.page++; renderRaw(); };
renderTele(); renderSchema(); renderAll();
</script>
</body>
</html>
"""

if __name__ == "__main__":
    main()
