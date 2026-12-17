/* Mobile / tablet drawer. Loaded on first open so the Sheet (Dialog) code stays out of the entry chunk. */
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TAGLINE } from "../lib/nav";
import { AppNav } from "./AppNav";
import { RoleSelect } from "./RoleSelect";
import { SourceBadge } from "./SourceBadge";

export default function MobileMenu({
  current,
  onClose,
}: {
  current: string;
  onClose: () => void;
}) {
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-[300px] gap-0 sm:max-w-xs"
      >
        <SheetHeader className="gap-1 border-b px-4 py-4 pr-14">
          <SheetTitle className="text-lg font-bold tracking-tight">
            brecha<span className="text-primary">.</span>
          </SheetTitle>
          <SheetDescription className="text-xs">{TAGLINE}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          <AppNav current={current} onNavigate={onClose} touch />
        </div>
        <div className="grid gap-3 border-t p-4">
          <RoleSelect />
          <SourceBadge className="block" />
        </div>
      </SheetContent>
    </Sheet>
  );
}
