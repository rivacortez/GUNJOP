import type { ReactNode } from "react";
import { Disclosure, PageHead } from "../components/brecha";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PROCESSING_NOTE, STORAGE_NOTE } from "../repo";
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

export default function About() {
  return (
    <div className="grid gap-10">
      <PageHead
        eyebrow="Acerca de"
        title="brecha."
        lede="Lo que tu operación no ve, también le cuesta."
      />

      <Section id="what" title="Qué es brecha.">
        <dl className="qa max-w-[70ch]">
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
      </Section>

      <Section
        id="loop"
        title="El ciclo cerrado"
        intro="Cada decisión recorre las seis etapas. Una intervención que no funcionó también se registra como aprendizaje y abre una nueva vuelta."
      >
        <ol className="loop" aria-label="Etapas del ciclo">
          {STAGES.map((s) => (
            <li key={s.id}>{s.short}</li>
          ))}
          <li className="back">y de vuelta a Descubrir</li>
        </ol>
      </Section>

      <Section
        id="data"
        title="Privacidad y autoría de los datos"
        intro="Tus archivos y decisiones se quedan en este navegador; la app solo contiene datos agregados."
      >
        <Disclosure title="Ver el detalle">
          <dl className="qa max-w-[70ch]">
            <dt>Tus archivos</dt>
            <dd>
              Los archivos que cargas se procesan en este navegador y sus filas
              no se envían a ningún servidor.
            </dd>
            <dt>Procesamiento</dt>
            <dd>{PROCESSING_NOTE}</dd>
            <dt>Tus decisiones</dt>
            <dd>{STORAGE_NOTE}</dd>
            <dt>Origen de los datos</dt>
            <dd>
              El análisis usó una base de datos de acceso de solo lectura. La
              app contiene datos agregados, sin nombres de operadores ni filas
              crudas.
            </dd>
            <dt>Autoría</dt>
            <dd>
              Su publicación está sujeta a autorización del titular de los
              datos.
            </dd>
            <dt>Alcance</dt>
            <dd>
              Vista conceptual con datos históricos, sin conexión a una
              operación activa. Sin chatbot ni modelos predictivos: los
              escenarios son extrapolaciones lineales, marcadas como tales.
            </dd>
          </dl>
        </Disclosure>
      </Section>

      <Section id="vs" title="Dashboard tradicional frente a Brecha">
        <Disclosure title="Ver la comparación">
          <div className="table-wrap max-w-4xl">
            <Table>
              <TableCaption className="sr-only">
                Dashboard tradicional frente a Brecha
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Dashboard tradicional</TableHead>
                  <TableHead scope="col">Brecha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {CONTRAST.map(([a, b]) => (
                  <TableRow key={a}>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {a}
                    </TableCell>
                    <TableCell className="whitespace-normal">{b}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Disclosure>
      </Section>

      <Section id="map" title="Solicitud de GUNJOP → Entregable">
        <Disclosure title="Ver el cruce">
          <div className="table-wrap max-w-4xl">
            <Table>
              <TableCaption className="sr-only">
                Solicitud de GUNJOP y entregable correspondiente
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Solicitud</TableHead>
                  <TableHead scope="col">Entregable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {MAPPING.map(([a, b]) => (
                  <TableRow key={a}>
                    <TableCell className="w-2/5 align-top whitespace-normal">
                      <strong>{a}</strong>
                    </TableCell>
                    <TableCell className="whitespace-normal">{b}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Disclosure>
      </Section>

      <Section
        id="crit"
        title="Criterios de éxito"
        intro="Son metas para una prueba de usabilidad, no resultados: la prueba aún no se ha hecho (protocolo en docs/usability-test.md)."
      >
        <Disclosure title={`Ver las ${CRITERIA.length} metas`}>
          <ul className="plain max-w-[70ch] list-disc text-sm">
            {CRITERIA.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Disclosure>
      </Section>
    </div>
  );
}
