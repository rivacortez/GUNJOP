"""Local SQLite memory of the agent (api/var/brecha-agent.db).

Holds runs, hypotheses, tool results, discoveries and their revisions, human feedback,
interventions, outcomes and memory. The source database is NOT used for this: it is read-only
and not ours. Memory types are explicit: observation, hypothesis, recommendation,
validated_knowledge.
"""

import json
import sqlite3
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

MEMORY_TYPES = ("observation", "hypothesis", "recommendation", "validated_knowledge")
RUN_STATES = ("pending", "running", "completed", "no_findings", "failed")

SCHEMA = """
create table if not exists runs (
  id text primary key, state text not null, trigger_kind text not null,
  created_at text not null, started_at text, finished_at text,
  data_version text, period_from text, period_to text, params text, message text,
  stats text, target_discovery_id text, note text, llm text
);
create table if not exists results (
  result_id text primary key, run_id text not null, tool text not null,
  params text not null, output text not null, created_at text not null
);
create table if not exists hypotheses (
  id integer primary key autoincrement, run_id text not null, result_id text not null,
  discovery_id text, statement text, p_value real, q_value real, passed integer,
  reasons text, created_at text not null
);
create table if not exists discoveries (
  id text primary key, kind text not null, metric text not null, segment_key text not null,
  origin text not null, state text not null, current_revision integer,
  first_seen text not null, last_seen text not null, score real, effect real,
  support_level text, last_run_id text
);
create table if not exists revisions (
  discovery_id text not null, revision integer not null, run_id text not null,
  created_at text not null, author text not null, text_source text, gate_passed integer not null,
  gate text not null, item text not null, text_guard text,
  primary key (discovery_id, revision)
);
create table if not exists feedback (
  id integer primary key autoincrement, discovery_id text not null, revision integer,
  verdict text not null, reason text, role text, edited_proposal text, outcome text, at text not null
);
create table if not exists interventions (
  id integer primary key autoincrement, discovery_id text not null, revision integer,
  action text, owner text, kpi text, status text not null, outcome text, created_at text not null,
  updated_at text not null
);
create table if not exists memory (
  id integer primary key autoincrement, type text not null
    check (type in ('observation','hypothesis','recommendation','validated_knowledge')),
  kind text, segment_key text, text text not null, ref text, created_at text not null
);
create table if not exists llm_calls (
  id integer primary key autoincrement, run_id text not null, seq integer not null,
  request text not null, created_at text not null
);
create table if not exists ask_threads (
  id text primary key, discovery_id text, client text not null, created_at text not null
);
create table if not exists ask_messages (
  id integer primary key autoincrement, thread_id text not null, seq integer not null,
  client text not null, question text not null, status text not null, answer text,
  created_at text not null, finished_at text
);
create table if not exists ask_llm_calls (
  id integer primary key autoincrement, message_id integer not null, seq integer not null,
  request text not null, created_at text not null
);
"""


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def new_run_id() -> str:
    return "run-" + uuid.uuid4().hex[:8]


def _j(v: Any) -> str:
    return json.dumps(v, ensure_ascii=False, sort_keys=True)


def _l(s: str | None) -> Any:
    return json.loads(s) if s else None


class Store:
    """Thread-safe SQLite wrapper. With create=False and no file it behaves as empty."""

    def __init__(self, path: Path, create: bool) -> None:
        self.path = path
        self._lock = threading.RLock()
        self._conn: sqlite3.Connection | None = None
        if create:
            path.parent.mkdir(parents=True, exist_ok=True)
        if create or path.is_file():
            self._conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
            self._conn.row_factory = sqlite3.Row
            if create:
                self._conn.executescript(SCHEMA)

    @property
    def available(self) -> bool:
        return self._conn is not None

    def close(self) -> None:
        with self._lock:
            if self._conn is not None:
                self._conn.close()
                self._conn = None

    def _all(self, sql: str, args: tuple[Any, ...] = ()) -> list[sqlite3.Row]:
        if self._conn is None:
            return []
        with self._lock:
            try:
                return self._conn.execute(sql, args).fetchall()
            except sqlite3.OperationalError:  # file exists but has no schema yet
                return []

    def _one(self, sql: str, args: tuple[Any, ...] = ()) -> sqlite3.Row | None:
        rows = self._all(sql, args)
        return rows[0] if rows else None

    def _run(self, sql: str, args: tuple[Any, ...] = ()) -> int:
        if self._conn is None:
            raise RuntimeError("agent store not available")
        with self._lock:
            cur = self._conn.execute(sql, args)
            return cur.lastrowid or cur.rowcount

    # ---- runs ---------------------------------------------------------------------------
    def create_run(
        self,
        trigger: str,
        params: dict[str, Any] | None = None,
        target: str | None = None,
        note: dict[str, Any] | None = None,
        data_version: str | None = None,
    ) -> str:
        rid = new_run_id()
        self._run(
            "insert into runs(id,state,trigger_kind,created_at,params,target_discovery_id,note,"
            "data_version) values (?,?,?,?,?,?,?,?)",
            (
                rid,
                "pending",
                trigger,
                now_iso(),
                _j(params or {}),
                target,
                _j(note) if note else None,
                data_version,
            ),
        )
        return rid

    def claim_pending(self) -> dict[str, Any] | None:
        """Atomically move the oldest pending run to running."""
        with self._lock:
            row = self._one(
                "select id from runs where state='pending' order by created_at, rowid limit 1"
            )
            if row is None:
                return None
            n = self._run(
                "update runs set state='running', started_at=? where id=? and state='pending'",
                (now_iso(), row["id"]),
            )
            return self.get_run(row["id"]) if n else None

    def update_run(self, run_id: str, **fields: Any) -> None:
        cols, vals = [], []
        for k, v in fields.items():
            cols.append(f"{k}=?")
            vals.append(_j(v) if k in ("params", "stats", "note", "llm") else v)
        self._run(f"update runs set {', '.join(cols)} where id=?", (*vals, run_id))

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        row = self._one("select * from runs where id=?", (run_id,))
        return self._run_dict(row) if row else None

    @staticmethod
    def _run_dict(row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        for k in ("params", "stats", "note", "llm"):
            d[k] = _l(d.get(k))
        d["trigger"] = d.pop("trigger_kind")
        return d

    def latest_run(self) -> dict[str, Any] | None:
        row = self._one("select * from runs order by created_at desc, rowid desc limit 1")
        return self._run_dict(row) if row else None

    def last_finished_run(self) -> dict[str, Any] | None:
        row = self._one(
            "select * from runs where state in ('completed','no_findings') "
            "order by finished_at desc, rowid desc limit 1"
        )
        return self._run_dict(row) if row else None

    def analyzed_run(self, version: str) -> str | None:
        row = self._one(
            "select id from runs where data_version=? and state in ('completed','no_findings') "
            "and trigger_kind != 'followup' limit 1",
            (version,),
        )
        return str(row["id"]) if row else None

    def active_run(self) -> str | None:
        row = self._one("select id from runs where state in ('pending','running') limit 1")
        return str(row["id"]) if row else None

    def recover_running(self) -> int:
        """A worker that died leaves runs in `running`: mark them failed (the schedule re-queues)."""
        if not self.available:
            return 0
        return self._run(
            "update runs set state='failed', finished_at=?, message=? where state='running'",
            (now_iso(), "Interrumpida por un reinicio del proceso; se reintentará."),
        )

    # ---- results / hypotheses / llm calls ----------------------------------------------
    def save_result(self, run_id: str, rec: dict[str, Any]) -> None:
        self._run(
            "insert or replace into results values (?,?,?,?,?,?)",
            (
                rec["result_id"],
                run_id,
                rec["tool"],
                _j(rec["params"]),
                _j(rec["output"]),
                now_iso(),
            ),
        )

    def get_results(self, ids: list[str]) -> dict[str, dict[str, Any]]:
        out: dict[str, dict[str, Any]] = {}
        for i in ids:
            row = self._one("select * from results where result_id=?", (i,))
            if row:
                out[i] = {
                    "result_id": i,
                    "tool": row["tool"],
                    "params": _l(row["params"]),
                    "output": _l(row["output"]),
                }
        return out

    def run_results(self, run_id: str) -> list[dict[str, Any]]:
        return [
            {
                "result_id": r["result_id"],
                "tool": r["tool"],
                "params": _l(r["params"]),
                "output": _l(r["output"]),
            }
            for r in self._all("select * from results where run_id=? order by result_id", (run_id,))
        ]

    def save_hypothesis(
        self,
        run_id: str,
        result_id: str,
        discovery_id: str | None,
        statement: str,
        p: float | None,
        q: float | None,
        passed: bool,
        reasons: list[str],
    ) -> None:
        self._run(
            "insert into hypotheses(run_id,result_id,discovery_id,statement,p_value,q_value,passed,"
            "reasons,created_at) values (?,?,?,?,?,?,?,?,?)",
            (run_id, result_id, discovery_id, statement, p, q, int(passed), _j(reasons), now_iso()),
        )

    def run_hypotheses(self, run_id: str) -> list[dict[str, Any]]:
        out = []
        for r in self._all("select * from hypotheses where run_id=? order by id", (run_id,)):
            d = dict(r)
            d["reasons"] = _l(d["reasons"])
            d["passed"] = bool(d["passed"])
            out.append(d)
        return out

    def add_llm_call(self, run_id: str, seq: int, request: dict[str, Any]) -> None:
        self._run(
            "insert into llm_calls(run_id,seq,request,created_at) values (?,?,?,?)",
            (run_id, seq, _j(request), now_iso()),
        )

    def llm_calls(self, run_id: str) -> list[dict[str, Any]]:
        return [
            {"seq": r["seq"], "request": _l(r["request"])}
            for r in self._all("select * from llm_calls where run_id=? order by seq", (run_id,))
        ]

    # ---- questions to the agent ("Pregúntale al agente") ------------------------------------
    def create_ask_thread(self, discovery_id: str | None, client: str) -> str:
        tid = "ask-" + uuid.uuid4().hex[:10]
        self._run(
            "insert into ask_threads(id,discovery_id,client,created_at) values (?,?,?,?)",
            (tid, discovery_id, client, now_iso()),
        )
        return tid

    def get_ask_thread(self, tid: str) -> dict[str, Any] | None:
        row = self._one("select * from ask_threads where id=?", (tid,))
        return dict(row) if row else None

    def count_asks_since(self, client: str, since_iso: str) -> int:
        row = self._one(
            "select count(*) as n from ask_messages where client=? and created_at>=?",
            (client, since_iso),
        )
        return int(row["n"]) if row else 0

    def oldest_ask_since(self, client: str, since_iso: str) -> str | None:
        row = self._one(
            "select min(created_at) as t from ask_messages where client=? and created_at>=?",
            (client, since_iso),
        )
        return str(row["t"]) if row and row["t"] else None

    def add_ask_message(self, tid: str, client: str, question: str) -> tuple[int, int]:
        """Reserve the next turn of a thread. Returns (message_id, seq)."""
        with self._lock:
            row = self._one(
                "select coalesce(max(seq),0)+1 as n from ask_messages where thread_id=?", (tid,)
            )
            seq = int(row["n"]) if row else 1
            mid = self._run(
                "insert into ask_messages(thread_id,seq,client,question,status,created_at) "
                "values (?,?,?,?,?,?)",
                (tid, seq, client, question, "pending", now_iso()),
            )
        return mid, seq

    def ask_turns(self, tid: str) -> int:
        row = self._one("select count(*) as n from ask_messages where thread_id=?", (tid,))
        return int(row["n"]) if row else 0

    def finish_ask_message(self, mid: int, status: str, answer: dict[str, Any]) -> None:
        self._run(
            "update ask_messages set status=?, answer=?, finished_at=? where id=?",
            (status, _j(answer), now_iso(), mid),
        )

    def add_ask_llm_call(self, mid: int, seq: int, request: dict[str, Any]) -> None:
        self._run(
            "insert into ask_llm_calls(message_id,seq,request,created_at) values (?,?,?,?)",
            (mid, seq, _j(request), now_iso()),
        )

    def ask_llm_calls(self, mid: int) -> list[dict[str, Any]]:
        return [
            {"seq": r["seq"], "request": _l(r["request"])}
            for r in self._all(
                "select * from ask_llm_calls where message_id=? order by seq", (mid,)
            )
        ]

    def ask_messages(self, tid: str) -> list[dict[str, Any]]:
        out = []
        for r in self._all("select * from ask_messages where thread_id=? order by seq", (tid,)):
            out.append(
                {
                    "id": r["id"],
                    "seq": r["seq"],
                    "question": r["question"],
                    "status": r["status"],
                    "answer": _l(r["answer"]),
                    "created_at": r["created_at"],
                    "has_payload": bool(
                        self._one("select 1 from ask_llm_calls where message_id=?", (r["id"],))
                    ),
                }
            )
        return out

    def ask_message(self, tid: str, seq: int) -> dict[str, Any] | None:
        return next((m for m in self.ask_messages(tid) if m["seq"] == seq), None)

    # ---- discoveries --------------------------------------------------------------------
    def get_discovery(self, did: str) -> dict[str, Any] | None:
        row = self._one("select * from discoveries where id=?", (did,))
        return dict(row) if row else None

    def upsert_discovery(self, did: str, **f: Any) -> None:
        if self.get_discovery(did) is None:
            self._run(
                "insert into discoveries(id,kind,metric,segment_key,origin,state,current_revision,"
                "first_seen,last_seen,score,effect,support_level,last_run_id) "
                "values (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    did,
                    f["kind"],
                    f["metric"],
                    f["segment_key"],
                    f["origin"],
                    "proposed",
                    f.get("current_revision"),
                    now_iso(),
                    now_iso(),
                    f.get("score"),
                    f.get("effect"),
                    f.get("support_level"),
                    f.get("last_run_id"),
                ),
            )
            return
        cols = [f"{k}=?" for k in f if k not in ("kind", "metric", "segment_key")]
        vals = [v for k, v in f.items() if k not in ("kind", "metric", "segment_key")]
        self._run(
            f"update discoveries set {', '.join(cols)}, last_seen=? where id=?",
            (*vals, now_iso(), did),
        )

    def set_state(self, did: str, state: str) -> None:
        self._run("update discoveries set state=? where id=?", (state, did))

    def next_revision(self, did: str) -> int:
        row = self._one(
            "select coalesce(max(revision),0)+1 as n from revisions where discovery_id=?", (did,)
        )
        return int(row["n"]) if row else 1

    def add_revision(
        self,
        did: str,
        revision: int,
        run_id: str,
        author: str,
        text_source: str | None,
        gate_passed: bool,
        gate: dict[str, Any],
        item: dict[str, Any],
        text_guard: str | None,
    ) -> None:
        self._run(
            "insert into revisions values (?,?,?,?,?,?,?,?,?,?)",
            (
                did,
                revision,
                run_id,
                now_iso(),
                author,
                text_source,
                int(gate_passed),
                _j(gate),
                _j(item),
                text_guard,
            ),
        )

    def revisions(self, did: str) -> list[dict[str, Any]]:
        out = []
        for r in self._all(
            "select * from revisions where discovery_id=? order by revision", (did,)
        ):
            out.append(
                {
                    "revision": r["revision"],
                    "run_id": r["run_id"],
                    "created_at": r["created_at"],
                    "author": r["author"],
                    "text_source": r["text_source"],
                    "gate_passed": bool(r["gate_passed"]),
                    "gate": _l(r["gate"]),
                    "item": _l(r["item"]),
                    "text_guard": r["text_guard"],
                }
            )
        return out

    def list_discoveries(self) -> list[dict[str, Any]]:
        """Discoveries with a passing revision, ranked by score."""
        out = []
        for d in self._all(
            "select * from discoveries where current_revision is not null order by score desc, id"
        ):
            rev = self._one(
                "select * from revisions where discovery_id=? and revision=?",
                (d["id"], d["current_revision"]),
            )
            if rev is None:
                continue
            out.append(
                {
                    **dict(d),
                    "item": _l(rev["item"]),
                    "text_source": rev["text_source"],
                    "created_run": rev["run_id"],
                }
            )
        return out

    def search_discoveries(self, kind: str | None, segment: str | None) -> list[dict[str, Any]]:
        out = []
        for d in self.list_discoveries():
            if kind and d["kind"] != kind:
                continue
            if segment and segment.lower() not in d["segment_key"].lower():
                continue
            out.append(
                {
                    "id": d["id"],
                    "kind": d["kind"],
                    "segment": d["segment_key"],
                    "state": d["state"],
                    "revision": d["current_revision"],
                    "support_level": d["support_level"],
                    "effect": d["effect"],
                }
            )
        return out

    # ---- feedback / interventions / memory ----------------------------------------------
    def add_feedback(
        self,
        did: str,
        revision: int | None,
        verdict: str,
        reason: str,
        role: str,
        edited: str | None,
        outcome: dict[str, Any] | None,
    ) -> None:
        self._run(
            "insert into feedback(discovery_id,revision,verdict,reason,role,edited_proposal,"
            "outcome,at) values (?,?,?,?,?,?,?,?)",
            (
                did,
                revision,
                verdict,
                reason,
                role,
                edited,
                _j(outcome) if outcome else None,
                now_iso(),
            ),
        )

    def feedback_for(self, did: str) -> list[dict[str, Any]]:
        out = []
        for r in self._all("select * from feedback where discovery_id=? order by id", (did,)):
            d = dict(r)
            d["outcome"] = _l(d["outcome"])
            out.append(d)
        return out

    def add_intervention(
        self, did: str, revision: int | None, action: str, owner: str, kpi: str | None, status: str
    ) -> int:
        return self._run(
            "insert into interventions(discovery_id,revision,action,owner,kpi,status,created_at,"
            "updated_at) values (?,?,?,?,?,?,?,?)",
            (did, revision, action, owner, kpi, status, now_iso(), now_iso()),
        )

    def update_interventions(
        self, did: str, status: str, outcome: dict[str, Any] | None = None
    ) -> None:
        self._run(
            "update interventions set status=?, outcome=coalesce(?,outcome), updated_at=? "
            "where discovery_id=?",
            (status, _j(outcome) if outcome else None, now_iso(), did),
        )

    def interventions(self, did: str) -> list[dict[str, Any]]:
        out = []
        for r in self._all("select * from interventions where discovery_id=? order by id", (did,)):
            d = dict(r)
            d["outcome"] = _l(d["outcome"])
            out.append(d)
        return out

    def add_memory(
        self,
        mtype: str,
        kind: str | None,
        segment_key: str | None,
        text: str,
        ref: dict[str, Any] | None = None,
    ) -> None:
        if mtype not in MEMORY_TYPES:
            raise ValueError("unknown memory type")
        self._run(
            "insert into memory(type,kind,segment_key,text,ref,created_at) values (?,?,?,?,?,?)",
            (mtype, kind, segment_key, text, _j(ref) if ref else None, now_iso()),
        )

    def memory(
        self, mtype: str | None = None, kind: str | None = None, limit: int = 50
    ) -> list[dict[str, Any]]:
        sql = "select * from memory where 1=1"
        args: list[Any] = []
        if mtype:
            sql += " and type=?"
            args.append(mtype)
        if kind:
            sql += " and kind=?"
            args.append(kind)
        sql += " order by id desc limit ?"
        args.append(limit)
        return [
            {
                "type": r["type"],
                "kind": r["kind"],
                "segment": r["segment_key"],
                "text": r["text"],
                "ref": _l(r["ref"]),
                "at": r["created_at"],
            }
            for r in self._all(sql, tuple(args))
        ]

    def lessons(self, kind: str | None) -> list[dict[str, Any]]:
        """Validated knowledge first, then the human reasons given in feedback."""
        out: list[dict[str, Any]] = [
            {"type": m["type"], "kind": m["kind"], "segment": m["segment"], "text": m["text"]}
            for m in self.memory("validated_knowledge", kind, 20)
        ]
        for r in self._all(
            "select f.verdict, f.reason, f.role, d.kind, d.segment_key from feedback f "
            "join discoveries d on d.id=f.discovery_id order by f.id desc limit 40"
        ):
            if kind and r["kind"] != kind:
                continue
            if r["reason"]:
                out.append(
                    {
                        "type": "human_feedback",
                        "kind": r["kind"],
                        "segment": r["segment_key"],
                        "verdict": r["verdict"],
                        "role": r["role"],
                        "text": r["reason"][:300],
                    }
                )
        return out
