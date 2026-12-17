import { Badge, PageHead, Src } from "../components/ui";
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
    why: "Los ciclos van uno tras otro (hueco mediano 0). La pérdida está dentro del ciclo, en el retorno vacío.",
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

export default function Method() {
  return (
    <>
      <PageHead
        eyebrow="Método"
        title="Cómo se verificó y qué se descartó"
        lede={`Datos de ciclos de acarreo y telemetría de 6 volquetes, ${PERIOD_LABEL}. Acceso de solo lectura; la app solo contiene cifras agregadas, sin nombres de operadores ni filas crudas.`}
      />

      <section className="card stack" aria-labelledby="m-how">
        <h2 id="m-how">Cómo se verificó</h2>
        <ol className="plan">
          <li>
            Se compararon dos fuentes del mismo viaje: el tonelaje anotado por
            despacho y el peso medido por la balanza del volquete.
          </li>
          <li>
            Se probó si la balanza mide algo físico: el combustible del tramo
            cargado sube con el peso medido (efectos fijos por volquete y ruta);
            en el retorno vacío, donde el peso no debería importar, no sube
            (prueba placebo).
          </li>
          <li>
            Se descompuso la brecha por destino, origen, pala, semana y
            material, para descartar que la explique un solo equipo o un
            incidente.
          </li>
          <li>
            Se midió el cambio de guardia dentro de cada ciclo (carga, acarreo,
            descarga, retorno) y no solo entre ciclos.
          </li>
          <li>
            Cada indicador tiene una implementación de referencia (
            <code>analysis/verify.py</code>) y la misma lógica corre en el
            navegador; ambas reproducen la línea base.
          </li>
        </ol>
        <Src k={["findings"]} />
      </section>

      <section className="card stack" aria-labelledby="m-disc">
        <h2 id="m-disc">Hipótesis descartadas</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Hipótesis</th>
                <th scope="col">Veredicto</th>
                <th scope="col">Por qué</th>
              </tr>
            </thead>
            <tbody>
              {DISCARDED.map((d) => (
                <tr key={d.h}>
                  <td>{d.h}</td>
                  <td>
                    <Badge
                      tone={
                        d.verdict === "Descartada"
                          ? "neutral"
                          : d.verdict === "Menor"
                            ? "good"
                            : "warning"
                      }
                    >
                      {d.verdict}
                    </Badge>
                  </td>
                  <td>{d.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Src k={["findings"]} />
      </section>

      <section className="card stack" aria-labelledby="m-lim">
        <h2 id="m-lim">Límites y supuestos</h2>
        <ul className="plain">
          {LIMITS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <Src k={["findings"]} />
      </section>

      <section className="card stack" aria-labelledby="m-rep">
        <h2 id="m-rep">Reproducir</h2>
        <pre className="code">{`# 1. Indicadores desde un CSV de ciclos (mismas columnas que la tabla ciclos)
python -I analysis/verify.py --csv ciclos.csv --label "Periodo nuevo" --out kpis.json

# 2. Desde la base de datos (incluye telemetría), conexión de solo lectura local
python -I analysis/verify.py --db --from 2026-10-01 --to 2026-10-31 --out kpis.json

# 3. Regenerar los datos agregados de esta app
cd app && npm run data && npm run build`}</pre>
        <p className="sub">
          El JSON resultante se carga en el verificador. Las credenciales nunca
          forman parte de los archivos: se leen del archivo de contraseñas local
          de PostgreSQL.
        </p>
      </section>
    </>
  );
}
