/* Section list: single source for the sidebar, the drawer and document titles. */
import {
  FileText,
  FlaskConical,
  House,
  Info,
  ListChecks,
  NotebookText,
  Sparkles,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  key: string;
  label: string;
  icon: LucideIcon;
  /** Small count badge, fed by the matching hook in AppNav. */
  badge?: "discoveries";
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Operación",
    items: [
      { href: "#/", key: "", label: "Inicio", icon: House },
      {
        href: "#/descubrimientos",
        key: "descubrimientos",
        label: "Descubrimientos",
        icon: Sparkles,
        badge: "discoveries",
      },
      { href: "#/acciones", key: "acciones", label: "Acciones", icon: ListChecks },
      { href: "#/bitacora", key: "bitacora", label: "Bitácora", icon: NotebookText },
    ],
  },
  {
    label: "Análisis",
    items: [
      { href: "#/comparador", key: "comparador", label: "Comparador", icon: Scale },
      { href: "#/simulador", key: "simulador", label: "Simulador", icon: SlidersHorizontal },
      { href: "#/verificador", key: "verificador", label: "Verificador", icon: ShieldCheck },
      { href: "#/reportes", key: "reportes", label: "Reportes", icon: FileText },
    ],
  },
  {
    label: "Referencia",
    items: [
      { href: "#/metodologia", key: "metodologia", label: "Método", icon: FlaskConical },
      { href: "#/acerca", key: "acerca", label: "Acerca de", icon: Info },
    ],
  },
];

export const TITLES: Record<string, string> = {
  "": "Inicio",
  decision: "Decisión",
  caso: "Decisión",
  ...Object.fromEntries(
    NAV_GROUPS.flatMap((g) => g.items.map((n) => [n.key, n.label])),
  ),
};

/** Sidebar item to highlight for a route, by shape only: decision pages belong to
    "Descubrimientos" when born from a discovery (disc-*), otherwise to "Acciones". */
export function navKeyFor(route: string[]): string {
  const [head = "", arg = ""] = route;
  if (head === "decision" || head === "caso") {
    return arg.startsWith("disc-") ? "descubrimientos" : "acciones";
  }
  return head;
}

export const TAGLINE = "Lo que tu operación no ve, también le cuesta.";

