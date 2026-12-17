"""Read-only access to aggregate JSON files, behind a strict allow-list."""

import re
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, Response

from ..config import API_ROOT, Settings
from ..schemas import DatasetInfo

router = APIRouter(prefix="/datasets", tags=["datasets"])

NAME_RE = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,80}\.json$")
MAX_BYTES = 10 * 1024 * 1024


def _data_dir(settings: Settings) -> Path:
    d = settings.data_dir
    return (d if d.is_absolute() else API_ROOT / d).resolve()


def _resolve(settings: Settings, name: str) -> Path:
    """Return a safe file path or raise 404 (same answer for every failure)."""
    if not NAME_RE.fullmatch(name) or name not in settings.dataset_names:
        raise HTTPException(404, "Dataset not found")
    base = _data_dir(settings)
    path = (base / name).resolve()
    if path.parent != base or not path.is_file() or path.stat().st_size > MAX_BYTES:
        raise HTTPException(404, "Dataset not found")
    return path


@router.get("", response_model=list[DatasetInfo])
def list_datasets(request: Request) -> list[DatasetInfo]:
    settings: Settings = request.app.state.settings
    out: list[DatasetInfo] = []
    for name in sorted(settings.dataset_names):
        try:
            out.append(DatasetInfo(name=name, size_bytes=_resolve(settings, name).stat().st_size))
        except HTTPException:
            continue
    return out


@router.get("/{name}")
def get_dataset(name: str, request: Request) -> Response:
    path = _resolve(request.app.state.settings, name)
    return Response(
        content=path.read_bytes(),
        media_type="application/json",
        headers={"Cache-Control": "public, max-age=300"},
    )
