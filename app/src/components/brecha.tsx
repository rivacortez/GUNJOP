/* Domain-level building blocks, composed from the shadcn/ui primitives in ./ui.
   Status color is always paired with an icon and a label, never color alone. */
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Info,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert } from "@/components/ui/alert";
import { Badge as UiBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Certainty, Priority } from "../domain/cases";
import { CERTAINTY_LABEL, CERTAINTY_TONE } from "../domain/cases";
import { sourceLabel, sourceText, type SourceKey } from "../lib/sources";

export type Tone = "critical" | "serious" | "warning" | "good" | "neutral";

/** One distinct icon shape per tone, so status never depends on color. */
const TONE_ICON: Record<Tone, LucideIcon> = {
  critical: OctagonAlert,
  serious: TriangleAlert,
  warning: CircleAlert,
  good: CircleCheck,
  neutral: CircleDashed,
};

export function Badge({
  tone,
  children,
  title,
}: {
  tone: Tone;
  children: ReactNode;
  title?: string;
}) {
  const Icon = TONE_ICON[tone];
  return (
    <UiBadge variant={tone} title={title}>
      <Icon aria-hidden="true" />
      {children}
    </UiBadge>
  );
}

export function PriorityBadge({
  priority,
  label,
}: {
  priority: Priority;
  label: string;
}) {
  return <Badge tone={priority}>{label}</Badge>;
}

export function CertaintyBadge({ certainty }: { certainty: Certainty }) {
  return (
    <Badge tone={CERTAINTY_TONE[certainty]}>{CERTAINTY_LABEL[certainty]}</Badge>
  );
}

/** Severity mark: 4 bars, `level` filled. Level 4 is solid critical with a bold label. Plain text, no pill. */
const SEVERITY_COLOR = [
  "",
  "bg-axis",
  "bg-warning",
  "bg-serious",
  "bg-critical",
];
const SEVERITY_DEFAULT = ["", "Baja", "Media", "Alta", "Crítica"];
export function Severity({
  level,
  label,
}: {
  level: 1 | 2 | 3 | 4;
  label?: string;
}) {
  const text = label ?? SEVERITY_DEFAULT[level];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-[13px] text-foreground",
        level === 4 && "font-bold",
      )}
    >
      <span aria-hidden="true" className="flex items-end gap-0.5">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={cn(
              "h-1.5 w-1 rounded-[1px]",
              i <= level ? SEVERITY_COLOR[level] : "bg-border",
            )}
            style={{ height: 6 + i * 2 }}
          />
        ))}
      </span>
      <span>
        <span className="sr-only">Prioridad </span>
        {text}
      </span>
    </span>
  );
}

const DOT: Record<Tone, string> = {
  critical: "bg-critical",
  serious: "bg-serious",
  warning: "bg-warning",
  good: "bg-good",
  neutral: "bg-axis",
};
/** Status as an 8px dot plus plain text (never color alone: the text carries the meaning). */
export function Status({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-start gap-1.5 text-[13px] leading-[18px] text-foreground">
      <span
        aria-hidden="true"
        className={cn("mt-[5px] size-2 shrink-0 rounded-full", DOT[tone])}
      />
      {children}
    </span>
  );
}

const CERTAINTY_TEXT = [
  "",
  "Certeza condicionada",
  "Certeza media",
  "Certeza alta",
];
/** Evidence strength: 3-dot meter with a text label. */
export function Certainty({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-muted-foreground">
      <span aria-hidden="true" className="flex gap-0.5">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              "size-1.5 rounded-full",
              i <= level ? "bg-foreground" : "bg-border",
            )}
          />
        ))}
      </span>
      {CERTAINTY_TEXT[level]}
    </span>
  );
}

/** Numbered source footnotes: one compact list instead of a disclosure per number. */
export function Sources({
  k,
  label = "Fuentes",
}: {
  k: SourceKey[];
  label?: string;
}) {
  return (
    <Accordion type="single" collapsible className="w-full">
      <AccordionItem value="sources" className="border-0">
        <AccordionTrigger className="w-fit flex-none justify-start gap-1 py-1.5 text-sm font-medium text-primary">
          {label} ({k.length})
        </AccordionTrigger>
        <AccordionContent className="pb-1">
          <ol className="m-0 grid list-decimal gap-2 pl-5 text-sm">
            {k.map((key) => (
              <li key={key}>
                <span className="font-medium">{sourceLabel(key)}</span>
                <span className="block font-mono text-xs break-words text-muted-foreground">
                  {sourceText([key])}
                </span>
              </li>
            ))}
          </ol>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

/** Empty state: one line saying what is missing; optional detail and the one action that fixes it. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="grid justify-items-start gap-1.5 rounded-lg border border-dashed border-input px-4 py-3">
      <p
        className={cn(
          "text-sm",
          children ? "font-semibold" : "text-muted-foreground",
        )}
      >
        {title}
      </p>
      {children && (
        <p className="max-w-[60ch] text-sm text-muted-foreground">{children}</p>
      )}
      {action}
    </div>
  );
}

/** A bordered surface (default) or, with variant="plain", an unboxed section with a top hairline.
    Aim for at most one or two boxed surfaces per screen. */
export function Panel({
  className,
  variant = "surface",
  ...props
}: React.ComponentProps<typeof Card> & { variant?: "plain" | "surface" }) {
  const labelled = props["aria-label"] || props["aria-labelledby"];
  return (
    <Card
      role={labelled ? "region" : undefined}
      className={cn(
        "min-w-0 gap-3",
        variant === "plain"
          ? "rounded-none border-0 border-t bg-transparent px-0 pt-6 pb-0"
          : "p-5",
        className,
      )}
      {...props}
    />
  );
}

const TILE_RULE: Record<Tone, string> = {
  critical: "border-l-critical",
  serious: "border-l-serious",
  warning: "border-l-warning",
  good: "border-l-good",
  neutral: "border-l-axis",
};

/** Key figure: label, big number with a muted unit suffix, short note. Tone = 3px left rule. */
export function Tile({
  k,
  v,
  d,
  tone,
  src,
}: {
  k: ReactNode;
  v: ReactNode;
  d?: ReactNode;
  tone?: Tone;
  src?: SourceKey[];
}) {
  // "195.8 kt" -> number + muted unit; non-matching values render as-is.
  const m =
    typeof v === "string" ? /^(.*?\d[\d.,\s]*)(\s[^\d\s].*)$/.exec(v) : null;
  return (
    <Card
      className={cn(
        "tile min-w-0 gap-1 overflow-hidden px-4 py-3",
        tone && cn("border-l-[3px]", TILE_RULE[tone]),
      )}
    >
      <div className="k">{k}</div>
      <div className="v">
        {m ? (
          <>
            {m[1]}
            <span className="ml-1 text-[0.6em] font-medium text-muted-foreground">
              {m[2]!.trim()}
            </span>
          </>
        ) : (
          v
        )}
      </div>
      {d && <div className="d">{d}</div>}
      {src && <Src k={src} />}
    </Card>
  );
}

/** "¿De dónde sale?": names the script and derived file behind a number. */
export function Src({
  k,
  label = "¿De dónde sale?",
}: {
  k: SourceKey[];
  label?: string;
}) {
  return (
    <Accordion type="single" collapsible className="src w-full">
      <AccordionItem value="src" className="border-0">
        <AccordionTrigger className="w-fit flex-none justify-start gap-1 py-1.5 text-[13px] font-medium text-primary">
          {label}
        </AccordionTrigger>
        <AccordionContent className="pb-1">
          <span className="block rounded-md border-l-2 border-input bg-muted px-3 py-2 font-mono text-xs break-words">
            {sourceText(k)}
          </span>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

export function PageHead({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: string;
  lede?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="eyebrow">{eyebrow}</div>
      <h1 className="max-w-[28ch] sm:max-w-[40ch]">{title}</h1>
      {lede && <p className="lede">{lede}</p>}
      {children}
    </header>
  );
}

/** Inline notice (shadcn Alert). "warn" for cautions, "info" for context. */
export function Callout({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warn";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "warn" ? TriangleAlert : Info;
  return (
    <Alert variant={tone === "warn" ? "warning" : "info"} className={className}>
      <Icon aria-hidden="true" />
      <div className="col-start-2 text-sm leading-relaxed">{children}</div>
    </Alert>
  );
}

/** Labelled select over a list of options (shadcn Select). Empty-string values are supported. */
const NONE = "__none__";
export function OptionSelect({
  value,
  onChange,
  options,
  ariaLabel,
  className,
  size,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "default";
}) {
  return (
    <Select
      value={value === "" ? NONE : value}
      onValueChange={(v) => onChange(v === NONE ? "" : v)}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        size={size}
        className={cn("w-full", className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem
            key={o.value || NONE}
            value={o.value === "" ? NONE : o.value}
          >
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Destructive confirmation (shadcn Dialog) in place of window.confirm. */
export function ConfirmButton({
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  variant = "outline",
  size,
  disabled,
}: {
  label: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  variant?: "outline" | "ghost" | "secondary";
  size?: "sm" | "default";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Single-choice segmented control (shadcn ToggleGroup). A selected item cannot be deselected. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  ariaLabelledby,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  ariaLabel?: string;
  ariaLabelledby?: string;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      className={cn("no-print w-fit max-w-full flex-wrap", className)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} className="text-[13px]">
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Radio choices rendered as bordered options (shadcn RadioGroup), legend above. */
export function RadioChoices<T extends string>({
  legend,
  value,
  onChange,
  options,
}: {
  legend: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  const id = useId();
  return (
    <div>
      <div id={id} className="mb-1.5 text-sm font-semibold">
        {legend}
      </div>
      <RadioGroup
        value={value}
        onValueChange={(v) => onChange(v as T)}
        aria-labelledby={id}
        className="flex flex-wrap gap-2"
      >
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent has-[[data-state=checked]]:font-semibold"
          >
            <RadioGroupItem value={o.value} />
            {o.label}
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

/** Collapsible detail (shadcn Accordion) in place of <details>. Pass `open` + `onOpenChange`
    to control it (e.g. a citation that opens the evidence). */
export function Disclosure({
  title,
  children,
  className,
  open,
  onOpenChange,
  id,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  id?: string;
}) {
  const controlled =
    open === undefined
      ? {}
      : {
          value: open ? "d" : "",
          onValueChange: (v: string) => onOpenChange?.(v === "d"),
        };
  return (
    <Accordion
      id={id}
      type="single"
      collapsible
      className={cn("w-full", className)}
      {...controlled}
    >
      <AccordionItem value="d" className="border-0">
        <AccordionTrigger className="w-fit flex-none justify-start gap-1 py-1.5 text-[13px] font-medium text-primary">
          {title}
        </AccordionTrigger>
        <AccordionContent className="pt-2 pb-1">{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
