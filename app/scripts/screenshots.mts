/* Reproducible screenshots of every view, light only, at 1440 and 390.
   Also checks, per page: zero external network requests and no horizontal
   overflow. Output: ../docs/screenshots/<view>-<width>-light.png
   Usage (after `npm run build`):
     node --experimental-strip-types --no-warnings scripts/screenshots.mts [filter] */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = 4179;
const ORIGIN = `http://localhost:${PORT}`;
const OUT = fileURLToPath(new URL("../../docs/screenshots/", import.meta.url));
const WIDTHS = [1440, 390] as const;
const ROLES = [
  "todos",
  "gerente",
  "jefe_guardia",
  "despachador",
  "planta",
  "mantenimiento",
  "planificador",
  "operador",
];
const STAGES = [
  "descubrimiento",
  "demostracion",
  "decision",
  "intervencion",
  "medicion",
  "aprendizaje",
];

interface View {
  name: string;
  url: string;
}
const views: View[] = [
  ...ROLES.map((r) => ({ name: `home-${r}`, url: `/?rol=${r}#/` })),
  ...["registro"].flatMap((c) =>
    ["demostracion", "intervencion", "medicion"].map((s) => ({
      name: `decision-${c}-${s}`,
      url: `/#/decision/${c}?etapa=${s}`,
    })),
  ),
  ...STAGES.map((s) => ({
    name: `decision-relevo-${s}`,
    url: `/#/decision/relevo?etapa=${s}`,
  })),
  ...[
    "acciones",
    "acerca",
    "bitacora",
    "comparador",
    "metodologia",
    "reportes",
    "simulador",
    "verificador",
  ].map((n) => ({ name: n, url: `/#/${n}` })),
  { name: "reportes-jefe_guardia", url: "/#/reportes/jefe_guardia" },
];

const filter = process.argv[2];
const server = spawn(
  process.execPath,
  [
    fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url)),
    "preview",
    "--port",
    String(PORT),
    "--strictPort",
  ],
  { stdio: "ignore" },
);

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(ORIGIN)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("preview server did not start");
}

mkdirSync(OUT, { recursive: true });
const problems: string[] = [];
let shots = 0;
try {
  await waitForServer();
  const browser = await chromium.launch();
  for (const width of WIDTHS) {
    for (const v of views) {
      if (filter && !v.name.includes(filter)) continue;
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        deviceScaleFactor: 1,
        locale: "es-PE",
        colorScheme: "light",
      });
      const page = await ctx.newPage();
      const external: string[] = [];
      page.on("request", (r) => {
        const u = r.url();
        if (!u.startsWith(ORIGIN) && !u.startsWith("data:") && !u.startsWith("blob:"))
          external.push(u);
      });
      await page.goto(ORIGIN + v.url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      if (overflow > 0) problems.push(`${v.name} @${width}: horizontal overflow ${overflow}px`);
      if (external.length) problems.push(`${v.name} @${width}: external requests ${external.join(", ")}`);
      await page.screenshot({
        path: `${OUT}${v.name}-${width}-light.png`,
        fullPage: true,
      });
      shots++;
      await ctx.close();
    }
  }
  await browser.close();
} finally {
  server.kill();
}
console.log(`${shots} screenshots written to ${OUT}`);
if (problems.length) {
  console.log("PROBLEMS:\n" + problems.join("\n"));
  process.exitCode = 1;
} else console.log("OK: no overflow, zero external requests");
