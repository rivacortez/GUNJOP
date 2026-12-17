/* Mobile section menu. Loaded on first open so the Sheet (Dialog) code stays out of the entry chunk. */
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  key: string;
  label: string;
}

const linkClass =
  "inline-flex h-11 items-center rounded-md px-3 text-[15px] font-medium text-muted-foreground no-underline transition-colors hover:bg-accent hover:text-foreground hover:no-underline aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground";

export default function MobileMenu({
  items,
  current,
  onClose,
}: {
  items: NavItem[][];
  current: string;
  onClose: () => void;
}) {
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-[300px] sm:max-w-xs">
        <SheetHeader>
          <SheetTitle>Secciones</SheetTitle>
          <SheetDescription className="sr-only">
            Navegación principal de brecha.
          </SheetDescription>
        </SheetHeader>
        <nav aria-label="Secciones" className="grid gap-0.5 px-4 pb-4">
          {items.map((group, gi) => (
            <div key={gi} className="grid gap-0.5">
              {gi > 0 && <Separator className="my-2" />}
              {group.map((n) => (
                <a
                  key={n.key}
                  href={n.href}
                  className={cn(linkClass)}
                  aria-current={current === n.key ? "page" : undefined}
                  onClick={onClose}
                >
                  {n.label}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
