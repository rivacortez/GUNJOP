"""Synthetic inputs and a scripted fake OpenAI client for the discovery agent tests.

Nothing here is real data and nothing touches the network.
"""

import asyncio
import json
import random
import re
from collections.abc import Callable
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

from brecha.config import Settings
from brecha.discovery.agent import AgentLLM
from brecha.discovery.runner import AgentRunner
from brecha.discovery.store import Store

TRUCKS = ("CA01", "CA02", "CA03", "CA04")
START = datetime(2026, 8, 15)


def make_cycles(
    *,
    planted: bool = True,
    days: int = 30,
    trucks: tuple[str, ...] = TRUCKS,
    seed: int = 11,
    first_half_only: bool = False,
    dq_missing: bool = True,
    origin_b: str = "ORIG_B",
) -> list[dict[str, Any]]:
    """One cycle per truck per hour. Planted: ORIG_B scale/register gap ~18 % (others ~3 %),
    a +14 min empty return at the 06 h and 18 h shift change, ~1 % cycles without register."""
    rnd = random.Random(seed)
    rows: list[dict[str, Any]] = []
    cid = 0
    for d in range(days):
        for t in trucks:
            for h in range(24):
                a = START + timedelta(days=d, hours=h, minutes=rnd.randint(0, 15))
                origin = "ORIG_A" if rnd.random() < 0.5 else origin_b
                dest = rnd.choice(["CHANCADORA_OXI", "STK_1", "BOT_1", "BOT_2"])
                reg = 212 + rnd.uniform(-3, 3)
                f = 1.0
                if planted:
                    f = 1.03
                    if origin == origin_b and (not first_half_only or d < days // 2):
                        f = 1.18
                real = reg * (f + rnd.gauss(0, 0.02))
                back = 8 + rnd.uniform(-1, 1) + (14 if planted and h in (6, 18) else 0)
                b = a + timedelta(minutes=5 + rnd.uniform(-1, 1))
                c = b + timedelta(minutes=10 + rnd.uniform(-1, 1))
                e = c + timedelta(minutes=2)
                end = e + timedelta(minutes=back)
                cid += 1
                rows.append(
                    {
                        "ciclo_id": cid,
                        "camion": t,
                        "turno": "A" if 7 <= h < 19 else "B",
                        "pala": "PH01" if origin == "ORIG_A" else "CF01",
                        "carguio": origin,
                        "frente": "F-1",
                        "descarga": dest,
                        "toneladas": None if dq_missing and cid % 90 == 0 else round(reg, 2),
                        "toneladas_reales": round(real, 1),
                        "llega_carguio": a,
                        "sale_cargado": b,
                        "llega_descarga": c,
                        "sale_vacio": e,
                        "fin": end,
                        "has_operador": True,
                        "operador": "OPERADOR_SINTETICO_1",  # must never reach a result
                    }
                )
    return rows


def make_quality(planted: bool = True) -> list[dict[str, Any]]:
    out = []
    for i, _ in enumerate(TRUCKS, 1):
        out.append(
            {
                "camion": f"CA-{i:02d}",
                "n_rows": 40000,
                "first_ts": "2026-08-15",
                "last_ts": "2026-09-14",
                "gaps_over_5min": 60 if planted and i == 1 else 2,
                "hours_in_gaps_over_5min": 80.0 if planted and i == 1 else 2.0,
                "counter_decreases": 1,
                "counter_jumps_over_10": 0,
                "negative_flow": 0,
                "null_elevation": 40000 if planted and i == 4 else 0,
                "negative_elevation": 0,
                "speed_over_70": 0,
            }
        )
    return out


def make_settings(**kw: Any) -> Settings:
    base: dict[str, Any] = {
        "source_mode": "live",
        "source_dsn": "host=localhost port=1 dbname=unused user=unused",
        "discovery_agent_enabled": True,
    }
    return Settings(**{**base, **kw})


def make_runner(
    settings: Settings,
    cycles: list[dict[str, Any]],
    quality: list[dict[str, Any]],
    llm: AgentLLM | None = None,
    features: dict[Any, Any] | None = None,
) -> tuple[AgentRunner, Store]:
    store = Store(settings.db_path, create=True)
    runner = AgentRunner(settings, store, lambda: (cycles, quality, features or {}), llm)
    return runner, store


def run_once(
    runner: AgentRunner,
    store: Store,
    *,
    force: bool = True,
    period: tuple[str, str] | None = None,
) -> dict[str, Any]:
    rid, skipped = runner.enqueue_manual(period, force)
    if skipped:
        return store.get_run(rid) or {}
    run = store.claim_pending()
    assert run is not None
    asyncio.run(runner.execute(run))
    return store.get_run(rid) or {}


def run_next(runner: AgentRunner, store: Store) -> dict[str, Any]:
    run = store.claim_pending()
    assert run is not None
    asyncio.run(runner.execute(run))
    return store.get_run(run["id"]) or {}


# ---- fake OpenAI -----------------------------------------------------------------------
def fcall(name: str, args: dict[str, Any], cid: str) -> Any:
    return SimpleNamespace(type="function_call", name=name, arguments=json.dumps(args), call_id=cid)


def response(n: int, calls: list[Any] | None = None, text: str = "") -> Any:
    return SimpleNamespace(
        id=f"resp_{n}", output=calls or [SimpleNamespace(type="message")], output_text=text
    )


def unwrap(s: str) -> dict[str, Any]:
    m = re.search(r">\n(.*)\n</untrusted_data>", s, re.S)
    assert m, s[:200]
    data: dict[str, Any] = json.loads(m.group(1))
    return data


def results_in(req: dict[str, Any]) -> list[dict[str, Any]]:
    items = req["input"] if isinstance(req["input"], list) else []
    return [unwrap(i["output"]) for i in items if i.get("type") == "function_call_output"]


class FakeResponses:
    def __init__(self, script: Callable[[int, dict[str, Any]], Any]) -> None:
        self.script = script
        self.requests: list[dict[str, Any]] = []

    async def create(self, **req: Any) -> Any:
        self.requests.append(req)
        out = self.script(len(self.requests) - 1, req)
        if isinstance(out, BaseException):
            raise out
        return out


class FakeClient:
    def __init__(self, script: Callable[[int, dict[str, Any]], Any]) -> None:
        self.responses = FakeResponses(script)

    @property
    def requests(self) -> list[dict[str, Any]]:
        return self.responses.requests


def make_llm(
    script: Callable[[int, dict[str, Any]], Any], **kw: Any
) -> tuple[AgentLLM, FakeClient]:
    client = FakeClient(RememberingScript(script))
    llm = AgentLLM("test-key", "test-model", client=client, backoff_s=0.0, **kw)
    return llm, client


def insight_text(o: dict[str, Any], rids: list[str], **over: Any) -> dict[str, Any]:
    """A well-behaved insight whose numbers all come from the primary result `o`."""
    ins = {
        "primary_result_id": rids[0],
        "result_ids": rids,
        "question": f"¿Por qué en {o['segment']} la balanza y el registro difieren más?",
        "hypothesis": (
            f"En {o['segment']} la brecha es {o['value']} % y en el resto de la flota {o['reference']} %."
        ),
        "summary": (
            f"La brecha en {o['segment']} es {o['value']} % frente a {o['reference']} % en el resto. "
            f"La diferencia es {o['effect']} puntos."
        ),
        "why_it_matters": "Las dos mediciones no coinciden y conviene auditar ambas antes de decidir.",
        "recommended_decision": f"Auditar ambas mediciones en {o['segment']} con una báscula de referencia.",
        "draft_justification": f"Con n = {o['n']} viajes el efecto es {o['effect']} puntos.",
        "alternatives": ["Se probó la mezcla de material; no explica el efecto."],
        "limitations": ["No se sabe cuál medición es la correcta."],
        "priority": "alta",
        "certainty": "alta",
    }
    ins.update(over)
    return ins


def happy_script(
    segment: str = "ORIG_B",
    metric: str = "register_gap_pct",
    dimension: str = "origen",
    mutate: Callable[[dict[str, Any]], dict[str, Any]] | None = None,
) -> Callable[[int, dict[str, Any]], Any]:
    """profile + memory lookups + one hypothesis test, then impact/intervention, then the answer."""

    def script(n: int, req: dict[str, Any]) -> Any:
        if n == 0:
            return response(
                n,
                [
                    fcall("inspect_data_profile", {}, "c0"),
                    fcall("search_previous_findings", {"kind": None, "segment": None}, "c1"),
                    fcall("retrieve_lessons", {"kind": None}, "c2"),
                    fcall(
                        "test_hypothesis",
                        {
                            "metric": metric,
                            "dimension": dimension,
                            "segment": segment,
                            "issue": None,
                        },
                        "c3",
                    ),
                ],
            )
        recs = results_in(req)
        if n == 1:
            rid = recs[3]["result_id"]
            return response(
                n,
                [
                    fcall("estimate_impact", {"result_id": rid, "month_days": 30}, "c4"),
                    fcall(
                        "propose_intervention",
                        {"result_id": rid, "action": "Auditar ambas mediciones en la muestra."},
                        "c5",
                    ),
                ],
            )
        # n == 2: the final answer. Find the test result by its id across the conversation.
        test_id = _first_test_id(req)
        o = req["_test_output"]
        ins = insight_text(o, [test_id])
        if mutate:
            ins = mutate(ins)
        return response(n, text=json.dumps({"insights": [ins]}))

    return script


def _first_test_id(req: dict[str, Any]) -> str:
    return str(req["_test_id"])


class RememberingScript:
    """Wraps a script so the final turn can see the test output (the fake keeps its own memory,
    because with previous_response_id a real request only carries the new items)."""

    def __init__(self, inner: Callable[[int, dict[str, Any]], Any]) -> None:
        self.inner = inner
        self.test: dict[str, Any] | None = None

    def __call__(self, n: int, req: dict[str, Any]) -> Any:
        for rec in results_in(req) if isinstance(req.get("input"), list) else []:
            if rec.get("tool") == "test_hypothesis" and rec["output"].get("status") == "ok":
                self.test = rec
        if self.test is not None:
            req = {**req, "_test_id": self.test["result_id"], "_test_output": self.test["output"]}
        return self.inner(n, req)
