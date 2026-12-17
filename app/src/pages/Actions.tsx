import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Panel,
  Callout,
  ConfirmButton,
  Disclosure,
  OptionSelect,
  PageHead,
  Status,
} from "../components/brecha";
import { catalogue, type KpiId } from "../data";
import { STORAGE_NOTE } from "../repo";
import {
  STATES,
  exportActions,
  indicatorText,
  parseImport,
  useActions,
  type Action,
  type ActionState,
} from "../domain/actions";
import { CASES, caseById, type CaseId } from "../domain/cases";
import { ROLES, roleById, type RoleId } from "../domain/roles";
import { download, hashParam, useRole } from "../lib/store";

// Read once at load: render must stay pure.
const TODAY_ISO = new Date().toISOString().slice(0, 10);

export default function Actions() {
  const { actions, update, add, remove, reset, replaceAll } = useActions();
  const [role] = useRole();
  const [caseFilter, setCaseFilter] = useState<CaseId | "todos">(() => {
    const c = hashParam("caso");
    return c && caseById(c) ? (c as CaseId) : "todos";
  });
  const [msg, setMsg] = useState<string>("");
  const [showAllFirst, setShowAllFirst] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Card to refocus once it has remounted in its new lane.
  const focusId = useRef<string | null>(null);

  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(`action-${focusId.current}`)?.focus();
    focusId.current = null;
  }, [actions]);

  const change = (a: Action, p: Partial<Action>) => {
    if (p.state && p.state !== a.state) {
      focusId.current = a.id;
      const label = STATES.find((s) => s.id === p.state)?.label;
      setMsg(`Acción movida a ${label}`);
    }
    update(a.id, p);
  };

  const shown = actions.filter(
    (a) =>
      (role === "todos" || a.owner === role) &&
      (caseFilter === "todos" || a.caseId === caseFilter),
  );

  const onImport = async (f: File | undefined) => {
    if (!f) return;
    try {
      const list = parseImport(await f.text());
      replaceAll(list);
      setMsg(`Se importaron ${list.length} acciones desde ${f.name}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "No se pudo leer el archivo.");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <>
      <PageHead
        eyebrow="Centro de acciones"
        title="Quién hace qué, para cuándo, y cómo se mide"
        lede="Las acciones vienen precargadas desde el plan de cada caso. Asigna responsable y fecha, mueve el estado y anota lo que pasó. Una acción pasa a «verificado» solo cuando su indicador mejora en el verificador."
      />

      <Callout tone="info">
        <strong>Almacenamiento.</strong> {STORAGE_NOTE} Para compartir el
        avance, exporta el archivo JSON y envíalo por el canal de la operación.
      </Callout>

      <Panel
        variant="plain"
        className="no-print"
        aria-label="Filtros y archivo"
      >
        <div className="row">
          <label className="field min-w-[240px] flex-1 sm:flex-none">
            Caso
            <OptionSelect
              value={caseFilter}
              onChange={(v) => setCaseFilter(v as CaseId | "todos")}
              options={[
                { value: "todos", label: "Todos los casos" },
                ...CASES.map((c) => ({
                  value: c.id,
                  label: `${c.number} · ${c.title.slice(0, 48)}${c.title.length > 48 ? "…" : ""}`,
                })),
              ]}
            />
          </label>
          <p className="small muted self-end pb-2.5">
            Rol:{" "}
            <strong className="text-foreground">
              {role === "todos" ? "todos" : roleById(role).name}
            </strong>{" "}
            (cámbialo arriba, en «Ver como»)
          </p>
          <div className="row sm:ml-auto sm:self-end">
            <Button
              variant="outline"
              type="button"
              onClick={() =>
                download(
                  `brecha-acciones-${TODAY_ISO}.json`,
                  exportActions(actions),
                )
              }
            >
              Exportar JSON
            </Button>
            <Button
              variant="outline"
              type="button"
              onClick={() => fileRef.current?.click()}
            >
              Importar JSON
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => void onImport(e.target.files?.[0])}
            />
            <ConfirmButton
              label="Restablecer"
              title="¿Restablecer las acciones sugeridas?"
              description="Se pierden los cambios guardados en este navegador y vuelve el plan sugerido. No se puede deshacer."
              confirmLabel="Restablecer"
              onConfirm={() => {
                reset();
                setMsg("Acciones restablecidas al plan sugerido.");
              }}
            />
          </div>
        </div>
        {msg && (
          <p className="small" role="status">
            {msg}
          </p>
        )}
      </Panel>

      <NewAction
        defaultCase={caseFilter === "todos" ? "registro" : caseFilter}
        defaultOwner={role === "todos" ? "despachador" : role}
        onAdd={(a) => {
          add(a);
          setMsg(`Acción agregada: ${a.title}`);
        }}
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-4 lg:gap-0">
        {STATES.map((s, si) => {
          const all = shown.filter((a) => a.state === s.id);
          const LIMIT = 6;
          const collapsible = si === 0 && all.length > LIMIT;
          const lane =
            collapsible && !showAllFirst ? all.slice(0, LIMIT) : all;
          return (
            <section
              key={s.id}
              className="min-w-0 content-start border-t pt-4 lg:border-t-0 lg:border-l lg:px-4 lg:pt-0 lg:first:border-l-0 lg:first:pl-0 lg:last:pr-0"
              aria-labelledby={`lane-${s.id}`}
            >
              <h2
                id={`lane-${s.id}`}
                className="mb-3 flex items-baseline justify-between text-base font-semibold"
              >
                <span>{s.label}</span>
                <span className="text-sm font-normal text-muted-foreground tabular-nums">
                  {all.length}
                  <span className="sr-only"> acciones</span>
                </span>
              </h2>
              <div className="grid gap-3">
                {lane.map((a) => (
                  <ActionCard
                    key={a.id}
                    a={a}
                    onChange={(p) => change(a, p)}
                    onRemove={() => remove(a.id)}
                    prev={STATES[si - 1]?.id}
                    next={STATES[si + 1]?.id}
                  />
                ))}
                {lane.length === 0 && (
                  <p className="text-sm text-muted-foreground">Sin acciones.</p>
                )}
                {collapsible && (
                  <Button
                    variant="outline"
                    type="button"
                    aria-expanded={showAllFirst}
                    onClick={() => setShowAllFirst((v) => !v)}
                  >
                    {showAllFirst
                      ? "Mostrar menos"
                      : `Mostrar todas (${all.length})`}
                  </Button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function ActionCard({
  a,
  onChange,
  onRemove,
  prev,
  next,
}: {
  a: Action;
  onChange: (p: Partial<Action>) => void;
  onRemove: () => void;
  prev?: ActionState;
  next?: ActionState;
}) {
  const c = caseById(a.caseId);
  const overdue =
    a.due &&
    a.state !== "hecho" &&
    a.state !== "verificado" &&
    a.due < TODAY_ISO;
  return (
    <article
      id={`action-${a.id}`}
      tabIndex={-1}
      className="grid gap-3 rounded-lg border bg-card p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      aria-label={a.title}
    >
      <div className="grid gap-1.5">
        <strong className="leading-snug">{a.title}</strong>
        {overdue && <Status tone="critical">Vencida</Status>}
      </div>
      <div className="text-sm text-muted-foreground">
        <a
          href={`#/caso/${a.caseId}`}
          className="flex min-h-11 w-fit items-center md:min-h-0"
        >
          Caso {c?.number}
          <span className="sr-only">: ver caso</span>
        </a>
        <p>
          {a.origin === "manual" ? "Agregada" : "Sugerida"} · indicador:{" "}
          {indicatorText(a)}
        </p>
      </div>

      <p className="text-sm">
        <span className="text-muted-foreground">Responsable:</span>{" "}
        {a.ownerLabel || roleById(a.owner).name}
        {a.due && (
          <>
            {" · "}
            <span className="text-muted-foreground">Límite:</span> {a.due}
          </>
        )}
      </p>
      <Disclosure title="Editar responsable, fecha y notas">
        <div className="grid gap-3">
      <div className="action-meta">
            <label className="field">
              Responsable
              <OptionSelect
                value={a.owner}
                onChange={(v) =>
                  onChange({
                    owner: v as RoleId,
                    ownerLabel: roleById(v as RoleId).name,
                  })
                }
                options={ROLES.map((r) => ({ value: r.id, label: r.name }))}
              />
            </label>
            <label className="field">
              Estado
              <OptionSelect
                value={a.state}
                onChange={(v) => onChange({ state: v as ActionState })}
                options={STATES.map((st) => ({ value: st.id, label: st.label }))}
              />
            </label>
            <label className="field">
              Fecha límite
              <Input
                type="date"
                value={a.due}
                onChange={(e) => onChange({ due: e.target.value })}
                aria-invalid={overdue ? true : undefined}
              />
            </label>
          </div>
          <label className="field">
            Notas
            <Textarea
              value={a.notes}
              onChange={(e) => onChange({ notes: e.target.value })}
              placeholder="Qué se hizo, qué falta, qué se encontró"
            />
          </label>
        </div>
      </Disclosure>
      <div className="row">
        {prev && (
          <Button
            variant="outline"
            size="sm"
            type="button"
            onClick={() => onChange({ state: prev })}
            aria-label={`Regresar a ${STATES.find((s) => s.id === prev)?.label}`}
          >
            ←
          </Button>
        )}
        {next && (
          <Button
            variant="outline"
            size="sm"
            type="button"
            onClick={() => onChange({ state: next })}
          >
            Pasar a {STATES.find((s) => s.id === next)?.label.toLowerCase()} →
          </Button>
        )}
        {a.origin === "manual" && (
          <div className="ml-auto">
            <ConfirmButton
              label="Eliminar"
              size="sm"
              variant="ghost"
              title="¿Eliminar esta acción?"
              description={`Se elimina «${a.title}» de este navegador. No se puede deshacer.`}
              confirmLabel="Eliminar acción"
              onConfirm={onRemove}
            />
          </div>
        )}
      </div>
    </article>
  );
}

function NewAction({
  defaultCase,
  defaultOwner,
  onAdd,
}: {
  defaultCase: CaseId;
  defaultOwner: RoleId;
  onAdd: (a: Omit<Action, "id" | "origin">) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [caseId, setCaseId] = useState<CaseId>(defaultCase);
  const [owner, setOwner] = useState<RoleId>(defaultOwner);
  const [kpi, setKpi] = useState<KpiId | "">("");
  const [due, setDue] = useState("");
  if (!open) {
    return (
      <div className="no-print">
        <Button type="button" onClick={() => setOpen(true)}>
          + Agregar acción
        </Button>
      </div>
    );
  }
  return (
    <form
      aria-label="Nueva acción"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onAdd({
          title: title.trim(),
          caseId,
          owner,
          ownerLabel: roleById(owner).name,
          state: "pendiente",
          due,
          notes: "",
          kpi: kpi || undefined,
        });
        setTitle("");
        setOpen(false);
      }}
    >
      <Panel className="no-print">
        <h2>Nueva acción</h2>
        <label className="field">
          Qué hay que hacer
          <Input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            autoFocus
          />
        </label>
        <div className="action-meta">
          <label className="field">
            Caso
            <OptionSelect
              value={caseId}
              onChange={(v) => setCaseId(v as CaseId)}
              options={CASES.map((c) => ({
                value: c.id,
                label: `Caso ${c.number}`,
              }))}
            />
          </label>
          <label className="field">
            Responsable
            <OptionSelect
              value={owner}
              onChange={(v) => setOwner(v as RoleId)}
              options={ROLES.map((r) => ({ value: r.id, label: r.name }))}
            />
          </label>
          <label className="field">
            Indicador
            <OptionSelect
              value={kpi}
              onChange={(v) => setKpi(v as KpiId | "")}
              options={[
                { value: "", label: "Sin indicador" },
                ...(Object.keys(catalogue) as KpiId[]).map((k) => ({
                  value: k,
                  label: catalogue[k].label,
                })),
              ]}
            />
          </label>
          <label className="field">
            Fecha límite
            <Input
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
        </div>
        <div className="row">
          <Button type="submit">Agregar</Button>
          <Button
            variant="outline"
            type="button"
            onClick={() => setOpen(false)}
          >
            Cancelar
          </Button>
        </div>
      </Panel>
    </form>
  );
}
