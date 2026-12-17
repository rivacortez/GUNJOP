/* "Ver como" role switcher. Full width in the sidebar and in the mobile drawer. */
import { Users } from "lucide-react";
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
  const label =
    role === "todos"
      ? "Todos los roles"
      : (ROLES.find((r) => r.id === role)?.name ?? role);
  return (
    <Select value={role} onValueChange={(v) => setRole(v as RoleView)}>
      <SelectTrigger
        aria-label="Ver como rol"
        className={cn("w-full bg-card", className)}
      >
        <Users aria-hidden="true" />
        <SelectValue>
          <span className="text-muted-foreground">Ver como</span>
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
  );
}
