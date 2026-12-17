/* Small form pieces shared by the decision flows (built-in cases and discoveries). */
import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { ROLES, type RoleId } from "../domain/roles";
import { OptionSelect } from "./brecha";

export function Field({
  label,
  required,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Label htmlFor={htmlFor}>{label}</Label>
        {required && (
          <span className="text-xs text-muted-foreground">obligatorio</span>
        )}
      </div>
      {children}
      {error ? (
        <p role="alert" className="small font-medium text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="small muted">{hint}</p>
      )}
    </div>
  );
}

export function RoleSelect({
  value,
  onChange,
  label,
}: {
  value: RoleId;
  onChange: (r: RoleId) => void;
  label: string;
}) {
  return (
    <Field label={label}>
      <OptionSelect
        ariaLabel={label}
        value={value}
        onChange={(v) => onChange(v as RoleId)}
        options={ROLES.map((r) => ({ value: r.id, label: r.name }))}
      />
    </Field>
  );
}
