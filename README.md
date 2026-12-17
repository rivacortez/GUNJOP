# brecha. — Lo que tu operación no ve, también le cuesta

![Registro de despacho vs balanza de los camiones](docs/img/01-registro-vs-balanza.png)

## La respuesta

**El registro de despacho y las balanzas a bordo de los camiones no coinciden.** En un mes (15-ago a 14-sep de 2026, 6 volquetes, 8,747 ciclos) las balanzas midieron **195.8 kt más** que el registro: **+10.7 %** (2,030,905 t vs 1,835,101 t, sobre los 8,664 ciclos que tienen ambos valores). La brecha es estable semana a semana (9.0 %–11.3 %), así que es sistémica, no un incidente. W33 y W38 son semanas parciales (W38 tiene solo 207 ciclos).

Además, el registro se mueve **en sentido contrario** a la balanza (Spearman −0.63). El ranking de orígenes por registro se invierte con claridad (ρ −0.79, n = 8; −0.68 sin ripios). El de palas se invierte débilmente (ρ −0.58, n = 9, p ≈ 0.10; −0.40 sin FR01, no significativo) y lo explica sobre todo FR01 (ripios).

**Recomendación: auditar ambas mediciones primero** (pesaje en báscula de 2–3 camiones y la regla de cálculo del despacho) y recién después decidir cuál es la referencia oficial. Este análisis no demuestra cuál de las dos es la correcta en términos absolutos.

Para que alguien actúe, construí **brecha.**: una app de decisión de ciclo cerrado. Su unidad es la **decisión pendiente**, no el indicador.

> Los datos de la operación son del titular del reto. Los agregados que se muestran están sujetos a autorización del titular de los datos para su publicación.

<!-- TODO: URL Vercel -->

**App:** _pendiente de despliegue_ · **API:** _pendiente de despliegue_ (ver [docs/arquitectura.md](docs/arquitectura.md#despliegue))

> El estado de la demo en línea es compartido por todos los visitantes: las decisiones que registres las verá cualquiera que entre.

| Inicio (todos los roles) | Inicio del jefe de guardia |
| --- | --- |
| ![Inicio de todos los roles](docs/screenshots/home-todos-1440-light.png) | ![Inicio del jefe de guardia](docs/screenshots/home-jefe_guardia-1440-light.png) |

![Decisión del relevo: etapa de medición](docs/screenshots/decision-relevo-medicion-1440-light.png)

---

## 1. Qué encontraste

Tres afirmaciones distintas, con tres niveles de evidencia distintos:

| #   | Afirmación                                                                  | Nivel de evidencia                                                                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Hay una discrepancia entre el registro de despacho y la balanza             | **Observable directamente**: ambos valores están en la misma fila de cada ciclo                                                                                                                                                                                    |
| 2   | La balanza parece seguir mejor las **variaciones** de carga que el registro | **Indirecta**: el combustible del tramo cargado sube con la lectura de balanza (IC 95 % cluster-robusto 0.017–0.150, excluye cero por poco) y el placebo del retorno vacío es ~0 (0.009). Las lecturas siguen la densidad del material. Esto no prueba calibración |
| 3   | La balanza mide el peso absoluto correctamente                              | **Pendiente**: requiere calibración independiente (báscula). Nada en estos datos puede probarlo                                                                                                                                                                    |

Hallazgos secundarios (detalle y gráficos en [docs/hallazgos.md](docs/hallazgos.md)):

| Hallazgo                                          | Cifra                                                                                                                                                                                                       |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chancadoras reciben más mineral que lo registrado | OXI +13.5 % (+27.6 kt), SUL +10.8 % (+8.9 kt); mineral total +12.4 % (+57.0 kt)                                                                                                                             |
| El relevo de guardia se esconde dentro del ciclo  | Ciclos que empiezan a las 06 h y 18 h duran ~40 min vs 20 min; todo el exceso está en el retorno vacío (mediana 23.7 min a las 06 h vs 5.5 min; ver definición de 22.8 abajo). ~290 ciclos/mes menos, ~68 kt de lectura de balanza (3.3 % de los ciclos) |
| Peso extra cuesta combustible                     | +0.084 unidades de contador por tonelada en el tramo cargado (±0.067, 242 clusters)                                                                                                                         |
| Registro como carga objetivo (supuesto)           | 63.4 % de los viajes sobre 110 %; 4.5 % (393 viajes) sobre 120 %                                                                                                                                            |

## 2. Por qué importa

- **Producción reportada subestimada** en ~10.7 %, si la balanza está bien calibrada (o la balanza sobreestima, si no lo está). En ambos casos hay una decisión de reporte y de conciliación de planta en juego.
- **Conciliación de planta**: las chancadoras recibirían 10.8 %–13.5 % más mineral que el registrado; afecta ley de cabeza × tonelaje y recuperación.
- **Incentivos al revés**: el ranking de orígenes por registro se invierte con claridad (ρ = −0.79, n = 8). El de palas, solo débilmente (ρ = −0.58, n = 9, p ≈ 0.10; −0.40 sin FR01, no significativo), sobre todo por FR01 (ripios). Un KPI por registro puede premiar a quien carga menos.
- **Neumáticos y bastidor**: si el objetivo fuera ~212 t, 63 % de viajes sobre 110 % es un riesgo de vida útil.
- **Tiempo perdido invisible**: el relevo no aparece como demora, sino como un retorno vacío largo.
- **Qué es «22.8 min»:** la mediana combinada del retorno vacío de los ciclos que empiezan a las 06 h y a las 18 h (n = 460), frente a 5.5 min el resto del día. Por separado: 06 h 23.7 min y 18 h 22.4 min; es una mediana combinada, no un promedio. La meta del protocolo (−25 %) es 18.48 min.

## 3. Cómo lo verificaste

| Qué                      | Cómo                                                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discrepancia             | Suma sobre los 8,664 ciclos con ambos valores; estabilidad por semana ISO (W33–W38)                                                                                   |
| Registro vs balanza      | OLS y deciles de carga; correlaciones de rango en grupos con n ≥ 50                                                                                                   |
| Balanza responde al peso | Efectos fijos camión × origen × destino, controlando distancia; errores cluster-robustos (camión × guardia × fecha); **placebo** con el combustible del retorno vacío |
| Relevo                   | Duración por fase según hora de inicio; cuenta de ciclos por hora vs la hora mediana                                                                                  |
| Reproducibilidad         | Cada cifra de la app tiene un "¿De dónde sale?" con su script y su archivo derivado                                                                                   |
| Verificador              | Bootstrap por clusters con semilla fija; mismo código en Python y TypeScript, 7 fixtures compartidos, `ALL PASS`                                                      |

Método completo: [docs/metodologia.md](docs/metodologia.md).

## 4. Qué descartaste

| Hipótesis                                             | Veredicto      | Razón en una línea                                                                                                 |
| ----------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------ |
| La balanza está rota (no responde a la carga)         | No sustentada  | Responde al combustible (placebo ~0) y a la densidad. La calibración absoluta **no** se probó                      |
| FR01 carga mejor que las demás palas                  | Descartada     | FR01 solo carga ripios (511/511), un material más liviano; ahí el registro sobreestima (−7.7 %)                    |
| El sobrepeso lo causa una pala                        | Descartada     | En TAJO JUSTA las 7 palas promedian 235–238 t: es de toda la flota                                                 |
| Diferencia entre guardia A y B                        | Descartada     | 62.6 % vs 64.4 % sobre 110 %; medianas de ciclo 20.3 vs 20.1 min                                                   |
| Errores en los timestamps de ciclo                    | Descartada     | 0 fases desordenadas, 0 ciclos traslapados, sin tope de 120 min                                                    |
| La pérdida del relevo está en los huecos entre ciclos | Descartada     | Los ciclos van pegados (hueco mediano 0). Las "885 h" eran 86 periodos de camión detenido (mediana 5 h), no relevo |
| Mucho tiempo perdido en cola de chancadora            | Pequeña        | Sobre la línea base de botadero: OXI 60 h-camión/mes, SUL 42 h-camión/mes                                          |
| Diferencias entre operadores                          | No concluyente | Mediana 16.5–20.3 min en la ruta principal, sin control por hora ni tráfico                                        |
| Exceso de velocidad                                   | No concluyente | Sin límite de sitio en los datos contra el cual juzgar                                                             |

También descartado como alcance: un laboratorio en vivo con ESP32 (ver [IA.md](IA.md)).

## Primer resultado real del verificador

Comparación retrospectiva W33–35 vs W36–38, **sin intervención documentada**: el retorno vacío del relevo pasó de **21.34 a 26.32 min** (IC 95 % [+2.35, +7.77], 168 y 127 clusters, comparabilidad OK): **Empeoramiento significativo**. No se atribuye causa. Es un descubrimiento honesto del verificador sobre datos reales, **no** una prueba de que la herramienta funcione: eso requiere una intervención real.

## Límites

- El registro como carga objetivo es un **supuesto** (el modelo de camión y la carga objetivo no están en la base). Los hallazgos 1–5 no dependen de él; el 6 sí.
- Unidades de combustible desconocidas: se reportan en unidades de contador.
- Mineral/estéril se clasifica por nombre de destino.
- No se sabe **por qué** el registro se relaciona en negativo con la balanza.
- No hay prueba de usabilidad con profesionales reales: [docs/usability-test.md](docs/usability-test.md) es un protocolo más una autoevaluación heurística.

## Cómo correrlo

```bash
# App (Vite + React + TypeScript)
cd app && npm ci && npm run dev      # también: npm run build | lint
# npm run parity: requiere los datos crudos (no publicados)

# API (FastAPI) sin Docker, usa SQLite local
cd api && python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # Linux/macOS: .venv/bin/python
.venv/Scripts/python -m uvicorn brecha.main:app_factory --factory --reload   # docs en :8000/docs

# API + Postgres con Docker
cd api && docker compose up --build
```

Reproducir el análisis requiere acceso a la base de datos de solo lectura provista por el reto (no incluida). Ver [analysis/FINDINGS.md](analysis/FINDINGS.md#reproduce).

## Estructura del repo

| Ruta                 | Contenido                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`, `IA.md` | Entregables del reto                                                                                                                                                                |
| `docs/`              | [hallazgos](docs/hallazgos.md), [metodología](docs/metodologia.md), [arquitectura](docs/arquitectura.md), [protocolo de usabilidad](docs/usability-test.md), `img/`, `screenshots/` |
| `analysis/`          | Scripts de análisis, `verify.py`, prueba de paridad y [FINDINGS.md](analysis/FINDINGS.md)                                                                                           |
| `sql/`               | Consultas de solo lectura contra la base provista                                                                                                                                   |
| `app/`               | SPA Vite + React + TypeScript                                                                                                                                                       |
| `api/`               | FastAPI + SQLAlchemy + Alembic                                                                                                                                                      |
| `render.yaml`        | Blueprint de Render (API + Postgres gratuitos)                                                                                                                                      |
| `ai-log.md`          | Bitácora del uso de IA                                                                                                                                                              |

## Detalles

[Hallazgos](docs/hallazgos.md) · [Metodología](docs/metodologia.md) · [Arquitectura](docs/arquitectura.md) · [IA](IA.md)
