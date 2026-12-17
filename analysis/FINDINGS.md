# Findings: haulage fleet, 2026-08-15 to 2026-09-14 (6 trucks, 8,747 cycles)

All figures come from the scripts in `sql/` and `analysis/`. The aggregate outputs are in `data/derived/`, which is gitignored; see "Reproduce" at the end.

## Headline

**The dispatch register and the trucks' on-board scales disagree: the scales measured 10.7 % more than the register recorded (195.8 kt in one month, 9.6 % of the scale-measured tonnage). The register also moves _opposite_ to the scale reading (Spearman −0.63): the heavier the scale says a trip is, the lower the register, so any loader or origin ranking built on the register comes out backwards.**

"Real" in column names (`toneladas_reales`) means *scale-measured*, not true weight. The evidence is tiered into three separate claims:

| Claim | Support |
| --- | --- |
| 1. There is a discrepancy between the dispatch register and the truck scales. | **Directly observable** (both values are in the same row of every cycle). |
| 2. The scale seems to represent payload *variations* better than the register. | **Indirect evidence**: loaded-leg fuel rises with the scale reading (cluster-robust 95 % CI excludes zero, barely) while the empty-leg placebo is zero; scale readings follow material density. Density consistency shows the scale responds to density, NOT that it is calibrated. |
| 3. The scale measures absolute weight correctly. | **Pending independent calibration** (weighbridge check of 2–3 trucks). Nothing in this data can test it. |

Recommendation order for case 1: first audit both measurements (weighbridge check and the dispatch calculation rule), then decide which source becomes the official reference for production reporting.

## Impact numbers

| #   | Number                                                                                                                                                                                                                                                                                                                                                     | Method / n                                                                      | Source                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | **195,804 t** not in the register in one month (**+10.7 %**): 2,030,905 t real vs 1,835,101 t registered                                                                                                                                                                                                                                                   | Sum over the 8,664 cycles with both values                                      | `analysis/01` → `impact_total.csv`                                          |
| 2   | **Ore:** crushers + stockpiles **+56,967 t (+12.4 %)**. CHANCADORA_OXI got 232,417 t real vs 204,826 t registered (**+27.6 kt, +13.5 %**). CHANCADORA_SUL got 91,370 vs 82,470 (**+8.9 kt, +10.8 %**)                                                                                                                                                      | Group by destination; ore and waste classified by destination name (assumption) | `impact_by_destination_type.csv`                                            |
| 3   | The gap is **stable every week** (9.0 %–11.3 %), so it is systemic, not an incident                                                                                                                                                                                                                                                                        | ISO weeks W33–W38                                                               | `impact_by_week.csv`                                                        |
| 4   | Register vs real: **register ≈ 231.9 − 0.086 × real** (corr −0.67; −0.59 / Spearman −0.63 excluding real < 150 t). By real-payload decile, the register _falls_ from 214.8 t to 210.4 t while real rises from 201 t to 253 t                                                                                                                               | OLS + deciles, n = 8,664                                                        | `analysis/03` → `register_vs_real_deciles.csv`                              |
| 5   | **The register ranks origins backwards (clear) and loaders weakly:** Spearman −0.79 (origins, n = 8; −0.68 without ripios), −0.58 (loaders, n = 9, p ≈ 0.10; −0.40 without FR01, not significant). FR01 (ripios) has the _highest_ registered tonnage (215.5) and the _lowest_ real one (198.9)                                                                                                                                                              | Rank correlation of group means, groups with n ≥ 50                             | `ranking_pala_register_vs_real.csv`, `ranking_carguio_register_vs_real.csv` |
| 6   | Taking the register as the target payload (**assumption**): **63.4 %** of trips are above 110 % (the 10/10/20 rule allows 10 %) and **4.5 % (393 trips)** above 120 % (allowed 0 %). 269 of those 393 come from TAJO JUSTA and 65 from Stock OXI 3                                                                                                         | Ratio real/register per trip                                                    | `impact_by_origin.csv`, `impact_by_loader.csv`                              |
| 7   | Extra weight costs fuel: **+0.084 fuel-counter units per scale-measured tonne** on the loaded leg (95 % CI ±0.067, cluster-robust by truck × crew × shift-date, 242 clusters; the earlier ±0.064 assumed independent trips). For the 22.6 t/trip gap that is **+13.6 % loaded-leg fuel (2.8 %–24.4 %)**, about **16.4 k counter units/month (3.4 k–29.4 k)**                                                                                                                  | Fixed effects truck × origin × destination, controlling for distance, n = 3,962 | `analysis/02` → `fuel_vs_payload.csv`                                       |
| 8   | **Shift change is hidden inside cycle time:** cycles starting at 06:00 and 18:00 (the shift flips at 07:00 and 19:00) last a median of **~40 min vs 20 min**. All the extra time sits in the "empty return" phase (median 22.8 min for the 06:00 and 18:00 cycles together, 23.7 at 06:00 and 22.4 at 18:00, vs 5.5 min). About **290 fewer cycles/month ≈ 68 kt real (3.3 % of cycles)**, plus **153 truck-hours** above the median | Phase durations by start hour; per-hour cycle counts vs the median hour         | `analysis/03` → `shift_change_phases.csv`, `shift_change_loss.csv`          |

## Supporting evidence (why the scale seems to track payload variations better than the register)

- **Fuel responds to the scale reading (indirect evidence).** Within the same truck, origin and destination, loaded-leg fuel rises with the scale reading: 0.084 units/t, 95 % CI ±0.067 with cluster-robust standard errors (clusters = truck × crew × shift-date, n = 3,962 trips in 242 clusters; the naive ±0.064 assumed independent trips). The interval still excludes zero, but only just (0.017–0.150), so this is supporting, not conclusive, evidence. The **placebo** (empty-return fuel against the same payload) is 0.009 ±0.063 (clustered), i.e. indistinguishable from zero. On the same route, the heaviest payload quartile burns **8.5 % more fuel per km** than the lightest (1.364 vs 1.256; n = 929 + 929).
- **Scale readings follow material density.** Stock OXI 3 240.3 t, Magnetita 239.3, TAJO JUSTA 236.1, ripios 198.9. This shows the scale responds to density; it does NOT show the scale is calibrated.
- **The register carries no payload information.** Its sd is 2.3 t against about 12 t for the scale-measured payload. Truck explains 0.3 t of it, shift 0.1 t, and the week-to-week mean stays at 211.6–212.1. Its only systematic link to reality is negative.

## Discarded hypotheses (and why)

| Hypothesis                                              | Verdict      | Reason                                                                                                                                                                                                                 |
| ------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The truck scale is broken (does not respond to load) | Not supported | It responds to fuel burn (cluster-robust CI 0.017–0.150 units/t; placebo ~0) and to material density. Absolute calibration is NOT tested |
| FR01 loads better than the other loaders                | Discarded    | FR01 loads only ripios (511/511), a lighter material. On ripios the register _over_-states (−7.7 %)                                                                                                                    |
| Overload driven by one loader                           | Discarded    | At TAJO JUSTA the 7 loaders average 235–238 t; the effect is fleet-wide                                                                                                                                                |
| Shift A vs shift B behaviour                            | Discarded    | 62.6 % vs 64.4 % of trips above 110 %; cycle medians 20.3 vs 20.1 min                                                                                                                                                  |
| Data errors in cycle timestamps                         | Discarded    | 0 out-of-order phases, 0 overlapping cycles, no 120-min cap                                                                                                                                                            |
| Shift-change loss sits in gaps between cycles           | Discarded    | Cycles are back-to-back (median gap 0). Only 86 gaps > 10 min (median 5 h = truck down), with 7.5–8.8 h engine-on in each shift window. The loss is _inside_ cycles (finding 8)                                        |
| A large share of time is wasted queuing at the crushers | Small        | Dump time above the waste-dump baseline (1.23 min): CHANCADORA_OXI 60 truck-h/month, CHANCADORA_SUL 42 truck-h/month (p90 15.8 min)                                                                                    |
| Operator differences                                    | Inconclusive | On the main route (TAJO JUSTA → BOT-700-DES_RAM_S; 36 operators with ≥ 30 cycles) median cycle time ranges 16.5–20.3 min. This is not controlled for hour or traffic, and the fuel/km values carry counter glitches    |
| Speeding                                                | Inconclusive | Max speed per leg: loaded downhill p50 48, p90 51, max 60 km/h (assumed unit). Loaded descents are as fast as empty ones (977 of 3,160 loaded-downhill legs ≥ 50). There is no site limit in the data to judge against |

## Limitations and assumptions

1. **The register as target payload is an assumption.** The truck model and target payload are not in the database. Findings 1–5 hold without it; finding 6 depends on it.
2. **Absolute scale calibration is not testable here.** Fuel proves the scale responds to weight; it cannot rule out a constant offset (e.g. every reading 3 % high). This needs a weighbridge check.
3. **Telemetry coverage is uneven:** 5,352 of 8,747 cycles are usable for fuel. CA-03 has 695 cycles with no telemetry and 452.6 h of gaps > 5 min; CA-01 and CA-03 stop early on 09-14. `cota` is entirely NULL on CA-13 and CA-23.
4. **Fuel units are unknown** (L or gal), so fuel is reported in counter units.
5. **The ore/waste split comes from destination names** (CHANCADORA/STK = ore; BOT/DIQ = waste).
6. **The mechanism behind the register's negative relation is unknown.** We show _that_ it happens, not _why_ (candidates: a volumetric estimate, bucket-count logic, a manual entry rule).

## Secondary findings, ranked by "the mine probably does not know this"

1. **The register ranks origins backwards, and loaders weakly so** (Spearman −0.79 for origins, n = 8, −0.68 without ripios; −0.58 for loaders, n = 9, p ≈ 0.10, −0.40 without FR01, not significant). The loader inversion is driven mostly by FR01 (ripios). Treat any payload KPI built on the register with caution.
2. **Shift change costs about 68 kt of real material a month (3.3 % of cycles)**, recorded as a long "empty return" rather than as a delay, so it never shows up as lost time.
3. **Crushers receive 10.8 %–13.5 % more ore than registered.** This distorts plant reconciliation (head grade × tonnes, recovery).
4. **Ripios are over-registered by 7.7 %**, and 37.8 % of FR01 trips are below 90 % of the register: FR01 trucks run under-filled.
5. **Telemetry blind spots:** CA-03 is effectively unmonitored for about 450 h. CA-13 has 2,841 negative flow readings and 492 counter decreases. Two trucks report no elevation.
6. **Data hygiene:** 50 cycles have no register (7,272 real t invisible); 20 have real = 0; 38 have no real tonnage; 33 have no `frente`; there are 2 `frente` spelling variants; truck IDs differ between tables (CA01 vs CA-01).

## Recommendations (who does what)

| Owner                               | Action                                                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dispatch / production reporting** | Publish both measurements side by side, with the gap per origin and destination every shift. Audit both (e.g. a weighbridge sample of 2–3 trucks and the dispatch calculation rule), then choose the reference for production reporting. |
| **Plant / metallurgy**              | Re-run the crusher reconciliation for August–September with scale tonnes (+27.6 kt OXI, +8.9 kt SUL) and check head grade and recovery.                                                         |
| **Maintenance**                     | Do a weighbridge check of 2–3 trucks to fix the absolute calibration. If the target is about 212 t, start a 10/10/20 payload control (63 % of trips above 110 % is a tire and frame-life risk). |
| **Operations / loading**            | Load to a payload target per material, not by bucket count. Investigate under-filling at FR01 (ripios).                                                                                         |
| **Shift supervisors**               | Move the handover so it is not done during the empty return. Target: recover part of the ~290 cycles/month.                                                                                     |
| **IT / telemetry**                  | Fix CA-03 transmission, CA-13 flow sign and counter, missing elevation on CA-13 and CA-23, and the truck-ID convention.                                                                         |

## Reproduce

```
# connection from the standard libpq environment (PGHOST, PGPORT, PGDATABASE, PGUSER) + pgpass
psql -X -w -f sql/01_cycle_telemetry_features.sql
psql -X -w -f sql/02_gap_engine_state.sql
psql -X -w -f sql/03_telemetry_quality.sql
python -I analysis/01_register_and_impact.py
python -I analysis/02_fuel_time_speed.py
python -I analysis/03_shift_change_quality_ranking.py
```

`data/raw/ciclos.csv` comes from `\copy (select * from ciclos order by ciclo_id) to 'data/raw/ciclos.csv' csv header`.

### Which outputs are safe to publish

- **Safe** (aggregates, no names, no raw rows): `impact_*.csv`, `register_drivers.csv`, `register_vs_real_deciles.csv`, `ranking_*.csv`, `fuel_vs_payload.csv`, `crusher_queue_by_hour.csv`, `loading_time_by_loader.csv`, `gaps_by_window.csv`, `cycle_time_by_hour.csv`, `shift_change_*.csv`, `speed_by_leg.csv`, `data_quality_cycles.csv`, `telemetry_quality.csv`.
- **Keep private:** `data/raw/*` (raw cycles with operator names); `gaps_engine_state.csv` (row-level timestamps per truck); `operators_main_route_anon.csv` (the IDs are anonymized, but they are mappable by anyone holding the raw data).
