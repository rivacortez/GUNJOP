/* "Pregúntale al agente": questions about where a figure comes from, what analysis was done,
   what was ruled out and how certain it is. The server decides scope and citations; this
   component only asks, shows the thread and links each citation to something real.
   Needs the local live backend: otherwise it shows one line and no input. */
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Disclosure } from "./brecha";
import {
  canWrite,
  loadAskPayload,
  loadLineage,
  sendAsk,
  useDiscoveryFeed,
} from "../data/discoveriesFeed";
import {
  MAX_QUESTION,
  SUGGESTED_GENERAL,
  SUGGESTED_SCOPED,
  askErrorMessage,
  askUnavailable,
  citationTarget,
  cleanQuestion,
  isThreadFull,
  parseLineage,
  sourceNote,
  type AskCitation,
  type AskTurn,
  type Lineage,
} from "../domain/ask";
import { plainWords } from "../lib/plain";

const GENERAL_TITLE =
  "¿Dudas sobre los datos o el método? Pregúntale al agente";

type Props = {
  /** Set on a finding's page; absent = general scope (the whole dataset and the method). */
  discoveryId?: string;
  /** Result ids of that finding: a citation to one of them opens its evidence. */
  resultIds?: readonly string[];
  onOpenEvidence?: () => void;
};

export function AskAgent(props: Props) {
  if (props.discoveryId) return <AskPanel {...props} heading />;
  return (
    <Disclosure title={GENERAL_TITLE}>
      <AskPanel {...props} />
    </Disclosure>
  );
}

function AskPanel({
  discoveryId,
  resultIds,
  onOpenEvidence,
  heading,
}: Props & { heading?: boolean }) {
  const feed = useDiscoveryFeed();
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [threadId, setThreadId] = useState<string | undefined>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const headId = useId();

  const off = askUnavailable({
    phase: feed.phase,
    agentEnabled: feed.status?.agent_enabled ?? false,
    askEnabled: feed.status?.ask_enabled ?? false,
    local: canWrite(),
  });
  const chips = discoveryId ? SUGGESTED_SCOPED : SUGGESTED_GENERAL;

  const ask = (raw: string) => {
    const question = cleanQuestion(raw);
    if (!question || busy) return;
    setBusy(true);
    setDraft("");
    setFull(false);
    // The failed turn stays on screen, but the next question goes to the same thread.
    void sendAsk({
      question,
      discovery_id: threadId ? undefined : discoveryId,
      thread_id: threadId,
    }).then((r) => {
      setBusy(false);
      if (r.ok) {
        setThreadId(r.reply.thread_id);
        setTurns((t) => [...t, { question, reply: r.reply, error: null }]);
      } else {
        setFull(isThreadFull(r.status, r.detail));
        setTurns((t) => [
          ...t,
          { question, reply: null, error: askErrorMessage(r.status, r.detail) },
        ]);
      }
      inputRef.current?.focus();
    });
  };
  const restart = () => {
    setTurns([]);
    setThreadId(undefined);
    setFull(false);
  };

  return (
    <section
      aria-labelledby={heading ? headId : undefined}
      aria-label={heading ? undefined : "Pregúntale al agente"}
      className="grid max-w-4xl gap-4"
    >
      {heading && (
        <h2 id={headId} className="eyebrow">
          Pregúntale al agente
        </h2>
      )}
      {off ? (
        <p className="small muted m-0">{off}</p>
      ) : (
        <>
          <ul
            aria-label="Preguntas sugeridas"
            className="row m-0 list-none gap-2 p-0"
          >
            {chips.map((q) => (
              <li key={q}>
                <Chip disabled={busy || full} onClick={() => ask(q)}>
                  {q}
                </Chip>
              </li>
            ))}
          </ul>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <div className="grid min-w-0 flex-1 gap-1.5">
              <Label htmlFor={inputId} className="sr-only">
                Tu pregunta al agente
              </Label>
              <Input
                id={inputId}
                ref={inputRef}
                value={draft}
                maxLength={MAX_QUESTION}
                disabled={full}
                placeholder={
                  discoveryId
                    ? "Pregunta sobre este hallazgo…"
                    : "Pregunta sobre los datos o el método…"
                }
                onChange={(e) => setDraft(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              disabled={busy || full || !cleanQuestion(draft)}
            >
              Preguntar
            </Button>
          </form>
          <p className="small muted m-0">
            Responde solo con la evidencia y el método de este análisis. No
            aprueba ni cambia nada.
          </p>
        </>
      )}

      <div aria-live="polite" className="grid gap-5">
        {turns.map((t, i) => (
          <Turn
            key={i}
            turn={t}
            last={i === turns.length - 1 && !busy}
            page={{ discoveryId, resultIds }}
            onOpenEvidence={onOpenEvidence}
            onFollowup={ask}
            canAsk={!off && !full}
          />
        ))}
        {busy && (
          <p role="status" className="small m-0">
            El agente está revisando la evidencia…
          </p>
        )}
      </div>
      {(full || (turns.length > 0 && !busy)) && (
        <div>
          <Button variant="outline" size="sm" type="button" onClick={restart}>
            Nueva conversación
          </Button>
        </div>
      )}
    </section>
  );
}

function Chip({
  children,
  onClick,
  disabled,
}: {
  children: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      className="h-auto min-h-11 rounded-full py-1.5 text-left whitespace-normal md:min-h-8"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Turn({
  turn,
  last,
  page,
  onOpenEvidence,
  onFollowup,
  canAsk,
}: {
  turn: AskTurn;
  last: boolean;
  page: { discoveryId?: string; resultIds?: readonly string[] };
  onOpenEvidence?: () => void;
  onFollowup: (q: string) => void;
  canAsk: boolean;
}) {
  const r = turn.reply;
  return (
    <div className="grid gap-2">
      <p className="m-0 text-sm font-medium break-words">{turn.question}</p>
      {turn.error && (
        <p role="alert" className="small m-0 font-medium text-destructive">
          {turn.error}
        </p>
      )}
      {r && (
        <>
          <p
            className={
              r.answer.in_scope
                ? "m-0 max-w-[78ch] text-sm"
                : "small m-0 max-w-[78ch] border-l-2 pl-3 text-muted-foreground"
            }
          >
            {plainWords(r.answer.text)}
          </p>
          {sourceNote(r) && <p className="small muted m-0">{sourceNote(r)}</p>}
          {r.answer.citations.length > 0 && (
            <Citations
              items={r.answer.citations}
              page={page}
              onOpenEvidence={onOpenEvidence}
            />
          )}
          {r.has_payload && (
            <SentToModel threadId={r.thread_id} seq={r.message_seq} />
          )}
          {last && canAsk && r.answer.suggested_followups.length > 0 && (
            <ul className="row m-0 list-none gap-2 p-0">
              {r.answer.suggested_followups.map((q) => (
                <li key={q}>
                  <Chip onClick={() => onFollowup(q)}>{q}</Chip>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function CiteButton({
  children,
  onClick,
  expanded,
}: {
  children: string;
  onClick: () => void;
  expanded?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="link"
      size="xs"
      aria-expanded={expanded}
      className="h-auto p-0 text-xs whitespace-normal text-left"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** Scrolls to a section of the Method page once the route has rendered. */
function goMethod(section: string) {
  window.location.hash = "#/metodologia";
  window.setTimeout(
    () => document.getElementById(section)?.scrollIntoView({ block: "start" }),
    250,
  );
}

function Citations({
  items,
  page,
  onOpenEvidence,
}: {
  items: AskCitation[];
  page: { discoveryId?: string; resultIds?: readonly string[] };
  onOpenEvidence?: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [lineage, setLineage] = useState<Record<string, Lineage | "error">>({});
  const showLineage = (topic: string) => {
    setOpen((o) => (o === topic ? null : topic));
    if (lineage[topic]) return;
    void loadLineage(topic)
      .then((raw) =>
        setLineage((m) => ({ ...m, [topic]: parseLineage(raw) ?? "error" })),
      )
      .catch(() => setLineage((m) => ({ ...m, [topic]: "error" })));
  };
  const current = open ? lineage[open] : undefined;
  return (
    <div className="grid gap-2">
      <ul
        aria-label="Fuentes de la respuesta"
        className="row small m-0 list-none gap-x-4 gap-y-1 p-0"
      >
        <li className="muted">Fuentes:</li>
        {items.map((c) => {
          const t = citationTarget(c, page);
          return (
            <li key={`${c.kind}:${c.ref}`}>
              {t.type === "evidence" && onOpenEvidence ? (
                <CiteButton onClick={onOpenEvidence}>{c.label}</CiteButton>
              ) : t.type === "lineage" ? (
                <CiteButton
                  expanded={open === t.topic}
                  onClick={() => showLineage(t.topic)}
                >
                  {c.label}
                </CiteButton>
              ) : t.type === "method" ? (
                <CiteButton onClick={() => goMethod(t.section)}>
                  {c.label}
                </CiteButton>
              ) : (
                <span className="muted break-words">{c.label}</span>
              )}
            </li>
          );
        })}
      </ul>
      {open && current === undefined && (
        <p role="status" className="small muted m-0">
          Buscando el origen de la cifra…
        </p>
      )}
      {current === "error" && (
        <p role="alert" className="small m-0 text-destructive">
          No se pudo leer el origen de la cifra.
        </p>
      )}
      {current && current !== "error" && <LineageView l={current} />}
    </div>
  );
}

function LineageView({ l }: { l: Lineage }) {
  return (
    <div className="grid max-w-[78ch] gap-1.5 border-l-2 pl-3 text-sm">
      <p className="m-0 font-medium">{l.label}</p>
      <p className="m-0">{l.definition}</p>
      {l.tables.length > 0 && (
        <p className="small m-0">
          <span className="font-medium">Tablas y columnas: </span>
          {l.tables
            .map((t) => `${t.table} (${t.columns.join(", ")})`)
            .join("; ")}
        </p>
      )}
      {l.filters.length > 0 && (
        <p className="small m-0">
          <span className="font-medium">Filtros: </span>
          {l.filters.join(" ")}
        </p>
      )}
      {l.notes.map((n) => (
        <p key={n} className="small muted m-0">
          {n}
        </p>
      ))}
    </div>
  );
}

function SentToModel({ threadId, seq }: { threadId: string; seq: number }) {
  const [state, setState] = useState<
    { s: "idle" | "loading" } | { s: "ok"; text: string } | { s: "none" }
  >({ s: "idle" });
  const load = () => {
    setState({ s: "loading" });
    loadAskPayload(threadId, seq)
      .then((p) => setState({ s: "ok", text: JSON.stringify(p, null, 2) }))
      .catch(() => setState({ s: "none" }));
  };
  return (
    <div className="grid min-w-0 gap-2">
      {state.s !== "ok" && (
        <CiteButton onClick={load}>Ver lo que se envió al modelo</CiteButton>
      )}
      {state.s === "none" && (
        <p className="small muted m-0">No se pudo leer lo enviado al modelo.</p>
      )}
      {state.s === "ok" && (
        <pre className="m-0 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md border bg-muted p-3 text-xs">
          {state.text}
        </pre>
      )}
    </div>
  );
}
