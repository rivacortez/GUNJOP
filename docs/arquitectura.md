# Arquitectura

## Lo construido

```mermaid
flowchart LR
    CSV["CSV crudo del usuario"] --> W
    subgraph B["Navegador"]
        SPA["SPA Vite + React + TS<br/>(Vercel)"]
        W["Web Worker<br/>verificador"]
        SPA --- W
    end
    SPA -->|"solo resúmenes y registros<br/>HTTPS + CORS allow-list"| API["FastAPI<br/>(Render)"]
    API --> PG[("Render Postgres<br/>decisiones, bitácora append-only,<br/>acciones, intervenciones,<br/>resúmenes de verificación,<br/>aprendizaje")]
    DS["Agregados JSON<br/>api/data/datasets"] --> API
```

| Capa                       | Tecnología                                                 | Responsabilidad                                                                           |
| -------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| SPA                        | Vite + React + TypeScript, rutas hash                      | Homes por rol, decisión, evidencia, verificador, simulador                                |
| Worker                     | `app/src/verify/worker.ts`                                 | Parsear CSV y correr el verificador **en el navegador**; las filas crudas nunca se suben  |
| API                        | FastAPI + Pydantic v2 + SQLAlchemy 2 (psycopg 3) + Alembic | Persistir decisiones, acciones, intervenciones, resúmenes y aprendizaje; servir agregados |
| BD                         | Postgres en Render                                         | Estado del ciclo cerrado                                                                  |
| Persistencia en el cliente | Una sola interfaz `app/src/repo/`                          | `LocalStorageRepository` por defecto; `ApiRepository` si `VITE_API_URL` está definido     |

La base de datos de solo lectura provista por el reto **no forma parte de la app**: solo se usó para el análisis offline, vía túnel SSH, y de ahí salieron los agregados.

Roles con home propio: gerente, jefe_guardia, despachador, planta, mantenimiento, planificador, operador.

### API

Rutas bajo `/api/v1`: cases (solo lectura, desde `api/data/cases.json`), decisions, decision-log, actions, interventions, verifications, learning, datasets, health y un reset administrativo. Contrato en `api/openapi.json`. 65 tests de pytest; ruff y mypy estricto sin errores.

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

![Decisión del relevo, etapa de medición](screenshots/decision-relevo-medicion-1440-light.png)

| Vista                | Captura                                                                          |
| -------------------- | -------------------------------------------------------------------------------- |
| Inicio (todos)       | [home-todos-1440-light.png](screenshots/home-todos-1440-light.png)               |
| Home jefe de guardia | [home-jefe_guardia-1440-light.png](screenshots/home-jefe_guardia-1440-light.png) |
| Home gerente         | [home-gerente-1440-light.png](screenshots/home-gerente-1440-light.png)           |

## Arquitectura de referencia (visión objetivo)

![Arquitectura de referencia](img/05-arquitectura-referencia.png)

_Arquitectura de referencia (visión objetivo, generada con IA; no es lo construido)._

Imprecisiones conocidas de la imagen:

| En la imagen                                                                    | En la realidad                                                                                                                             |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Modelo de datos con `telemetria`, `ciclos`, `produccion`, `despacho`, `equipos` | La fuente tiene **2 tablas**: `ciclos` y `telemetria`                                                                                      |
| Almacenamiento derivado en PostgreSQL a partir de la fuente                     | No se escribió nada en la fuente (solo lectura). Los agregados son CSV/JSON; el Postgres de Render guarda solo el estado de las decisiones |
| «Sin backend en la nube»; publicación en GitHub Pages                           | Se construyó una API (FastAPI en Render) y la SPA va en Vercel                                                                             |
| Docker como entorno de despliegue                                               | Docker solo para el `docker compose` local; Render usa runtime nativo de Python                                                            |
| «No se utilizan simulaciones» | La app sí tiene un simulador contrafactual |
| «Processamiento»                                                                | Error de ortografía: «Procesamiento»                                                                                                       |

## Seguridad

| Riesgo                     | Control                                                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Filtración de datos crudos | El CSV se procesa en un Web Worker y no se sube; la API acepta solo resúmenes (`extra=forbid`, strings y listas acotados, números finitos, cuerpo máx. 64 KiB, errores de validación sin eco del payload) |
| Alteración del historial   | Bitácora de decisiones _append-only_ en tres niveles: solo existen rutas GET/POST; guarda en el ORM que falla en update/delete; trigger de Postgres que bloquea UPDATE/DELETE. El reset usa TRUNCATE      |
| CORS                       | Allow-list explícita en `CORS_ORIGINS`; `*` se rechaza                                                                                                                                                    |
| Abuso                      | Límite de escrituras por IP (60/60 s, en memoria); `TRUST_PROXY_HOPS=1` en Render                                                                                                                         |
| Endpoint administrativo    | `ADMIN_TOKEN`; si no está definido, responde 404                                                                                                                                                          |
| Datasets                   | Solo los nombres de `DATASET_ALLOWLIST`; intentos de path traversal probados                                                                                                                              |
| Secretos                   | Solo variables de entorno; ningún secreto en el repo                                                                                                                                                      |
| Fuente de datos            | Usuario sin permisos de escritura; acceso solo por túnel SSH y solo para el análisis offline                                                                                                              |
| Rol de usuario             | Es una elección libre, no un login: aceptable para una demo de concepto; no para producción                                                                                                               |

## Despliegue

Nada está desplegado todavía. <!-- TODO: URL Vercel -->

| Pieza | Plataforma                    | Configuración                                                                                                                       |
| ----- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| SPA   | Vercel                        | Preset Vite, directorio raíz `app`, build `npm run build`, salida `dist`; sin rewrites (rutas hash). `VITE_API_URL` apunta a la API |
| API   | Render (web service gratuito) | `render.yaml` en la raíz: `rootDir: api`, `healthCheckPath: /api/v1/health`, `DATA_DIR=data/datasets`                               |
| BD    | Render Postgres gratuito      | Conexión desde `DATABASE_URL` vía `fromDatabase`                                                                                    |

Variables a definir a mano: `CORS_ORIGINS` (URL de Vercel) y `ADMIN_TOKEN` (cadena larga aleatoria, o vacío para desactivar el reset).

### Límites del plan gratuito

| Límite                                                                | Efecto                      | Mitigación                                                                            |
| --------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------- |
| El servicio duerme tras 15 min sin tráfico                            | Primera petición lenta      | El frontend debería reintentar                                                        |
| Postgres gratuito expira a los 30 días (14 de gracia, luego se borra) | Pérdida del estado          | Renovar o migrar; el reset de demo vuelve a sembrar                                   |
| Disco efímero                                                         | —                           | No se escribe en disco en producción                                                  |
| `preDeployCommand` solo en planes de pago                             | —                           | Migraciones y _seed_ corren al arrancar la app                                        |
| Render solo despliega `rootDir`                                       | `../app/...` no existe allí | Los 3 JSON de agregados se copian a `api/data/datasets/` (`scripts/sync_datasets.py`) |
| Salud con la BD caída                                                 | Reinicios innecesarios      | `/health` siempre responde 200 y reporta `db: ok\|error`; `?strict=true` devuelve 503 |

Detalle operativo: [api/README.md](../api/README.md).
