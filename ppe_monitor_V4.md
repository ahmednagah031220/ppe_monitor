# 🦺 PPE Compliance Monitoring System

## 📌 Overview

This project is a **production-grade AI-powered safety monitoring system** that detects Personal Protective Equipment (PPE) compliance in real-time using computer vision.

The system processes:

- RTSP camera streams
- Image uploads

And outputs:

- PPE violations with snapshot evidence
- Real-time alerts
- Analytics dashboard
- Stored evidence (snapshots in Supabase Storage)

---

# 🏗 System Architecture

## High-Level Flow

```
Cameras / Images
      ↓
Ingestion Service (Python)   ← RTSP stream handling, frame extraction at camera FPS
      ↓
Inference Service (Python)  ← HTTP POST /detect; CV model, returns JSON
      ↓
Backend (Express)            ← POST /violations (JWT or internal HMAC/secret for workers)
      ↓
Supabase (PostgreSQL + Storage)  ← violation rows + snapshot URLs
      ↓
Vite + React dashboard       ← REST + WebSocket (/ws/violations) for live events
```

**As implemented (2026):** Ingestion calls inference over **HTTP** (not gRPC). There is **no BullMQ** frame queue in the main path—ingestion runs workers that pull camera config from the API and post frames to inference, then file violations. **Redis** in Compose is optional/used for ingestion-side coordination as configured, not as the “frame job queue” from early drafts. A **BullMQ** + Redis design remains a valid future scale-out if you need backpressure and horizontal workers.

---

# 🧱 Tech Stack (as implemented)

## Backend

- Express 5 (TypeScript)
- REST + **WebSocket** (`ws`) for violation broadcasts
- JWT auth; optional **internal API secret** for ingestion (`X-PPE-Internal-Api-Secret`)
- **`express-rate-limit`** on public auth routes (per-IP; tunable via env)

## Frontend

- **Vite 6** + **React 19** (not Next.js)
- TypeScript, Tailwind CSS, shadcn-style UI, Recharts

## AI / CV

- Python 3.10+
- **FastAPI** — `POST /detect` (multipart image)
- Pluggable `PPEDetector` (e.g. YOLOv8)
- **Supabase Storage** upload via **HTTPS** in Python (`inference/core/storage.py`), not gRPC

## Database & Storage

- **Supabase** or any PostgreSQL 14+ (connection via `DATABASE_URL` or `POSTGRES_*` in the backend)
- Supabase Storage for violation snapshot objects

## DevOps

- Docker + Docker Compose (see repo `docker-compose.yml`; **DB is typically Supabase online**, not a Postgres container)
- Optional: Certbot (HTTPS) in production

## Queue (optional / not core path)

- Redis 7 (Compose service) for ingestion/locking patterns as needed — **not** the primary architecture doc line for “every frame on BullMQ” (that was a design alternative).

---

# 📁 Project Structure

```
ppe_monitor/
│
├── backend/                  # Express API server
├── frontend/                 # Vite + React SPA
├── inference/                # Python FastAPI + CV model
├── ingestion/                # RTSP stream handling, workers
├── docker-compose.yml
└── README.md
```

> **Types:** A shared `shared/` workspace package is **recommended** but not yet in the tree; DTOs are duplicated between backend and frontend today.

---

# 🧠 Backend (Express)

## Structure (already done — review before proceeding)

```
backend/
│
├── Dockerfile
├── package.json
├── package-lock.json
├── src
│   ├── app.ts
│   ├── config
│   │   └── db.ts
│   ├── controllers
│   │   ├── adminControllers.ts
│   │   ├── authController.ts
│   │   ├── cameraController.ts
│   │   ├── violationController.ts
│   │   └── zoneController.ts
│   ├── middleware
│   │   └── auth.ts              ← JWT validation middleware
│   └── routes
│       ├── auth.ts
│       ├── camera.ts
│       ├── user.ts
│       ├── violation.ts
│       └── zone.ts
└── tsconfig.json
```

## Responsibilities

- Handle REST API requests
- Validate and persist violation events
- Communicate with inference only indirectly (ingestion and tests call **HTTP** `POST /detect` on the inference service)
- Store data in Supabase (PostgreSQL + Storage)
- Push real-time updates via **WebSocket** to authenticated dashboard clients

## API Endpoints

> Base path: `/api` — Default dev API: `http://localhost:3000/api` (or `PORT` in `.env`). The SPA in dev is usually Vite on **5173**; Dockerized UI is often **8080** (see `docker-compose.yml`).

### Auth

| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| `POST` | `/auth/login` | Authenticate user, returns JWT | Public |
| `POST` | `/auth/logout` | Invalidate current session token | 🔒 Any |
| `GET` | `/auth/me` | Get authenticated user's profile | 🔒 Any |

### Cameras

| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| `POST` | `/cameras` | Register a new camera in a zone | 🔒 Admin |
| `GET` | `/cameras` | List all cameras — filter by `zone_id`, `status` | 🔒 Any |
| `GET` | `/cameras/:id` | Get single camera detail | 🔒 Any |
| `PUT` | `/cameras/:id` | Update camera settings (`name`, `rtsp_url`, `inference_fps`, `status`) | 🔒 Admin |
| `DELETE` | `/cameras/:id` | Remove camera (violations retain `camera_id: null`) | 🔒 Admin |

### Users

| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| `POST` | `/users` | Create supervisor account — sets `force_password_change: true` | 🔒 Admin |
| `GET` | `/users` | List all users — filter by `role`, `is_active` | 🔒 Admin |
| `GET` | `/users/:id` | Get user profile — supervisors can only fetch their own | 🔒 Any |
| `PUT` | `/users/:id` | Update `full_name`, `is_active` (prefer soft delete over DELETE) | 🔒 Admin |
| `DELETE` | `/users/:id` | Hard delete user — use `is_active: false` to preserve audit trail | 🔒 Admin |

### Violations

| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| `POST` | `/violations` | Create violation (called by compliance engine or manually) | 🔒 Any |
| `GET` | `/violations` | Paginated list — filter by `camera_id`, `zone_id`, `missing_ppe`, `resolved`, `from`, `to`; supports `page` + `limit` | 🔒 Any |
| `GET` | `/violations/analytics` | Aggregated stats — `days` = 1–90, calendar window ending **today** (server `CURRENT_DATE`); returns `by_day`, `by_ppe`, `summary` (compliance = resolved / total) | 🔒 Any |
| `GET` | `/violations/:id` | Get full violation detail including `snapshot_url` | 🔒 Any |
| `PATCH` | `/violations` | Bulk review — confirm or dismiss violations by ID array | 🔒 Any |
| `DELETE` | `/violations/:id` | Permanently delete violation + snapshot — prefer resolve workflow | 🔒 Admin |

### Zones

| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| `POST` | `/zones` | Create zone with `required_ppe` list | 🔒 Admin |
| `GET` | `/zones` | List all zones — filter by `is_active` | 🔒 Any |
| `GET` | `/zones/:id` | Get zone detail | 🔒 Any |
| `PUT` | `/zones/:id` | Update zone name, description, `required_ppe`, `is_active` | 🔒 Admin |
| `DELETE` | `/zones/:id` | Remove zone (cameras retain `zone_id: null`) | 🔒 Admin |

### Request / Response notes

- All endpoints return `application/json`
- Auth header: `Authorization: Bearer <token>`
- Validation errors return `400` with `{ "error": "<message>" }`
- Permission errors return `403` with `{ "error": "Insufficient permissions" }`
- Not found returns `404` with `{ "error": "<resource> not found" }`
- Successful deletes return `204` with no body
- `GET /violations` response envelope: `{ data: [...], total, page, limit }`

---

# 🧠 Inference Service (Python)

## Responsibilities

- Accept frames via **REST** (`POST /detect`, multipart)
- Run detections using a pluggable CV model
- Return structured JSON results
- Upload violation snapshots to Supabase Storage via **REST** (signed upload URL pattern in `inference/core/storage.py`)

## Endpoint

```
POST /detect
Content-Type: multipart/form-data

Body:
  - frame: image file (JPEG/PNG)
  - camera_id: string
  - timestamp: ISO8601 string
```

## Response Schema

```json
{
  "camera_id": "uuid",
  "timestamp": "2024-01-01T00:00:00Z",
  "detections": [
    {
      "person_id": "track_1",
      "bbox": [x, y, w, h],
      "ppe_status": {
        "helmet": true,
        "vest": false,
        "gloves": true
      },
      "violation": true,
      "missing_ppe": ["vest"],
      "confidence": 0.92
    }
  ],
  "snapshot_url": "https://supabase.../snapshot.jpg"
}
```

> ⚠️ The model interface should be **pluggable** — define an abstract base class so different CV models (YOLOv8, custom, etc.) can be swapped without touching the service logic.

---

# 🗃️ Database

> ⚠️ **The Zone, Camera, and Violation SQL blocks in the original spec are copy-pasted incorrectly — they all contain the `User` table DDL. The correct schemas are defined below.**

## User

```sql
CREATE TABLE public.user (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name               VARCHAR(120) NOT NULL,
  email                   VARCHAR(255) NOT NULL UNIQUE,
  password_hash           TEXT NOT NULL,
  role                    VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'supervisor')),
  is_active               BOOLEAN NOT NULL DEFAULT true,
  force_password_change   BOOLEAN NOT NULL DEFAULT false,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_role ON public.user (role);
```

## Zone

```sql
CREATE TABLE public.zone (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(120) NOT NULL,
  description TEXT,
  required_ppe TEXT[] NOT NULL DEFAULT '{}',   -- e.g. ['helmet', 'vest']
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Camera

```sql
CREATE TABLE public.camera (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id       UUID REFERENCES public.zone(id) ON DELETE SET NULL,
  name          VARCHAR(120) NOT NULL,
  rtsp_url      TEXT,                             -- null for image-upload-only cameras
  inference_fps SMALLINT NOT NULL DEFAULT 1
                  CHECK (inference_fps BETWEEN 1 AND 5),
  status        VARCHAR(20) NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'inactive', 'error')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_camera_zone ON public.camera (zone_id);
```

## Violation

```sql
CREATE TABLE public.violation (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_id             UUID REFERENCES public.camera(id) ON DELETE SET NULL,
  zone_id               UUID REFERENCES public.zone(id) ON DELETE SET NULL,
  missing_ppe           TEXT[] NOT NULL,                 -- e.g. ['vest', 'gloves']
  snapshot_url          TEXT,                            -- Supabase Storage URL; set to NULL after retention window
  snapshot_locked       BOOLEAN NOT NULL DEFAULT false,  -- exempt from nightly pruning (e.g. active investigation)
  snapshot_expires_at   TIMESTAMPTZ GENERATED ALWAYS AS (detected_at + INTERVAL '90 days') STORED,
  confidence            NUMERIC(4,3),                    -- 0.000–1.000
  detected_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at           TIMESTAMPTZ,
  resolved_by           UUID REFERENCES public.user(id)
);

CREATE INDEX idx_violation_camera    ON public.violation (camera_id);
CREATE INDEX idx_violation_zone      ON public.violation (zone_id);
CREATE INDEX idx_violation_detected  ON public.violation (detected_at DESC);
CREATE INDEX idx_violation_expires   ON public.violation (snapshot_expires_at)
  WHERE snapshot_url IS NOT NULL AND snapshot_locked = false;
```

---

# 🖥️ Frontend (Vite + React)

## Pages

| Route | Access | Description |
|-------|--------|-------------|
| `/login` | Public | JWT login; only admins and supervisor accounts (created by admin) |
| `/` (index) | All | Summary stats, recent violations feed, quick-glance KPIs, charts (API-backed) |
| `/violations` | All | Paginated violations log with filters: camera, zone, time range, PPE type, resolution status |
| `/cameras` | Admin only | Add / edit / remove cameras; view live status per camera |
| `/analytics` | All | Detailed charts — violations over time, per zone, per PPE type |
| `/settings/users` | Admin only | Create / deactivate supervisors, reset passwords |

## Key Components

- **Real-time violations feed** — WebSocket subscription to new violations; toast notifications
- **Violations table** — server-side pagination + filtering
- **Charts** (Recharts)
  - Violations per day (bar chart)
  - Violations by zone (pie/donut chart)
  - Violations by PPE type (horizontal bar)
- **Snapshot viewer** — modal with annotated snapshot image per violation
- **Camera status badges** — active / inactive / error indicator

## State Management

- Use React Context or Zustand for auth state
- Use SWR or React Query for data fetching + cache invalidation on WebSocket events

---

# 🔄 Data Flow (running system)

```
Camera (RTSP)
  → Ingestion Service         ← frame extraction at configurable FPS per camera
  → Inference Service (HTTP)  ← /detect, CV model, snapshot upload to Storage
  → Backend (Express)         ← POST /violations (ingestion) + optional manual entry
  → Supabase DB + Storage
  → WebSocket broadcast       ← new violation events
  → Frontend (Vite SPA)        ← list refresh / toasts; dashboard charts from GET /violations/analytics
```

---

# 🐳 Docker Architecture

## Services (from `docker-compose.yml`; adjust with env)

| Service | Publish (default) | Notes |
|---------|--------------------|--------|
| `backend` | **3000** | Express API, `/api/health` |
| `frontend` | **8080** → nginx **80** | Static SPA; build arg `VITE_API_BASE_URL` |
| `inference` | **8000** | FastAPI |
| `ingestion` | — | No public port; uses `BACKEND_URL`, `INFERENCE_URL` |
| `redis` | **6379** (optional) | Ingestion / caching — not “BullMQ for every frame” in the current app |

## Notes

- All services use an internal Docker network
- Only `backend`, `frontend` (and optionally `inference` for debug) are published by default; bind Redis carefully in production
- **PostgreSQL** is usually **Supabase** (set `DATABASE_URL`); local Postgres in Compose is not required
- Use `.env` per service; never commit secrets

---

# 🔐 Security

| Item | Status in repo |
|------|----------------|
| **JWT** | Access token in `Authorization: Bearer` (add refresh/rotation in production) |
| **RBAC** | `admin` vs `supervisor` in `authorize()` middleware |
| **HTTPS** | Use reverse proxy / Certbot in production |
| **Rate limiting** | **`express-rate-limit`** on `POST` auth routes (per-IP). Env: `RATE_LIMIT_AUTH_WINDOW_MS`, `RATE_LIMIT_AUTH_STRICT_MAX` (e.g. login, Google, reset), `RATE_LIMIT_AUTH_WRITE_MAX` (e.g. change-password, logout) |
| **Input validation (Zod)** | Not yet applied globally; **recommended** for request bodies |
| **Supabase RLS** | **Not** defined in this repo; app uses service role / backend only — add RLS for direct client access if ever enabled |
| **RTSP at rest** | Store secrets encrypted or in a vault — **not** implemented in schema beyond plain `rtsp_url` |
| **Internal ingestion** | `PPE_INTERNAL_API_SECRET` on selected routes + timing-safe compare — see `authenticateJwtOrInternalApiSecret` |

---

# 🧪 MVP Definition

## MUST HAVE

- [x] Image upload detection (`POST /detect` on inference service)
- [x] Basic violation detection (helmet, vest, gloves, goggles, boots via YOLOv8-class pipeline)
- [x] RTSP live stream detection at configurable FPS per camera
- [x] Violations stored with snapshots (`POST /violations`)
- [x] Violation review workflow — confirm or dismiss (`PATCH /violations` bulk and per-id)
- [x] Dashboard — violation count, recent feed, **charts from `GET /violations/analytics`**
- [x] Real-time WebSocket updates to frontend (`/ws/violations`)
- [x] JWT auth with forced password change on first login (incl. Google edge cases)
- [x] Admin: camera management (`POST/PUT/DELETE /cameras`)
- [x] Admin: user management UI at `/settings` and `/settings/users`
- [x] Webhook alerts on new violation (HMAC `X-PPE-Signature` when `secret` set)
- [x] Snapshot retention — in-process job; **90-day** default via `SNAPSHOT_RETENTION_DAYS` (not BullMQ “nightly” batch)

## NICE TO HAVE (post-MVP)

- [ ] Email (Nodemailer/Resend) and native Slack dispatch strategies
- [ ] Person re-identification / tracking across frames
- [ ] Export violations as CSV
- [ ] Mobile-responsive UI
- [ ] Violation snapshot lock UI (currently API-only via `snapshot_locked`)

---

# ✅ Architecture Decisions (Resolved)

The following questions have been answered with industry best-practice recommendations. These are the decisions Cursor should implement.

---

## 1. CV Model → **YOLOv8n (Ultralytics)**

**Decision:** Use `yolov8n` (nano) as the default, with the interface designed to swap to `yolov8s/m` or a custom checkpoint without code changes.

**Rationale:**
- YOLOv8 has a well-maintained Python SDK (`ultralytics`), runs on CPU for development, and GPU in production
- The nano variant balances speed vs. accuracy for real-time inference on standard hardware
- Pre-trained PPE checkpoints exist on Roboflow Universe (search: "PPE Detection") — use one as a starting point rather than training from scratch
- The inference service must define an abstract base class so the model is never hardcoded:

```python
# inference-service/models/base.py
from abc import ABC, abstractmethod

class PPEDetector(ABC):
    @abstractmethod
    def detect(self, frame: np.ndarray) -> list[Detection]:
        ...

# inference-service/models/yolov8_detector.py
class YOLOv8Detector(PPEDetector):
    def __init__(self, checkpoint: str = "yolov8n_ppe.pt"):
        self.model = YOLO(checkpoint)

    def detect(self, frame):
        ...
```

The active detector is injected via environment variable: `MODEL_CLASS=yolov8` (default).

---

## 2. PPE Types → **5 standard classes, zone-configurable**

**Decision:** The model detects 5 PPE classes. Which ones are *required* is configured per zone, not hardcoded.

| Class key | Label | Example zones |
|-----------|-------|---------------|
| `helmet` | Hard hat | All construction zones |
| `vest` | High-vis vest | All construction zones |
| `gloves` | Safety gloves | Chemical / assembly zones |
| `goggles` | Safety goggles | Chemical / welding zones |
| `boots` | Safety boots | Heavy machinery zones |

**Implementation:**
- The `zone.required_ppe` column (TEXT[]) stores which classes are enforced per zone
- A detection is only a **violation** if the missing PPE item is in the zone's `required_ppe` list
- This means the model always detects all 5 classes; the compliance engine decides if it's a violation

```typescript
// shared/types.ts
export type PPEClass = 'helmet' | 'vest' | 'gloves' | 'goggles' | 'boots';

export interface Detection {
  personId: string;
  bbox: [number, number, number, number];
  ppeStatus: Record<PPEClass, boolean>;
  confidence: number;
}
```

---

## 3. Frame Rate → **1 FPS default, configurable per camera**

**Decision:** Extract and enqueue **1 frame per second** by default. This is configurable per camera via the `camera` table.

**Rationale:**
- PPE violations don't change faster than once per second in practice
- 1 FPS keeps the inference queue shallow and inference costs predictable
- Higher FPS (e.g. 5) can be set for high-risk zones if needed

**Implementation:**
- `inference_fps` column on the `camera` table (SMALLINT, default 1, range 1–5) — already included in the Camera schema above
- The ingestion service reads this value per camera and uses a frame interval of `1000 / fps` ms
- BullMQ job includes the camera's configured FPS as metadata; the ingestion worker throttles accordingly

---

## 4. Alert Mechanism → **Webhook-first, built in MVP**

**Decision:** Build a simple **webhook-based alert system in MVP**. Email/Slack are post-MVP but the architecture must support them without refactoring.

**Rationale:**
- Webhooks are universal — any external system (Slack, Teams, PagerDuty, email gateway) can receive them
- Building it in MVP prevents the "alerts added later as an afterthought" problem, which always requires schema changes
- Keep it simple: fire-and-forget HTTP POST with a standard payload; no delivery guarantees required for MVP

**Implementation:**

Add an `alert_webhook` table:
```sql
CREATE TABLE public.alert_webhook (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(120) NOT NULL,
  url         TEXT NOT NULL,
  secret      TEXT,                      -- HMAC-SHA256 signing secret
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

Webhook payload (POST to registered URLs on each new violation):
```json
{
  "event": "violation.created",
  "violation_id": "uuid",
  "camera": "Zone A - Cam 1",
  "zone": "Zone A",
  "missing_ppe": ["vest"],
  "snapshot_url": "https://...",
  "detected_at": "2024-01-01T12:00:00Z"
}
```

Sign each request with `X-PPE-Signature: sha256=<hmac>` so receivers can verify authenticity. Webhook dispatch runs as a BullMQ job (fire-and-forget, 3 retries, exponential backoff).

Post-MVP: add email (Nodemailer/Resend) and native Slack integration as additional dispatch strategies behind the same job interface.

---

## 5. User Management → **Full UI for admins (in MVP)**

**Decision:** Admins manage supervisor accounts through a UI page at `/settings/users`. This is part of MVP.

**Rationale:**
- A CLI-only approach creates a dependency on server access for every new hire — not acceptable in production
- The data model already has `role` and `is_active`, so the backend work is minimal

**UI: `/settings/users` (admin only)**
- Table of all users (name, email, role, active status, created date)
- "Invite User" button → form with name, email, role (supervisor only — admins cannot self-promote via UI)
- Toggle active/inactive per user (soft delete — never hard delete)
- Reset password (generates a temporary password, emailed or displayed once)

**Backend:**
- `POST /users` — create supervisor (admin only)
- `PATCH /users/:id` — update name, role, is_active (admin only)
- `POST /users/:id/reset-password` — generates temp password (admin only)
- New users get a temporary password and are forced to change it on first login (`force_password_change BOOLEAN DEFAULT false` column on the user table)

---

## 6. Snapshot Retention → **90-day rolling window, tiered**

**Decision:** Retain snapshots in Supabase Storage for **90 days**, with a nightly cleanup job. Violation *records* in the DB are kept indefinitely (they are lightweight text rows).

**Rationale:**
- 90 days covers typical safety audit and incident investigation windows
- Storing snapshots longer than needed increases storage costs and GDPR/privacy exposure
- Separating snapshot retention from DB record retention means analytics stay intact forever while media is pruned

**Implementation:**

`snapshot_expires_at` (generated column) and `snapshot_locked` are already included in the Violation schema above.

A nightly BullMQ cron job:
1. Queries violations where `snapshot_expires_at < now()` and `snapshot_url IS NOT NULL`
2. Deletes the file from Supabase Storage
3. Sets `snapshot_url = NULL` on the row (record preserved, media gone)

Retention period is configurable via environment variable `SNAPSHOT_RETENTION_DAYS` (default: 90). Set `snapshot_locked = true` on a violation to exempt it from pruning — useful when a snapshot is part of an active investigation.
