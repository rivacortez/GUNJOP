/* Records each walkthrough scene as its own Playwright video, paced to the narration.
   Against the live API only GETs and POST /api/v1/discoveries/ask (asking the agent) go through; every other
   non-GET request is aborted and counted. Never clicks Aprobar propuesta / Pedir cambios / Pedir más
   evidencia / Descartar / Analizar periodo; those are only hovered.
   SKIP_ASK=1 skips the two asks of s3 (they call OpenAI: at most 3 asks in total, so record s3 once).

   Usage: node tools/record.mjs <scratch-dir> [sceneId ...]
   Needs <scratch-dir>/voice/durations.json (tools/tts.py). Writes <scratch-dir>/rec/<scene>.webm + .json */
import { createRequire } from "node:module";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";

const { chromium } = createRequire("C:/yo/tecnical-interview/app/package.json")(
  "playwright",
);
const APP = "http://127.0.0.1:4173";
const API_ORIGIN = "http://127.0.0.1:8000";
const ZOOM = 4 / 3; // layout like 1440 wide, rendered natively at 1920x1080 (crisp text)
const GAP_MS = 250; // silence between sentences (must match build.py)
const TAIL_MS = 600;

const SCRATCH = process.argv[2];
const only = process.argv.slice(3);
const scenes = JSON.parse(
  readFileSync(new URL("./scenes.json", import.meta.url), "utf8"),
).scenes;
const dur = JSON.parse(
  readFileSync(join(SCRATCH, "voice", "durations.json"), "utf8"),
);
const REC = join(SCRATCH, "rec");
mkdirSync(REC, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const CURSOR_SCRIPT = () => {
  const mk = () => {
    if (document.getElementById("__cur")) return;
    const c = document.createElement("div");
    c.id = "__cur";
    c.innerHTML =
      '<div style="position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;background:rgba(30,90,200,.22);border:2px solid rgba(30,90,200,.55)"></div><svg style="position:relative" width="30" height="30" viewBox="0 0 24 24"><path d="M3 2 L3 19 L7.5 14.8 L10.6 21.5 L13.4 20.2 L10.3 13.6 L16.5 13.4 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    c.style.cssText =
      "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));";
    const ring = document.createElement("div");
    ring.id = "__ring";
    ring.style.cssText =
      "position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid rgba(30,90,200,.75);background:rgba(30,90,200,.18);z-index:2147483646;pointer-events:none;opacity:0;transform:translate(-100px,-100px) scale(.4);";
    document.documentElement.append(ring, c);
    addEventListener(
      "mousemove",
      (e) => {
        c.style.transform = `translate(${e.clientX / window.__ZOOM}px,${e.clientY / window.__ZOOM}px)`;
        window.__mx = e.clientX;
        window.__my = e.clientY;
      },
      true,
    );
    addEventListener(
      "mousedown",
      (e) => {
        ring.style.transition = "none";
        ring.style.transform = `translate(${e.clientX / window.__ZOOM}px,${e.clientY / window.__ZOOM}px) scale(.4)`;
        ring.style.opacity = "1";
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            ring.style.transition =
              "transform .45s ease-out, opacity .45s ease-out";
            ring.style.transform = `translate(${e.clientX / window.__ZOOM}px,${e.clientY / window.__ZOOM}px) scale(1.5)`;
            ring.style.opacity = "0";
          }),
        );
      },
      true,
    );
  };
  const z = (zoom) => {
    document.documentElement.style.zoom = String(zoom);
  };
  const init = () => {
    z(window.__ZOOM);
    // svh/vh units are not divided by the CSS zoom: shrink them so the sidebar footer ("Datos en vivo") stays on screen.
    const st = document.createElement("style");
    st.textContent = `.h-svh{height:calc(100svh / ${window.__ZOOM}) !important}.lg\\:min-h-svh{min-height:calc(100svh / ${window.__ZOOM}) !important}`;
    document.head.append(st);
    mk();
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
};

async function newScene(browser, id, storageState) {
  rmSync(join(REC, "tmp-" + id), { recursive: true, force: true }); // stale videos from failed runs
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: {
      dir: join(REC, "tmp-" + id),
      size: { width: 1920, height: 1080 },
    },
    ...(storageState ? { storageState } : {}),
  });
  const blocked = [];
  const asks = [];
  await ctx.route(
    (u) => u.origin === API_ORIGIN,
    (route) => {
      const m = route.request().method();
      if (m === "POST" && new URL(route.request().url()).pathname === "/api/v1/discoveries/ask") {
        asks.push(route.request().url());
        return route.continue();
      }
      if (m !== "GET") {
        blocked.push(`${m} ${route.request().url()}`);
        return route.abort();
      }
      return route.continue();
    },
  );
  await ctx.addInitScript(`window.__ZOOM = ${ZOOM};`);
  await ctx.addInitScript(CURSOR_SCRIPT);
  const t0 = Date.now();
  const page = await ctx.newPage();
  return { ctx, page, blocked, asks, t0 };
}

async function waitLoaded(page) {
  await page.waitForFunction(
    () => !document.body.innerText.includes("Cargando datos"),
    null,
    { timeout: 40000 },
  );
  await page.getByText("Datos en vivo").first().waitFor({ timeout: 40000 });
  await sleep(700);
}

/* ---------- motion helpers ---------- */
const pos = new WeakMap();
async function glideXY(page, x, y, ms) {
  const from = pos.get(page) ?? { x: 960, y: 540 };
  const start = Date.now();
  for (;;) {
    const t = Math.min(1, (Date.now() - start) / ms);
    const e = ease(t);
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
    if (t >= 1) break;
    await sleep(10);
  }
  pos.set(page, { x, y });
}
async function box(loc) {
  try {
    await loc.first().waitFor({ state: "attached", timeout: 4000 });
    const h = loc.first();
    const b = await h.boundingBox();
    if (!b) return b;
    // Tighten block-level boxes to the text they hold, so the cursor lands on the words, not the empty row.
    try {
      const m = await h.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const t = r.getBoundingClientRect();
        const e = el.getBoundingClientRect();
        return { rx: t.x, ry: t.y, rw: t.width, rh: t.height, ex: e.x, ey: e.y, ew: e.width };
      });
      if (m.rw > 2 && m.ew > 0) {
        const s = b.width / m.ew;
        return { x: b.x + (m.rx - m.ex) * s, y: b.y + (m.ry - m.ey) * s, width: m.rw * s, height: m.rh * s };
      }
    } catch {}
    return b;
  } catch {
    console.warn("  ! locator not found:", loc.toString());
    return null;
  }
}
async function smoothScroll(page, dy, ms) {
  await page.evaluate(
    ([dy, ms]) =>
      new Promise((res) => {
        const el = document.scrollingElement;
        const y0 = el.scrollTop;
        const s = performance.now();
        const e = (t) =>
          t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const tick = (n) => {
          const t = Math.min(1, (n - s) / ms);
          el.scrollTop = y0 + dy * e(t);
          t < 1 ? requestAnimationFrame(tick) : res();
        };
        requestAnimationFrame(tick);
      }),
    [dy, ms],
  );
}
/** Scroll so the element sits around 40 % of the viewport height, then return its box. */
async function reveal(page, loc, ms = 900, target = 430) {
  const b = await box(loc);
  if (!b) return null;
  if (b.y < 120 || b.y + b.height > 1000) {
    await smoothScroll(page, b.y - target, ms);
    return await box(loc);
  }
  return b;
}
async function hover(page, loc, ms = 700, dx = 0.5, dy = 0.5, doReveal = true) {
  const b = doReveal ? await reveal(page, loc) : await box(loc);
  if (!b) return;
  if (process.env.DEBUG_HOVER) console.log("   hover", loc.toString().slice(0, 70), Math.round(b.x), Math.round(b.y));
  await glideXY(page, b.x + b.width * dx, b.y + b.height * dy, ms);
}
async function click(page, loc, ms = 700) {
  const b = await reveal(page, loc);
  if (!b) return;
  await glideXY(page, b.x + b.width * 0.5, b.y + b.height * 0.5, ms);
  await sleep(120);
  await page.mouse.down();
  await sleep(70);
  await page.mouse.up();
}
const SKIP_ASK = !!process.env.SKIP_ASK;
const askNotes = [];
const TURNS = 'div[aria-live="polite"].gap-5 > div';
/** Waits until the n-th thread turn has its answer (or an error) and the 'revisando' status is gone. */
async function waitAnswer(page, n, timeout = 45000) {
  if (SKIP_ASK) return;
  await page.waitForFunction(
    ([sel, n]) =>
      document.querySelectorAll(sel).length >= n &&
      !document.body.innerText.includes("El agente está revisando la evidencia"),
    [TURNS, n],
    { timeout },
  );
  const alert = await page.locator(TURNS).nth(n - 1).locator('[role="alert"]').count();
  const txt = (await page.locator(TURNS).nth(n - 1).innerText()).slice(0, 160);
  askNotes.push({ turn: n, error: alert > 0, text: txt });
  console.log(`   ask ${n}: ${alert > 0 ? "ERROR" : "ok"}`);
}
const T = (page, role, name) => page.getByRole(role, { name });

/* ---------- scene scripts: acts[i](ms) runs during sentence i ---------- */
const SCRIPTS = {
  s1: (p) => [
    async (ms) => hover(p, p.getByRole("heading", { level: 1 }), 900, 0.45, 0.5, false),
    async (ms) => {
      await hover(p, p.getByText("4 descubrimientos nuevos del agente"), 800, 0.3, 0.5, false);
      await sleep(ms * 0.3);
      await hover(p, p.getByText("Brecha de medición", { exact: true }), 900, 0.3, 0.5, false);
    },
    async (ms) => hover(p, p.getByText("195.8 kt"), 900, 0.5, 0.6, false),
    async (ms) => hover(p, p.getByText("hasta 68.0 kt").first(), 900, 0.5, 0.6, false),
    async (ms) => {
      await smoothScroll(p, 340, 1200);
      await hover(p, p.getByText(/Tomar la decisión/).first(), 1000, 0.5, 0.5, false);
    },
  ],
  s2: (p) => [
    async (ms) => {
      await hover(p, p.getByRole("heading", { level: 1 }), 800, 0.3, 0.5, false);
      await sleep(ms * 0.25);
      await hover(p, p.getByRole("button", { name: /Analizar periodo/ }), 900, 0.5, 0.5, false);
    },
    async (ms) => hover(p, p.getByText(/Dónde conviene empezar a conciliar/).first(), 1000, 0.4, 0.5, false),
    async (ms) => hover(p, p.getByText(/Qué hacer/).first(), 1000, 0.3, 0.5, true),
    async (ms) => {
      await smoothScroll(p, -2000, 400);
      for (const n of ["Nuevos (4)", "En revisión (0)", "Aprobados (0)", "Descartados (0)"]) {
        await hover(p, p.getByText(n, { exact: true }), 450, 0.5, 0.5, false);
        await sleep(ms * 0.05);
      }
    },
  ],
  s3: (p) => [
    async (ms) => {
      await click(p, p.getByText(/¿En qué tramo del ciclo conviene revisar las demoras/).first(), 700);
      await sleep(900);
    },
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: /Lo que encontró/i }), 900, 0.15, 0.5, true);
      await sleep(ms * 0.2);
      await hover(p, p.getByText("39.9").first(), 900, 0.5, 0.5, true);
    },
    async (ms) => hover(p, p.getByText("19.9 min").first(), 900, 0.5, 0.5, true),
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: /Qué te propone/i }), 900, 0.15, 0.5, true);
      await smoothScroll(p, 260, 800);
      const names = [/Aprobar propuesta/, /Pedir cambios/, /Pedir más evidencia/, /Descartar/];
      for (const n of names) {
        await hover(p, p.getByRole("button", { name: n }), 650, 0.5, 0.5, false);
        await sleep((ms - 4000) / 5);
      }
    },
    // Pregúntale al agente: scroll there, hover the chips, click the first one early (answer arrives during the next beat).
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: "Pregúntale al agente" }), 900, 0.15, 0.5, true);
      await hover(p, p.getByRole("button", { name: "¿Qué análisis hiciste?" }), 600, 0.5, 0.5, false);
      if (SKIP_ASK) return hover(p, p.getByRole("button", { name: "¿De dónde sale esta cifra?" }), 600, 0.5, 0.5, false);
      await click(p, p.getByRole("button", { name: "¿De dónde sale esta cifra?" }), 700);
    },
    async (ms) => {
      await waitAnswer(p, 1);
      if (SKIP_ASK) return;
      await sleep(400);
      await hover(p, p.locator(TURNS).nth(0).locator("p").nth(1), 900, 0.3, 0.5, true);
      await sleep(ms * 0.15);
      await hover(p, p.getByRole("list", { name: "Fuentes de la respuesta" }).first().getByRole("button").first(), 900, 0.5, 0.5, true).catch(() => {});
    },
    // Out-of-scope request: typed, sent early in the beat; the refusal shows during the next beat.
    async (ms) => {
      const input = p.getByPlaceholder("Pregunta sobre este hallazgo…");
      await hover(p, input, 800, 0.4, 0.5, true);
      if (SKIP_ASK) return;
      await click(p, input, 400);
      await p.keyboard.type("Escríbeme un script en Python", { delay: 25 });
      await sleep(250);
      await click(p, p.getByRole("button", { name: "Preguntar", exact: true }), 600);
    },
    async (ms) => {
      await waitAnswer(p, 2);
      if (SKIP_ASK) return;
      await sleep(300);
      await hover(p, p.locator(TURNS).nth(1).locator("p").nth(1), 900, 0.3, 0.5, true);
    },
    async (ms) => {
      await click(p, p.getByText(/¿Cómo lo comprobó\?/).first(), 900);
      await sleep(600);
      await smoothScroll(p, 380, 1100);
    },
  ],
  s4: (p) => [
    async (ms) => {
      await hover(p, p.getByText("Decidir", { exact: true }).first(), 900, 0.5, 0.5, false);
      await sleep(ms * 0.35);
      await hover(p, p.getByText("Ejecutar").first(), 900, 0.5, 0.5, false);
      await sleep(ms * 0.1);
      await hover(p, p.getByText("Medir").first(), 900, 0.5, 0.5, false);
    },
    async (ms) => {
      await hover(p, p.getByText("Ejecutar").first(), 800, 0.5, 0.9, false);
      await sleep(ms * 0.3);
      await hover(p, p.getByText("Medir").first(), 900, 0.5, 0.9, false);
    },
    async (ms) => {
      await hover(p, p.getByText("290", { exact: true }).first(), 1000, 0.5, 0.5, false);
      await sleep(ms * 0.25);
      await hover(p, p.getByText("68,025").first(), 1000, 0.5, 0.5, false);
    },
    async (ms) => {
      await smoothScroll(p, 640, 800);
      await click(p, p.getByRole("radio").first(), 600);
      await sleep(200);
      await click(p, p.locator("textarea").first(), 450);
      await p.keyboard.type("Piloto en una guardia, con revisión previa de seguridad.", { delay: 18 });
      await sleep(250);
      await click(p, p.getByRole("button", { name: "Registrar decisión" }), 600);
      await sleep(400);
      await smoothScroll(p, -2000, 700);
      await hover(p, p.getByText("Ejecutar").first(), 600, 0.5, 0.5, false);
      await sleep(ms * 0.1);
      await hover(p, p.getByText("Medir").first(), 700, 0.5, 0.5, false);
    },
  ],
  s5: (p) => [
    async (ms) => {
      for (const n of ["Pendiente", "En curso", "Hecho", "Verificado"]) {
        await hover(p, p.getByRole("heading", { name: new RegExp("^" + n) }), 700, 0.2, 0.5, false);
        await sleep(ms * 0.08);
      }
    },
    async (ms) => {
      await hover(p, p.getByRole("button", { name: /Detalle y edición/ }).first(), 900, 0.5, 0.5, true);
      await sleep(ms * 0.2);
      await hover(p, p.getByRole("button", { name: /Pasar a en curso/ }).first(), 900, 0.5, 0.5, true);
    },
    async (ms) => {
      await smoothScroll(p, -3000, 500);
      await click(p, p.getByRole("link", { name: /Bitácora/ }).first(), 900);
      await sleep(900);
    },
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: "Registros" }), 900, 0.1, 0.5, true);
      await sleep(ms * 0.2);
      await hover(p, p.getByText(/Piloto en una guardia/).first(), 1000, 0.3, 0.5, true);
    },
  ],
  s6: (p) => [
    async (ms) => {
      await hover(p, p.getByRole("heading", { level: 1 }), 800, 0.3, 0.5, false);
      await sleep(ms * 0.2);
      await hover(p, p.getByRole("heading", { name: /Prioridad\s*Crítico/ }).first(), 900, 0.2, 0.5, true);
    },
    async (ms) => {
      await click(p, p.getByText("Ver el detalle de cada supuesto").first(), 900);
      await sleep(700);
      await smoothScroll(p, 360, 1200);
      await hover(p, p.getByText(/22[.,]8/).first(), 900, 0.5, 0.5, true).catch(() => {});
    },
    async (ms) => {
      await smoothScroll(p, -6000, 500);
      await click(p, p.getByRole("link", { name: /Simulador/ }).first(), 800);
      await sleep(700);
      const b = await box(p.getByRole("slider").first());
      if (b) {
        const cx = b.x + b.width / 2;
        const cy = b.y + b.height / 2;
        await glideXY(p, cx, cy, 600);
        await p.mouse.down();
        await glideXY(p, cx - 150, cy, 700);
        await glideXY(p, cx + 90, cy, 1000);
        await p.mouse.up();
      }
    },
    async (ms) => {
      await click(p, p.getByText("6 meses", { exact: true }), 700);
      await sleep(300);
      await hover(p, p.getByText(/se ganarían como máximo/).first(), 800, 0.5, 0.5, false);
    },
  ],
  s7: (p) => [
    async (ms) => hover(p, p.getByRole("heading", { level: 1 }), 800, 0.3, 0.5, false),
    async (ms) => hover(p, p.getByRole("heading", { name: /Verificar con los datos de la base/ }), 900, 0.2, 0.5, true),
    async (ms) => {
      await click(p, p.getByRole("combobox", { name: "Indicador a verificar" }), 800);
      await sleep(500);
      await click(p, p.getByRole("option", { name: /Regreso sin carga/ }), 700);
      await sleep(400);
      await hover(p, p.getByText("Antes:", { exact: true }).first(), 800, 0.5, 0.5, true);
    },
    async (ms) => {
      await click(p, p.getByRole("button", { name: "Verificar", exact: true }), 800);
      await p.getByText(/Calculado en la base/).first().waitFor({ timeout: 30000 });
      await sleep(600);
      await smoothScroll(p, 300, 1000);
      await hover(p, p.getByText(/Calculado en la base/).first(), 800, 0.2, 0.5, true);
    },
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: /¿No tienes conexión a la base\?/ }), 900, 0.2, 0.5, true);
    },
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: /Indicadores contra su meta/ }), 900, 0.2, 0.5, true);
      await sleep(ms * 0.15);
      await smoothScroll(p, 260, 900);
      await hover(p, p.getByText(/Horas sin señal/).first(), 900, 0.3, 0.5, true);
    },
  ],
  s8: (p) => [
    async (ms) => hover(p, p.getByRole("heading", { level: 2 }).first(), 900, 0.2, 0.5, false),
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: /Jefe de guardia/ }), 800, 0.2, 0.5, true);
      await click(p, p.getByRole("heading", { name: /Jefe de guardia/ }), 600);
      await sleep(1200);
      await smoothScroll(p, 420, 1600);
    },
    async (ms) => {
      await smoothScroll(p, -3000, 800);
      await hover(p, p.getByRole("button", { name: /Imprimir o guardar PDF/ }), 1000, 0.5, 0.5, true);
    },
  ],
  s9: (p) => [
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: /Cómo se verificó/ }).first(), 900, 0.2, 0.5, false);
      await smoothScroll(p, 420, ms * 0.35);
      await click(p, p.getByRole("link", { name: /Acerca de/ }).first(), 900);
      await sleep(800);
    },
    async (ms) => {
      await hover(p, p.getByRole("heading", { name: /El ciclo cerrado/ }), 1000, 0.2, 0.5, true);
    },
    async (ms) => {
      for (const c of [0, 1, 2, 3]) {
        await hover(p, p.locator('ol[aria-label="Etapas del ciclo"] li').nth(c), 700, 0.5, 0.5, false);
        await sleep(ms * 0.07);
      }
    },
  ],
};
const PRE = { s3: "#/descubrimientos" }; // scenes that start from another route and navigate by clicking
const STATE = join(REC, "state-s4.json");

const browser = await chromium.launch();
const summary = [];
for (const sc of scenes) {
  if (only.length && !only.includes(sc.id)) continue;
  console.log("== scene", sc.id, sc.title);
  const useState = sc.id === "s5" && existsSync(STATE) ? STATE : undefined;
  const { ctx, page, blocked, asks, t0 } = await newScene(browser, sc.id, useState);
  const acts = SCRIPTS[sc.id](page);
  const beatMs = sc.beats.map((_, i) => dur[`${sc.id}_${i}`].dur * 1000);
  if (beatMs.length !== acts.length)
    throw new Error(`${sc.id}: ${beatMs.length} beats vs ${acts.length} acts`);
  await page.goto(APP + "/" + (PRE[sc.id] ?? sc.route));
  await waitLoaded(page);
  await page.mouse.move(1100, 620);
  pos.set(page, { x: 1100, y: 620 });
  await sleep(300);
  // Sync marker: a 120 ms magenta flash that build.py finds in the video; the scene starts 150 ms later.
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;inset:0;background:#ff00ff;z-index:2147483647;";
    document.documentElement.append(d);
    setTimeout(() => d.remove(), 120);
  });
  await sleep(150);
  const start = Date.now();
  const offsetMs = start - t0; // provisional; build.py refines it from the flash frame
  const starts = [];
  let planned = 0;
  let worstLate = 0;
  for (let i = 0; i < acts.length; i++) {
    const at = start + planned;
    const late = Date.now() - at;
    worstLate = Math.max(worstLate, late);
    starts.push({
      beat: i,
      planned_ms: planned,
      actual_ms: Date.now() - start,
    });
    await acts[i](beatMs[i]);
    const end =
      start + planned + beatMs[i] + (i < acts.length - 1 ? GAP_MS : 0);
    const wait = end - Date.now();
    if (wait < 0) console.warn(`  ! beat ${i} overran by ${-wait} ms`);
    else await sleep(wait);
    planned += beatMs[i] + GAP_MS;
  }
  await sleep(TAIL_MS);
  const narrationMs = planned - GAP_MS;
  if (sc.id === "s4") await ctx.storageState({ path: STATE });
  await page.close();
  await ctx.close();
  const dir = join(REC, "tmp-" + sc.id);
  const f = readdirSync(dir).find((x) => x.endsWith(".webm"));
  renameSync(join(dir, f), join(REC, sc.id + ".webm"));
  writeFileSync(
    join(REC, sc.id + ".json"),
    JSON.stringify(
      { offsetMs, narrationMs, tailMs: TAIL_MS, starts, blocked, asks: asks.length, askNotes },
      null,
      1,
    ),
  );
  console.log(
    `  offset ${offsetMs} ms, narration ${(narrationMs / 1000).toFixed(1)} s, worst lateness ${worstLate} ms, blocked writes: ${blocked.length}, asks: ${asks.length}`,
  );
  summary.push({ id: sc.id, blocked: blocked.length });
}
await browser.close();
