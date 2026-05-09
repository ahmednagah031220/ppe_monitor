# PPE Compliance Monitoring System — Frontend

Production-grade React frontend for the AI-powered PPE safety monitoring system.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React 18 + TypeScript (mirrors Next.js App Router structure) |
| Routing | React Router v6 |
| Charts | Recharts (AreaChart, BarChart, PieChart, RadarChart) |
| Icons | Lucide React |
| Build | Vite |
| Fonts | Inter (UI) + JetBrains Mono (data/metrics) |

## Getting Started

```bash
npm install
npm run dev
# → http://localhost:5173
```

## Pages (matching spec)

| Route | Page | Description |
|---|---|---|
| `/dashboard` | Dashboard | KPIs, live violations feed, zone compliance, trend chart |
| `/violations` | Violations | Full log with filter, search, resolve action |
| `/cameras` | Camera Management | Live RTSP camera grid with FPS, status, stream info |
| `/analytics` | Analytics | Bar, area, pie, radar charts + worker leaderboard |

## Architecture Alignment

This frontend maps directly to the backend services described in the spec:

```
Cameras (RTSP)
  → Ingestion Service (OpenCV/FFmpeg)
  → Redis Queue (BullMQ)
  → Inference Service (YOLOv8 / FastAPI POST /detect)
  → Compliance Engine (Express)
      violations table → /violations page
      cameras table    → /cameras page
  → Supabase (PostgreSQL + Storage)
  → This Frontend (React, mirroring Next.js App Router)
```

## Project Structure

```
src/
├── App.tsx                        # Root with BrowserRouter + routes
├── main.tsx                       # Entry point
├── styles/globals.css             # CSS variables + global resets
├── types/index.ts                 # TypeScript types (Camera, Worker, Violation, DetectionResult…)
├── lib/
│   ├── data.ts                    # Mock data + simulated WebSocket feed
│   └── utils.ts                   # timeAgo, violationLabel/Color/Icon, statusColor…
├── components/
│   ├── ui/index.tsx               # Reusable primitives: Badge, Card, Btn, MetricCard, ProgressBar…
│   └── layout/
│       ├── Sidebar.tsx            # Nav + system status (AI model, Redis, Supabase)
│       └── TopBar.tsx             # Live clock, WS indicator, system health
└── app/
    ├── dashboard/page.tsx         # Dashboard with real-time simulated WebSocket feed
    ├── violations/page.tsx        # Violations log — filterable, searchable, resolvable
    ├── cameras/page.tsx           # Camera grid with RTSP info and live FPS counter
    └── analytics/page.tsx         # Full analytics with 4 chart types + leaderboard
```

## Real-Time Simulation

The dashboard simulates WebSocket events (as described in the spec's WebSocket backend):
- New violations appear automatically every ~12–20 seconds
- The live violations feed and open alert counter update in real time
- Camera FPS values fluctuate to simulate live stream monitoring

## Data Model (matches Supabase schema)

```typescript
// cameras table
{ id, name, location, status, fps, resolution, zone }

// workers table  
{ id, name, role, department, complianceScore, violations }

// violations table
{ id, camera_id, worker_id, violation_type, image_url, timestamp, resolved, zone, confidence }

// Inference output shape (from POST /detect)
{ person: boolean, helmet: boolean, vest: boolean, gloves: boolean, confidence: number }
```

## Connecting to Real Backend

Replace the mock data in `src/lib/data.ts` with real API calls:

```typescript
// Example: fetch violations from Express backend
const res = await fetch('http://localhost:3000/api/violations')
const violations = await res.json()

// Example: WebSocket connection for live feed
const ws = new WebSocket('ws://localhost:3000')
ws.onmessage = (e) => {
  const violation = JSON.parse(e.data)
  // update state
}
```
