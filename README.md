# brecha.

**Lo que tu operación no ve, también le cuesta.**

**Qué encontré:** en un mes de operación (15-ago a 14-sep de 2026, 6 volquetes, 8,747 ciclos), las balanzas a bordo midieron **+10.7 %** más que el registro de despacho (2,030,905 t vs 1,835,101 t; **+195.8 kt**, es decir, ~196 mil toneladas que los camiones llevaron y el registro no anotó). La brecha es estable semana a semana, y el registro se mueve en sentido contrario a la balanza: cuanto más pesado marca la balanza un viaje, menos anota el registro (Spearman −0.63; ver [Glosario](#glosario)).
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

Términos técnicos: [Glosario](#glosario)

Documentos de detalle: [hallazgos](docs/hallazgos.md) · [metodología](docs/metodologia.md) · [arquitectura](docs/arquitectura.md) · [agente](docs/agente.md) · [guía de vistas](docs/vistas.md) · [usabilidad](docs/usability-test.md) · [IA.md](IA.md) · [FINDINGS](analysis/FINDINGS.md)

---

## 1. Qué encontré

**Hallazgo principal.** Sobre los 8,664 ciclos que tienen ambos valores, la balanza suma 2,030,905 t y el registro 1,835,101 t: **+10.7 %** (+195.8 kt; kt = miles de toneladas). La brecha va de 9.0 % a 11.3 % por semana, así que es sistémica y no un incidente. W33 y W38 son semanas del año con datos parciales (15–16 ago y 14 set; W38 tiene 207 ciclos).

_En operación:_ no es un mal día ni un camión; es una diferencia que se repite todas las semanas entre lo que pesan los camiones y lo que se anota.

**Anticorrelación.** Cuando el camión viene más cargado según la balanza, el registro anota _menos_, no más. Spearman (ρ) mide eso: −1 sería opuesto perfecto, 0 sin relación. Aquí es −0.63 (n = número de casos).

- **Orígenes:** se invierte con claridad (ρ −0.79, n = 8 orígenes; −0.68 sin ripios).
- **Palas:** se invierte solo débilmente (ρ −0.58, n = 9 palas; p ≈ 0.10: con tan pocos casos podría ser casualidad, no sirve para evaluar palas; −0.40 sin FR01, no significativo), sobre todo por FR01 (ripios).

_En operación:_ si premias orígenes por toneladas registradas, premias a los que en realidad mueven menos.

### Tres niveles de evidencia

Qué tan firme es cada afirmación, y qué significa para la operación.

| #   | Afirmación                                                                  | Nivel                     | Qué significa para la operación                                                                                                                                                                                                                                                | Dato técnico                                                                                                                                        |
| --- | --------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Hay una discrepancia entre el registro de despacho y la balanza             | **Observable**            | Es un hecho, no una inferencia: ambos números están anotados para el mismo viaje y no coinciden                                                                                                                                                                                | Ambos valores en la misma fila de cada ciclo                                                                                                        |
| 2   | La balanza parece seguir mejor las **variaciones** de carga que el registro | **Indirecta**             | Cuando el viaje lleva más peso según la balanza, el camión gasta más combustible en el tramo cargado; en el retorno vacío no (prueba de control o _placebo_). Indica que la balanza reacciona al peso y a la densidad del material. **No** prueba que marque los kilos exactos | IC 95 % (rango donde muy probablemente está el valor real) cluster-robusto 0.017–0.150, excluye cero por poco; placebo del retorno vacío 0.009 (~0) |
| 3   | La balanza mide el peso absoluto correctamente                              | **Calibración pendiente** | Hoy nadie puede decir si la balanza marca los kilos correctos. Hace falta una báscula independiente en 2–3 camiones. Por eso se audita **ambas** mediciones                                                                                                                    | Nada en estos datos puede probarlo                                                                                                                  |

### Hallazgos secundarios

| Hallazgo                                          | Qué significa para la operación                                                                                                                                                                                                                                            | Dato técnico                                                                                                                                                                                                |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chancadoras reciben más mineral que lo registrado | La planta recibe más mineral del que figura en el registro; la conciliación y el balance metalúrgico (ley × tonelaje) parten de un tonelaje menor al real. Afecta a planta y metalurgia                                                                                    | OXI +13.5 % (+27.6 kt), SUL +10.8 % (+8.9 kt); mineral total +12.4 % (+57.0 kt)                                                                                                                             |
| El relevo de guardia se esconde dentro del ciclo  | El cambio de guardia no se anota como demora: aparece como un retorno vacío larguísimo. Un ciclo normal dura ~20 min; los que empiezan al relevo, ~40. Se pierden ~290 ciclos al mes (≈ 68 kt de potencial, un techo y no una promesa) y 153 camión-hora                   | Ciclos que empiezan a las 06 h y 18 h: ~40 vs 20 min; todo el exceso está en el retorno vacío (mediana 23.7 min a las 06 h vs 5.5 min el resto del día); ~68 kt de lectura de balanza (3.3 % de los ciclos) |
| Peso extra cuesta combustible                     | Cada tonelada de más cuesta combustible en el tramo cargado. _Lectura ilustrativa:_ un viaje con 20 t más consume ~1.7 unidades más en ese tramo (0.084 × 20 = 1.68). La unidad del contador (litros o galones) no está documentada, así que aún no se puede pasar a soles | +0.084 unidades de contador por tonelada en el tramo cargado (±0.067, 242 clusters)                                                                                                                         |
| Registro como carga objetivo (**supuesto**)       | Si el registro fuera la carga objetivo, la mayoría de los viajes iría sobre lo permitido. La política 10/10/20 del fabricante dice: no más de 10 % de los viajes sobre 110 % y ninguno sobre 120 %. Aquí es mucho más, y afecta la vida útil de neumáticos y bastidor      | 63.4 % de los viajes sobre 110 %; 4.5 % (393 viajes) sobre 120 % (110 % y 120 % = carga respecto a la carga objetivo)                                                                                       |

**Sobre soles:** no se calculan porque faltan ley, precio y la unidad del contador de combustible.

Detalle: [docs/hallazgos.md](docs/hallazgos.md).

## 2. Por qué importa

| Impacto                   | En palabras de operación («¿y qué?»)                                                                                                                                                                                                                                           | Dato técnico                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Toneladas**             | Producción y conciliación con planta parten de números distintos: el reporte por registro dice una cosa y las balanzas otra. Hay que decidir cuál es la cifra oficial; hoy se subestima la producción si la balanza está bien, o se sobreestima si no lo está                  | Balanza +10.7 % sobre el registro                                                                                                           |
| **Chancadoras**           | El balance metalúrgico (ley × tonelaje) se calcula sobre un tonelaje equivocado: la planta recibe más mineral del que figura, y la ley de cabeza y la recuperación salen distintas                                                                                             | 10.8 %–13.5 % más mineral que el registrado                                                                                                 |
| **Rankings**              | Un bono o evaluación por registro premia a los orígenes (y, con menos certeza, a las palas) que en realidad mueven menos                                                                                                                                                       | Orígenes: ρ −0.79, n = 8. Palas: ρ −0.58, n = 9, p ≈ 0.10 (−0.40 sin FR01, no significativo)                                                |
| **Neumáticos y bastidor** | _Si_ el registro fuera la carga objetivo (~212 t, supuesto), la mayoría de los viajes superaría el 110 % y eso acorta la vida útil de neumáticos y bastidor. Si el objetivo es otro, este riesgo cambia                                                                        | 63 % de viajes sobre 110 % (la política del fabricante 10/10/20 permite 10 %)                                                               |
| **Relevo**                | Se pierden ~290 ciclos al mes en el cambio de guardia (≈ 68 kt de potencial: es un techo, no una promesa) y 153 camión-hora. No se ve como demora sino como retorno vacío largo: ~17 min perdidos por ciclo de relevo (22.8 vs 5.5 min). Meta del protocolo (−25 %): 18.48 min | Mediana combinada **22.8 min** en ciclos que empiezan a las 06 h y 18 h (n = 460; 06 h 23.7 min, 18 h 22.4 min) vs 5.5 min el resto del día |

_«110 % / 120 %» es la carga del viaje respecto a la carga objetivo._ La política 10/10/20 del fabricante dice: no más de 10 % de los viajes sobre 110 % y ninguno sobre 120 %.

**Sobre costos en soles:** no se calculan porque faltan la ley del mineral, el precio y la unidad del contador de combustible (litros o galones, sin documentar).

| Chancadoras: lectura vs registro            | Ciclo por hora de inicio                          |
| ------------------------------------------- | ------------------------------------------------- |
| ![Chancadoras](docs/img/02-chancadoras.png) | ![Ciclo por hora](docs/img/03-ciclo-por-hora.png) |

## 3. Cómo lo verifiqué

**Datos.** Base de datos de solo lectura provista por el reto, 2 tablas (`ciclos`, 8,747 filas; `telemetria`, ~2.26 M filas), 2026-08-15 → 2026-09-14, 6 volquetes, 2 guardias, 9 palas. Los IDs de camión se normalizan antes de cruzar tablas (`CA01` vs `CA-01`); la telemetría se resume por ciclo en el servidor (a cada ciclo se le asigna lo que registró el camión durante ese viaje); las comparaciones usan los 8,664 ciclos con ambos valores.

| Qué                      | Cómo (dato técnico)                                                                                                  | En palabras simples                                                                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discrepancia             | Suma sobre ciclos con ambos valores; estabilidad por semana ISO                                                      | Se suman las toneladas de balanza y de registro de los mismos viajes y se mira si la diferencia se repite cada semana                                                                                                                        |
| Registro vs balanza      | OLS, deciles de carga, correlaciones de rango en grupos con n ≥ 50                                                   | Se ordenan los viajes de más liviano a más pesado y se mira qué anota el registro en cada tramo; solo con grupos de 50 o más viajes                                                                                                          |
| Balanza responde al peso | Efectos fijos camión × origen × destino, controlando distancia; errores cluster-robustos (242 clusters); **placebo** | Se comparan viajes del mismo camión y la misma ruta: ¿más peso, más combustible? Los viajes de un mismo camión, guardia y día se agrupan (_cluster_). Prueba de control (_placebo_): en el retorno vacío el peso no debería influir, y da ~0 |
| Relevo                   | Duración por fase según hora de inicio; ciclos por hora; huecos entre ciclos                                         | Se compara cuánto dura cada tramo del ciclo según la hora en que empieza, y cuántos ciclos se completan por hora                                                                                                                             |
| Verificador              | Bootstrap por clusters con semilla fija (B = 2000)                                                                   | Se repite el cálculo 2,000 veces con muestras al azar para medir la incertidumbre; con semilla fija, el resultado se repite igual                                                                                                            |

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

| Pieza                       | Qué es                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **La decisión como unidad** | Qué sabemos → por qué importa → cómo lo sabemos → qué hacer → beneficio → cómo verificarlo                        |
| **Home por rol**            | Gerente, jefe de guardia, despachador, planta, mantenimiento, planificador y operador ven lo que les toca decidir |
| **Verificador**             | Compara dos periodos (antes y después de un cambio) y responde si el cambio funcionó. Detalle de veredictos abajo |
| **Después por la base**      | El «después» se lee de la base en solo lectura (`GET /verify`, `GET /verify/range`); el CSV queda como alternativa plegada, procesada en un Web Worker |

**Los cinco veredictos del verificador**, en palabras de operación:

| Veredicto                    | ¿Funcionó el cambio?     | Qué significa para la operación                                                   |
| ---------------------------- | ------------------------ | --------------------------------------------------------------------------------- |
| Mejora significativa         | **Sí**                   | La métrica mejoró más de lo que explicaría el azar. Se puede mantener el cambio.  |
| Empeoramiento significativo  | **No, empeoró**          | Algo cambió para peor. Hay que investigar y, si hubo una intervención, revisarla. |
| Sin diferencia significativa | **No se nota**           | Los dos periodos son parecidos; el cambio no mostró efecto medible.               |
| Datos insuficientes          | **Faltan datos**         | Hay muy pocos viajes para concluir; se debe seguir midiendo.                      |
| Condiciones no comparables   | **No se puede comparar** | Los dos periodos no se parecen lo bastante para compararlos de forma justa.       |

Cómo lo mide: agrupa los viajes de un mismo camión, guardia y día (_cluster_), y remuestrea 2,000 veces (_bootstrap_) para ver cuánta incertidumbre hay; el resultado se da con un IC 95 % (rango donde muy probablemente está el valor real).

**Primer resultado real (retrospectivo, honesto).** En la segunda quincena, el retorno vacío en el relevo tomó ~5 min más por ciclo que en la primera: pasó de **21.34 a 26.32 min** (IC 95 % [+2.35, +7.77]; 168 y 127 clusters; comparabilidad OK): **empeoramiento significativo**. Algo cambió para peor y la operación no lo registró. No sabemos la causa; eso es justamente lo que **brecha.** obliga a investigar. Es un hallazgo del verificador sobre datos reales, **no** una validación de la herramienta: eso requiere una intervención real.

| Inicio, todos los roles                               | Inicio, jefe de guardia                                               | Decisión del relevo                                                   |
| ----------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Inicio](docs/screenshots/home-todos-1440-light.png) | ![Jefe de guardia](docs/screenshots/home-jefe_guardia-1440-light.png) | ![Decisión](docs/screenshots/decision-relevo-medicion-1440-light.png) |

### El agente de descubrimientos

Un agente en segundo plano, **solo en modo live y en tu máquina**, revisa los datos y propone descubrimientos para que un humano decida. Usa la API Responses de OpenAI (modelo configurable con `OPENAI_MODEL`, por defecto `gpt-6.2-sol`) con llamadas a funciones estrictas sobre 12 herramientas Python permitidas. Todo número sale de esas herramientas, nunca del modelo, y no escribe SQL. Un **Evidence Gate** determinístico (existencia, magnitud, consistencia, contradicción, reproducibilidad, accionabilidad, novedad y corrección Benjamini–Hochberg) decide qué se muestra como respaldado; una corrida puede terminar sin hallazgos. Está desactivado por defecto (`DISCOVERY_AGENT_ENABLED=false`).

| Hace                                                                                                     | Nunca hace                                                                                |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Propone descubrimientos con evidencia y deja que tú apruebes, pidas cambios o más evidencia, o descartes | Actuar sobre la maquinaria o los procesos                                                 |
| Aprobado, pasa a Decidir → Ejecutar → Medir; el éxito se registra solo si el verificador dice «mejora»   | Inventar cifras ni escribir SQL                                                           |
| Envía a OpenAI solo resultados agregados, auditables en la UI                                            | Enviar filas, nombres de operadores, GPS o credenciales; escribir en la base de la fuente |

**Probado en vivo el 17 dic 2026** con `gpt-6.2-sol` sobre la base del reto: el modelo aceptó las herramientas estrictas, publicó 4 descubrimientos redactados por IA con todas sus cifras verificadas y lo enviado a OpenAI no contenía nombres de operadores ni coordenadas. Detalle: [docs/agente.md](docs/agente.md).

## 6. Arquitectura

**Arquitectura integral (visión objetivo):** del volquete a la decisión.

![Arquitectura integral de brecha.](docs/img/05-arquitectura-referencia.png)

_Imagen generada con IA como visión objetivo. Lo construido para este reto es lo siguiente; las diferencias están en [docs/arquitectura.md](docs/arquitectura.md#arquitectura-de-referencia-visión-objetivo)._

Lo **construido** (la fuente de datos es de solo lectura; el agente escribe solo en un SQLite local):

```mermaid
flowchart LR
    CSV["CSV (alternativa sin conexión a la base)"] --> W
    subgraph B["Navegador"]
        SPA["SPA Vite + React + TS"]
        W["Web Worker<br/>verificador"]
        LS[("localStorage<br/>decisiones, acciones, bitácora")]
        SPA --- W
        SPA --- LS
    end
    SPA -->|"GET /api/v1<br/>+ 2 POST del agente (solo live, local)"| API["FastAPI<br/>SOURCE_MODE = live | snapshot"]
    API -->|"live (solo en la máquina del autor)<br/>túnel SSH, usuario y transacción de solo lectura"| PG[("Postgres de la fuente<br/>provisto por el reto")]
    API -->|"snapshot (por defecto)"| J["Agregados JSON"]
    API -.->|"live + agente activado"| AG["Agente de descubrimientos<br/>12 herramientas + Evidence Gate"]
    AG -->|"solo agregados"| OAI["OpenAI<br/>API Responses"]
    AG --- SQ[("SQLite local api/var<br/>memoria del agente")]
```

| Aspecto    | Decisión                                                                                                                                                                                                                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modos      | `SOURCE_MODE=live` consulta la fuente por un túnel que el autor abre a mano (localhost:5433); `snapshot` sirve los mismos agregados como JSON. **Mismas funciones** que el análisis offline                                                                                                        |
| Endpoints  | GET bajo `/api/v1`: `/health`, `/data/app`, `/data/kpis`, `/verify?kpi=&base_start=&base_end=&new_start=&new_end=` (mismo método que `analysis/verify.py`) y `/discoveries`. Solo hay **dos POST**: `/discoveries/runs` y `/discoveries/{id}/feedback`. Cualquier otro método devuelve 405         |
| Escrituras | La fuente nunca se escribe. Los dos POST solo existen en modo live, desde loopback, con `Origin` permitido y `X-Brecha-Token` opcional, y escriben en el SQLite local del agente (`api/var/`, ignorado por git). Decisiones, acciones y bitácora de la app siguen en el `localStorage` del usuario |
| Privacidad | Ninguna respuesta contiene nombres de operadores, GPS ni registros por fila (hay test con base sintética)                                                                                                                                                                                          |
| Frontend   | La SPA indica si los datos son _live_ o _snapshot_ y distingue los hallazgos históricos (los 5 casos analizados) de los generados por el agente                                                                                                                                                    |

Detalle: [docs/arquitectura.md](docs/arquitectura.md).

## 7. Cómo ejecutarlo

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
ssh -N -L 5433:localhost:5432 <ssh-user>@<server>
# 2. Variables de entorno y servidor (solo 127.0.0.1). PowerShell: $env:SOURCE_MODE = "live"
export SOURCE_MODE=live
export SOURCE_DSN="host=localhost port=5433 dbname=<db> user=<readonly-user>"
cd api && .venv/Scripts/python -m uvicorn brecha.main:app_factory --factory --host 127.0.0.1 --port 8000
# 3. App
cd app && VITE_API_URL=http://127.0.0.1:8000 npm run dev
```

La conexión es de solo lectura (`default_transaction_read_only`, timeout de sentencia); libpq lee la contraseña de pgpass; el resultado se cachea 15 min.

**(b2) Agente de descubrimientos** (sobre el modo live; opcional)

```bash
export OPENAI_API_KEY=<tu-clave>          # en tu terminal, nunca en un archivo. PowerShell: $env:OPENAI_API_KEY = "<tu-clave>"
export DISCOVERY_AGENT_ENABLED=true       # reinicia uvicorn; luego, en la app: Descubrimientos → «Analizar periodo»
# opcional: OPENAI_MODEL=<id-del-modelo> (por defecto gpt-6.2-sol), BRECHA_LOCAL_TOKEN=<token-local>
```

Sin `OPENAI_API_KEY` corre con un planificador determinístico y texto de plantilla. Variables y detalle: [docs/agente.md](docs/agente.md).

**(c) Despliegue público (snapshot)**

- API en Render (plan gratuito: se duerme y la primera petición tarda ~1 min en despertar) y SPA en Vercel. <!-- TODO: URL Vercel -->
- **El agente no corre en Render:** la fuente solo es alcanzable por tu túnel SSH local. La demostración del agente es local.
- `VITE_API_URL` se lee **en tiempo de build**: si cambia la URL de la API, hay que reconstruir la SPA.
- Reproducir el análisis offline requiere la base provista por el reto (no incluida): [analysis/FINDINGS.md](analysis/FINDINGS.md#reproduce).

## 8. Seguridad y privacidad

| Capa                  | Medida                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Solo lectura, 3 capas | Usuario de BD sin permisos de escritura · transacción `default_transaction_read_only` · API de solo lectura salvo 2 POST locales del agente (otros métodos: 405)                                                                                                                                                                                           |
| Preguntas al agente   | `POST /discoveries/ask`: mismas protecciones que los otros POST, 6 preguntas/min y 60/día, 500 caracteres, solo herramientas de lectura, filtro de alcance, guardia de números y citas verificadas; se rechazan datos de personas, credenciales y acciones. Ver [docs/agente.md](docs/agente.md#preguntas-al-agente). Variables `ASK_*` en [api/README.md](api/README.md) |
| POST del agente       | Solo modo live, cliente loopback, `Origin` en la lista permitida, `X-Brecha-Token` opcional; escriben en SQLite local, nunca en la fuente                                                                                                                                                                                                                  |
| Credenciales          | Ninguna en el repo ni en la nube; la contraseña vive en pgpass y la escribió el autor en su terminal; la clave de OpenAI solo en tu terminal                                                                                                                                                                                                               |
| Datos                 | Los datos crudos nunca se publican; solo agregados, sin nombres de operadores, GPS ni filas                                                                                                                                                                                                                                                                |
| Autorización          | Publicación sujeta a autorización del titular de los datos                                                                                                                                                                                                                                                                                                 |
| IA en el producto     | El verificador y todas las cifras son estadística determinística. Solo el agente (opcional, local) usa un LLM, y recibe **solo resultados agregados** (sin filas, operadores, GPS ni credenciales); cada solicitud queda guardada y es auditable en la UI. Salvedad: las notas humanas son texto libre y viajan al modelo; no escribas nombres de personas |
| Huella en el servidor | La actividad del servidor queda registrada, por eso las consultas son pocas, cacheadas (15 min) y el servidor escucha solo en 127.0.0.1                                                                                                                                                                                                                    |

## 9. Uso de IA

Usé Claude Code durante todo el reto (y, dentro del producto, el agente opcional de descubrimientos usa un modelo de OpenAI por elección del autor; ver [docs/agente.md](docs/agente.md)): yo definí el alcance y revisé cada cambio; la IA escribió código, consultas y borradores. Corregí, entre otras cosas, un promedio de balanza (234.0 → 234.4 t), la confusión de material en FR01, las «885 h» de relevo, un IC sin agrupar por clusters y un veredicto del verificador que estaba predeterminado. Detalle de qué dio la IA y qué corregí: **[IA.md](IA.md)** · bitácora: [ai-log.md](ai-log.md).

## 10. Limitaciones y próximos pasos

**Limitaciones**

- La calibración absoluta sigue pendiente: este análisis no dice cuál medición es la correcta.
- La evidencia del combustible es **media** (el IC excluye cero por poco; unidades de contador).
- Operadores y exceso de velocidad: no concluyentes.
- El resultado retrospectivo (relevo 21.34 → 26.32 min) **no** es validación independiente de la herramienta.
- El registro como carga objetivo es un supuesto; mineral/estéril se clasifica por nombre de destino.
- El agente de descubrimientos se probó en vivo una vez (17 dic 2026), pero no corre en el despliegue público: necesita el túnel a la base, que solo existe en la máquina del autor.
- No hay prueba con usuarios reales: [docs/usability-test.md](docs/usability-test.md) es un protocolo más una autoevaluación heurística.

**Próximos pasos**

1. Auditar ambas mediciones: báscula en 2–3 camiones y revisión de la regla de cálculo del despacho.
2. Pilotear el protocolo de relevo durante 3 semanas y verificar el resultado con el verificador (meta: 18.48 min).

## Glosario

Términos técnicos de este documento, en palabras de operación.

| Término                  | Qué significa                                                                                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Registro de despacho** | La tonelada que el sistema de despacho anota para cada viaje.                                                                                                                 |
| **Balanza a bordo**      | La balanza instalada en el volquete; mide el peso del viaje. No se ha probado que marque el peso absoluto correcto.                                                           |
| **Spearman / ρ**         | Mide si dos listas van en el mismo sentido. +1: igual; 0: sin relación; −1: opuesto perfecto. Aquí −0.63 significa que, cuando la balanza marca más, el registro anota menos. |
| **n**                    | Número de casos que se compararon (orígenes, palas, ciclos). Con n chico, el resultado es frágil.                                                                             |
| **p**                    | Probabilidad de que el resultado sea casualidad. p ≈ 0.10 con 9 palas: podría ser azar; no sirve para evaluar palas.                                                          |
| **IC 95 %**              | Rango donde muy probablemente está el valor real. Si el rango incluye cero, el efecto podría no existir.                                                                      |
| **Cluster**              | Grupo de viajes del mismo camión, en la misma guardia y día. Se cuentan juntos para no contar 10 veces el mismo mal día.                                                      |
| **Bootstrap**            | Repetir el cálculo 2,000 veces con muestras al azar de los clusters, para medir cuánta incertidumbre hay.                                                                     |
| **Placebo**              | Prueba de control: en el retorno vacío el peso no debería influir en el combustible, y da ~0. Descarta que el efecto sea un artefacto.                                        |
| **Efectos fijos**        | Comparar viajes del mismo camión, mismo origen y mismo destino, para que la ruta o el camión no se mezclen con el efecto del peso.                                            |
| **kt**                   | Miles de toneladas (195.8 kt = 195,800 t).                                                                                                                                    |
| **W33, W38**             | Semanas del año. W33 (15–16 ago) y W38 (14 set) son parciales.                                                                                                                |
| **Relevo**               | Cambio de guardia (el turno cambia a las 07:00 y 19:00).                                                                                                                      |
| **Retorno vacío**        | Tramo del ciclo en que el camión vuelve sin carga a la pala.                                                                                                                  |
| **Ripios**               | Material más liviano que se envía al botadero de ripios; FR01 carga solo ripios.                                                                                              |
| **Unidades de contador** | Unidad del contador de combustible; no se sabe si son litros o galones, por eso no se convierte a soles.                                                                      |

## 11. Estructura del repo

```
README.md, IA.md   Entregables del reto
docs/              hallazgos, metodología, arquitectura, agente, vistas (guía de cada pantalla), usabilidad; img/ y screenshots/
analysis/          Scripts de análisis, verify.py, prueba de paridad, FINDINGS.md
sql/               Consultas de solo lectura contra la base provista
app/               SPA Vite + React + TypeScript (verificador en Web Worker)
  src/pages/       Discoveries.tsx y DiscoveryDecision.tsx: UI del agente
api/               FastAPI sobre la fuente de solo lectura (live | snapshot)
  brecha/discovery/  Agente: herramientas, Evidence Gate, guardia de números, corredor y memoria SQLite
  var/             SQLite local del agente (ignorado por git)
render.yaml        Blueprint de despliegue en Render
ai-log.md          Bitácora del uso de IA
```
