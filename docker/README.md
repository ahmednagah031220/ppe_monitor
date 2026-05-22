# Docker stack (Supabase + microservices)

Compose file: **`docker-compose.yml`** in the repository root.

## Architecture

- **Postgres**: hosted on **Supabase** (not in Compose). The API uses `DATABASE_URL`.
- **Redis**: local container for ingestion job queue.
- **backend**: Node API — connects to Supabase over TLS.
- **inference**: FastAPI + model.
- **ingestion**: RTSP → Redis → inference → violations on backend.
- **frontend**: nginx serving the built SPA.

## Startup order

1. **redis** — healthy (`PING`).
2. **backend** — `/api/health` returns **200** once Supabase is reachable (`SELECT 1`).
3. **inference** — `/health` responds after the model loads.
4. **frontend** — starts after **backend** is healthy.
5. **ingestion** — starts after **redis**, **backend**, and **inference** are healthy.

## Configure

**Recommended** (reuses secrets from `backend/.env` and applies Docker overrides):

```bash
# Fill backend/.env first (Supabase POSTGRES_* or DATABASE_URL, JWT_SECRET, PPE_INTERNAL_API_SECRET)
./scripts/generate-docker-env.sh
```

Manual alternative:

```bash
cp .env.docker.example .env
# fill DATABASE_URL, JWT_SECRET, PPE_INTERNAL_API_SECRET, VITE_* …
```

Edit **`.env`** (if not using `generate-docker-env.sh`):

1. **`DATABASE_URL`** — Supabase **Settings → Database → Connection string (URI)**.  
   Prefer **connection pooling** limits appropriate to your Supabase plan; set **`PG_POOL_MAX`** accordingly (defaults to 15).

2. **`JWT_SECRET`** — strong random string for user sessions.

3. **`PPE_INTERNAL_API_SECRET`** — long random shared secret.  
   - Backend accepts it on **`GET /api/cameras`**, **`GET /api/zones`**, and **`POST /api/violations`** via header **`X-PPE-Internal-Api-Secret`**.  
   - Ingestion sends the same header.  
   - **Never** put this secret in the browser or frontend env.

4. Optional: **`BACKEND_JWT`** (Bearer) for ingestion only if you are not using the internal secret.

5. **`VITE_API_BASE_URL`**, **`VITE_GOOGLE_GSI_SCRIPT_URL`**, and optional **`VITE_GOOGLE_CLIENT_ID`** — must match how browsers reach the API, the Google Identity Services script URL you allow, and your Google OAuth Web client.

6. **`INFERENCE_URL`** / **`BACKEND_URL`** — URLs ingestion uses inside the Compose network (defaults are in **`.env.docker.example`**).

7. Optional RTSP / idle tuning for **ingestion** (also in **`ingestion/.env.example`**):  
   `RTSP_PROBE_TIMEOUT_SEC`, `RTSP_FRAME_TIMEOUT_SEC`, `RTSP_RECONNECT_MAX_DELAY_SEC`, `CONNECTION_REPORT_DEBOUNCE_SEC`, `WORKER_IDLE_POLL_SEC`.  
   Compose passes these from root **`.env`** with safe defaults if unset. Ingestion logs effective values at startup.

## Run

```bash
docker compose up --build
```

- UI: `http://localhost:8080`
- API: `http://localhost:3000/api`

## Schema

Apply migrations / schema on **Supabase** (SQL editor, migration tool, or CI) — Compose does not create tables.

## Operational notes

- Rotate **`PPE_INTERNAL_API_SECRET`** with a coordinated backend + ingestion redeploy.
- For production, restrict **CORS** to real UI origins and use strong **`JWT_SECRET`**.
