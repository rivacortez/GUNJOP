/* Grouped section navigation, shared by the desktop sidebar and the mobile drawer.
   Routing is hash-based (see lib/store), so items are plain anchors with aria-current. */
import { cn } from "@/lib/utils";
import { useDiscoveryView } from "../domain/discoveryStore";
import { NAV_GROUPS } from "../lib/nav";

export function Wordmark({ className }: { className?: string }) {
  return (
    <a
      className={cn(
        "text-lg font-bold tracking-tight text-foreground no-underline hover:no-underline",
        className,
      )}
      href="#/"
      aria-label="brecha., inicio"
    >
      brecha<span className="text-primary">.</span>
    </a>
  );
}

export function AppNav({
  current,
  onNavigate,
  touch,
}: {
  current: string;
  onNavigate?: () => void;
  /** Taller rows (44px) for touch surfaces. */
  touch?: boolean;
}) {
  const newCount = useDiscoveryView().counts.new;
  return (
    <nav aria-label="Secciones" className="grid gap-5">
      {NAV_GROUPS.map((g) => (
        <div key={g.label} role="group" aria-label={g.label} className="grid gap-0.5">
          <div className="eyebrow px-3 pb-1 text-[11px]" aria-hidden="true">
            {g.label}
          </div>
          {g.items.map((n) => {
            const active = current === n.key;
            return (
              <a
                key={n.key}
                href={n.href}
                aria-current={active ? "page" : undefined}
                onClick={onNavigate}
                className={cn(
                  "group flex items-center gap-2.5 rounded-md px-3 text-sm font-normal text-muted-foreground no-underline transition-colors hover:bg-accent hover:text-foreground hover:no-underline",
                  touch ? "h-11" : "h-9",
                  active &&
                    "bg-muted font-medium text-foreground hover:bg-muted",
                )}
              >
                <n.icon
                  aria-hidden="true"
                  className={cn("size-4 shrink-0", active && "text-primary")}
                />
                {n.label}
                {n.badge === "discoveries" && newCount > 0 && (
                  <span className="ml-auto min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] leading-5 font-medium text-primary-foreground tabular-nums">
                    {newCount}
                    <span className="sr-only">
                      {newCount === 1 ? " nuevo" : " nuevos"}
                    </span>
                  </span>
                )}
              </a>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
