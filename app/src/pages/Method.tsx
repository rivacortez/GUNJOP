import type { ReactNode } from "react";
import { Status, Disclosure, PageHead, Sources } from "../components/brecha";
import { PERIOD_LABEL, quality } from "../data";
import { fmt0 } from "../lib/format";

const DISCARDED: {
  h: string;
  verdict: "Descartada" | "Menor" | "No concluyente";
  why: string;
}[] = [
  {
    h: "La balanza del volquete no responde a la carga",
    verdict: "Descartada",
    why: "Responde al consumo de combustible del tramo cargado (intervalo agrupado 0.017–0.150 unidades/t; placebo ≈ 0) y a la densidad de cada material. Su calibración absoluta NO está probada.",
  },
  {
    h: "FR01 carga mejor que las demás palas",
    verdict: "Descartada",
    why: "FR01 solo carga ripios (511 de 511 viajes), un material más liviano. En ripios el registro anota de más (−7.7 %).",
  },
  {
    h: "Una sola pala provoca el posible exceso de carga",
    verdict: "Descartada",
    why: "En Tajo Justa las 7 palas promedian entre 235 y 238 t: el efecto es de toda la flota.",
  },
  {
    h: "Una guardia carga distinto que la otra",
    verdict: "Descartada",
    why: "62.6 % frente a 64.4 % de viajes sobre 110 %; medianas de ciclo 20.3 frente a 20.1 min.",
  },
  {
    h: "Las horas de los ciclos están mal registradas",
    verdict: "Descartada",
    why: "0 fases fuera de orden, 0 ciclos superpuestos, sin tope artificial de 120 min.",
  },
  {
    h: "La pérdida del relevo está entre ciclos",
    verdict: "Descartada",
    why: "Los ciclos van uno tras otro (hueco mediano 0). La pérdida está dentro del ciclo, en el regreso sin carga (retorno vacío).",
  },
  {
    h: "Se pierde mucho tiempo en cola en chancadora",
    verdict: "Menor",
    why: "Exceso de descarga: ≈60 h-volquete al mes en OXI y ≈42 en SUL. Real, pero pequeño frente al relevo.",
  },
  {
    h: "Diferencias entre operadores",
    verdict: "No concluyente",
    why: "En la ruta principal la mediana va de 16.5 a 20.3 min, sin controlar hora ni tráfico. No se publica por persona.",
  },
  {
    h: "Exceso de velocidad",
    verdict: "No concluyente",
    why: "Las bajadas cargadas son tan rápidas como las vacías, pero no hay un límite del sitio en los datos para comparar.",
  },
  {
    h: "El ranking de palas por registro dice quién rinde",
    verdict: "Descartada",
    why: "Dentro de Tajo Justa el registro varía solo ≈0.6 t entre palas: la inversión la explica el material, no la pala.",
  },
];

const LIMITS = [
  "Que ≈212 t sea la carga meta es un supuesto: el modelo de volquete y su carga nominal no están en la base de datos. El caso 003 depende de ese supuesto; los demás no.",
  "La calibración absoluta de la balanza no se puede probar aquí: el combustible muestra que responde al peso, pero no descarta un desfase constante. Hace falta contrastar 2 o 3 volquetes en una balanza de plataforma.",
  `La telemetría es desigual: ${fmt0(quality.cycles_total)} ciclos en total, solo una parte con telemetría utilizable; CA-03 tiene cientos de horas sin señal y dos volquetes no reportan cota.`,
  "Las unidades de combustible no se conocen (litros o galones): se reportan como unidades del contador.",
  "La separación mineral/desmonte sale del nombre del destino (CHANCADORA y STK = mineral; BOT y DIQ = desmonte).",
  "No sabemos por qué el registro se mueve al revés del peso: puede ser una estimación volumétrica, un conteo de cucharones o una regla de ingreso manual. Mostramos que ocurre, no su mecanismo.",
  "Los 50 ciclos sin registro (7,272 t medidas) se toman de los hallazgos del análisis; el resto de cifras de higiene se recalculan en el verificador.",
];

/** An unframed page section: heading + prose-width body. */
function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t pt-8">
      <h2 id={id}>{title}</h2>
      {intro && <p className="sub max-w-[70ch]">{intro}</p>}
      {children}
    </section>
  );
}

/** One verification step: plain words first, technical detail on demand. */
function Step({
  n,
  title,
  plain,
  children,
}: {
  n: number;
  title: string;
  plain: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="grid max-w-[70ch] gap-1">
      <h3>
        <span className="text-muted-foreground tabular-nums">{n}. </span>
        {title}
      </h3>
      <p className="m-0 text-sm">
        <span className="font-semibold">En palabras simples: </span>
        {plain}
      </p>
      <Disclosure title="Detalle técnico">
        <div className="grid gap-2 text-sm">{children}</div>
      </Disclosure>
    </li>
  );
}

export default function Method() {
  return (
    <div className="grid gap-10">
      <PageHead
        eyebrow="Método"
        title="Cómo se verificó y qué se descartó"
        lede={`Ciclos de acarreo y telemetría de 6 volquetes, ${PERIOD_LABEL}. Solo cifras agregadas, sin operadores ni filas crudas.`}
      />

      <Section id="m-how" title="Cómo se verificó">
        <ol className="m-0 grid list-none gap-5 p-0">
          <Step
            n={1}
            title="Comparar dos fuentes del mismo viaje"
            plain="se puso lado a lado lo que anotó el despacho y lo que midió la balanza del volquete, viaje por viaje."
          >
            <p className="m-0">
              Se compararon dos fuentes del mismo viaje: el tonelaje anotado por
              despacho y el peso medido por la balanza del volquete.
            </p>
            <p className="m-0">
              <strong>Cruce de tablas (join).</strong> Los identificadores de
              camión se escriben distinto en cada tabla (<code>CA01</code> en{" "}
              <code>ciclos</code>, <code>CA-01</code> en <code>telemetria</code>
              ), así que se normalizan antes de cualquier cruce.
            </p>
          </Step>
          <Step
            n={2}
            title="Probar que la balanza mide algo físico"
            plain="un camión que lleva más peso debería gastar más combustible con carga, pero no al volver vacío. Eso fue lo que se encontró."
          >
            <p className="m-0">
              Se probó si la balanza mide algo físico: el combustible del tramo
              cargado sube con el peso medido (efectos fijos por volquete y
              ruta); en el regreso sin carga, donde el peso no debería importar, no
              sube (prueba placebo).
            </p>
            <dl className="qa">
              <dt>Efectos fijos</dt>
              <dd>
                Cada viaje se compara solo con viajes del mismo camión, origen y
                destino (efectos fijos camión × origen × destino, controlando
                distancia), para que la diferencia no venga de otra ruta u otro
                equipo.
              </dd>
              <dt>Placebo</dt>
              <dd>
                El mismo modelo con el combustible del regreso sin carga: 0.009
                ±0.063, es decir, ≈ 0. Si el combustible subiera también ahí, la
                causa sería otra.
              </dd>
              <dt>Incertidumbre</dt>
              <dd>
                Los viajes de una misma guardia no son independientes, así que
                el intervalo usa errores cluster-robustos (clusters = camión ×
                guardia × fecha de guardia; 242). El intervalo del tramo cargado
                es 0.017–0.150 unidades/t.
              </dd>
            </dl>
          </Step>
          <Step
            n={3}
            title="Descartar que lo explique un solo equipo"
            plain="se repartió la brecha por grupos para ver si un solo equipo o un solo día la causaba. No fue así."
          >
            <p className="m-0">
              Se descompuso la brecha por destino, origen, pala, semana y
              material, para descartar que la explique un solo equipo o un
              incidente.
            </p>
          </Step>
          <Step
            n={4}
            title="Mirar el cambio de guardia por dentro"
            plain="en vez de contar solo el tiempo entre viajes, se midió cada tramo del viaje: dónde se pierde el tiempo durante el relevo."
          >
            <p className="m-0">
              Se midió el cambio de guardia dentro de cada ciclo (carga,
              acarreo, descarga, regreso) y no solo entre ciclos.
            </p>
          </Step>
          <Step
            n={5}
            title="Repetirlo con el verificador"
            plain="el mismo cálculo corre en Python y en tu navegador y debe dar lo mismo. Así puedes comprobar un periodo nuevo sin confiar en nosotros."
          >
            <p className="m-0">
              Cada indicador tiene una implementación de referencia (
              <code>analysis/verify.py</code>) y la misma lógica corre en el
              navegador; ambas reproducen la línea base.
            </p>
            <dl className="qa">
              <dt>Bootstrap por clusters</dt>
              <dd>
                Compara dos periodos por diferencia de medianas (o de
                proporciones). Para medir la incertidumbre se remuestrean los
                grupos camión × guardia × fecha operativa, no viajes sueltos (B
                = 2000, semilla 20261217).
              </dd>
              <dt>Paridad</dt>
              <dd>
                <code>analysis/parity_test.py</code> corre ambas
                implementaciones sobre 7 fixtures compartidos (resultado ALL
                PASS). Hizo falta una suma secuencial en Python para igualar a
                JavaScript al último dígito.
              </dd>
            </dl>
          </Step>
        </ol>
        <Sources k={["findings"]} />
      </Section>

      <Section
        id="m-disc"
        title="Hipótesis descartadas"
        intro="Cada hipótesis se contrastó con los datos. Descartada significa que los datos no la sostienen; no concluyente, que no alcanzan para decidir."
      >
        <ul className="m-0 grid max-w-[70ch] list-none gap-3 p-0">
          {DISCARDED.map((d) => (
            <li
              key={d.h}
              className="grid gap-0.5 border-b pb-3 last:border-b-0"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="m-0 max-w-[50ch] text-sm">{d.h}</h3>
                <Status
                  tone={
                    d.verdict === "Descartada"
                      ? "neutral"
                      : d.verdict === "Menor"
                        ? "good"
                        : "warning"
                  }
                >
                  {d.verdict}
                </Status>
              </div>
              <Disclosure title="Ver evidencia">
                <p className="m-0 text-sm text-muted-foreground">{d.why}</p>
              </Disclosure>
            </li>
          ))}
        </ul>
        <Sources k={["findings"]} />
      </Section>

      <Section
        id="m-lim"
        title="Límites y supuestos"
        intro="Estas cifras tienen límites que conviene conocer antes de actuar."
      >
        <Disclosure title={`Ver los ${LIMITS.length} límites`}>
          <ul className="plain max-w-[70ch] list-disc text-sm">
            {LIMITS.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Disclosure>
      </Section>

      <Section
        id="m-rep"
        title="Reproducir"
        intro="El JSON resultante se carga en el verificador; las credenciales nunca forman parte de los archivos."
      >
        <Disclosure title="Ver comandos">
          <div className="grid gap-3">
            <pre className="code max-w-[90ch]">{`# 1. Indicadores desde un CSV de ciclos (mismas columnas que la tabla ciclos)
python -I analysis/verify.py --csv ciclos.csv --label "Periodo nuevo" --out kpis.json

# 2. Desde la base de datos (incluye telemetría), conexión de solo lectura local
python -I analysis/verify.py --db --from 2026-10-01 --to 2026-10-31 --out kpis.json

# 3. Regenerar los datos agregados de esta app
cd app && npm run data && npm run build`}</pre>
            <p className="sub m-0 max-w-[70ch]">
              Las credenciales se leen del archivo de contraseñas local de
              PostgreSQL.
            </p>
          </div>
        </Disclosure>
      </Section>
    </div>
  );
}
