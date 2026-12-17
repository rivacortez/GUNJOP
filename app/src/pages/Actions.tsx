import { useRef, useState } from "react";
import { PageHead } from "../components/ui";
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
import { download, hashParam, useRole, type RoleView } from "../lib/store";

// Read once at load: render must stay pure.
const TODAY_ISO = new Date().toISOString().slice(0, 10);

export default function Actions() {
  const { actions, update, add, remove, reset, replaceAll } = useActions();
  const [role, setRole] = useRole();
  const [caseFilter, setCaseFilter] = useState<CaseId | "todos">(() => {
    const c = hashParam("caso");
    return c && caseById(c) ? (c as CaseId) : "todos";
  });
  const [msg, setMsg] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);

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

      <section className="callout info" role="note">
        <strong>Almacenamiento.</strong> {STORAGE_NOTE} Para compartir el
        avance, exporta el archivo JSON y envíalo por el canal de la operación.
      </section>

      <section className="card stack no-print" aria-label="Filtros y archivo">
        <div className="row">
          <label className="field">
            Rol
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as RoleView)}
            >
              <option value="todos">Todos los roles</option>
              {ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Caso
            <select
              value={caseFilter}
              onChange={(e) =>
                setCaseFilter(e.target.value as CaseId | "todos")
              }
            >
              <option value="todos">Todos los casos</option>
              {CASES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.number} · {c.title.slice(0, 48)}
                  {c.title.length > 48 ? "…" : ""}
                </option>
              ))}
            </select>
          </label>
          <div
            className="row"
            style={{ marginLeft: "auto", alignSelf: "flex-end" }}
          >
            <button
              type="button"
              className="btn"
              onClick={() =>
                download(
                  `brecha-acciones-${TODAY_ISO}.json`,
                  exportActions(actions),
                )
              }
            >
              Exportar JSON
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => fileRef.current?.click()}
            >
              Importar JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => void onImport(e.target.files?.[0])}
            />
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (
                  window.confirm(
                    "¿Restablecer las acciones sugeridas? Se perderán los cambios guardados en este navegador.",
                  )
                ) {
                  reset();
                  setMsg("Acciones restablecidas al plan sugerido.");
                }
              }}
            >
              Restablecer
            </button>
          </div>
        </div>
        {msg && (
          <p className="small" role="status">
            {msg}
          </p>
        )}
      </section>

      <NewAction
        defaultCase={caseFilter === "todos" ? "registro" : caseFilter}
        defaultOwner={role === "todos" ? "despachador" : role}
        onAdd={(a) => {
          add(a);
          setMsg(`Acción agregada: ${a.title}`);
        }}
      />

      <div className="kanban">
        {STATES.map((s, si) => {
          const lane = shown.filter((a) => a.state === s.id);
          return (
            <section
              key={s.id}
              className="lane"
              aria-labelledby={`lane-${s.id}`}
            >
              <h3 id={`lane-${s.id}`}>
                <span>{s.label}</span>
                <span className="muted">{lane.length}</span>
              </h3>
              {lane.map((a) => (
                <ActionCard
                  key={a.id}
                  a={a}
                  onChange={(p) => update(a.id, p)}
                  onRemove={() => remove(a.id)}
                  prev={STATES[si - 1]?.id}
                  next={STATES[si + 1]?.id}
                />
              ))}
              {lane.length === 0 && (
                <p className="small muted">Sin acciones.</p>
              )}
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
    <article className="action" aria-label={a.title}>
      <div className="action-head">
        <strong>{a.title}</strong>
      </div>
      <div className="small muted">
        <a href={`#/caso/${a.caseId}`}>Caso {c?.number}</a> ·{" "}
        {a.origin === "manual" ? "agregada" : "sugerida"}
        <> · indicador: {indicatorText(a)}</>
      </div>
      <label className="field">
        Responsable
        <select
          value={a.owner}
          onChange={(e) =>
            onChange({
              owner: e.target.value as RoleId,
              ownerLabel: roleById(e.target.value as RoleId).name,
            })
          }
        >
          {ROLES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <div className="action-meta">
        <label className="field">
          Estado
          <select
            value={a.state}
            onChange={(e) => onChange({ state: e.target.value as ActionState })}
          >
            {STATES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Fecha límite{overdue ? " · vencida" : ""}
          <input
            type="date"
            value={a.due}
            onChange={(e) => onChange({ due: e.target.value })}
            aria-invalid={overdue ? true : undefined}
          />
        </label>
      </div>
      <label className="field">
        Notas
        <textarea
          value={a.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder="Qué se hizo, qué falta, qué se encontró"
        />
      </label>
      <div className="row">
        {prev && (
          <button
            type="button"
            className="btn small"
            onClick={() => onChange({ state: prev })}
            aria-label={`Regresar a ${STATES.find((s) => s.id === prev)?.label}`}
          >
            ←
          </button>
        )}
        {next && (
          <button
            type="button"
            className="btn small"
            onClick={() => onChange({ state: next })}
          >
            Pasar a {STATES.find((s) => s.id === next)?.label.toLowerCase()} →
          </button>
        )}
        {a.origin === "manual" && (
          <button
            type="button"
            className="btn small"
            style={{ marginLeft: "auto" }}
            onClick={onRemove}
          >
            Eliminar
          </button>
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
        <button
          type="button"
          className="btn primary"
          onClick={() => setOpen(true)}
        >
          + Agregar acción
        </button>
      </div>
    );
  }
  return (
    <form
      className="card stack no-print"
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
      <h2>Nueva acción</h2>
      <label className="field">
        Qué hay que hacer
        <input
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
          <select
            value={caseId}
            onChange={(e) => setCaseId(e.target.value as CaseId)}
          >
            {CASES.map((c) => (
              <option key={c.id} value={c.id}>
                Caso {c.number}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Responsable
          <select
            value={owner}
            onChange={(e) => setOwner(e.target.value as RoleId)}
          >
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Indicador
          <select
            value={kpi}
            onChange={(e) => setKpi(e.target.value as KpiId | "")}
          >
            <option value="">Sin indicador</option>
            {(Object.keys(catalogue) as KpiId[]).map((k) => (
              <option key={k} value={k}>
                {catalogue[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Fecha límite
          <input
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
      </div>
      <div className="row">
        <button type="submit" className="btn primary">
          Agregar
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
