# Arquitectura

## Lo construido

```mermaid
flowchart LR
    CSV["CSV crudo del usuario"] --> W
    subgraph B["Navegador"]
        SPA["SPA Vite + React + TS<br/>(local)"]
        W["Web Worker<br/>verificador"]
        LS[("localStorage<br/>decisiones, acciones, bitácora")]
        SPA --- W
        SPA --- LS
    end
    SPA -->|"GET /api/v1<br/>127.0.0.1 + CORS allow-list"| API["FastAPI<br/>SOURCE_MODE = live | snapshot"]
    API -->|"live (solo en la máquina del autor)<br/>túnel SSH, solo lectura"| PG[("Postgres de la fuente<br/>provisto por el reto")]
    API -->|"snapshot (sin BD)"| DS["Agregados JSON<br/>api/data/datasets"]
```

| Capa                       | Tecnología                                 | Responsabilidad                                                                                          |
| -------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| SPA                        | Vite + React + TypeScript, rutas hash      | Homes por rol, decisión, evidencia, verificador, simulador, descubrimientos                              |
| Worker                     | `app/src/verify/worker.ts`                 | Parsear CSV y correr el verificador **en el navegador**; las filas crudas nunca se suben                 |
| API                        | FastAPI + Pydantic v2 (Python 3.12)        | Calcular los agregados en vivo desde la fuente (solo lectura) o servir el snapshot; endpoints del agente |
| Fuente                     | Postgres provisto por el reto              | Solo lectura (usuario sin escritura, transacción de solo lectura), por túnel SSH y solo en modo live     |
| Persistencia en el cliente | Una sola interfaz `app/src/repo/`          | Decisiones, acciones y bitácora viven en el `localStorage` del navegador                                 |
| Memoria del agente         | SQLite local `api/var/` (ignorado por git) | Solo el agente de descubrimientos escribe aquí                                                           |

Modos: `SOURCE_MODE=live` consulta la fuente (4 consultas agregadas, caché de 15 min) y solo corre en la máquina del autor; `snapshot` (por defecto) sirve los mismos agregados como JSON, sin base de datos ni credenciales; es también el modo que usaría un despliegue público, que hoy no existe.

Roles con home propio: gerente, jefe_guardia, despachador, planta, mantenimiento, planificador, operador.

### API

Rutas bajo `/api/v1`: `health`, `data/app`, `data/kpis`, `data/demo-loop`, `verify`, `verify/range` y `verify/windows`, `datasets`, `cases` y `discoveries`. Todas son GET salvo tres POST del agente (abajo); cualquier otro método responde 405. Contrato en `api/openapi.json`. Detalle: [api/README.md](../api/README.md).

## El agente de descubrimientos

Un agente en segundo plano dentro de la API, **solo en modo live y en la máquina del autor**. Detalle completo: [agente.md](agente.md).

```mermaid
flowchart LR
    SPA["SPA<br/>Descubrimientos"] -->|"POST runs / feedback<br/>(live, loopback, Origin permitido)"| API["FastAPI"]
    API --> R["Corredor<br/>idempotente por versión de datos"]
    R --> M["Modelo OpenAI<br/>API Responses, funciones estrictas"]
    M -->|"pide"| T["12 herramientas Python<br/>(allowlist, parametrizadas)"]
    T -->|"solo lectura"| SRC[("Fuente<br/>Postgres de solo lectura")]
    T -->|"resultados agregados"| M
    M --> G["Evidence Gate<br/>+ guardia de números"]
    G --> SQ[("SQLite local api/var<br/>memoria, revisiones, feedback")]
    SQ -->|"memoria antes de cada corrida"| R
    SQ --> SPA
```

| Pieza              | Responsabilidad                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------- |
| Herramientas       | Única fuente de cifras; el modelo no escribe SQL                                          |
| Evidence Gate      | Comprobaciones determinísticas y Benjamini–Hochberg antes de mostrar nada como respaldado |
| Guardia de números | Texto con números ausentes de los resultados citados se reemplaza por plantilla           |
| SQLite local       | Corridas, hipótesis, resultados, descubrimientos, feedback y memoria; en `.gitignore`     |
| Humano             | Aprueba, pide cambios o evidencia, o descarta; el agente nunca actúa sobre la operación   |

El agente **no corre en un despliegue público** (no hay ninguno): la fuente solo es accesible por el túnel SSH local. Sus tres únicas rutas de escritura (`POST /discoveries/runs`, `/discoveries/{id}/feedback` y `/discoveries/ask`) escriben en el SQLite local, nunca en la fuente.

## El ciclo cerrado

```mermaid
flowchart LR
    D["Detectar<br/>descubrimiento + demostración"] --> E["Decidir<br/>aprobar / diferir / rechazar"]
    E --> A["Actuar<br/>protocolo de intervención"]
    A --> V["Verificar<br/>antes vs después comparable"]
    V --> L["Aprender<br/>registro y lección"]
    L -->|"nueva decisión"| D
```

La unidad es la **decisión pendiente**: qué sabemos → por qué importa → cómo lo sabemos → qué hacer → beneficio → cómo verificarlo.

![Decisión del relevo, fase Decidir](screenshots/decision-relevo-medicion-1440-light.png)

| Vista                | Captura                                                                          |
| -------------------- | -------------------------------------------------------------------------------- |
| Inicio (todos)       | [home-todos-1440-light.png](screenshots/home-todos-1440-light.png)               |
| Home jefe de guardia | [home-jefe_guardia-1440-light.png](screenshots/home-jefe_guardia-1440-light.png) |
| Home gerente         | [home-gerente-1440-light.png](screenshots/home-gerente-1440-light.png)           |

## Arquitectura de referencia (visión objetivo)

![Arquitectura de referencia](img/05-arquitectura-referencia.png)

_Arquitectura de referencia (visión objetivo, generada con IA; no es lo construido)._

Imprecisiones conocidas de la imagen:

| En la imagen                                                                    | En la realidad                                                                                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modelo de datos con `telemetria`, `ciclos`, `produccion`, `despacho`, `equipos` | La fuente tiene **2 tablas**: `ciclos` y `telemetria`                                                                                                         |
| Almacenamiento derivado en PostgreSQL a partir de la fuente                     | No se escribió nada en la fuente (solo lectura). Los agregados son JSON; las decisiones viven en el `localStorage` y la memoria del agente en un SQLite local |
| «Sin backend en la nube»; publicación en GitHub Pages                           | Se construyó una API (FastAPI) y una SPA, que corren en local; nada está desplegado                                                                                 |
| Docker como entorno de despliegue                                               | Docker solo para el `docker compose` local de la API en modo snapshot; `render.yaml` (opcional, no activo) usa el runtime nativo de Python                                                                               |
| «No se utilizan simulaciones»                                                   | La app sí tiene un simulador contrafactual                                                                                                                    |
| «Processamiento»                                                                | Error de ortografía: «Procesamiento»                                                                                                                          |

## Seguridad

| Riesgo                     | Control                                                                                                                                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Filtración de datos crudos | El CSV se procesa en un Web Worker y no se sube; ninguna respuesta de la API contiene nombres de operadores, GPS ni registros por fila (test con base sintética; el constructor del payload rechaza esas claves)                                                       |
| Escritura en la fuente     | Tres capas: usuario de BD sin permisos de escritura, transacción `default_transaction_read_only` con `statement_timeout`, y API que responde 405 a todo método distinto de GET, HEAD u OPTIONS (salvo los 3 POST del agente, que no tocan la fuente)                   |
| Acceso local               | En modo live la API solo escucha en `127.0.0.1` y responde 403 a clientes que no son loopback                                                                                                                                                                          |
| CORS                       | Allow-list explícita en `CORS_ORIGINS`; `*` se rechaza                                                                                                                                                                                                                 |
| Abuso                      | Pool de máximo 2 conexiones, pocas consultas cacheadas 15 min, y `?refresh=true` limitado a una vez cada 60 s                                                                                                                                                          |
| Datasets                   | Solo los nombres de la allowlist; intentos de path traversal probados                                                                                                                                                                                                  |
| Secretos                   | Solo variables de entorno; el DSN no lleva contraseña (libpq la lee de pgpass); ningún secreto en el repo                                                                                                                                                              |
| Fuente de datos            | Acceso solo por túnel SSH que abre el autor a mano, y solo en modo live local                                                                                                                                                                                          |
| Datos enviados a OpenAI    | Solo resultados agregados de herramientas con allowlist de columnas; sin filas, operadores, GPS ni credenciales. Datos y notas van en bloques `<untrusted_data>`; cada solicitud queda guardada y se ve en la UI. Las notas humanas son texto libre y viajan al modelo |
| Escrituras del agente      | Solo 3 POST: modo live, cliente loopback, `Origin` permitido, `X-Brecha-Token` opcional; escriben en SQLite local, nunca en la fuente                                                                                                                                  |
| Rol de usuario             | Es una elección libre, no un login: aceptable para una demo de concepto; no para producción                                                                                                                                                                            |

## Despliegue

Nada está desplegado: la app y el agente corren en local (ver [ejecutar.md](ejecutar.md)).

Lo que sigue es una opción preparada, no activa. Un despliegue público sería en modo snapshot y **no incluiría el agente** (ver arriba).

| Pieza | Opción                        | Configuración                                                                                                                                |
| ----- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| SPA   | Vercel                        | Preset Vite, directorio raíz `app`, build `npm run build`, salida `dist`; sin rewrites (rutas hash). `VITE_API_URL` apunta a la API          |
| API   | Render (web service gratuito) | `render.yaml` en la raíz: `rootDir: api`, `healthCheckPath: /api/v1/health`, `DATA_DIR=data/datasets`; modo snapshot, sin BD ni credenciales |

Variable a definir a mano: `CORS_ORIGINS` (URL de Vercel).

### Límites del plan gratuito (si se desplegara)

| Límite                                     | Efecto                      | Mitigación                                                                            |
| ------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------------- |
| El servicio duerme tras 15 min sin tráfico | Primera petición lenta      | El frontend debería reintentar                                                        |
| Disco efímero                              | —                           | No se escribe en disco en producción (el agente no corre allí)                        |
| Render solo despliega `rootDir`            | `../app/...` no existe allí | Los 3 JSON de agregados se copian a `api/data/datasets/` (`scripts/sync_datasets.py`) |
| Fuente caída (modo live, local)            | Datos no disponibles        | `/health` responde 200 y reporta `source.reachable`; `?strict=true` devuelve 503      |

Detalle operativo: [api/README.md](../api/README.md).

## Estructura del repo

```
README.md, IA.md   Entregables del reto
docs/              hallazgos, metodología, glosario, arquitectura, agente, vistas, ejecutar, seguridad, usabilidad, bitácora de IA; img/ y screenshots/
analysis/          Scripts de análisis, verify.py, prueba de paridad, FINDINGS.md
sql/               Consultas de solo lectura contra la base provista
app/               SPA Vite + React + TypeScript (verificador en Web Worker)
api/               FastAPI sobre la fuente de solo lectura (live | snapshot)
  brecha/discovery/  Agente: herramientas, Evidence Gate, guardia de números, corredor y memoria SQLite
  var/             SQLite local del agente (ignorado por git)
video-recorrido/   Guion y herramientas del video de recorrido
render.yaml        Blueprint opcional de despliegue en Render (no activo)
```
