/* brecha. — Lo que tu operación no ve, también le cuesta.
   Design principle: the user does not need to become a data analyst to improve
   their operation. The unit is the operational decision, not the indicator. */
import { ConnectionBanner } from "./components/ConnectionBanner";
import { PROCESSING_NOTE } from "./repo";
import About from "./pages/About";
import Actions from "./pages/Actions";
import Comparator from "./pages/Comparator";
import Decision from "./pages/Decision";
import Home from "./pages/Home";
import Logbook from "./pages/Logbook";
import Method from "./pages/Method";
import Reports from "./pages/Reports";
import Simulator from "./pages/Simulator";
import Verifier from "./pages/Verifier";
import { ROLES } from "./domain/roles";
import {
  useRole,
  useRoute,
  useTheme,
  type RoleView,
  type ThemeMode,
} from "./lib/store";

const NAV: { href: string; key: string; label: string }[] = [
  { href: "#/", key: "", label: "Inicio" },
  { href: "#/comparador", key: "comparador", label: "Comparador" },
  { href: "#/simulador", key: "simulador", label: "Simulador" },
  { href: "#/acciones", key: "acciones", label: "Acciones" },
  { href: "#/bitacora", key: "bitacora", label: "Bitácora" },
  { href: "#/verificador", key: "verificador", label: "Verificador" },
  { href: "#/reportes", key: "reportes", label: "Reportes" },
  { href: "#/metodologia", key: "metodologia", label: "Método" },
  { href: "#/acerca", key: "acerca", label: "Acerca de" },
];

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
        <header className="page-head">
          <h1>Página no encontrada</h1>
          <a href="#/">Volver al inicio</a>
        </header>
      );
  }
}

export default function App() {
  const route = useRoute();
  const [theme, setTheme] = useTheme();
  const [role, setRole] = useRole();
  const current =
    route[0] === "decision" || route[0] === "caso" ? "" : (route[0] ?? "");

  return (
    <>
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Saltar al contenido
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/" aria-label="brecha., inicio">
            <span className="brand-name">
              brecha<span className="brand-dot">.</span>
            </span>
            <span className="brand-tag">
              Lo que tu operación no ve, también le cuesta.
            </span>
          </a>
          <nav className="nav" aria-label="Secciones">
            {NAV.map((n) => (
              <a
                key={n.key}
                href={n.href}
                aria-current={current === n.key ? "page" : undefined}
              >
                {n.label}
              </a>
            ))}
          </nav>
          <div className="controls">
            <label>
              <span className="sr-only">Rol</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as RoleView)}
                aria-label="Ver como rol"
              >
                <option value="todos">Todos los roles</option>
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Tema</span>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeMode)}
                aria-label="Tema de color"
              >
                <option value="auto">Tema: sistema</option>
                <option value="light">Tema: claro</option>
                <option value="dark">Tema: oscuro</option>
              </select>
            </label>
          </div>
        </div>
      </header>
      <ConnectionBanner />
      <main id="main" tabIndex={-1}>
        <Page route={route} />
      </main>
      <footer className="footer">
        <strong>
          Vista conceptual · datos históricos · sin conexión a una operación
          activa.
        </strong>{" "}
        Datos agregados; su publicación está sujeta a autorización del titular
        de los datos. {PROCESSING_NOTE}{" "}
        <a href="#/acerca">Acerca de brecha.</a>
      </footer>
    </>
  );
}
