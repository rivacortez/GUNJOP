/* Small presentational pieces. Status color is always paired with an icon and a label. */
import type { ReactNode } from "react";
import type { Certainty, Priority } from "../domain/cases";
import { CERTAINTY_LABEL, CERTAINTY_TONE } from "../domain/cases";
import { sourceText, type SourceKey } from "../lib/sources";

export type Tone = "critical" | "serious" | "warning" | "good" | "neutral";

export function Badge({
  tone,
  children,
  title,
}: {
  tone: Tone;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span className={`badge ${tone}`} title={title}>
      <span className="dot" aria-hidden="true" />
      {children}
    </span>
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

export function Tile({ k, v, d, tone, src }: { k: ReactNode; v: ReactNode; d?: ReactNode; tone?: Tone; src?: SourceKey[] }) {
  return (
    <div className={`tile${tone ? ` tone-${tone}` : ""}`}>
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {d && <div className="d">{d}</div>}
      {src && <Src k={src} />}
    </div>
  );
}

/** "¿De dónde sale?": names the script and derived file behind a number. */
export function Src({ k, label = "¿De dónde sale?" }: { k: SourceKey[]; label?: string }) {
  return (
    <details className="src">
      <summary>{label}</summary>
      <span>{sourceText(k)}</span>
    </details>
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
      <h1>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
      {children}
    </header>
  );
}
