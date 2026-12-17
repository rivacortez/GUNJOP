"""One-off run: `python -m brecha.discovery run [--from YYYY-MM-DD --to YYYY-MM-DD] [--force]`.

Needs SOURCE_MODE=live and SOURCE_DSN (read-only, see the API README). Works without
OPENAI_API_KEY: the deterministic scan then proposes the hypotheses.
"""

import argparse
import asyncio
import json
import sys

from ..config import get_settings
from ..service import DataService
from ..source import SourceDB
from .agent import AgentLLM
from .runner import AgentRunner
from .store import Store


async def _run(args: argparse.Namespace) -> int:
    settings = get_settings()
    settings.validate_runtime()
    if not settings.is_live:
        print("The discovery agent needs SOURCE_MODE=live.", file=sys.stderr)
        return 2
    settings = settings.model_copy(update={"discovery_agent_enabled": True})
    store = Store(settings.db_path, create=True)
    svc = DataService(
        settings,
        SourceDB(settings.source_dsn, settings.statement_timeout_s, settings.pool_max_size),
    )
    key = settings.openai_api_key.get_secret_value()
    llm = AgentLLM(key, settings.effective_model) if key else None
    runner = AgentRunner(settings, store, svc.discovery_inputs, llm)
    try:
        period = (args.date_from, args.date_to) if args.date_from and args.date_to else None
        rid, skipped = await asyncio.to_thread(runner.enqueue_manual, period, args.force)
        if skipped:
            print(json.dumps({"run_id": rid, "skipped": True}))
            return 0
        run = store.claim_pending()
        if run is not None:
            await runner.execute(run)
        done = store.get_run(rid) or {}
        print(
            json.dumps(
                {"run_id": rid, "state": done.get("state"), "message": done.get("message")},
                ensure_ascii=False,
            )
        )
        return 0 if done.get("state") in ("completed", "no_findings") else 1
    finally:
        store.close()
        svc.close()


def main() -> None:
    p = argparse.ArgumentParser(prog="python -m brecha.discovery")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="analyze once and exit")
    r.add_argument("--from", dest="date_from")
    r.add_argument("--to", dest="date_to")
    r.add_argument("--force", action="store_true")
    args = p.parse_args()
    sys.exit(asyncio.run(_run(args)))


if __name__ == "__main__":
    main()
