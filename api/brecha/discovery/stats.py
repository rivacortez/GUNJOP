"""Seeded cluster bootstrap and multiple-comparison helpers (same method as analytics/verifier)."""

import math
from collections.abc import Sequence

from ..analytics import verifier
from ..analytics.common import Row

B = verifier.B
SEED = verifier.SEED
ALPHA = 0.05


def median(xs: Sequence[float]) -> float | None:
    s = sorted(xs)
    if not s:
        return None
    m = len(s) // 2
    return s[m] if len(s) % 2 else (s[m - 1] + s[m]) / 2


def percentile_ci(xs: list[float]) -> tuple[float, float] | None:
    """95 % percentile interval, same indices as verifier.compare. None if too few draws."""
    ys = sorted(x for x in xs if math.isfinite(x))
    if len(ys) < 0.9 * B:
        return None
    m = len(ys)
    return ys[math.floor(0.025 * m)], ys[math.ceil(0.975 * m) - 1]


def p_value(draws: list[float], null: float = 0.0) -> float:
    """Two-sided bootstrap p (percentile method, +1 smoothing). Floor ~ 1/(B+1)."""
    ys = [x for x in draws if math.isfinite(x)]
    if not ys:
        return 1.0
    le = sum(1 for x in ys if x <= null)
    ge = sum(1 for x in ys if x >= null)
    return min(1.0, 2 * min((le + 1) / (len(ys) + 1), (ge + 1) / (len(ys) + 1)))


def bh_qvalues(pvals: dict[str, float], m_total: int) -> dict[str, float]:
    """Benjamini-Hochberg adjusted p-values. `m_total` counts every hypothesis screened in
    the run; the ones not tested individually count as p = 1 (the conservative choice)."""
    m = max(m_total, len(pvals))
    order = sorted(pvals, key=lambda k: (pvals[k], k))
    q: dict[str, float] = {}
    running = 1.0
    for i in range(len(order) - 1, -1, -1):
        k = order[i]
        running = min(running, pvals[k] * m / (i + 1))
        q[k] = running
    return q


class ClusterBootstrap:
    """Clusters = truck x crew x shift-date (verifier.cluster_of); B=2000, seed 20261217."""

    def __init__(self, rows: Sequence[Row]) -> None:
        keys = sorted({verifier.cluster_of(r) for r in rows})
        self.pos = {k: i for i, k in enumerate(keys)}
        self.k = len(keys)
        self._draws: list[list[int]] | None = None

    def index(self, r: Row) -> int:
        return self.pos[verifier.cluster_of(r)]

    @property
    def draws(self) -> list[list[int]]:
        if self._draws is None:
            rnd = verifier.mulberry32(SEED)
            k = self.k
            self._draws = [[int(rnd() * k) for _ in range(k)] for _ in range(B)]
        return self._draws

    def ratio_draws(self, num: list[float], den: list[float], offset: float = 0.0) -> list[float]:
        """100 * sum(num) / sum(den) - offset for every resample."""
        ng, dg = num.__getitem__, den.__getitem__
        out: list[float] = []
        for idx in self.draws:
            d = sum(map(dg, idx))
            out.append(100 * sum(map(ng, idx)) / d - offset if d else math.nan)
        return out

    def median_draws(self, lists: list[list[float]]) -> list[float]:
        out: list[float] = []
        for idx in self.draws:
            xs = [x for i in idx for x in lists[i]]
            m = median(xs)
            out.append(math.nan if m is None else m)
        return out
