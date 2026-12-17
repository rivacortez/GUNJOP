import { PageHead } from "../components/ui";
import { PROCESSING_NOTE } from "../repo";
import { STAGES } from "../domain/loop";

const CONTRAST: [string, string][] = [
  ["Muestra indicadores", "Descubre situaciones que requieren intervención"],
  ["El usuario busca anomalías", "Prioriza descubrimientos"],
  ["Muestra lo que ocurrió", "Explica qué decisión considerar"],
  ["El usuario interpreta gráficos", "Entrega evidencia comprensible"],
  ["Termina en un reporte", "Continúa hasta evaluar la intervención"],
  ["Monitorea", "Facilita el aprendizaje operacional"],
];

const MAPPING: [string, string][] = [
  [
    "Encuentra algo",
    "Cinco situaciones priorizadas por impacto, certeza y facilidad de acción (inicio).",
  ],
  [
    "que la operación debería saber",
    "Cada situación se presenta como una decisión, con sus seis preguntas y su costo.",
  ],
  [
    "y no sabe",
    "Novedad pendiente de confirmar con la operación: Brecha no sabe qué conoce ya la mina; cada caso lo pregunta en «¿Qué no sabemos todavía?».",
  ],
  [
    "Demuéstralo",
    "Evidencia por niveles de respaldo, gráfico con tabla, detalle técnico y fuentes reproducibles (analysis/, verify.py).",
  ],
  [
    "construye lo necesario",
    "Este prototipo: decisiones, propuestas de intervención, acciones, bitácora, verificador y reportes por rol.",
  ],
  [
    "para que alguien actúe sobre ello",
    "Cada decisión tiene responsable, propuesta copiable, indicador y verificación antes/después.",
  ],
];

const CRITERIA = [
  "Identificar el problema prioritario en menos de 30 segundos.",
  "Entender un hallazgo en menos de 2 minutos.",
  "Al menos 90 % nombra correctamente la siguiente acción.",
  "100 % de los hallazgos con evidencia reproducible.",
  "100 % de las acciones con responsable e indicador.",
  "0 resultados presentados sin evidencia.",
];

export default function About() {
  return (
    <>
      <PageHead
        eyebrow="Acerca de"
        title="brecha."
        lede="Lo que tu operación no ve, también le cuesta."
      />

      <section className="card identity" aria-label="Identidad">
        <dl className="qa">
          <dt>Propósito</dt>
          <dd>
            Convertir conocimiento operacional oculto en decisiones accionables
            y resultados verificables.
          </dd>
          <dt>Propuesta de valor</dt>
          <dd>
            Descubre lo que importa, comprende su impacto, actúa con evidencia y
            comprueba el resultado.
          </dd>
          <dt>Principio de diseño</dt>
          <dd>
            El usuario no necesita convertirse en analista para mejorar su
            operación.
          </dd>
          <dt>Unidad fundamental</dt>
          <dd>La decisión operacional, no el indicador.</dd>
        </dl>
      </section>

      <section className="card stack" aria-labelledby="loop">
        <h2 id="loop">El ciclo cerrado</h2>
        <ol className="loop" aria-label="Etapas del ciclo">
          {STAGES.map((s) => (
            <li key={s.id}>{s.short}</li>
          ))}
          <li className="back">y de vuelta a Descubrir</li>
        </ol>
        <p className="sub">
          Cada decisión recorre las seis etapas. Una intervención que no
          funcionó también se registra como aprendizaje y abre una nueva vuelta.
        </p>
      </section>

      <section className="card stack" aria-labelledby="vs">
        <h2 id="vs">Dashboard tradicional frente a Brecha</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Dashboard tradicional</th>
                <th scope="col">Brecha</th>
              </tr>
            </thead>
            <tbody>
              {CONTRAST.map(([a, b]) => (
                <tr key={a}>
                  <td>{a}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack" aria-labelledby="map">
        <h2 id="map">Solicitud de GUNJOP → Entregable</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Solicitud</th>
                <th scope="col">Entregable</th>
              </tr>
            </thead>
            <tbody>
              {MAPPING.map(([a, b]) => (
                <tr key={a}>
                  <td>
                    <strong>{a}</strong>
                  </td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack" aria-labelledby="crit">
        <h2 id="crit">Criterios de éxito</h2>
        <p className="sub">
          Metas propuestas para una prueba de usabilidad con profesionales de la
          operación. Son metas, no resultados: la prueba aún no se ha hecho
          (protocolo en docs/usability-test.md).
        </p>
        <ul className="plain">
          {CRITERIA.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>

      <section className="card stack" aria-labelledby="data">
        <h2 id="data">Datos y privacidad</h2>
        <ul className="plain">
          <li>
            Datos agregados; su publicación está sujeta a autorización del
            titular de los datos.
          </li>
          <li>
            {PROCESSING_NOTE} Los archivos que cargas se procesan en este
            navegador y sus filas no se envían a ningún servidor.
          </li>
          <li>
            Sin nombres de operadores ni filas crudas. Vista conceptual con
            datos históricos, sin conexión a una operación activa.
          </li>
          <li>
            Sin chatbot ni modelos predictivos: los escenarios son
            extrapolaciones lineales, marcadas como tales.
          </li>
        </ul>
      </section>
    </>
  );
}
