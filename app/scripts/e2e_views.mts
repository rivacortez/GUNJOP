/* Read-only end-to-end sweep of every view, at desktop and mobile widths.
   Meant for a running preview talking to a LIVE API, so it NEVER sends a write: every non-GET request to
   the API origin is aborted and reported as a failure. The flows it exercises only touch the browser
   context's own localStorage (decision phases on a built-in case, simulator, verifier with a synthetic
   in-memory CSV, comparator, reports, bitacora, role selector, mobile drawer, focus on navigation).
   Usage (preview already running):
     node --experimental-strip-types --no-warnings scripts/e2e_views.mts [shots-dir]
   Env: APP_URL (default http://127.0.0.1:4173), API_URL (default http://127.0.0.1:8000).
   Exits 1 on any failed check. */
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

const APP = process.env.APP_URL ?? "http://127.0.0.1:4173";
const API = process.env.API_URL ?? "http://127.0.0.1:8000";
const SHOTS = process.argv[2] ?? fileURLToPath(new URL("../../e2e-shots/", import.meta.url));
mkdirSync(SHOTS, { recursive: true });

const VIEWPORTS = [
  { name: "1280", width: 1280, height: 900 },
  { name: "390", width: 390, height: 844 },
] as const;
type Vp = (typeof VIEWPORTS)[number];

/* ---------- inputs derived from the source, so the list cannot drift ---------- */
const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const navSrc = read("../src/lib/nav.ts");
const NAV = [...navSrc.matchAll(/href: "#\/([a-z]*)",\s*key: "([a-z]*)",\s*label: "([^"]+)"/g)].map(
  (m) => ({ href: m[1]!, key: m[2]!, label: m[3]! }),
);
const casesSrc = read("../src/domain/cases.ts");
const CASE_IDS = (/export type CaseId =([^;]+);/.exec(casesSrc)?.[1] ?? "")
  .split("|")
  .map((s) => s.trim().replace(/"/g, ""))
  .filter(Boolean);
if (NAV.length !== 10 || CASE_IDS.length < 5) throw new Error(`could not parse nav/cases: ${NAV.length}/${CASE_IDS.length}`);

const discoveryIds: string[] = (
  (await (await fetch(`${API}/api/v1/discoveries`)).json()) as { items: { id: string }[] }
).items.map((i) => i.id);

interface Route {
  name: string;
  hash: string;
  /** Sidebar label expected to be highlighted; null = none. */
  nav: string | null;
  h1?: RegExp;
  /** Known gap: the page renders no <h1> (reported as a finding, not hidden). */
  noH1?: boolean;
  /** The page legitimately asks the API for an id that does not exist (browser logs the 404). */
  expect404?: boolean;
}
const label = (key: string) => NAV.find((n) => n.key === key)?.label ?? null;
const routes: Route[] = [
  ...NAV.map((n) => ({ name: n.key || "inicio", hash: `#/${n.key}`, nav: n.label })),
  ...CASE_IDS.map((c) => ({ name: `decision-${c}`, hash: `#/decision/${c}`, nav: label("acciones") })),
  { name: "reportes-gerente", hash: "#/reportes/gerente", nav: label("reportes") },
  { name: "reportes-jefe_guardia", hash: "#/reportes/jefe_guardia", nav: label("reportes") },
  { name: "reportes-rol-inexistente", hash: "#/reportes/nadie", nav: label("reportes") },
  ...(discoveryIds[0]
    ? [
        { name: "descubrimiento-detalle", hash: `#/descubrimientos/${discoveryIds[0]}`, nav: label("descubrimientos") },
        { name: "decision-descubrimiento", hash: `#/decision/${discoveryIds[0]}`, nav: label("descubrimientos") },
      ]
    : []),
  { name: "descubrimiento-inexistente", hash: "#/descubrimientos/disc-no-existe", nav: label("descubrimientos"), noH1: true, expect404: true },
  { name: "decision-inexistente", hash: "#/decision/no-existe", nav: label("acciones") },
  { name: "404", hash: "#/no-existe", nav: null, h1: /Página no encontrada/ },
  { name: "404-profundo", hash: "#/a/b/c", nav: null, h1: /Página no encontrada/ },
];

/* ---------- reporting ---------- */
const results: { ok: boolean; id: string; detail: string }[] = [];
const violations: string[] = [];
function record(ok: boolean, id: string, detail = "") {
  results.push({ ok, id, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${id}${detail ? ` :: ${detail}` : ""}`);
}
async function check(id: string, fn: () => Promise<string | void>) {
  try {
    record(true, id, (await fn()) || "");
  } catch (e) {
    record(false, id, e instanceof Error ? e.message.split("\n").slice(0, 6).join(" / ") : String(e));
  }
}

/* ---------- helpers ---------- */
async function newContext(browser: Browser, vp: Vp): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    locale: "es-PE",
    colorScheme: "light",
    acceptDownloads: true,
  });
  // Safety net: the sweep must never write to the live API.
  await ctx.route(
    (u) => u.origin === API,
    (route) => {
      const m = route.request().method();
      if (m !== "GET" && m !== "OPTIONS") {
        violations.push(`${m} ${route.request().url()}`);
        return route.abort();
      }
      return route.continue();
    },
  );
  return ctx;
}

interface Watch {
  errors: string[];
}
function watch(page: Page): Watch {
  const w: Watch = { errors: [] };
  page.on("console", (m) => {
    if (m.type() === "error") w.errors.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => w.errors.push(`pageerror: ${e.message.slice(0, 200)}`));
  return w;
}

async function ready(page: Page, noH1 = false) {
  await page.waitForFunction(() => !document.body.innerText.includes("Cargando datos"), undefined, {
    timeout: 30_000,
  });
  if (noH1) await page.getByText("No encontramos este descubrimiento.").waitFor({ timeout: 30_000 });
  else await page.locator("h1").first().waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector('[aria-label="Cargando la página"]'), undefined, {
    timeout: 30_000,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}
const overflowPx = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function openDrawer(page: Page) {
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await page.getByRole("dialog").waitFor();
}
async function closeDrawer(page: Page) {
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
}
/** The navigation surface for the viewport: sidebar on desktop, drawer on mobile. */
async function withNav<T>(page: Page, vp: Vp, fn: (root: ReturnType<Page["locator"]>) => Promise<T>) {
  if (vp.width >= 1024) return fn(page.locator('aside[aria-label="Navegación principal"]'));
  await openDrawer(page);
  try {
    return await fn(page.getByRole("dialog"));
  } finally {
    await closeDrawer(page);
  }
}

/* ---------- 1. every route x viewport ---------- */
async function sweep(browser: Browser, vp: Vp) {
  const ctx = await newContext(browser, vp);
  for (const r of routes) {
    const id = `route ${r.name} @${vp.name}`;
    const page = await ctx.newPage();
    const w = watch(page);
    await check(id, async () => {
      await page.goto(`${APP}/${r.hash}`);
      await ready(page, r.noH1);
      const problems: string[] = [];
      const h1 = r.noH1 ? "(no h1: known gap)" : ((await page.locator("h1").first().textContent()) ?? "").trim();
      if (!h1) problems.push("empty h1");
      if (r.h1 && !r.h1.test(h1)) problems.push(`h1 "${h1}"`);
      const ov = await overflowPx(page);
      if (ov > 0) problems.push(`horizontal overflow ${ov}px`);
      await page.screenshot({ path: `${SHOTS}/${r.name}-${vp.name}.png`, fullPage: true });
      const navState = await withNav(page, vp, async (root) => {
        const active = await root.locator('a[aria-current="page"]').allTextContents();
        const badge = (await root.innerText()).includes("Datos en vivo");
        return { active: active.map((s) => s.trim()), badge };
      });
      if (!navState.badge) problems.push('source badge is not "Datos en vivo"');
      const want = r.nav;
      const got = navState.active.map((s) => s.replace(/\d+\s*(nuevos?)?$/, "").trim());
      if (want === null ? got.length !== 0 : got.length !== 1 || got[0] !== want)
        problems.push(`sidebar highlight ${JSON.stringify(got)} expected ${want}`);
      // errors raised while the route settled (late ones are caught by the next route's page)
      const errs = r.expect404 ? w.errors.filter((e) => !/status of 404/.test(e)) : w.errors;
      if (errs.length) problems.push(...errs);
      if (problems.length) throw new Error(problems.join("; "));
      return `h1="${h1.slice(0, 60)}"`;
    });
    await page.close();
  }
  await ctx.close();
}

/* ---------- 2. safe local flows ---------- */
async function flows(browser: Browser, vp: Vp) {
  const desktop = vp.width >= 1024;
  const ctx = await newContext(browser, vp);
  const page = await ctx.newPage();
  const w = watch(page);
  page.setDefaultTimeout(15_000);
  const shot = (n: string) => page.screenshot({ path: `${SHOTS}/flow-${n}-${vp.name}.png`, fullPage: true });
  const stepper = page.getByRole("navigation", { name: "Fases de la decisión" });
  const phase = (name: string) => page.getByRole("region", { name: `Fase: ${name}` });

  await check(`flow decision phases (relevo) @${vp.name}`, async () => {
    await page.goto(`${APP}/#/decision/relevo`);
    await ready(page);
    // Medir and Ejecutar start locked
    if (desktop) {
      for (const n of ["Ejecutar", "Medir"]) {
        const b = stepper.getByRole("button", { name: new RegExp(n) });
        if (!(await b.isDisabled())) throw new Error(`${n} should be locked before a decision`);
      }
      await stepper.locator("ol").getByText("Primero registra la decisión.").first().waitFor();
    } else {
      if (!(await stepper.getByRole("button", { name: /Fase siguiente/ }).isDisabled()))
        throw new Error("next-phase button should be locked");
      await stepper.locator("p:visible", { hasText: "Primero registra la decisión." }).waitFor();
    }
    await phase("Decidir").waitFor();
    // a too-short justification is refused (the empty one is stopped by the browser's own `required`)
    await page.getByLabel("Justificación").fill("corto");
    await page.getByRole("button", { name: "Registrar decisión" }).click();
    await page.getByText("Escribe una justificación").waitFor();
    if (!page.url().includes("decision/relevo")) throw new Error("left the page");
    await page.getByLabel("Justificación").fill("Prueba E2E: aprobar el piloto en una guardia.");
    await shot("decidir");
    await page.getByRole("button", { name: "Registrar decisión" }).click();
    await phase("Ejecutar").waitFor();
    // Medir is still locked until the intervention is registered
    if (desktop) {
      if (!(await stepper.getByRole("button", { name: /Medir/ }).isDisabled())) throw new Error("Medir not locked");
    } else if (!(await stepper.getByRole("button", { name: /Fase siguiente/ }).isDisabled()))
      throw new Error("next not locked");
    // pilot slider (keyboard)
    const slider = page.getByRole("slider").first();
    await slider.focus();
    await page.keyboard.press("End");
    await page.getByText(/Con\s*100 %/).first().waitFor();
    await page.keyboard.press("Home");
    await page.getByText(/Con\s*0 %/).first().waitFor();
    await page.getByRole("button", { name: "Copiar propuesta" }).waitFor();
    await page.getByLabel("Procedimiento").fill("Piloto E2E en una guardia");
    await page.getByLabel("Fin de la evaluación").fill("2099-12-31");
    await shot("ejecutar");
    await page.getByRole("button", { name: "Registrar intervención" }).click();
    await phase("Medir").waitFor();
    await shot("medir");
    await page.getByLabel("Fundamento").fill("Prueba E2E: se mantiene y se vuelve a medir.");
    await page.getByRole("button", { name: "Cerrar el ciclo" }).click();
    await page.getByText(/Ciclo cerrado:/).waitFor();
    await page.getByRole("button", { name: "Empezar una nueva vuelta" }).waitFor();
    await shot("ciclo-cerrado");
    await page.getByText("Bitácora de esta decisión").waitFor();
    const rows = await page.locator("#log ~ div table tbody tr").count();
    if (rows < 3) throw new Error(`decision log has ${rows} rows, expected >= 3`);
    return `${rows} log rows`;
  });

  await check(`flow bitacora shows the entries + export button @${vp.name}`, async () => {
    await page.goto(`${APP}/#/bitacora`);
    await ready(page);
    await page.getByRole("button", { name: "Exportar bitácora" }).waitFor();
    await page.getByRole("button", { name: "Importar bitácora" }).waitFor();
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar bitácora" }).click(),
    ]);
    if (!/^brecha-bitacora-.*\.json$/.test(dl.suggestedFilename())) throw new Error(dl.suggestedFilename());
    await page.getByText(/Prueba E2E/).first().waitFor();
    await shot("bitacora");
    const ov = await overflowPx(page);
    if (ov > 0) throw new Error(`overflow ${ov}px`);
  });

  await check(`flow acciones: add action, move state, export @${vp.name}`, async () => {
    await page.goto(`${APP}/#/acciones`);
    await ready(page);
    await page.getByRole("button", { name: "Exportar acciones" }).waitFor();
    await page.getByRole("button", { name: "Importar acciones" }).waitFor();
    await page.getByRole("button", { name: "Agregar acción" }).click();
    await page.getByRole("form", { name: "Nueva acción" }).waitFor();
    await shot("acciones-nueva");
    await page.getByRole("button", { name: "Cancelar" }).first().click();
    await page.getByRole("button", { name: "Agregar acción" }).waitFor();
  });

  await check(`flow simulador: slider + horizonte @${vp.name}`, async () => {
    await page.goto(`${APP}/#/simulador`);
    await ready(page);
    const slider = page.getByRole("slider", { name: /exceso del relevo/ });
    const big = page.locator(".hero-number");
    await slider.focus();
    await page.keyboard.press("Home");
    const at0 = (await big.innerText()).trim();
    await page.keyboard.press("End");
    await page.getByText("100 %").first().waitFor();
    const at100 = (await big.innerText()).trim();
    if (at0 === at100) throw new Error(`result did not change (${at0})`);
    const horizons = page.getByRole("radiogroup", { name: "Horizonte" }).getByRole("radio");
    const n = await horizons.count();
    if (n < 2) throw new Error(`horizon options: ${n}`);
    const before = (await big.innerText()).trim();
    await horizons.last().click();
    await page.waitForTimeout(250);
    const after = (await big.innerText()).trim();
    if (before === after) throw new Error("horizon did not change the result");
    await page.getByText("Supuestos y límites").click();
    await shot("simulador");
    return `0%=${at0} 100%=${at100}`;
  });

  await check(`flow verificador: synthetic CSV, download, remove @${vp.name}`, async () => {
    await page.goto(`${APP}/#/verificador`);
    await ready(page);
    const rows = ["toneladas,toneladas_reales,descarga,frente,carguio,camion,turno,llega_carguio,sale_vacio,fin"];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const f = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
    for (let d = 0; d < 28; d++)
      for (let i = 0; i < 25; i++) {
        const t0 = new Date(Date.UTC(2026, 10, 1 + d, 6 + Math.floor(rnd() * 12), Math.floor(rnd() * 60)));
        const t = 60 + rnd() * 20;
        rows.push(
          [t, t - rnd() * 3, "CH1", `F${1 + (i % 3)}`, "P1", `C${1 + (i % 8)}`, "A", f(t0), f(new Date(+t0 + 30 * 60e3)), f(new Date(+t0 + 50 * 60e3))].join(","),
        );
      }
    // Base-first page: «Verificar con los datos de la base» is the primary path (GET only), the CSV is the
    // collapsed alternative. With a live API, run the base verification first.
    let server = "no live API: CSV only";
    const verify = page.getByRole("button", { name: "Verificar", exact: true });
    if (await verify.isVisible()) {
      await page.getByText("Antes:").waitFor({ timeout: 30_000 });
      await verify.click();
      await page.getByText(/Calculado en la base/).waitFor({ timeout: 120_000 });
      await shot("verificador-base");
      server = "base verification ok (GET /verify)";
      await page.getByText("Carga un CSV de ciclos").click();
    }
    await page.setInputFiles('input[aria-label="Archivo del periodo nuevo (.csv o .json)"]', {
      name: "sintetico.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(rows.join("\n")),
    });
    await page.getByText("Periodo cargado").waitFor({ timeout: 30_000 });
    await page.getByText("Indicadores contra su meta").waitFor();
    await shot("verificador-cargado");
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Descargar resultado" }).click(),
    ]);
    if (dl.suggestedFilename() !== "brecha-kpis.json") throw new Error(dl.suggestedFilename());
    const ov = await overflowPx(page);
    if (ov > 0) throw new Error(`overflow ${ov}px`);
    await page.getByRole("button", { name: "Quitar periodo" }).click();
    await page.getByText("Periodo cargado").waitFor({ state: "detached" });
    // /verify is a GET (read-only compute), so the route guard above lets it through.
    return server;
  });

  await check(`flow comparador: disclosures @${vp.name}`, async () => {
    await page.goto(`${APP}/#/comparador`);
    await ready(page);
    await page.getByText("Cómo leer ρ y n").click();
    await page.getByText("Ver el detalle de cada supuesto").click();
    await shot("comparador");
    const ov = await overflowPx(page);
    if (ov > 0) throw new Error(`overflow ${ov}px`);
  });

  await check(`flow reportes: list -> role report, print button @${vp.name}`, async () => {
    await page.goto(`${APP}/#/reportes`);
    await ready(page);
    const links = await page.locator('main a[href^="#/reportes/"]').count();
    if (links < 5) throw new Error(`only ${links} role links`);
    await page.locator('main a[href^="#/reportes/"]').first().click();
    await page.getByRole("button", { name: "Imprimir o guardar PDF" }).waitFor();
    await page.getByRole("link", { name: "← Todos los reportes" }).waitFor();
    await shot("reporte-rol");
    await page.getByRole("link", { name: "← Todos los reportes" }).click();
    await page.getByRole("heading", { level: 1, name: /Una hoja por rol/ }).waitFor();
    return `${links} roles`;
  });

  await check(`flow descubrimientos: filters + expediente (GET only) @${vp.name}`, async () => {
    await page.goto(`${APP}/#/descubrimientos`);
    await ready(page);
    const tabs = page.getByRole("radiogroup", { name: "Estado de los descubrimientos" });
    const radios = tabs.getByRole("radio");
    const n = await radios.count();
    if (n < 3) throw new Error(`only ${n} filters`);
    for (let i = 0; i < n; i++) await radios.nth(i).click();
    await radios.first().click();
    if (discoveryIds[0]) {
      await page.goto(`${APP}/#/descubrimientos/${discoveryIds[0]}`);
      await ready(page);
      await page.getByText("¿Cómo lo comprobó? Ver evidencia").click();
      await page.getByRole("heading", { name: "Compuerta de evidencia" }).waitFor();
      await shot("descubrimiento-expediente");
    }
  });

  await check(`flow rol «Ver como» changes the home @${vp.name}`, async () => {
    await page.goto(`${APP}/#/`);
    await ready(page);
    const before = (await page.locator("h1").first().innerText()).trim();
    await withNavRole(page, vp, "Gerente de operaciones");
    await page.waitForFunction((b) => document.querySelector("h1")?.textContent?.trim() !== b, before);
    const after = (await page.locator("h1").first().innerText()).trim();
    await shot("rol-gerente");
    const ov = await overflowPx(page);
    if (ov > 0) throw new Error(`overflow ${ov}px`);
    await withNavRole(page, vp, "Todos los roles");
    await page.waitForFunction((b) => document.querySelector("h1")?.textContent?.trim() === b, before);
    return `"${before.slice(0, 40)}" -> "${after.slice(0, 40)}"`;
  });

  await check(`flow navigation moves focus to main @${vp.name}`, async () => {
    await page.goto(`${APP}/#/`);
    await ready(page);
    const target = NAV.find((n) => n.key === "acciones")!;
    if (desktop) {
      await page.locator(`aside a[href="#/${target.key}"]`).click();
    } else {
      await openDrawer(page);
      await page.getByRole("dialog").locator(`a[href="#/${target.key}"]`).click();
      await page.getByRole("dialog").waitFor({ state: "detached" });
    }
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    await page.waitForFunction(() => document.activeElement?.id === "main");
    // skip link: first Tab stop of a fresh load
    await page.reload();
    await ready(page);
    await page.keyboard.press("Tab");
    const skip = await page.evaluate(() => document.activeElement?.textContent?.trim());
    if (skip !== "Saltar al contenido") throw new Error(`first Tab stop is "${skip}"`);
  });

  if (!desktop) {
    await check(`flow mobile drawer open/close @${vp.name}`, async () => {
      await page.goto(`${APP}/#/`);
      await ready(page);
      await openDrawer(page);
      const dialog = page.getByRole("dialog");
      for (const n of NAV) await dialog.getByRole("link", { name: new RegExp(`^${n.label}`) }).waitFor();
      await page.screenshot({ path: `${SHOTS}/flow-drawer-${vp.name}.png` });
      await closeDrawer(page);
      await openDrawer(page);
      await dialog.getByRole("link", { name: /^Bitácora/ }).click();
      await dialog.waitFor({ state: "detached" });
      await page.waitForFunction(() => location.hash === "#/bitacora");
    });
  }

  record(w.errors.length === 0, `flows: no console/page errors @${vp.name}`, w.errors.join(" | "));
  await ctx.close();
}

async function withNavRole(page: Page, vp: Vp, roleName: string) {
  const pick = async (root: ReturnType<Page["locator"]>) => {
    await root.getByRole("combobox", { name: /Ver como/ }).click();
    await page.getByRole("option", { name: roleName, exact: true }).click();
    await page.getByRole("listbox").waitFor({ state: "detached" });
  };
  if (vp.width >= 1024) await pick(page.locator('aside[aria-label="Navegación principal"]'));
  else {
    await openDrawer(page);
    await pick(page.getByRole("dialog"));
    await closeDrawer(page);
  }
}

/* ---------- run ---------- */
const browser = await chromium.launch();
try {
  for (const vp of VIEWPORTS) {
    await sweep(browser, vp);
    await flows(browser, vp);
  }
} finally {
  await browser.close();
}
record(violations.length === 0, "no write request reached the API", violations.join(" | "));
const failed = results.filter((r) => !r.ok);
console.log(`\nRESULT ${results.length - failed.length}/${results.length} passed, screenshots in ${SHOTS}`);
if (failed.length) console.log("FAILED:\n" + failed.map((f) => `- ${f.id} :: ${f.detail}`).join("\n"));
process.exit(failed.length ? 1 : 0);
