# Brecha — usability test protocol and heuristic self-check

Status: **protocol only**. No test with real mining professionals has been run.
All numbers in "Targets" are **PROPOSED targets**, not results.

## 1. Goal

Check whether a person in each operational role can, without training and without
statistics, (a) see which situation needs their decision, (b) understand it, (c) know
the next action, and (d) know how to check whether it worked.

## 2. Participants

- 1–2 people per role: gerente de operaciones, jefe de guardia, despachador,
  responsable de planta, mantenimiento, planificador, operador (5–14 people).
- Exclude anyone who helped build Brecha.
- Device: the participant's usual one (desktop at the office, phone in the field).
  Test both widths: 1440 px and 390 px.

## 3. Setup

- Static build served locally (`npm run build && npm run preview`), no network needed.
- Fresh browser profile (empty localStorage). Open `?rol=<role>#/` for each participant.
- Facilitator reads the tasks aloud, does not help, and records time, path (clicks),
  errors and verbatim quotes. Think-aloud protocol.

## 4. Tasks (per participant, in their own role)

| # | Task (read aloud, Spanish) | Success criterion | Measured |
|---|---|---|---|
| T1 | «¿Cuál es el problema que más requiere tu atención?» | Names the role home's title situation | time to answer |
| T2 | «Explícame con tus palabras qué está pasando y cuánto afecta.» | Mentions the situation and the headline number with its unit | time; correctness |
| T3 | «¿Qué harías ahora?» | Names the "Tu próxima acción recomendada" or the recommended decision | yes/no |
| T4 | «¿Por qué deberías creerle a este dato?» | Opens the evidence (Demostración) or "¿De dónde sale?" and names a source | yes/no; clicks |
| T5 | «¿Qué no sabemos todavía?» | Names at least one open question | yes/no |
| T6 | «Prepara la propuesta para tu jefe.» | Reaches Intervención and copies the draft | yes/no; time |
| T7 | «¿Cómo sabrás si funcionó?» | Describes the before/after comparison in comparable conditions | yes/no |
| T8 | (Medición, retrospective demo) «¿Qué dice este resultado?» | Reads the verdict sentence correctly without the statistics detail | yes/no |

After the tasks: SUS questionnaire and two open questions («¿Qué te sobró?»,
«¿Qué te faltó para decidir?»).

## 5. PROPOSED targets (not results)

| Target | Proposed threshold |
|---|---|
| Identify the priority problem (T1) | < 30 s |
| Understand a finding (T2) | < 2 min |
| Name the next action (T3) | ≥ 90 % of participants |
| Evidence is reproducible | 100 % of findings name a script and a derived file |
| Actions are owned and measurable | 100 % of suggested actions have an owner and a KPI or completion check |
| No result without evidence | 0 results shown without evidence |

The last three are properties of the build and can be checked now (section 7).
The first three need real participants.

## 6. Acceptance checklist (heuristic self-check)

**This is a heuristic self-check done by the builder on screenshots. It does NOT
replace tests with real professionals.**

1. Entiendo qué problema requiere mi atención.
2. Comprendo cuánto afecta a mi operación.
3. Identifico por qué debería confiar en la evidencia.
4. Reconozco qué aspectos todavía son inciertos.
5. Sé qué decisión debo considerar.
6. Puedo preparar una propuesta de intervención.
7. Sé cómo comprobar si la intervención funcionó.
8. Puedo interpretar el resultado sin conocimientos estadísticos.

### 6.1 Walk-through per role home (screenshots in `docs/screenshots/home-<role>-*.png`)

Legend: ✓ pass · ✗ failed on first pass (fixed, see 6.2) · ~ partial.

| Role | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Todos (inicio) | ✓ | ✓ | ✓ certainty badge per card | ~ only inside each decision | ✓ | ✓ | ✓ | ✓ |
| Gerente | ✓ | ✓ | ✓ | ✗→✓ | ✓ | ✓ | ✓ | ✓ |
| Jefe de guardia | ✓ | ✓ | ✓ | ✗→✓ | ✓ | ✗→✓ | ✓ | ✓ |
| Despachador | ✓ | ✓ | ✓ | ✗→✓ | ✓ | ✓ | ✓ | ✓ |
| Planta | ✓ | ✓ | ✓ | ✗→✓ | ✓ | ✓ | ✓ | ✓ |
| Mantenimiento | ✓ | ✓ | ✓ | ✗→✓ | ✓ | ✓ | ✓ | ✓ |
| Planificador | ✓ | ✓ | ✓ | ✗→✓ | ✓ | ✓ | ✓ | ✓ |
| Operador | ✓ | ✓ | ✓ | ✗→✓ | ✓ | ✓ | ✓ | ✓ |

Item 8 was checked on the Medición stage (`decision-relevo-medicion-*.png`): the verdict
is a plain sentence («Existe un deterioro que requiere investigación.»), the
comparability checks are written as sentences with their limits, and the statistics
(CI, bootstrap, clusters, tolerances) sit under «Detalle técnico».

Note: the flow has since been reduced to three phases (Decidir → Ejecutar → Medir). The
"Medición" stage named above is the former stage, kept here as the historical record.

### 6.2 Failures found and fixed

| # | Item | Failure | Fix |
|---|---|---|---|
| F1 | 4 | Role homes did not say what is still uncertain; the unknowns were one click away, inside Demostración. | Added «¿Qué no sabemos todavía?» to every role home, with the primary decision's first open question and a link to the evidence. |
| F2 | 6 | Jefe de guardia's «Tu próxima acción» pointed to an FR01 loading action (case 1), not to the shift-change decision of its own home. Cause: cases outside the role focus sorted first (`indexOf` = −1). | Next action ranks the role's primary decision first, then its focus order. |
| F3 | 6 | «indicador: sin indicador» on 3 suggested actions (FR01 loading, CA-13 flow sign, truck-code unification): violates «every action has an owner and a KPI». | Added an explicit completion check to the 3 actions; the UI shows the KPI or the check everywhere (home, actions, decision, reports). |
| F4 | 1, 5 | On «Todos», a «Prioridad baja» card appeared above a «Prioridad media» one (score mixed impact and certainty). | Sort by the shown priority first; the score only breaks ties. |
| F5 | layout | At 390 px some pages scrolled sideways (evidence list, verifier selector): grid tracks sized to long unbreakable source paths. | `.stack` and `.evidence` use `minmax(0, 1fr)` columns; long paths wrap; selects capped at 100 %. Verified: no page overflows at 390 px. |
| F6 | 8 | «cambio 1 puntos» (grammar); retrospective label said «15 set» while the computed period ends 14 Sep. | Singular/plural fixed; demo regenerated (`npm run demo`). |
| F8 | 1, 8 | Mixed forms of address («tú» on role homes, «usted» elsewhere) and two baselines for the shift-change return (23.7 min on the jefe de guardia home and the protocol, 22.8 min on cards and in Medición). | All UI copy uses «tú». One KPI everywhere: median empty return of cycles starting at 06 h and 18 h together, 22.8 min; the 06 h / 18 h split (23.7 / 22.4) is a detail line only. Protocol target at 25 % is now 18.48 min. |
| F7 | 3 | Copy implied the scale is the truth («carga real sube», «datos reales»). | Replaced with «lectura de la balanza», «ciclos nuevos»; case 1 shows three evidence tiers. |

### 6.3 Known issues not fixed

- «Mediana» appears on the role numbers (e.g. «Mediana del retorno vacío»); a
  participant without statistics may not know the word. Candidate wording:
  «valor típico».
- Role is a free choice, not a login: anyone can see any role's home (intended for a
  concept demo).

## 7. Build properties checked now

- Every number has a «¿De dónde sale?» naming the script and the derived file
  (`app/src/lib/sources.ts`).
- Python and browser verifiers give the same verdicts on 7 shared fixtures
  (`npm run parity` → ALL PASS).
- All 26 views load with every non-local request aborted: 0 external requests,
  0 page errors (`docs/screenshots/`, headless Edge).
