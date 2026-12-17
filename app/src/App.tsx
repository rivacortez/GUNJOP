/* brecha. — Lo que tu operación no ve, también le cuesta.
   Design principle: the user does not need to become a data analyst to improve
   their operation. The unit is the operational decision, not the indicator. */
import { Menu, Users } from "lucide-react";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PageHead } from "./components/brecha";
import { ConnectionBanner } from "./components/ConnectionBanner";
import { SourceBadge } from "./components/SourceBadge";
import { PROCESSING_NOTE } from "./repo";
const MobileMenu = lazy(() => import("./components/MobileMenu"));
const About = lazy(() => import("./pages/About"));
const Actions = lazy(() => import("./pages/Actions"));
const Comparator = lazy(() => import("./pages/Comparator"));
const Decision = lazy(() => import("./pages/Decision"));
import Home from "./pages/Home";
const Logbook = lazy(() => import("./pages/Logbook"));
const Method = lazy(() => import("./pages/Method"));
const Reports = lazy(() => import("./pages/Reports"));
const Simulator = lazy(() => import("./pages/Simulator"));
const Verifier = lazy(() => import("./pages/Verifier"));
import { ROLES } from "./domain/roles";
import { useRole, useRoute, type RoleView } from "./lib/store";

interface NavItem {
  href: string;
  key: string;
  label: string;
}

/** Primary destinations: the daily loop. */
const PRIMARY: NavItem[] = [
  { href: "#/", key: "", label: "Inicio" },
  { href: "#/comparador", key: "comparador", label: "Comparador" },
  { href: "#/simulador", key: "simulador", label: "Simulador" },
  { href: "#/acciones", key: "acciones", label: "Acciones" },
  { href: "#/bitacora", key: "bitacora", label: "Bitácora" },
];
/** Reference and tooling, grouped under "Más". */
const MORE: NavItem[] = [
  { href: "#/verificador", key: "verificador", label: "Verificador" },
  { href: "#/reportes", key: "reportes", label: "Reportes" },
  { href: "#/metodologia", key: "metodologia", label: "Método" },
  { href: "#/acerca", key: "acerca", label: "Acerca de" },
];

const TITLES: Record<string, string> = {
  "": "Inicio",
  decision: "Decisión",
  caso: "Decisión",
  comparador: "Comparador",
  simulador: "Simulador",
  acciones: "Acciones",
  bitacora: "Bitácora",
  verificador: "Verificador",
  reportes: "Reportes",
  metodologia: "Método",
  acerca: "Acerca de",
};

function Page({ route }: { route: string[] }) {
  const [head = "", arg] = route;
  switch (head) {
    case "":
      return <Home />;
    case "decision":
    case "caso":
      return <Decision key={arg} id={arg ?? ""} />;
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

const navLink =
  "inline-flex h-16 flex-row items-center justify-center rounded-none border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground no-underline transition-colors hover:text-foreground hover:no-underline aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-foreground";

function RoleSelect({ className }: { className?: string }) {
  const [role, setRole] = useRole();
  const label =
    role === "todos"
      ? "Todos los roles"
      : (ROLES.find((r) => r.id === role)?.name ?? role);
  const short =
    role === "todos"
      ? "Todos"
      : (ROLES.find((r) => r.id === role)?.short ?? role);
  return (
    <Select value={role} onValueChange={(v) => setRole(v as RoleView)}>
      <SelectTrigger
        aria-label="Ver como rol"
        className={cn(
          "w-[148px] bg-card sm:w-auto sm:min-w-[16rem]",
          className,
        )}
      >
        <Users aria-hidden="true" className="hidden sm:block" />
        <SelectValue>
          <span className="hidden text-muted-foreground sm:inline">
            Ver como
          </span>
          <span className="truncate sm:hidden">{short}</span>
          <span className="hidden truncate sm:inline">{label}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value="todos">Todos los roles</SelectItem>
        {ROLES.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function App() {
  const route = useRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const current =
    route[0] === "decision" || route[0] === "caso" ? "" : (route[0] ?? "");
  const moreActive = MORE.some((n) => n.key === current);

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
      <header className="topbar sticky top-0 z-30 border-b bg-card">
        <div className="page flex h-16 items-center gap-3">
          <a
            className="flex shrink-0 items-center text-lg font-bold tracking-tight text-foreground no-underline hover:no-underline"
            href="#/"
            aria-label="brecha., inicio"
          >
            brecha<span className="text-primary">.</span>
          </a>
          <NavigationMenu
            viewport={false}
            aria-label="Secciones"
            className="ml-4 hidden lg:flex"
          >
            <NavigationMenuList>
              {PRIMARY.map((n) => (
                <NavigationMenuItem key={n.key}>
                  <NavigationMenuLink
                    href={n.href}
                    className={navLink}
                    aria-current={current === n.key ? "page" : undefined}
                  >
                    {n.label}
                  </NavigationMenuLink>
                </NavigationMenuItem>
              ))}
              <NavigationMenuItem>
                <NavigationMenuTrigger
                  className={cn(
                    "h-16 rounded-none border-b-2 border-transparent px-3 text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=open]:bg-transparent",
                    moreActive &&
                      "border-primary font-semibold text-foreground",
                  )}
                >
                  Más
                </NavigationMenuTrigger>
                <NavigationMenuContent>
                  <ul className="grid w-44 gap-0.5">
                    {MORE.map((n) => (
                      <li key={n.key}>
                        <NavigationMenuLink
                          href={n.href}
                          aria-current={current === n.key ? "page" : undefined}
                          className="flex min-h-10 items-center no-underline hover:no-underline aria-[current=page]:bg-selected aria-[current=page]:font-semibold"
                        >
                          {n.label}
                        </NavigationMenuLink>
                      </li>
                    ))}
                  </ul>
                </NavigationMenuContent>
              </NavigationMenuItem>
            </NavigationMenuList>
          </NavigationMenu>
          <div className="ml-auto flex items-center gap-2">
            <SourceBadge className="hidden lg:inline-flex" />
            <RoleSelect />
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Abrir menú de secciones"
              aria-haspopup="dialog"
              onClick={() => setMenuOpen(true)}
            >
              <Menu aria-hidden="true" />
            </Button>
            {menuOpen && (
              <Suspense fallback={null}>
                <MobileMenu
                  current={current}
                  items={[PRIMARY, MORE]}
                  onClose={() => setMenuOpen(false)}
                />
              </Suspense>
            )}
          </div>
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
          <SourceBadge className="block mt-2 lg:hidden" />
          <p>
            <a href="#/acerca">Acerca de brecha.</a>
          </p>
        </div>
      </footer>
    </>
  );
}
