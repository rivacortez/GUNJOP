/* "Ver como" role switcher. Full width in the sidebar and in the mobile drawer. */
import { Users } from "lucide-react";
import { useId } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ROLES } from "../domain/roles";
import { useRole, type RoleView } from "../lib/store";

export function RoleSelect({ className }: { className?: string }) {
  const [role, setRole] = useRole();
  const labelId = useId();
  const label =
    role === "todos"
      ? "Todos los roles"
      : (ROLES.find((r) => r.id === role)?.name ?? role);
  return (
    <div className={cn("grid min-w-0 gap-1.5", className)}>
      <span id={labelId} className="px-1 text-xs text-muted-foreground">
        Ver como
      </span>
      <Select value={role} onValueChange={(v) => setRole(v as RoleView)}>
        <SelectTrigger
          aria-labelledby={labelId}
          className="w-full min-w-0 bg-card"
        >
          <SelectValue>
            <Users aria-hidden="true" />
            <span className="truncate">{label}</span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="start">
          <SelectItem value="todos">Todos los roles</SelectItem>
          {ROLES.map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {r.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
