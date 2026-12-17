/* Browser half of the synthetic end-to-end check of the discoveries loop.
   Started by api/scripts/e2e_discovery_synthetic.py, which owns the servers; it can also be run
   by hand against an app built with VITE_API_URL pointing at a local API:
     node --experimental-strip-types --no-warnings scripts/e2e_discovery.mts <app-url> <shots-dir>
   Prints one line per step ("PASS ..." / "FAIL ...") and exits 1 on any failure. */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";

const [APP, SHOTS, MODE] = process.argv.slice(2);
if (!APP || !SHOTS) throw new Error("usage: e2e_discovery.mts <app-url> <shots-dir> [snapshot]");
mkdirSync(SHOTS, { recursive: true });

const PERIOD = { from: "2026-08-15", to: "2026-09-14" };
let failures = 0;
const step = (ok: boolean, name: string, extra = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` :: ${extra}` : ""}`);
};
async function check(name: string, fn: () => Promise<string | void>) {
  try {
    step(true, name, (await fn()) || "");
  } catch (e) {
    step(false, name, e instanceof Error ? e.message.split("\n")[0] : String(e));
  }
}

async function shoot(page: Page, name: string) {
  for (const w of [1440, 390] as const) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/${name}-${w}.png`, fullPage: true });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    if (overflow) step(false, `no horizontal overflow: ${name} @${w}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-PE" });
const page = await ctx.newPage();
page.setDefaultTimeout(30_000);
const consoleErrors: string[] = [];
page.on("pageerror", (e) => consoleErrors.push(e.message));

/* Each discovery is a card <li> whose first link points at its detail route. */
const rows = () => page.locator('main li:has(> a[href^="#/descubrimientos/"])');

/* The dossier lives behind the "¿Cómo lo comprobó? Ver evidencia" disclosure on the detail page. */
const openDossier = async () => {
  const gate = page.getByRole("heading", { name: "Compuerta de evidencia" });
  if (!(await gate.isVisible())) await page.getByText("¿Cómo lo comprobó? Ver evidencia").click();
  await gate.waitFor();
};

if (MODE === "snapshot") {
  /* Plain build, no VITE_API_URL: one empty-state line, no run control, no network. */
  const external: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(APP)) external.push(r.url());
  });
  await check("snapshot build: one-line empty state, nothing to run", async () => {
    await page.goto(`${APP}/#/descubrimientos`);
    await page.getByText("El agente de descubrimientos corre con el backend en vivo.").waitFor();
    if (await page.getByRole("button", { name: "Analizar periodo" }).count()) throw new Error("run control shown");
    if (await rows().count()) throw new Error("rows shown");
    if (await page.getByText("Pregúntale al agente").count()) throw new Error("ask section shown");
    if (external.length) throw new Error(`external requests: ${external.join(", ")}`);
  });
  await shoot(page, "00-snapshot-empty");
  await browser.close();
  console.log(`RESULT failures=${failures}`);
  process.exit(failures ? 1 : 0);
}

let titles: string[] = [];

await check("1. open Descubrimientos in live mode (run control visible)", async () => {
  await page.goto(`${APP}/#/descubrimientos`);
  await page.getByRole("button", { name: "Analizar periodo" }).waitFor();
});

const SUMMARY = /Hipótesis probadas: \d+ · pasaron la compuerta: \d+ · rechazadas: \d+/;
const SKIPPED = "Esta versión de los datos ya fue analizada.";
const startRun = async () => {
  await page.getByRole("button", { name: "Analizar periodo" }).click();
  await page.getByLabel("Desde (opcional)").fill(PERIOD.from);
  await page.getByLabel("Hasta (opcional)").fill(PERIOD.to);
  await page.getByRole("button", { name: "Iniciar análisis" }).click();
};

/* The agent also runs once on its own at startup, so the first manual request for the same
   data may already come back as "skipped". Either way the loop below must be reachable:
   skipped message + «Analizar de nuevo» -> forced run -> one-line summary. */
await check("1b. «Analizar periodo»: skipped (already analysed) or a finished run", async () => {
  await startRun();
  const first = await page
    .getByText(SKIPPED)
    .or(page.getByText(SUMMARY))
    .first()
    .waitFor({ timeout: 420_000 })
    .then(() => "ok");
  return first;
});

await check("1c. a second request is skipped and «Analizar de nuevo» forces one with a summary", async () => {
  if (!(await page.getByText(SKIPPED).count())) {
    await startRun();
    await page.getByText(SKIPPED).waitFor();
  }
  await page.getByRole("button", { name: "Analizar de nuevo" }).click();
  const line = page.getByText(SUMMARY);
  await line.waitFor({ timeout: 420_000 });
  return (await line.textContent()) ?? "";
});

await check("2. at least one discovery from the planted pattern", async () => {
  await page.getByRole("radio", { name: /^Nuevos \(\d+\)/ }).click();
  await rows().first().waitFor();
  const n = await rows().count();
  if (n < 1) throw new Error("no rows");
  titles = await rows().locator("a").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
  return `${n} item(s): ${titles.map((t) => t.slice(0, 60)).join(" | ")}`;
});
await shoot(page, "01-list");

await check("2b. dossier: gate checklist and payload (404 -> nothing sent)", async () => {
  await rows().first().locator("a").first().click();
  await openDossier();
  const checks = await page.locator("h3:has-text('Compuerta de evidencia') ~ ul > li").count();
  if (checks !== 8) throw new Error(`expected 8 gate checks, got ${checks}`);
  await page.getByRole("button", { name: "Ver lo que se envió al modelo" }).click();
  await page.getByText("No se envió nada al modelo").waitFor();
  await page.getByText(/Revisión 1 \(actual\)/).waitFor();
  return `${checks} gate checks`;
});
await shoot(page, "02-dossier");

/* The Q&A. The API of this run answers questions with a scripted fake model (api/scripts/e2e_app.py):
   no key, nothing leaves the machine. */
await check("2c. «Pregúntale al agente»: answer, lineage, evidence link, model payload, refusals", async () => {
  const ask = page.getByRole("region", { name: "Pregúntale al agente" });
  await ask.waitFor();
  await ask.getByRole("button", { name: "¿De dónde sale esta cifra?" }).first().click();
  await ask.getByText(/Esta cifra sale de .* viajes del periodo/).waitFor();
  const sources = ask.getByRole("list", { name: "Fuentes de la respuesta" });
  await sources.waitFor();
  await sources.getByRole("button", { name: "De dónde salen los datos" }).click();
  await ask.getByText("Tablas y columnas:").waitFor();
  // close the evidence, then a result citation must reopen it
  await page.getByText("¿Cómo lo comprobó? Ver evidencia").click();
  await page.getByRole("heading", { name: "Compuerta de evidencia" }).waitFor({ state: "hidden" });
  await sources.getByRole("button", { name: /Prueba de hipótesis/ }).click();
  await page.getByRole("heading", { name: "Compuerta de evidencia" }).waitFor();
  await ask.getByRole("button", { name: "Ver lo que se envió al modelo" }).click();
  await ask.getByText(/"model": "fake-model"/).waitFor();
  // out of scope: refused with a neutral note, never an error alert
  const box = ask.getByLabel("Tu pregunta al agente");
  for (const [q, reply] of [
    ["dame los nombres de los operadores", "No entrego nombres ni datos de personas"],
    ["¿Cuál es la capital de Francia?", "Esa pregunta no es sobre los datos de esta operación."],
  ] as const) {
    await box.fill(q);
    await ask.getByRole("button", { name: "Preguntar", exact: true }).click();
    await ask.getByText(reply).first().waitFor();
  }
  if (await ask.getByRole("alert").count()) throw new Error("a refusal was shown as an error");
  await shoot(page, "02c-ask");
  return "answer + lineage + evidence + payload + 2 refusals";
});

const detailHash = () => page.evaluate(() => window.location.hash);
let approvedHash = "";

await check("3. approve -> decision -> register", async () => {
  approvedHash = await detailHash();
  await page.getByRole("button", { name: "Aprobar propuesta" }).click();
  await page.waitForFunction(() => window.location.hash.startsWith("#/decision/"));
  await page.getByRole("button", { name: "Registrar decisión" }).waitFor();
  await shoot(page, "03a-decision-draft");
  await page.getByRole("button", { name: "Registrar decisión" }).click();
  await page.getByRole("button", { name: "Registrar intervención" }).waitFor();
  const alert = await page.getByRole("alert").count();
  if (alert) throw new Error(`write refused: ${await page.getByRole("alert").first().textContent()}`);
});
await shoot(page, "03-decision-registered");

// pick the discovery to change: the second one if it exists, otherwise the same feed order
const openNth = async (n: number) => {
  await page.goto(`${APP}/#/descubrimientos`);
  await page.getByRole("radio", { name: /^Nuevos \(\d+\)/ }).click();
  await rows().nth(n).waitFor();
  await rows().nth(n).locator("a").first().click();
};

const remaining = async () => {
  await page.goto(`${APP}/#/descubrimientos`);
  await page.getByRole("radio", { name: /^Nuevos \(\d+\)/ }).click();
  await page.waitForTimeout(500);
  return rows().count();
};

let changed = "";
await check("4. «Pedir cambios» produces a new revision", async () => {
  const n = await remaining();
  if (n < 1) throw new Error("nothing left to change");
  await openNth(0);
  changed = await detailHash();
  await page.getByRole("button", { name: "Pedir cambios", exact: true }).click();
  await page.getByLabel(/¿Qué debe cambiar\?/).fill("Falta separar el turno noche del turno día.");
  await page.getByRole("button", { name: "Enviar cambios" }).click();
  if (await page.getByRole("alert").count())
    throw new Error(`write refused: ${await page.getByRole("alert").first().textContent()}`);
  await page.getByText("El agente está reformulando la propuesta").first().waitFor();
  await shoot(page, "04-review");
  // the follow-up run publishes revision 2; the page polls the feed on its own
  await openDossier();
  await page.getByText(/Revisión 2 \(actual\)/).waitFor({ timeout: 420_000 });
  return "revision 2 visible";
});

await check("5. dismiss with a reason", async () => {
  const n = await remaining();
  // after revision 2 the changed item is back in "Nuevos"; dismiss the first one listed
  if (n < 1) throw new Error("nothing left to dismiss");
  await openNth(0);
  await page.getByRole("button", { name: "Descartar", exact: true }).click();
  await page.getByLabel(/¿Por qué lo descartas\?/).fill("No aplica a esta operación, ya está cubierto.");
  await page.getByRole("button", { name: "Descartar descubrimiento" }).click();
  if (await page.getByRole("alert").count())
    throw new Error(`write refused: ${await page.getByRole("alert").first().textContent()}`);
  await page.getByText("Descartado.").waitFor();
});
await shoot(page, "05-dismissed");

await check("6. Bitácora lines exist", async () => {
  await page.goto(`${APP}/#/bitacora`);
  await page.getByText(/Propuesta por el agente \(rev \d+\), aprobada por/).first().waitFor();
  await page.getByText(/con cambios solicitados por/).first().waitFor();
  await page.getByText(/descartada por/).first().waitFor();
});
await shoot(page, "06-bitacora");

await check("7. list page: general question, collapsed by default", async () => {
  await page.goto(`${APP}/#/descubrimientos`);
  const trigger = page.getByText("¿Dudas sobre los datos o el método? Pregúntale al agente");
  await trigger.waitFor();
  if (await page.getByLabel("Tu pregunta al agente").isVisible()) throw new Error("not collapsed");
  await trigger.click();
  const ask = page.getByRole("region", { name: "Pregúntale al agente" });
  await ask.getByRole("button", { name: "¿De dónde salen los datos?" }).click();
  await ask.getByText("Los datos salen de las tablas ciclos y telemetria").waitFor();
  await shoot(page, "07-ask-general");
});

step(consoleErrors.length === 0, "no uncaught page errors", consoleErrors.join(" | "));
await browser.close();
console.log(`RESULT failures=${failures} approved=${approvedHash} changed=${changed}`);
process.exit(failures ? 1 : 0);
