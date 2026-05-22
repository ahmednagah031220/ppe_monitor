# PPE Monitor

Production-oriented **personal protective equipment (PPE) monitoring** stack: RTSP (or file/webcam) frames flow through **Redis** → **Python inference** (detection + compliance) → **Node backend** (persistence, deduplication, auth) → **React dashboard** (violations, analytics, live WebSocket updates).

---

## Table of contents

1. [Project overview](#project-overview)  
2. [System architecture](#system-architecture)  
3. [Features](#features-and-capabilities)  
4. [PPE detection pipeline](#ppe-detection-pipeline)  
5. [Multi-camera synchronization & deduplication](#multi-camera-synchronization-and-deduplication)  
6. [Violation lifecycle](#violation-lifecycle-and-deduplication-flow)  
7. [Tracking & identity matching](#tracking-and-identity-matching-strategy)  
8. [Backend](#backend-architecture)  
9. [Frontend](#frontend--dashboard)  
10. [Database](#database-structure-overview)  
11. [Environment variables](#environment-variables)  
12. [Installation & local development](#installation-and-local-development)  
13. [Production deployment](#production-deployment)  
14. [Docker](#docker)  
15. [RTSP & cameras](#rtsp-and-camera-configuration)  
16. [AI model & weights](#ai-model-setup-and-weights)  
17. [Redis & PostgreSQL](#redis-and-postgresql)  
18. [API & WebSockets](#api-documentation-and-websockets)  
19. [Security](#security-considerations)  
20. [Logging & monitoring](#logging-and-monitoring)  
21. [Troubleshooting](#troubleshooting)  
22. [Performance & scaling](#performance-and-scaling)  
23. [Repository layout](#folder-structure)  
24. [Example API payloads](#example-requests-and-responses)  
25. [Testing](#testing)  
26. [Known limitations](#known-limitations)  
27. [Roadmap](#future-improvements)  
28. [Assumptions (documentation)](#assumptions-made-in-this-documentation)  
29. [Operator runbook (short)](#operator-runbook-short)  
30. [Repository hygiene notes](#repository-hygiene-notes)

---

## Project overview

PPE Monitor ingests video, runs a **YOLO-style** detector with project-specific **PPE compliance rules**, and records **violations** (missing helmet, vest, etc.) with **snapshots** and optional **short video clips**. It supports **multiple cameras per zone**, **cross-camera deduplication** of the same physical incident, and **backend-side** extension of an open violation instead of inserting duplicate rows when identity and timing constraints match.

**This repository does not use MySQL**; persistence is **PostgreSQL** (commonly **Supabase**).

---

## System architecture

High-level data flow:

```mermaid
flowchart LR
  subgraph sources [Video sources]
    RTSP[RTSP NVR / cameras]
    FILE[File / webcam mode]
  end

  subgraph ingestion [ingestion Python]
    SM[Stream manager]
    FQ[Redis Bull frame queue]
    IW[Inference workers]
  end

  subgraph inference [inference FastAPI]
    DET[Detector + ByteTrack]
    EM[EventManager lifecycle]
    ST[Snapshot / clip storage]
  end

  subgraph backend [backend Node]
    API[REST API]
    DED[Violation dedupe + presence]
    WS[WebSocket /violations]
    PG[(PostgreSQL)]
  end

  subgraph ui [frontend React]
    UI[Dashboard + violations]
  end

  RTSP --> SM
  FILE --> SM
  SM --> FQ
  FQ --> IW
  IW -->|JPEG POST| DET
  DET --> EM
  EM --> ST
  EM -->|started_events| API
  API --> DED
  DED --> PG
  API --> WS
  WS --> UI
  UI -->|HTTPS + JWT| API
```

**Recommended startup order** (local or Docker):

1. **PostgreSQL** reachable (or Supabase pooler).  
2. **Redis** (ingestion queue + optional stats keys).  
3. **Backend** (`npm run migrate` then `npm run dev` / `start`).  
4. **Inference** (model weights on disk; `GET /health`).  
5. **Ingestion** (workers dequeue → call inference → `POST /api/violations`).  
6. **Frontend** (points `VITE_API_BASE_URL` at backend).

---

## Features and capabilities

| Area | Capability |
|------|------------|
| Detection | Custom `ppe_custom` / Ultralytics pipeline; configurable confidence |
| Compliance | Zone-level `required_ppe`; per-frame missing PPE labels |
| Evidence | Snapshot at violation start; MP4 + thumbnail after recording window |
| Multi-camera | Zone-scoped `zone_id`; cross-camera re-ID and same-camera drift thresholds |
| Dedupe | DB-backed anchor fingerprints + Hamming; advisory lock per `(zone, missing_ppe)` |
| Presence | Stale open violations auto-`resolved_at` after exit timeout (no ghost merge) |
| Auth | JWT + optional Google OAuth; internal HMAC header for ingestion |
| Ops | `scripts/` helpers, Docker Compose, Swagger `/api-docs` |

---

## PPE detection pipeline

1. **Ingestion** loads active cameras (`GET /api/camera…` with internal secret), reads RTSP (or file), encodes frames, enqueues **Bull** jobs on Redis.  
2. **Workers** `BRPOP` jobs, `POST` JPEG to **`/detect`** on inference with `camera_id`, `zone_id`, `required_ppe`, optional confidence threshold.  
3. **Inference** runs tracker + compliance; **`EventManager`** opens at most one **ViolationEvent** per track per camera, merges track splits by IoU + fingerprint, and applies **zone sessions** for cross-camera suppression of duplicate *opens*.  
4. On **snapshot success**, inference returns **`started_events`** → ingestion **`POST /api/violations`** with `event_id`, `identity_fingerprint`, etc.  
5. After recording, finalized events get media URLs; ingestion **`PATCH /api/violations/by-event/:event_id/media`**.

---

## Multi-camera synchronization and deduplication

**Inference (in-process):**

- Per-zone list of **`ZoneViolationSession`** entries (fingerprints anchors, `missing_sig`, owner camera, anchor `event_id`).  
- **Suppress** opening a *new* violation on camera B when an active (or post-finalize cooldown) session in the same zone already “owns” a visually similar person (`hamming` under `EVENT_CROSS_CAM_MAX_HAMMING`) with the same missing-PPE signature—unless it is the owner camera refreshing the same event.  
- Defaults tuned in `inference/api/main.py` / `.env` (`EVENT_ZONE_SESSION_IDLE_SEC`, etc.).

**Backend (authoritative for DB rows):**

- Transaction + **`pg_advisory_xact_lock(hashtext(zone_id), hashtext(missing_ppe_csv))`** serializes concurrent `POST /violations` for the same zone + violation type.  
- **`expireStaleOpenViolations`**: any still-open row with `last_seen_at` older than **`VIOLATION_ACTIVE_EXIT_TIMEOUT_SEC`** is auto-resolved so a **new entrant** is not merged into a ghost incident.  
- **Candidate selection**: unresolved rows with `last_seen_at` inside the same exit window.  
- **Hamming gates**: stricter **cluster** for generic cross-camera rows; **looser same-camera** cap when `camera_id` matches the row; optional **re-ID temporal** window with **looser re-ID Hamming** when only one concurrent open incident is ambiguous—**re-ID slack is disabled when multiple open rows exist** for the same zone + `missing_ppe` to avoid collapsing two people.

Configurable keys are documented in [Environment variables](#environment-variables).

---

## Violation lifecycle and deduplication flow

```mermaid
stateDiagram-v2
  [*] --> Open: POST /violations INSERT
  Open --> Extended: POST merges (200 extended)
  Open --> Resolved: PATCH review / user resolve
  Open --> AutoResolved: last_seen beyond exit timeout (next POST path)
  Extended --> Extended: further merges
  Extended --> Resolved: manual
  Extended --> AutoResolved: stale + expireStaleOpenViolations
  Resolved --> [*]
  AutoResolved --> [*]
```

```mermaid
sequenceDiagram
  participant Ing as Ingestion worker
  participant API as Backend API
  participant PG as PostgreSQL
  Ing->>API: POST /api/violations (X-Request-Id, internal secret)
  API->>PG: BEGIN
  API->>PG: pg_advisory_xact_lock(zone, missing_ppe)
  API->>PG: UPDATE stale OPEN rows (expireStaleOpenViolations)
  alt fingerprint matches open row
    API->>PG: UPDATE violation (last_seen, anchors, snapshot)
    API-->>Ing: 200 deduplicated + canonical_event_id
  else new incident
    API->>PG: INSERT violation … ON CONFLICT(event_id)
    API-->>Ing: 201 DTO
  end
  API->>PG: COMMIT
```

- **Open / extended**: `resolved_at IS NULL`; `last_seen_at` advances on merge.  
- **Auto-resolved**: system sets `resolved_at` (and `resolved_by` to internal service UUID when configured) when the row is stale—**not** a full state machine enum in DB today; see [Known limitations](#known-limitations).

---

## Tracking and identity matching strategy

- **Per-camera**: ByteTrack `person_id` + `EventManager` buffers (pre/post record).  
- **Identity fingerprint**: 64-bit dHash-style crop hash (`identity_fingerprint` hex + **`identity_fp_anchors`** JSON array on the violation row).  
- **Similarity**: Hamming distance; separate caps for cluster / same-camera / re-ID paths (`backend/src/services/violationDedupe.ts`).  
- **Not** full re-identification embeddings in this repo—tuning Hamming + timeouts + auto-expire is the practical balance.

---

## Backend architecture

- **Express 5** + `pg` pool, **JWT** auth, **Swagger** (`swagger-jsdoc`).  
- **Modules**: `routes/` → `controllers/` → `services/` (`violationDedupe`, `violationPresence`, `webhookDispatcher`), `middleware/validate.ts`, `middleware/requestId.ts`, `realtime/ws.ts`, `jobs/snapshotRetention.ts`.  
- **Startup**: `src/app.ts` imports **`config/validateEnv.ts`** (fail-fast), runs migrations, starts WebSocket server bound to HTTP server.  
- **Structured logs**: `src/lib/logger.ts` emits **JSON lines** (`level`, `ts`, `service`, `msg`, fields); `serializeError` for failures.

---

## Frontend / dashboard

- **Vite + React**; auth guard; pages: dashboard, violations, cameras, zones, analytics, settings.  
- **`VITE_API_BASE_URL`** must include `/api` suffix unless a reverse proxy strips it.  
- Optional **`VITE_WS_URL`** for live violation stream (see `.env.example`).

---

## Database structure overview

Canonical SQL migrations live under **`backend/src/db/migrations/`** (numeric prefix). Notable columns on **`violation`**:

| Column | Role |
|--------|------|
| `event_id` | Idempotency + media PATCH routing (unique when set) |
| `zone_id`, `missing_ppe` | Dedupe grouping |
| `identity_fingerprint`, `identity_fp_anchors` | Anchor set for Hamming merge |
| `last_seen_at` | Activity clock for exit window + auto-expire |
| `resolved_at`, `resolved_by` | Manual or system closure |

**Indexes**: partial index on open violations by zone + `missing_ppe` (see migration `0007`).

---

## Environment variables

Copy templates **never commit real `.env` files**:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp ingestion/.env.example ingestion/.env  
# Or run `scripts/bootstrap.sh` / `./scripts/start_all.sh` — merges any new keys from `*.env.example` without overwriting secrets.
cp inference/.env.example inference/.env
# Docker stack from repo root:
cp .env.docker.example .env
```

### Backend (`backend/.env.example`)

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` **or** `POSTGRES_*` | DB connectivity |
| `JWT_SECRET` | ≥16 chars |
| `PORT`, `CORS_ORIGINS`, `SWAGGER_SERVER_URL` | HTTP + API docs |
| `PPE_INTERNAL_API_SECRET` | Must match ingestion; ≥8 chars when set |
| `PPE_INTERNAL_SERVICE_USER_ID` | UUID for internal API + optional auto-resolve `resolved_by` |
| `INFERENCE_URL` | Health checks from backend |
| `VIOLATION_ACTIVE_EXIT_TIMEOUT_SEC` | Merge candidate window **and** stale-open auto-resolve threshold |
| `VIOLATION_CLUSTER_HAMMING_MAX` | Cross-camera strict cluster (default 30) |
| `VIOLATION_SAME_CAMERA_CLUSTER_HAMMING_MAX` | Optional; default cluster+8 |
| `VIOLATION_REID_TEMPORAL_SEC` | Seconds after `last_seen_at` for cross-camera re-ID (default 180; `0` disables) |
| `VIOLATION_REID_CLUSTER_HAMMING_MAX` | Optional; default max(same-cam cap, cluster+14) |
| `VIOLATION_FP_ANCHORS_CAP` | Max stored fingerprint anchors per violation (bounded at startup) |
| `VIOLATION_DEDUPE_WINDOW_SEC` | Legacy short-window hint (bounded 10–600 when set) |
| `VIOLATION_DEDUPE_HAMMING_MAX` | Legacy Hamming hint (bounded 0–64 when set) |
| `VIOLATION_MERGE_SINGLE_ACTIVE_IN_ZONE` | `1` only for single-occupant zones (unsafe with multiple people) |
| `VIOLATION_LOG_DEDUPE` | `1` → structured log on merge |

Validation of numeric ranges occurs in **`backend/src/config/validateEnv.ts`** at process start. Typed reads for violation tuning live in **`backend/src/config/violationEnv.ts`** (re-exported from `services/violationDedupe.ts` for callers). Non-violation helpers such as **`backend/src/config/runtime.ts`** (`inferenceServiceUrl`) keep `process.env` access localized.

### Ingestion (`ingestion/.env.example`)

| Variable | Purpose |
|----------|---------|
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | Queue |
| `INFERENCE_URL`, `BACKEND_URL` | HTTP targets |
| `PPE_INTERNAL_API_SECRET` | Same as backend; **≥8 characters** (validated in `config/settings.py`) |
| `VIDEO_SOURCE`, `FRAME_QUEUE_NAME`, worker tuning | Pipeline throughput |
| `LOG_LEVEL`, `LOG_FORMAT` | `LOG_FORMAT=json` for one JSON line per log record |
| `INGESTION_LOG_BACKEND_DEDUPE` | `true` / `1` — structured log when backend extends a violation (see `config/settings.py`) |
| `RTSP_PROBE_TIMEOUT_SEC` | `ffprobe` reachability timeout (default **10**) |
| `RTSP_FRAME_TIMEOUT_SEC` | No-frame watchdog per ffmpeg session (default **30**) |
| `RTSP_RECONNECT_MAX_DELAY_SEC` | Cap on exponential reconnect backoff (default **60**) |
| `CONNECTION_REPORT_DEBOUNCE_SEC` | Debounce for connection reports to backend (default **5**) |
| `WORKER_IDLE_POLL_SEC` | Worker sleep when pipeline idle (default **2**) |

Numeric URL/timeouts and queue-depth fields use **Pydantic `Field` bounds** at settings load (see `ingestion/config/settings.py`). Omitted or invalid connectivity values fall back to defaults and are **logged at ingestion startup** (no secrets).

At startup, ingestion logs: `connectivity config: rtsp_probe_timeout_sec=…` etc.

### Inference (`inference/.env.example`)

| Variable | Purpose |
|----------|---------|
| `MODEL_CLASS`, `MODEL_CHECKPOINT` | Weights path (see below) |
| `INFERENCE_CORS_ORIGINS` | Allowed browser origins for tools |
| `EVENT_*` | Recording + zone-session dedupe tuning (loaded in **`inference/core/recording_env.py`**; invalid values **fail process start**) |
| `CAMERA_*_URL` | RTSP for local test scripts (placeholders only in repo) |

### Frontend (`frontend/.env.example`)

| Variable | Purpose |
|----------|---------|
| `VITE_API_BASE_URL` | Backend REST base |
| `VITE_WS_URL` | Optional WebSocket URL for live violations (`src/lib/realtime.ts`) |
| `VITE_GOOGLE_*` | Optional OAuth |

---

## Installation and local development

Prerequisites: **Node 22+**, **Python 3.11+**, **Redis**, **PostgreSQL** (or Supabase URI), FFmpeg (for RTSP in OpenCV paths).

```bash
# Install JS deps
(cd backend && npm ci)
(cd frontend && npm ci)

# Python venvs (optional per package)
python3 -m venv inference/.venv && . inference/.venv/bin/activate && pip install -r inference/requirements.txt

# Configure env files (see above)
```

**Database migrations** (from `backend/`):

```bash
npm run migrate
```

**Operational scripts** (recommended):

```bash
./scripts/bootstrap.sh
./scripts/start_all.sh
./scripts/status_all.sh
./scripts/logs.sh
./scripts/stop_all.sh
./scripts/dev start
```

---

## Production deployment

- Inject secrets via **secret manager** or orchestrator env—**not** baked into images.  
- Pair **`PPE_INTERNAL_API_SECRET`** on backend + ingestion in the same release.  
- Align **CORS** + **`INFERENCE_CORS_ORIGINS`** + browser origins.  
- Run **`npm run migrate`** before rolling new backend revision.  
- Smoke: login, list violations, WebSocket connect, one ingestion job processed.

---

## Docker

See **`docker-compose.yml`** and **`docker/README.md`**. Compose wires Redis, backend, inference, ingestion, and frontend. Generate root **`.env`** from your real **`backend/.env`**:

```bash
./scripts/generate-docker-env.sh
docker compose up --build -d
```

UI `http://localhost:8080` · API `http://localhost:3000/api`

---

## RTSP and camera configuration

- Prefer storing **RTSP URLs on `camera` rows** in Postgres (ingestion `VIDEO_SOURCE=rtsp` with empty `RTSP_URL`).  
- **Seed script** `backend/scripts/seedPipelineCameras.ts` uses **non-routable placeholders** unless `SEED_RTSP_CAMERA_1` / `SEED_RTSP_CAMERA_2` are set—**no credentials in source**.  
- Test helpers `inference/test_camera.py` and `test_rtsp_cameras.py` use the same placeholder policy.

### Camera connection status lifecycle

Ingestion probes each RTSP URL (`ffprobe`) before starting `ffmpeg`, watches for frame timeouts, and reports health to the backend (`POST /api/system/cameras/connection-report`, internal secret). The API stores:

| Field | Meaning |
|-------|---------|
| `connection_status` | `connected`, `disconnected`, `unreachable`, or `unknown` (stream health from ingestion) |
| `status` | Admin lifecycle: `active`, `inactive`, `error` |
| `display_status` | UI summary: `connected`, `disconnected`, `inactive`, `error` |

**Rules:** admin `inactive` always shows inactive. `unreachable` after repeated probe failures sets admin `error` until the stream recovers (`connected` clears `error` → `active`). WebSocket event **`camera.updated`** pushes row updates to the dashboard.

### Pipeline idle behaviour

When **no** configured active camera has `connection_status = connected`:

1. Ingestion sets Redis `ppe:pipeline:idle=1` and stops enqueueing useful work (RTSP readers backoff with capped exponential delay — no tight reconnect loops).  
2. Inference **workers** poll Redis and sleep (`WORKER_IDLE_POLL_SEC`, default 2s) instead of calling `/detect`.  
3. Heartbeat meta includes `pipeline_idle: true`; **`GET /api/system/status`** sets `live_pipeline_ok=false` until a camera reconnects.

File/webcam modes (`VIDEO_SOURCE=file|webcam`) keep the pipeline active for dev.

### Offline video file analysis (dashboard)

Route **`/video-analysis`** (navbar: **Video scan**) — separate from live **Cameras** / CCTV. Upload a clip in the browser or submit a path readable on the API host (`POST /api/video/analyze`). Both modes sample frames and call inference **`POST /detect`** with the same `DetectResponse` schema; results are shown in the UI without writing to the live violation ingestion path unless you wire that separately.

Frontend: set **`VITE_INFERENCE_URL`** for browser upload mode (CORS). Backend path mode: **`VIDEO_ANALYZE_ALLOWED_ROOTS`** and **ffmpeg** on the API host.

Progressive processing: upload mode posts each sampled frame to **`POST /api/video/process-frame`**; server path uses **`POST /api/video/analyze/stream`** (SSE). Violations are ingested via the same rules as ingestion (`backend/src/lib/violationIngest.ts` → internal **`POST /api/violations`**), so rows appear on the dashboard. Env: **`VIDEO_DETECT_TIMEOUT_MS`** (default 10s), **`VIDEO_DETECT_RETRIES`** (default 2), **`VIDEO_ANALYZE_MAX_FRAMES`** (default 600).

### Ingestion env (connectivity)

| Variable | Default | Purpose |
|----------|---------|---------|
| `RTSP_PROBE_TIMEOUT_SEC` | 10 | `ffprobe` reachability timeout |
| `RTSP_FRAME_TIMEOUT_SEC` | 30 | No-frame watchdog per ffmpeg session |
| `RTSP_RECONNECT_MAX_DELAY_SEC` | 60 | Cap on exponential reconnect backoff |
| `CONNECTION_REPORT_DEBOUNCE_SEC` | 5 | Batch connection reports to backend |
| `WORKER_IDLE_POLL_SEC` | 2 | Sleep when pipeline idle |

Copy from `ingestion/.env.example` or rely on defaults; Docker Compose passes the same keys via `.env` / `.env.docker.example`.

### Troubleshooting cameras

- **Live badge off, cameras “active” but disconnected:** RTSP URL wrong, firewall, or NVR offline — check ingestion logs for `RTSP probe failed` / `No frames within timeout`.  
- **Pipeline idle but camera should work:** ensure camera has `zone_id`, zone `is_active`, and `status=active`; run migration `0013_camera_connection_status.sql`.  
- **High CPU with no cameras:** confirm `ppe:pipeline:idle` is `1` in Redis and workers log idle sleeps; verify `VIDEO_SOURCE=rtsp` in production.

---

## AI model setup and weights

- Place checkpoint file referenced by **`MODEL_CHECKPOINT`** (e.g. `model.pt` in `inference/`).  
- **`.gitignore`** excludes `inference/*.pt` to avoid committing large binaries.  
- `MODEL_CLASS=ppe_custom` loads the custom head described in `inference/ppe_custom/`.

---

## Redis and PostgreSQL

- **Redis**: Bull queue for frame jobs; optional counters (e.g. dedupe stats).  
- **PostgreSQL**: all relational data; use **`DATABASE_URL`** (SSL params as needed for Supabase).

---

## API documentation and WebSockets

- **Swagger UI**: `/api-docs` (server URL from `SWAGGER_SERVER_URL`).  
- **REST**: `/api/violations`, `/api/cameras`, `/api/zones`, `/api/auth`, …  
- **WebSocket**: `/ws/violations?token=<JWT>` — events `violation.created`, `violation.updated`, `camera.updated`.

### Example: merge response (`POST /api/violations`)

When deduplicated + extended:

```json
{
  "deduplicated": true,
  "extended": true,
  "canonical_event_id": "57ddbb6c17ce493485546f677fb981bf",
  "violation": { "...row..." }
}
```

### Example: create (`201`)

Returns full violation DTO including `event_id`, `identity_fp_anchors`, `last_seen_at`.

---

## Security considerations

- **Never commit** `.env`; templates only in `*.env.example`.  
- Rotate **`JWT_SECRET`**, **`PPE_INTERNAL_API_SECRET`**, DB passwords, Supabase keys, RTSP credentials if exposed.  
- **Internal routes** require `x-ppe-internal-api-secret` header matching backend.  
- Review **CORS** and **rate limits** (`RATE_LIMIT_AUTH_*`) for production exposure.

---

## Logging and monitoring

- **Backend**: JSON lines via `logStructured` (`service: ppe-backend`, `msg`, arbitrary fields). **`serializeError`** adds `err_message` / `err_stack` on failure paths. Every HTTP request gets **`X-Request-Id`** (echoed on the response); send your own header to correlate with upstream logs. Violation dedupe tracing: set **`VIOLATION_LOG_DEDUPE=1`** — logs include `request_id`, `zone_id`, `camera_id`, `target_violation_id`, `incoming_event_id`, `canonical_event_id`, `open_candidate_count`, `merge_single_active_zone`.  
- **Ingestion / inference**: `utils/logger.py` and `core/logger.py` support `LOG_FORMAT=json` with one JSON object per line (`ts`, `level`, `service` as `ppe-ingestion` or `ppe-inference`, `logger`, `msg`). Optional structured fields use logging `extra={"ppe_fields": {…}}` (merged into the JSON payload). When `exc_info` is present, **`err`** holds a truncated stack string.  
- **Ingestion → backend correlation**: each internal `POST` / `PATCH` to the backend adds **`X-Request-Id`** (UUID). Optional **`INGESTION_LOG_BACKEND_DEDUPE=1`** emits `ingestion_backend_violation_dedupe` with `shadow_event_id`, `canonical_event_id`, `camera_id`, `zone_id`.  
- **Inference**: HTTP middleware assigns/propagates **`X-Request-Id`**; startup logs **`inference_startup_config`** with non-secret tuning (`ppe_fields.config`).  
- **Health**: `GET /api/health` (backend DB), `GET /health` (inference), ingestion heartbeat row for **`GET /api/system/status`**.

### Frontend configuration

- Reads are centralized in **`frontend/src/config/runtimeEnv.ts`** (`apiBaseUrl`, `websocketBaseUrl()`, `collectDevEnvIssues()`, dev-only `logDevEnvHintsOnce()` from `main.tsx`) used by `lib/api.ts` and `lib/realtime.ts`.

---

## Troubleshooting

| Symptom | Check |
|---------|--------|
| Ingestion idle | Redis up? `BACKEND_URL` + secret? Inference `/health`? |
| Duplicate violations | Exit timeout + Hamming envs; ensure backend restarted after env change |
| WebSocket 403 | JWT role admin/supervisor; URL matches deployment |
| DB SSL errors | `DATABASE_SSL` / pooler host per Supabase docs |
| Model load failure | `MODEL_CHECKPOINT` path, `TORCH_*` env per `inference/.env.example` |

### Debugging duplicate incidents

1. Confirm **`zone_id`** is present on ingestion → backend violation posts (zoneless path has weaker dedupe).  
2. Enable **`VIOLATION_LOG_DEDUPE=1`** and **`INGESTION_LOG_BACKEND_DEDUPE=true`** (or `1`); correlate **`X-Request-Id`** between ingestion logs and backend JSON lines.  
3. Inspect **`GET /api/system/status`** → `violation_dedupe` for effective Hamming / exit-timeout values.  
4. If ghosts persist, **lower** `VIOLATION_ACTIVE_EXIT_TIMEOUT_SEC` cautiously (too low splits one long incident).  
5. If two people merge, **tighten** `VIOLATION_CLUSTER_HAMMING_MAX` / set **`VIOLATION_REID_TEMPORAL_SEC=0`** and keep **`VIOLATION_MERGE_SINGLE_ACTIVE_IN_ZONE=0`** unless the zone is truly single-occupant.

### Example deployment topology (single region)

```
[Cameras RTSP] → [Ingestion] → Redis → [Ingestion workers] → [Inference]
                                      ↓
                            [Backend + PostgreSQL]
                                      ↓
                            [Frontend + WebSocket clients]
```

---

## Performance and scaling

- Scale **ingestion workers** (`WORKER_CONCURRENCY`) horizontally; each needs Redis + inference reachability.  
- **Inference**: serialize per-camera detect internally; different cameras parallel.  
- **Backend**: pool size `PG_POOL_MAX`; advisory locks serialize per zone+missing set only.  
- Consider **read replicas** for analytics-heavy dashboards (not built-in).

---

## Folder structure

```
backend/          Node API, migrations, seed scripts
frontend/         Vite React UI
ingestion/        Redis consumers + RTSP readers
inference/        FastAPI + models + EventManager
shared/           Shared TypeScript DTOs (imported by backend + frontend)
scripts/          Local orchestration helpers
docker/           Extra Docker notes
```

---

## Example requests and responses

**Internal violation create** (ingestion):

```http
POST /api/violations HTTP/1.1
Content-Type: application/json
x-ppe-internal-api-secret: <same as backend>
X-Request-Id: <optional; echoed if omitted backend generates>

{
  "event_id": "619e0584ae864a4a8557f8e37816a224",
  "camera_id": "00000000-0000-4000-a002-000000000002",
  "zone_id": "aabfe531-ae88-4ca1-b8ea-5e9ff9f4ad2d",
  "missing_ppe": ["helmet", "vest"],
  "snapshot_url": "https://.../start.jpg",
  "confidence": 0.83,
  "identity_fingerprint": "cc666a0400000006"
}
```

**Media patch**:

```http
PATCH /api/violations/by-event/:event_id/media
```

---

## Testing

```bash
(cd backend && npm test)
(cd frontend && npm test)   # if configured
(cd ingestion && pytest)
(cd inference && pytest)
```

---

## Known limitations

- **No MySQL** driver or schema—Postgres only.  
- **Identity** is dHash-class 64-bit similarity, not learned re-ID embeddings.  
- **Violation “states”** are inferred from `resolved_at` / activity timestamps—no separate `ACTIVE|EXITED` enum column yet.  
- **DTO duplication**: `shared/dto.ts` vs `frontend/src/types` may overlap; consolidate gradually.

---

## Future improvements

- Explicit **`violation_state`** enum + migration.  
- Central **config module** (typed) per service; optional **Zod** / **pydantic-settings** everywhere.  
- **Prometheus** metrics + trace IDs across ingestion ↔ inference ↔ backend.  
- **E2E** tests with Testcontainers (Postgres + Redis).  
- **Embedding**-based re-ID plugin behind feature flag.

---

## Operator runbook (short)

**Typical startup order**

1. **PostgreSQL** reachable with `DATABASE_URL` or `POSTGRES_*` (backend runs migrations on boot).  
2. **Redis** for ingestion frame queue.  
3. **Backend** (`npm run dev` / `node dist/…`) — wait for `database_connected` / `migrations_complete` in logs.  
4. **Inference** (`uvicorn` on `:8000`) — `GET /health` OK.  
5. **Ingestion** — confirm `GET /api/system/status` shows workers healthy once heartbeat runs.

**When violations look “wrong”**

1. Enable **`VIOLATION_LOG_DEDUPE=1`** on backend and **`INGESTION_LOG_BACKEND_DEDUPE=1`** on ingestion; grep JSON lines for `violation_dedupe_extended` / `ingestion_backend_violation_dedupe`.  
2. Compare **`X-Request-Id`** on ingestion → backend pairs.  
3. Tune **`VIOLATION_ACTIVE_EXIT_TIMEOUT_SEC`** (ghost prevention) and Hamming envs (`README` env tables); restart all writers after changes.

**Migrations**

- Apply via backend startup or `backend` migrate script; new installs must run through **`0007_violation_active_incident.sql`** before relying on `last_seen_at` / anchor dedupe.

---

## Repository hygiene notes

### SAFE-TO-REMOVE (this audit)

| Candidate | Status |
|-----------|--------|
| `asyncio-mqtt` (ingestion requirements) | **Removed** — unused import. |
| `ingestion/logging_config.py` | **Removed earlier** — duplicate logger. |
| `scripts/perf/*`, `scripts/test_e2e.sh`, `inference/test_*.py` (non-pytest) | **Keep until confirmed** — may be local demos. |
| Duplicate DTOs (`shared/dto.ts` vs `frontend/src/types`) | **Do not delete yet** — refactor with import rewiring. |

**Removed in recent passes (safe)**

- **`ingestion/logging_config.py`** — duplicate of `utils/logger.py` (imports consolidated).  
- **`asyncio-mqtt`** from **`ingestion/requirements.txt`** — no code imported it (was a placeholder).

**Reviewed but not deleted (ambiguous / operator tooling)**

- **`inference/cameraStream.py`**, **`inference/test_camera.py`**, **`scripts/perf/*.py`**, **`scripts/test_e2e.sh`** — local utilities; confirm your team does not rely on them before removal.  
- **`shared/dto.ts` vs `frontend/src/types`** — overlap called out under [Known limitations](#known-limitations); consolidation is a separate refactor.

---

## Assumptions made in this documentation

- Deployment target is **Supabase Postgres** or compatible Postgres 14+.  
- **Single logical region** per stack unless you add multi-region replication yourself.  
- **Internal service user** row exists if you set `PPE_INTERNAL_SERVICE_USER_ID` for auto-resolve attribution.  
- **Swagger** route is acceptable in production behind auth gateway or disabled by policy.  
- **Ingestion** `PPE_INTERNAL_API_SECRET` minimum length (8) matches backend validation so operators see consistent errors.  
- **Inference** `EVENT_*` / recording numerics: when set, invalid values cause **immediate startup failure** (no silent clamp to defaults).

---

## DevOps quick reference (scripts)

```bash
./scripts/bootstrap.sh
./scripts/start_all.sh
./scripts/status_all.sh
./scripts/logs.sh
./scripts/stop_all.sh
./scripts/stop_all.sh --all
./scripts/dev start
```

---

## Documentation added / updated (this pass)

| Artifact | Description |
|----------|-------------|
| `README.md` | Dedupe debug workflow, topology, SAFE-TO-REMOVE table, config pointers |
| `backend/src/config/violationEnv.ts` | Typed violation/dedupe env getters |
| `backend/src/config/runtime.ts` | `inferenceServiceUrl()` |
| `backend/src/config/validateEnv.ts` | Bounds + merge-single startup warn |
| `backend/src/lib/logger.ts` | JSON lines + `serializeError` |
| `backend/src/app.ts` | Request id middleware; `/api/health` includes `service`, `uptime_sec` |
| `backend/src/controllers/violationController.ts` | `violationLogDedupeEnabled`, multi-open + merge-single warn, no-zone doc |
| `backend/src/controllers/systemController.ts` | Uses `inferenceServiceUrl` |
| `backend/src/middleware/requestId.ts` | `X-Request-Id` |
| `backend/src/types/express-augment.d.ts` | `Request.requestId` |
| `backend/src/services/violationDedupe.ts` | Re-exports env; dedupe docstrings |
| `backend/src/services/violationPresence.ts` | Auto-resolve + transaction-order docs |
| `ingestion/config/settings.py` | `ingestion_log_backend_dedupe` + existing bounds |
| `ingestion/workers/inference_worker.py` | Uses `settings.ingestion_log_backend_dedupe` |
| `ingestion/utils/logger.py` | JSON + `log_with_fields` |
| `ingestion/requirements.txt` | Removed `asyncio-mqtt` |
| `inference/core/recording_env.py` | `EVENT_*` / recording env load |
| `inference/api/main.py` | Imports `recording_env` |
| `inference/core/env_util.py` | Shared `require_env` |
| `inference/core/logger.py` | JSON + `err` |
| `inference/core/events.py` | Zone / EventManager docs |
| `inference/detectors/ultralytics_detector.py` | Confidence range |
| `frontend/src/config/runtimeEnv.ts` | `collectDevEnvIssues`, `logDevEnvHintsOnce` |
| `frontend/src/main.tsx` | Dev hints |
| `frontend/src/lib/api.ts`, `realtime.ts` | `runtimeEnv` |

**No git commits, pushes, stashes, or history rewrites were performed** (per your instructions).
