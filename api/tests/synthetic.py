"""Deterministic, fully synthetic source data matching the challenge's schema.

Nothing here comes from the real dataset. Operator names are OPERADOR_SINTETICO_n so a
privacy test can look for them in every response.
"""

import random
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

OPERATORS = [f"OPERADOR_SINTETICO_{i}" for i in range(1, 7)]
TRUCKS = ["CA01", "CA02", "CA03"]
ROUTES = [  # (pala, carguio)
    ("PH01", "TAJO SINTETICO"),
    ("CF01", "Stock OXI 3"),
]
DESTINATIONS = ["CHANCADORA_OXI", "CHANCADORA_SUL", "STK_1", "BOT_1", "BOT_2", "DIQ_1"]
FRENTES = ["F-1", "F_1", "F-2", ""]
START = datetime(2026, 8, 15)
DAYS = 31
SAMPLE_SECONDS = 60


@dataclass
class Synthetic:
    cycles: list[dict[str, Any]]  # ciclos table rows (with operador)
    telemetry: list[
        tuple[Any, ...]
    ]  # (camion, fecha_hora, x, y, cota, velocidad, rumbo, caudal, combustible)


def telemetry_id(camion: str) -> str:
    return "CA-" + camion[2:]


def generate(seed: int = 7) -> Synthetic:
    rnd = random.Random(seed)
    cycles: list[dict[str, Any]] = []
    tel: list[tuple[Any, ...]] = []
    cid = 0
    end = START + timedelta(days=DAYS)
    for ti, truck in enumerate(TRUCKS):
        cam = telemetry_id(truck)
        t = START + timedelta(minutes=rnd.randint(0, 40))
        legs: list[tuple[datetime, datetime, str, float, float]] = []  # t0, t1, kind, dz, flow
        while True:
            pala, carguio = ROUTES[rnd.randrange(len(ROUTES))]
            dest = DESTINATIONS[rnd.choices(range(6), weights=[3, 2, 2, 5, 4, 1])[0]]
            at_shift = t.hour in (6, 18)
            real = round(rnd.uniform(195, 270), 1)
            reg = round(212 + rnd.uniform(-3, 3) - 0.02 * (real - 230), 2)
            load = timedelta(seconds=rnd.randint(300, 600))
            haul = timedelta(seconds=rnd.randint(540, 840))
            dump = timedelta(seconds=rnd.randint(60, 240))
            back = timedelta(seconds=rnd.randint(600, 900) + (700 if at_shift else 0))
            a = t
            b = a + load
            c = b + haul
            d = c + dump
            e = d + back
            if e >= end:
                break
            cid += 1
            toneladas: float | None = reg
            reales: float | None = real
            if cid % 97 == 0:
                toneladas = None
            if cid % 131 == 0:
                reales = None
            if cid % 211 == 0:
                reales = 0.0
            cycles.append(
                {
                    "ciclo_id": cid,
                    "camion": truck,
                    "operador": None if cid % 53 == 0 else OPERATORS[(cid + ti) % len(OPERATORS)],
                    "turno": "A" if 7 <= (a - timedelta(hours=0)).hour < 19 else "B",
                    "pala": pala,
                    "carguio": carguio,
                    "frente": FRENTES[cid % len(FRENTES)],
                    "descarga": dest,
                    "toneladas": toneladas,
                    "toneladas_reales": reales,
                    "llega_carguio": a,
                    "sale_cargado": b,
                    "llega_descarga": c,
                    "sale_vacio": d,
                    "fin": e,
                }
            )
            legs.append((b, c, "loaded", 40.0, 0.0 if reales is None else reales))
            legs.append((d, e, "empty", -40.0, 0.0))
            legs.append((a, b, "loading", 0.0, 0.0))
            legs.append((c, d, "dump", 0.0, 0.0))
            t = e + timedelta(seconds=rnd.choice([0, 30, 60, 120, 300, 900, 2400, 5400]))
        # continuous telemetry for the truck, one sample per SAMPLE_SECONDS
        legs.sort()
        idx = 0
        fuel = 1000.0
        cur = START
        z = 500.0
        while cur < end:
            while idx < len(legs) and legs[idx][1] < cur:
                idx += 1
            kind, dz, payload = "idle", 0.0, 0.0
            if idx < len(legs) and legs[idx][0] <= cur <= legs[idx][1]:
                kind, dz, payload = legs[idx][2], legs[idx][3], legs[idx][4]
            moving = kind in ("loaded", "empty")
            speed = round(rnd.uniform(18, 48), 1) if moving else 0.0
            flow = (
                round(8 + 0.05 * payload + rnd.uniform(-1, 1), 2)
                if kind == "loaded"
                else round(6 + rnd.uniform(-1, 1), 2)
                if moving
                else round(rnd.choice([0.0, 3.5]), 2)
            )
            fuel += flow * SAMPLE_SECONDS / 3600 * 6
            if rnd.random() < 0.0005:
                fuel -= 5.0  # counter glitch
            z += dz / 15 * (SAMPLE_SECONDS / 60) * (1 if moving else 0)
            cota = None if truck == "CA03" else round(z + rnd.uniform(-1, 1), 1)
            tel.append(
                (
                    cam,
                    cur,
                    rnd.uniform(0, 1000),  # synthetic coordinates, must never be exposed
                    rnd.uniform(0, 1000),
                    cota,
                    speed,
                    rnd.uniform(0, 360),
                    flow,
                    round(fuel, 2),
                )
            )
            cur += timedelta(seconds=SAMPLE_SECONDS)
    return Synthetic(cycles=cycles, telemetry=tel)
