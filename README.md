# brecha.

**Lo que tu operación no ve, también le cuesta.**

**Qué encontré:** en un mes de operación (15-ago a 14-sep de 2026, 6 volquetes, 8,747 ciclos), las balanzas a bordo midieron **+10.7 %** más que el registro de despacho (2,030,905 t vs 1,835,101 t; **+195.8 kt**). La brecha es estable semana a semana, y el registro se mueve en sentido contrario a la balanza (Spearman −0.63).
**Qué hice:** **brecha.**, una app de ciclo cerrado cuya unidad es la **decisión pendiente**, no el indicador: detecta, decide, actúa, verifica y aprende.
**Qué recomiendo:** auditar **ambas** mediciones (báscula en 2–3 camiones y la regla de cálculo del despacho) antes de elegir una referencia oficial. Este análisis no demuestra cuál es correcta en términos absolutos.

![Registro de despacho vs balanza de los camiones](docs/img/01-registro-vs-balanza.png)

> Los datos son del titular del reto. Los agregados mostrados están sujetos a autorización del titular de los datos para su publicación.
> **App:** _pendiente de despliegue_ <!-- TODO: URL Vercel --> · **API:** _pendiente de despliegue_ (ver [Cómo ejecutarlo](#7-cómo-ejecutarlo)).

## Índice

1. [Qué encontré](#1-qué-encontré)
2. [Por qué importa](#2-por-qué-importa)
3. [Cómo lo verifiqué](#3-cómo-lo-verifiqué)
4. [Qué descarté](#4-qué-descarté)
5. [La solución: brecha.](#5-la-solución-brecha)
6. [Arquitectura](#6-arquitectura)
7. [Cómo ejecutarlo](#7-cómo-ejecutarlo)
8. [Seguridad y privacidad](#8-seguridad-y-privacidad)
9. [Uso de IA](#9-uso-de-ia)
10. [Limitaciones y próximos pasos](#10-limitaciones-y-próximos-pasos)
11. [Estructura del repo](#11-estructura-del-repo)

Documentos de detalle: [hallazgos](docs/hallazgos.md) · [metodología](docs/metodologia.md) · [arquitectura](docs/arquitectura.md) · [usabilidad](docs/usability-test.md) · [IA.md](IA.md) · [FINDINGS](analysis/FINDINGS.md)

---

## 1. Qué encontré

**Hallazgo principal.** Sobre los 8,664 ciclos que tienen ambos valores, la balanza suma 2,030,905 t y el registro 1,835,101 t: **+10.7 %**. La brecha va de 9.0 % a 11.3 % por semana, así que es sistémica y no un incidente (W33 y W38 son semanas parciales; W38 tiene 207 ciclos).

**Anticorrelación.** El registro se mueve **en sentido contrario** a la balanza (Spearman −0.63). El ranking de orígenes por registro se invierte con claridad (ρ −0.79, n = 8; −0.68 sin ripios). El de palas se invierte solo débilmente (ρ −0.58, n = 9, p ≈ 0.10; −0.40 sin FR01, no significativo), sobre todo por FR01 (ripios).

### Tres niveles de evidencia

| #   | Afirmación                                                                  | Nivel                                                                                                                                                                                                                                                        |
| --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Hay una discrepancia entre el registro de despacho y la balanza             | **Observable**: ambos valores están en la misma fila de cada ciclo                                                                                                                                                                                           |
| 2   | La balanza parece seguir mejor las **variaciones** de carga que el registro | **Indirecta**: el combustible del tramo cargado sube con la lectura de balanza (IC 95 % cluster-robusto 0.017–0.150, excluye cero por poco); el placebo del retorno vacío es ~0 (0.009). Las lecturas siguen la densidad del material. No prueba calibración |
| 3   | La balanza mide el peso absoluto correctamente                              | **Calibración pendiente**: requiere báscula independiente. Nada en estos datos puede probarlo                                                                                                                                                                |

### Hallazgos secundarios

| Hallazgo                                          | Cifra                                                                                                                                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chancadoras reciben más mineral que lo registrado | OXI +13.5 % (+27.6 kt), SUL +10.8 % (+8.9 kt); mineral total +12.4 % (+57.0 kt)                                                                                                                                                             |
| El relevo de guardia se esconde dentro del ciclo  | Ciclos que empiezan a las 06 h y 18 h duran ~40 min vs 20 min; todo el exceso está en el retorno vacío (mediana 23.7 min a las 06 h vs 5.5 min el resto del día). ~290 ciclos/mes menos; ~68 kt de lectura de balanza (3.3 % de los ciclos) |
| Peso extra cuesta combustible                     | +0.084 unidades de contador por tonelada en el tramo cargado (±0.067, 242 clusters)                                                                                                                                                         |
| Registro como carga objetivo (**supuesto**)       | 63.4 % de los viajes sobre 110 %; 4.5 % (393 viajes) sobre 120 %                                                                                                                                                                            |

Detalle: [docs/hallazgos.md](docs/hallazgos.md).

## 2. Por qué importa

| Impacto                   | Qué está en juego                                                                                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Toneladas**             | Producción reportada subestimada en ~10.7 % si la balanza está bien calibrada (o sobreestimada si no lo está). En ambos casos hay una decisión de reporte y conciliación                                                                     |
| **Chancadoras**           | Recibirían 10.8 %–13.5 % más mineral que el registrado: afecta ley de cabeza × tonelaje y recuperación                                                                                                                                       |
| **Rankings**              | Un KPI por registro puede premiar a quien carga menos: orígenes invertidos con claridad (ρ −0.79, n = 8); palas solo débilmente (ρ −0.58, n = 9, p ≈ 0.10; −0.40 sin FR01, no significativo)                                                 |
| **Neumáticos y bastidor** | Si la carga objetivo fuera ~212 t, 63 % de viajes sobre 110 % es riesgo de vida útil (depende del supuesto)                                                                                                                                  |
| **Relevo**                | No aparece como demora sino como retorno vacío largo: mediana combinada **22.8 min** en ciclos que empiezan a las 06 h y 18 h (n = 460; 06 h 23.7 min, 18 h 22.4 min) vs 5.5 min el resto del día. Meta del protocolo (−25 %): **18.48 min** |

| Chancadoras: lectura vs registro            | Ciclo por hora de inicio                          |
| ------------------------------------------- | ------------------------------------------------- |
| ![Chancadoras](docs/img/02-chancadoras.png) | ![Ciclo por hora](docs/img/03-ciclo-por-hora.png) |

## 3. Cómo lo verifiqué

**Datos.** Base de datos de solo lectura provista por el reto, 2 tablas (`ciclos`, 8,747 filas; `telemetria`, ~2.26 M filas), 2026-08-15 → 2026-09-14, 6 volquetes, 2 guardias, 9 palas. Los IDs de camión se normalizan antes del join (`CA01` vs `CA-01`); la telemetría se resume por ciclo en el servidor con un join por rango; las comparaciones usan los 8,664 ciclos con ambos valores.

| Qué                      | Cómo                                                                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discrepancia             | Suma sobre ciclos con ambos valores; estabilidad por semana ISO                                                                                                                     |
| Registro vs balanza      | OLS, deciles de carga, correlaciones de rango en grupos con n ≥ 50                                                                                                                  |
| Balanza responde al peso | Efectos fijos camión × origen × destino, controlando distancia; errores cluster-robustos (camión × guardia × fecha, 242 clusters); **placebo** con el combustible del retorno vacío |
| Relevo                   | Duración por fase según hora de inicio; ciclos por hora; huecos entre ciclos                                                                                                        |
| Verificador              | Bootstrap por clusters con semilla fija (B = 2000)                                                                                                                                  |

![Combustible: tramo cargado vs placebo del retorno vacío](docs/img/04-combustible-placebo.png)

**Controles de calidad**

| Control                                     | Estado                                                                                                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Paridad Python ↔ TypeScript del verificador | 7 fixtures compartidos, `ALL PASS` (`npm run parity`; **requiere los datos crudos, no publicados**)                                                                        |
| Round trip de la app                        | El verificador en TypeScript recalcula desde el CSV las mismas líneas base que Python: 28/28 global y 174/174 semanal (`npm run roundtrip`; **requiere los datos crudos**) |
| Tests                                       | Suites de la app (`node:test`, `npm test`) y de la API (pytest); la API incluye un test de privacidad con base sintética                                                   |
| Reproducibilidad                            | Cada cifra de la app tiene «¿De dónde sale?» con su script y el archivo publicado del que sale (`app/src/data/app-data.json`)                                              |

Método completo: [docs/metodologia.md](docs/metodologia.md).

## 4. Qué descarté

| Hipótesis                                  | Veredicto          | Razón                                                                                         |
| ------------------------------------------ | ------------------ | --------------------------------------------------------------------------------------------- |
| La balanza está rota                       | No sustentada      | Responde al combustible (placebo ~0) y a la densidad. La calibración absoluta **no** se probó |
| FR01 carga mejor que las demás palas       | Descartada         | Solo carga ripios (511/511), más liviano; ahí el registro sobreestima (−7.7 %)                |
| El sobrepeso lo causa una pala             | Descartada         | En TAJO JUSTA las 7 palas promedian 235–238 t: es de toda la flota                            |
| Diferencia entre guardia A y B             | Descartada         | 62.6 % vs 64.4 % sobre 110 %; medianas de ciclo 20.3 vs 20.1 min                              |
| Errores en timestamps de ciclo             | Descartada         | 0 fases desordenadas, 0 ciclos traslapados                                                    |
| Pérdida del relevo en huecos entre ciclos  | Descartada         | Hueco mediano 0. Las «885 h» eran 86 periodos de camión detenido (mediana 5 h)                |
| Mucho tiempo perdido en cola de chancadora | Pequeña            | OXI 60 h-camión/mes, SUL 42 h-camión/mes sobre la línea base de botadero                      |
| Diferencias entre operadores               | **No concluyente** | Sin control por hora ni tráfico                                                               |
| Exceso de velocidad                        | **No concluyente** | Sin límite de sitio en los datos                                                              |

También descartado como alcance: un laboratorio en vivo con ESP32 (no responde al reto ni se verifica con datos reales).

## 5. La solución: brecha.

```mermaid
flowchart LR
    D["Detectar<br/>descubrimiento + demostración"] --> E["Decidir<br/>aprobar / diferir / rechazar"]
    E --> A["Actuar<br/>protocolo de intervención"]
    A --> V["Verificar<br/>antes vs después comparable"]
    V --> L["Aprender<br/>registro y lección"]
    L -->|"nueva decisión"| D
```

| Pieza                       | Qué es                                                                                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **La decisión como unidad** | Qué sabemos → por qué importa → cómo lo sabemos → qué hacer → beneficio → cómo verificarlo                                                                                                                                      |
| **Home por rol**            | Gerente, jefe de guardia, despachador, planta, mantenimiento, planificador y operador ven lo que les toca decidir                                                                                                               |
| **Verificador**             | Compara dos periodos con bootstrap por clusters y revisa comparabilidad. Cinco veredictos: mejora significativa · empeoramiento significativo · sin diferencia significativa · datos insuficientes · condiciones no comparables |
| **Privacidad**              | El CSV crudo se procesa en un Web Worker del navegador y nunca sale de él                                                                                                                                                       |

**Primer resultado real (retrospectivo, honesto).** Sin intervención documentada, el retorno vacío del relevo pasó de **21.34 a 26.32 min** (IC 95 % [+2.35, +7.77], 168 y 127 clusters, comparabilidad OK): **empeoramiento significativo**. No se atribuye causa. Es un hallazgo del verificador sobre datos reales, **no** una validación de la herramienta: eso requiere una intervención real.

| Inicio, todos los roles                               | Inicio, jefe de guardia                                               | Decisión del relevo                                                   |
| ----------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Inicio](docs/screenshots/home-todos-1440-light.png) | ![Jefe de guardia](docs/screenshots/home-jefe_guardia-1440-light.png) | ![Decisión](docs/screenshots/decision-relevo-medicion-1440-light.png) |

## 6. Arquitectura

**Arquitectura integral (visión objetivo):** del volquete a la decisión.

![Arquitectura integral de brecha.](docs/img/05-arquitectura-referencia.png)

_Imagen generada con IA como visión objetivo. Lo construido para este reto es lo siguiente; las diferencias están en [docs/arquitectura.md](docs/arquitectura.md#arquitectura-de-referencia-visión-objetivo)._

Lo **construido** (el backend es de solo lectura):

```mermaid
flowchart LR
    CSV["CSV crudo del usuario"] --> W
    subgraph B["Navegador"]
        SPA["SPA Vite + React + TS"]
        W["Web Worker<br/>verificador"]
        LS[("localStorage<br/>decisiones, acciones, bitácora")]
        SPA --- W
        SPA --- LS
    end
    SPA -->|"GET /api/v1"| API["FastAPI de solo lectura<br/>SOURCE_MODE = live | snapshot"]
    API -->|"live (solo en la máquina del autor)<br/>túnel SSH, usuario y transacción de solo lectura"| PG[("Postgres de la fuente<br/>provisto por el reto")]
    API -->|"snapshot (por defecto)"| J["Agregados JSON"]
```

| Aspecto    | Decisión                                                                                                                                                                                            |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modos      | `SOURCE_MODE=live` consulta la fuente por un túnel que el autor abre a mano (localhost:5433); `snapshot` sirve los mismos agregados como JSON. **Mismas funciones** que el análisis offline         |
| Endpoints  | Solo GET bajo `/api/v1`: `/health`, `/data/app`, `/data/kpis`, `/verify?kpi=&base_start=&base_end=&new_start=&new_end=` (mismo método que `analysis/verify.py`). Cualquier otro método devuelve 405 |
| Escrituras | Ninguna en servidor. Decisiones, acciones y bitácora viven solo en el `localStorage` del usuario                                                                                                    |
| Privacidad | Ninguna respuesta contiene nombres de operadores, GPS ni registros por fila (hay test con base sintética)                                                                                           |
| Frontend   | La SPA indica si los datos son _live_ o _snapshot_                                                                                                                                                  |

Detalle: [docs/arquitectura.md](docs/arquitectura.md).

## 7. Cómo ejecutarlo

<!-- verificar comandos tras rebuild de api -->

**(a) Snapshot (inicio rápido, no requiere credenciales)**

```bash
cd api && python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt        # Linux/macOS: .venv/bin/python
SOURCE_MODE=snapshot .venv/Scripts/python -m uvicorn brecha.main:app_factory --factory --host 127.0.0.1 --port 8000

cd app && npm ci
VITE_API_URL=http://127.0.0.1:8000 npm run dev                      # también: npm run build | lint | test
```

**(b) Modo live** (solo si tienes acceso a la base provista por el reto)

```bash
# 1. Abre tú mismo el túnel SSH hacia la base (queda en localhost:5433). La contraseña va en tu pgpass, nunca en el repo.
# 2. Variables de entorno y servidor (solo 127.0.0.1)
export SOURCE_MODE=live
export SOURCE_DSN="host=localhost port=5433 dbname=<db> user=<user>"
cd api && .venv/Scripts/python -m uvicorn brecha.main:app_factory --factory --host 127.0.0.1 --port 8000
# 3. App
cd app && VITE_API_URL=http://127.0.0.1:8000 npm run dev
```

La conexión es de solo lectura (`default_transaction_read_only`, timeout de sentencia); libpq lee la contraseña de pgpass; el resultado se cachea 15 min.

**(c) Despliegue público (snapshot)**

- API en Render (plan gratuito: se duerme y la primera petición tarda ~1 min en despertar) y SPA en Vercel. <!-- TODO: URL Vercel -->
- `VITE_API_URL` se lee **en tiempo de build**: si cambia la URL de la API, hay que reconstruir la SPA.
- Reproducir el análisis offline requiere la base provista por el reto (no incluida): [analysis/FINDINGS.md](analysis/FINDINGS.md#reproduce).

## 8. Seguridad y privacidad

| Capa                  | Medida                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Solo lectura, 3 capas | Usuario de BD sin permisos de escritura · transacción `default_transaction_read_only` · API solo GET (otros métodos: 405)               |
| Credenciales          | Ninguna en el repo ni en la nube; la contraseña vive en pgpass y la escribió el autor en su terminal                                    |
| Datos                 | Los datos crudos nunca se publican; solo agregados, sin nombres de operadores, GPS ni filas                                             |
| Autorización          | Publicación sujeta a autorización del titular de los datos                                                                              |
| IA                    | Ningún LLM procesa datos del cliente; el verificador es estadística determinística                                                      |
| Huella en el servidor | La actividad del servidor queda registrada, por eso las consultas son pocas, cacheadas (15 min) y el servidor escucha solo en 127.0.0.1 |

## 9. Uso de IA

Usé Claude Code durante todo el reto: yo definí el alcance y revisé cada cambio; la IA escribió código, consultas y borradores. Corregí, entre otras cosas, un promedio de balanza (234.0 → 234.4 t), la confusión de material en FR01, las «885 h» de relevo, un IC sin agrupar por clusters y un veredicto del verificador que estaba predeterminado. Detalle de qué dio la IA y qué corregí: **[IA.md](IA.md)** · bitácora: [ai-log.md](ai-log.md).

## 10. Limitaciones y próximos pasos

**Limitaciones**

- La calibración absoluta sigue pendiente: este análisis no dice cuál medición es la correcta.
- La evidencia del combustible es **media** (el IC excluye cero por poco; unidades de contador).
- Operadores y exceso de velocidad: no concluyentes.
- El resultado retrospectivo (relevo 21.34 → 26.32 min) **no** es validación independiente de la herramienta.
- El registro como carga objetivo es un supuesto; mineral/estéril se clasifica por nombre de destino.
- No hay prueba con usuarios reales: [docs/usability-test.md](docs/usability-test.md) es un protocolo más una autoevaluación heurística.

**Próximos pasos**

1. Auditar ambas mediciones: báscula en 2–3 camiones y revisión de la regla de cálculo del despacho.
2. Pilotear el protocolo de relevo durante 3 semanas y verificar el resultado con el verificador (meta: 18.48 min).

## 11. Estructura del repo

```
README.md, IA.md   Entregables del reto
docs/              hallazgos, metodología, arquitectura, usabilidad; img/ y screenshots/
analysis/          Scripts de análisis, verify.py, prueba de paridad, FINDINGS.md
sql/               Consultas de solo lectura contra la base provista
app/               SPA Vite + React + TypeScript (verificador en Web Worker)
api/               FastAPI de solo lectura (live | snapshot)
render.yaml        Blueprint de despliegue en Render
ai-log.md          Bitácora del uso de IA
```
