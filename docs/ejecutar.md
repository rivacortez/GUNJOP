# Cómo ejecutarlo

Tres caminos, del más corto al más completo. Solo el primero es necesario para revisar el reto.

## (0) App con los datos incluidos (sin API, sin credenciales)

```bash
cd app && npm ci && npm run dev      # también: npm run build | lint | test
```

La app usa los agregados publicados en `app/src/data/*.json`. No hace ninguna petición de red.

## (a) Snapshot: API + app

```bash
cd api && python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt        # Linux/macOS: .venv/bin/python
SOURCE_MODE=snapshot .venv/Scripts/python -m uvicorn brecha.main:app_factory --factory --host 127.0.0.1 --port 8000

cd app && npm ci
VITE_API_URL=http://127.0.0.1:8000 npm run dev
```

## (b) Modo live (solo si tienes acceso a la base provista por el reto)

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

### Agente de descubrimientos (opcional, sobre el modo live)

```bash
export OPENAI_API_KEY=<tu-llave>          # en tu terminal, nunca en un archivo. PowerShell: $env:OPENAI_API_KEY = "<tu-llave>"
export DISCOVERY_AGENT_ENABLED=true       # reinicia uvicorn; luego, en la app: Descubrimientos → «Analizar periodo»
# opcional: OPENAI_MODEL=<id-del-modelo> (por defecto gpt-6.2-sol), BRECHA_LOCAL_TOKEN=<token-local>
```

Sin `OPENAI_API_KEY` corre con un planificador determinístico y texto de plantilla. Variables y detalle: [agente.md](agente.md).

## (c) Despliegue público (opcional, no activo)

`render.yaml` (en la raíz) es un Blueprint de Render para una **foto estática** de la API en modo snapshot: sin base de datos ni credenciales. No hay nada desplegado hoy; el archivo queda como opción.

- API en Render (plan gratuito: se duerme y la primera petición tarda ~1 min en despertar) y SPA en Vercel.
- **El agente no corre en Render:** la fuente solo es alcanzable por tu túnel SSH local. La demostración del agente es local.
- `VITE_API_URL` se lee **en tiempo de build**: si cambia la URL de la API, hay que reconstruir la SPA.
- Reproducir el análisis offline requiere la base provista por el reto (no incluida): [FINDINGS.md](../analysis/FINDINGS.md#reproduce).
