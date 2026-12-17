/* brecha. — Lo que tu operación no ve, también le cuesta.
   Design principle: the user does not need to become a data analyst to improve
   their operation. The unit is the operational decision, not the indicator. */
import { Menu } from "lucide-react";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHead } from "./components/brecha";
import { AppNav, Wordmark } from "./components/AppNav";
import { ConnectionBanner } from "./components/ConnectionBanner";
import { RoleSelect } from "./components/RoleSelect";
import { SourceBadge } from "./components/SourceBadge";
import { PROCESSING_NOTE } from "./repo";
const MobileMenu = lazy(() => import("./components/MobileMenu"));
const About = lazy(() => import("./pages/About"));
const Actions = lazy(() => import("./pages/Actions"));
const Comparator = lazy(() => import("./pages/Comparator"));
const Decision = lazy(() => import("./pages/Decision"));
const Discoveries = lazy(() => import("./pages/Discoveries"));
const DiscoveryDecision = lazy(() => import("./pages/DiscoveryDecision"));
import Home from "./pages/Home";
const Logbook = lazy(() => import("./pages/Logbook"));
const Method = lazy(() => import("./pages/Method"));
const Reports = lazy(() => import("./pages/Reports"));
const Simulator = lazy(() => import("./pages/Simulator"));
const Verifier = lazy(() => import("./pages/Verifier"));
import { caseById } from "./domain/cases";
import { TAGLINE, TITLES } from "./lib/nav";
import { useRoute } from "./lib/store";

function Page({ route }: { route: string[] }) {
  const [head = "", arg] = route;
  switch (head) {
    case "":
      return <Home />;
    case "decision":
    case "caso":
      // A decision born from a discovery has its own id ("disc-…"), not a built-in case id.
      return arg && !caseById(arg) ? (
        <DiscoveryDecision key={arg} id={arg} />
      ) : (
        <Decision key={arg} id={arg ?? ""} />
      );
    case "descubrimientos":
      return <Discoveries key={arg} id={arg} />;
    case "comparador":
      return <Comparator />;
    case "simulador":
      return <Simulator />;
    case "acciones":
      return <Actions />;
    case "bitacora":
      return <Logbook />;
    case "verificador":
      return <Verifier />;
    case "reportes":
      return <Reports role={arg} />;
    case "metodologia":
      return <Method />;
    case "acerca":
      return <About />;
    default:
      return (
        <PageHead eyebrow="Error 404" title="Página no encontrada">
          <a href="#/">Volver al inicio</a>
        </PageHead>
      );
  }
}

export default function App() {
  const route = useRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const current =
    route[0] === "decision" || route[0] === "caso" ? "" : (route[0] ?? "");

  // On navigation: update the title and move focus to the content (not on first load).
  const first = useRef(true);
  const path = route.join("/");
  useEffect(() => {
    const head = route[0] ?? "";
    document.title = `${TITLES[head] ?? "brecha."} · brecha.`;
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById("main")?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  return (
    <>
      <a
        className="sr-only z-[100] rounded-md bg-card px-3 py-2 text-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Saltar al contenido
      </a>
      <div className="shell lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside
          aria-label="Navegación principal"
          className="topbar hidden border-r bg-card lg:block"
        >
          <div className="sticky top-0 flex h-svh flex-col">
          <div className="grid gap-1 px-5 pt-5 pb-4">
            <Wordmark className="w-fit" />
            <p className="text-xs leading-snug text-muted-foreground">
              {TAGLINE}
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
            <AppNav current={current} />
          </div>
          <div className="grid gap-3 border-t p-3">
            <RoleSelect />
            <SourceBadge className="block px-1" />
          </div>
          </div>
        </aside>
        <div className="flex min-w-0 flex-col lg:min-h-svh">
          <header className="topbar sticky top-0 z-30 border-b bg-card lg:hidden">
            <div className="page flex h-14 items-center justify-between gap-3">
              <Wordmark />
              <Button
                variant="outline"
                size="icon"
                aria-label="Abrir menú"
                aria-haspopup="dialog"
                onClick={() => setMenuOpen(true)}
              >
                <Menu aria-hidden="true" />
              </Button>
              {menuOpen && (
                <Suspense fallback={null}>
                  <MobileMenu
                    current={current}
                    onClose={() => setMenuOpen(false)}
                  />
                </Suspense>
              )}
            </div>
          </header>
      <ConnectionBanner />
      <main
        id="main"
        tabIndex={-1}
        className="page outline-none grid grid-cols-[minmax(0,1fr)] gap-6 pt-8 pb-16"
      >
        <Suspense
          fallback={
            <div
              role="status"
              aria-label="Cargando la página"
              className="grid gap-3"
            >
              <div className="h-4 w-40 animate-pulse rounded bg-muted" />
              <div className="h-9 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-40 animate-pulse rounded-xl bg-muted" />
            </div>
          }
        >
          <Page route={route} />
        </Suspense>
      </main>
      <footer className="footer border-t bg-card">
        <div className="page grid gap-1 py-6 text-sm text-muted-foreground">
          <p>
            <strong className="font-semibold text-foreground">
              Vista conceptual · datos históricos · sin conexión a una operación
              activa.
            </strong>{" "}
            Datos agregados; su publicación está sujeta a autorización del
            titular de los datos. {PROCESSING_NOTE}
          </p>
          <p>
            <a href="#/acerca">Acerca de brecha.</a>
          </p>
        </div>
      </footer>
        </div>
      </div>
    </>
  );
}