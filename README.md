# PPE Monitor

## DevOps Start Point

Use the scripts in `scripts/` as the standard local operations entrypoint:

```bash
./scripts/bootstrap.sh
./scripts/start_all.sh
./scripts/status_all.sh
./scripts/logs.sh
./scripts/stop_all.sh
./scripts/stop_all.sh --all
./scripts/dev start
./scripts/dev status
```

What this gives you:

- starts backend, inference, and ingestion with dedicated logs under `.run/`
- writes PID files for controlled stop/restart workflows
- performs health checks (`/api/health`, `/health`) after startup
- validates local prerequisites (runtime binaries, env files, ports, Redis reachability)
- restarts crashed services with bounded backoff
- provides a single consistent start point for operators and developers
- `--all` sweep mode terminates matching dev processes started outside these scripts

## Environment Setup

This repository uses per-service env files. Start from the checked-in templates:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp ingestion/.env.example ingestion/.env
cp inference/.env.example inference/.env
```

For **Docker Compose** from the repository root, also:

```bash
cp .env.docker.example .env
```

Then fill secrets and service-specific values before running the stack.

## Frontend and Docs Focus (Current Sprint)

### Frontend responsiveness

- Dashboard, Cameras, and Settings headers are optimized for small screens (smaller mobile title size and stacked layout).
- Primary actions now keep full-width behavior on mobile where needed (for example "View All Violations" and "Add Camera").
- Camera cards now handle narrow screens better by stacking content and allowing action wrapping.
- Settings admin tabs now use horizontal overflow behavior on small screens to avoid compressed tab labels.
- Navbar includes a dedicated mobile menu trigger so all main routes stay reachable when desktop links are hidden.

### Docs updates needed next

- Add page-by-page responsive acceptance criteria (Dashboard, Cameras, Violations, Analytics, Settings).
- Add viewport test matrix (`320`, `375`, `768`, `1024`, `1440`) and expected behavior per page.
- Add a camera-to-model pipeline section documenting:
  - ingestion trigger source
  - queue/buffer/backpressure behavior
  - inference response contract
  - error handling and retry behavior
- Add an inference model operations section documenting:
  - active model version and checkpoint
  - confidence/NMS defaults
  - rollback procedure and validation checklist

### Backend (`backend/.env`)

Required in practice:

- `JWT_SECRET`
- `PPE_INTERNAL_API_SECRET` (must match ingestion)
- `POSTGRES_PASSWORD` (or switch to `DATABASE_URL` flow)
- `GOOGLE_CLIENT_ID` (if Google login enabled)

- SMTP values if invite/reset email is enabled:
  - `EMAIL_SMTP_HOST`
  - `EMAIL_SMTP_PORT`
  - `EMAIL_SMTP_USER`
  - `EMAIL_SMTP_PASS`
  - `EMAIL_FROM`

Also configured:

- `SUPABASE_SNAPSHOT_BUCKET`
- retention/rate-limit settings

### Frontend (`frontend/.env`)

Required:

- `VITE_API_BASE_URL`
- `VITE_GOOGLE_GSI_SCRIPT_URL` (defaults to Google’s public loader URL; set explicitly so it is never hardcoded in source)

Optional:

- `VITE_GOOGLE_CLIENT_ID`
- `VITE_WS_VIOLATIONS_URL` (defaults can be used in local setups)

Docker Compose builds the UI from the repository root **`.env`**: start from **`.env.docker.example`** (includes `VITE_*` and ingestion service URLs).

### Ingestion (`ingestion/.env`)

Required:

- `INFERENCE_URL`
- `BACKEND_URL`
- `PPE_INTERNAL_API_SECRET` (same value as backend)

Optional:

- `REDIS_PASSWORD`
- `BACKEND_JWT` (legacy fallback if internal secret is not used)
- `DEFAULT_REQUIRED_PPE` (applies when camera zone PPE is missing)
- `FALLBACK_CAMERAS_JSON` (JSON array used only for local fallback when backend is unavailable)
- runtime tuning keys:
  - `WORKER_CONCURRENCY`
  - `REDIS_BRPOP_TIMEOUT_SEC`
  - `WORKER_ERROR_SLEEP_SEC`
  - `INFERENCE_REQUEST_TIMEOUT_SEC`
  - `BACKEND_REPORT_TIMEOUT_SEC`
  - `BACKEND_FETCH_TIMEOUT_SEC`
  - `STREAM_GRACEFUL_SHUTDOWN_TIMEOUT_SEC`

### Inference (`inference/.env`)

Required:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_KEY` (service role key)
- `SUPABASE_SNAPSHOT_BUCKET`
- `MODEL_CLASS`
- `MODEL_CHECKPOINT`
- `INFERENCE_CORS_ORIGINS` (comma-separated allowed origins)

- camera stream values:
  - `CAMERA_1_NAME`
  - `CAMERA_1_URL`
  - `CAMERA_2_NAME`
  - `CAMERA_2_URL`

### Secrets rotation & production readiness

**Do not commit real `.env` files.** They are gitignored here; still treat chat, screenshots, CI logs, crash dumps, and shared notes as untrusted channels.

#### If anything ever appeared in chat or logs

Assume those values are compromised until you rotate them at the provider, then update your secret store (not the repo).

#### Rotate (use each provider’s console)

Do these in an order that avoids a long “half old / half new” window. Typical sequence:

1. **Database**: rotate `POSTGRES_PASSWORD` (or rotate credentials behind `DATABASE_URL` if you use that in production). Update backend + any other service using the same DB string.
2. **Supabase API keys** (inference): rotate **`SUPABASE_SERVICE_KEY`** if it was exposed. If **`SUPABASE_URL`** or project ref was only public metadata, rotation is still recommended if paired with a leaked service key.
3. **Application auth**: rotate **`JWT_SECRET`** → expect **all users to sign in again** (existing tokens invalid).
4. **Service-to-service**: rotate **`PPE_INTERNAL_API_SECRET`** on **backend and ingestion in the same deploy window** (both must match).
5. **SMTP**: revoke the old app password / credential; set new `EMAIL_SMTP_*` and `EMAIL_FROM`.
6. **Google Sign-In**: if **`GOOGLE_CLIENT_ID`** / client secret material was exposed, rotate in Google Cloud Console; keep **`VITE_GOOGLE_CLIENT_ID`** aligned with what the browser uses.
7. **Redis**: if **`REDIS_PASSWORD`** was exposed, set a new password and update every consumer.
8. **Cameras / RTSP**: if **`CAMERA_*_URL`** (or any RTSP user/password) appeared in chat, change credentials on the NVR/VMS or issue new stream URLs.

Also re-check **any other secret** you pasted once (webhooks signing secrets, backup tokens, etc.) the same way.

#### Production environment completeness (fail-fast friendly)

Strict env loading is intentional: missing required variables should fail at startup with a clear error.

- Use each service’s **`.env.example`** as the checklist of **keys** (not values). Populate production from a **secret manager** or your host’s encrypted env injection; avoid baking secrets into images.
- **Pairing rules** that often bite in prod:
  - **`PPE_INTERNAL_API_SECRET`**: identical on **backend** and **ingestion**.
  - **Google**: **`GOOGLE_CLIENT_ID`** (backend) and **`VITE_GOOGLE_CLIENT_ID`** (frontend) must match the client your UI actually loads.
  - **CORS / WebSocket**: **`CORS_ORIGINS`**, **`INFERENCE_CORS_ORIGINS`**, and **`VITE_WS_VIOLATIONS_URL`** / **`VITE_API_BASE_URL`** must include the real browser origins you use (scheme + host + port).
- **Smoke test after deploy**: API login, one authenticated API call, violations WebSocket connect, ingestion worker healthy, inference health + one detection path if applicable.

#### After rotation

Redeploy all services that consumed the old values, invalidate old CI caches if they ever printed env, and have operators sign in again after **`JWT_SECRET`** changes.
