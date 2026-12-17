/* Tiny persisted state: hash router, theme and selected role. No dependencies. */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { RoleId } from "../domain/roles";

/* ---------- hash router ---------- */
function hashPath(): string {
  const h = window.location.hash.replace(/^#/, "");
  return h.startsWith("/") ? h : "/";
}
function subscribeHash(l: () => void) {
  window.addEventListener("hashchange", l);
  return () => window.removeEventListener("hashchange", l);
}
/** Returns the path segments after "#/", e.g. "#/caso/registro" -> ["caso", "registro"]. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribeHash, hashPath);
  const path = hash.split("?")[0] ?? "/";
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);
  return path.split("/").filter(Boolean).map(decodeURIComponent);
}
/** Query parameter inside the hash: "#/acciones?caso=registro". */
export function hashParam(name: string): string | null {
  const q = hashPath().split("?")[1];
  return q ? new URLSearchParams(q).get(name) : null;
}

/* ---------- small persisted values ---------- */
function persisted<T extends string>(
  key: string,
  fallback: T,
  valid: (v: string) => v is T,
) {
  const listeners = new Set<() => void>();
  let value: T = fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw && valid(raw)) value = raw;
  } catch {
    /* storage disabled */
  }
  return {
    get: () => value,
    set(next: T) {
      value = next;
      try {
        localStorage.setItem(key, next);
      } catch {
        /* storage disabled */
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

/* ---------- theme ---------- */
export type ThemeMode = "auto" | "light" | "dark";
const isTheme = (v: string): v is ThemeMode =>
  v === "auto" || v === "light" || v === "dark";
const themeStore = persisted<ThemeMode>("brecha.theme", "auto", isTheme);

function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", mode);
}
// "?theme=dark" in the URL wins (handy for screenshots and for sharing a view).
const urlTheme = new URLSearchParams(window.location.search).get("theme");
if (urlTheme && isTheme(urlTheme)) themeStore.set(urlTheme);
applyTheme(themeStore.get());

export function useTheme(): [ThemeMode, (m: ThemeMode) => void] {
  const mode = useSyncExternalStore(themeStore.subscribe, themeStore.get);
  return [
    mode,
    (m) => {
      themeStore.set(m);
      applyTheme(m);
    },
  ];
}

/** Resolved light/dark, following the OS when the mode is "auto". */
export function useIsDark(): boolean {
  const [mode] = useTheme();
  const [osDark, setOsDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setOsDark(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return mode === "dark" || (mode === "auto" && osDark);
}

/* ---------- role ---------- */
export type RoleView = RoleId | "todos";
const ROLE_IDS = [
  "todos",
  "gerente",
  "jefe_guardia",
  "despachador",
  "planta",
  "mantenimiento",
  "planificador",
  "operador",
];
const isRole = (v: string): v is RoleView => ROLE_IDS.includes(v);
const roleStore = persisted<RoleView>("brecha.role", "todos", isRole);
// "?rol=jefe_guardia" in the URL opens that role's home (deep link, screenshots).
const urlRole = new URLSearchParams(window.location.search).get("rol");
if (urlRole && isRole(urlRole)) roleStore.set(urlRole);
export function useRole(): [RoleView, (r: RoleView) => void] {
  return [
    useSyncExternalStore(roleStore.subscribe, roleStore.get),
    roleStore.set,
  ];
}

/** Save text as a file download (export of actions, results). */
export function download(
  name: string,
  text: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
