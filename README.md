# Cold-Chain Cargo Capacity & Emergency Re-allocation Platform

## Quick Start (Single Docker Command)

Immediately after `git clone` / `git pull`, run this **single command** from the repository root (zero manual local setup required):

```bash
docker compose up --build
```

To print the live service URLs table in your terminal after detached startup:

```bash
docker compose logs backend
```

This single command automatically starts **PostgreSQL 17**, **Redis 7**, **NestJS Backend API** (auto-runs Prisma migrations + idempotent seed data), **BullMQ Transactional Outbox Worker**, and the **Next.js Operations Console**. You can also click **Service URLs** in the top bar of the web console to jump directly to any endpoint.

| Service                             | URL                                   |
| ----------------------------------- | ------------------------------------- |
| **Operations Dashboard (Frontend)** | `http://localhost:3000`               |
| **Concurrency & Stress Proof Lab**  | `http://localhost:3000/simulator`     |
| **Backend REST API (`/api/v1`)**    | `http://localhost:4000/api/v1`        |
| **Swagger / OpenAPI Docs**          | `http://localhost:4000/api/docs`      |
| **Health Check**                    | `http://localhost:4000/api/v1/health` |
| **Socket.IO Real-Time Stream**      | `ws://localhost:4000/events`          |

To stop and remove containers:

```bash
docker compose down
```

---

## AI Coding Agent(s) Used

- **Antigravity (Google DeepMind — Gemini)** — end-to-end architecture design, NestJS 11 modular monolith backend, PostgreSQL/Prisma 6 concurrency modeling, local AI-assisted rescue planner, BullMQ transactional outbox worker, Next.js App Router + Tailwind CSS 4 + shadcn/ui + Redux Toolkit + Leaflet + Recharts + Socket.IO frontend, Docker configuration, and automated tests.
- The original AI coding agent prompt & command log is included in [git-log.md](git-log.md) _(live database credentials redacted for public repository security)_.

---

## Overview & Business Problem Coverage

Built for the **RajTech First Round — Backend & Full-Stack System Design Challenge** (core logic only; **no authentication/JWT/RBAC** per brief).

| Business Problem                                          | Solution Implemented                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Flash-Surge Overselling & Split-Shipment Deadlocks** | Segment-level `capacity_buckets` locked in deterministic **sorted UUID order** (`SELECT ... FOR UPDATE`), guarded SQL `UPDATE ... WHERE reserved_pallets + $1 <= total_pallets`, DB `CHECK (reserved_pallets >= 0 AND reserved_pallets <= total_pallets)`, and full atomic rollback across all split legs. Strict numeric temperature-range containment (`comp.min <= cargo.min && comp.max >= cargo.max`).               |
| **2. Duplicate Webhook & Retry Storms**                   | Bookings use atomic `idempotency_keys` (`UNIQUE(scope, key)` + canonical SHA-256 `request_hash` + `ON CONFLICT DO NOTHING` + `FOR UPDATE` replay inside the same DB transaction). Replays return `X-Idempotency-Replay: true`; mutated payloads return `409 Conflict`. IoT/breakdown webhooks deduplicate via `webhook_events` (`UNIQUE(provider, external_event_id)`).                                                   |
| **3. Mid-Route Cooling Failures & Safe AI Triage**        | 3-stage **local AI-assisted rescue planner** (zero paid API key required; optional local Ollama prose enhancer): (1) hard deterministic `CandidateFilterService`, (2) weighted local `CandidateRankingService` (`0.45 × ETA + 0.30 × Capacity Fit + 0.25 × Route Proximity`), (3) non-bypassable `RescueValidatorService` re-run inside approval transaction. Every rejected candidate and rejection reason is persisted. |
| **4. Conflicting Dispatcher Overrides**                   | Optimistic concurrency (`disruptions.version`) + pessimistic row lock (`SELECT ... FOR UPDATE`) + PostgreSQL partial unique index `one_active_rescue_per_disruption` (`WHERE status IN ('APPROVED', 'DISPATCHED')`). Concurrent approvals yield exactly **one** `200 OK` and **409 Conflict** (`RESCUE_PLAN_CONFLICT`) for losing requests. Conflicted attempts are recorded in `audit_logs`.                             |

---

## Architecture & Tech Stack

Full Mermaid diagrams (system architecture, database ERD, sequence flows, and PDF traceability matrix) are documented in [docs/final-architecture.md](docs/final-architecture.md) and [docs/backend-architecture.md](docs/backend-architecture.md).

### Backend (`backend/`)

- **Framework:** NestJS 11 + TypeScript (modular monolith)
- **Database:** PostgreSQL 17 + Prisma ORM 6 (ACID transactions, `CHECK` constraints, partial unique indexes)
- **Async / Real-Time:** Redis 7 + BullMQ transactional outbox worker (`FOR UPDATE SKIP LOCKED`) + Socket.IO Gateway (`/events`)
- **API Contract:** Uniform response envelope (`{ success, statusCode, message, data }`) with dynamic endpoint-specific messages via global `ResponseTransformInterceptor` + `@ResponseMessage()`
- **Docs & Testing:** Swagger/OpenAPI (`/api/docs`), Jest unit tests, and real PostgreSQL concurrency E2E suite (`test/concurrency.e2e-spec.ts`)

### Frontend (`frontend/`)

- **Framework:** Next.js 15 (App Router) + TypeScript (`output: 'standalone'`)
- **Styling & UI:** Tailwind CSS 4 + shadcn/ui component primitives
- **State & Real-Time:** Redux Toolkit + RTK Query + Socket.IO Client (auto-invalidates cache on live events)
- **Visualization:** Recharts (sparkline KPIs, donuts, bar/area/line charts) + Leaflet interactive fleet map (`DHK → CML → CTG`, `DHK → SYL`, `DHK → BGR → KHL`)

### Operations Console Views

| Route             | Page                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `/`               | Operations Dashboard (KPIs, Leaflet Fleet Map, Alerts, Capacity Donut, Emergency Stepper, Available Trucks) |
| `/bookings`       | Bookings (KPIs, Status Donut, Atomic Split-Booking & Idempotency Replay Lab)                                |
| `/fleet`          | Fleet & Trucks (Map, Truck Status, Segment Capacity Matrix, Register Truck & Assign Journey)                |
| `/shipments`      | Shipments (Cargo Breakdown, Searchable Shipments Table, Spoilage Deadlines)                                 |
| `/disruptions`    | Emergency Center (IoT Alert Simulator, Disruptions Feed, Optimistic Version Dispatch Controls)              |
| `/rescue-planner` | AI Rescue Planner (3-Column Details, Ranked Rescue Trucks, Deterministic Validation Checklist)              |
| `/analytics`      | Analytics & Reports (Segment Utilization, Temperature Distribution, JSON Export)                            |
| `/audit`          | Audit Logs (Immutable Activity Trail, Details Inspector, Transactional Outbox Explorer)                     |
| `/simulator`      | Concurrency & Resilience Proof Lab (5 one-click live backend stress tests)                                  |

---

## Repository Structure

```text
cold-chain-slot-allocator/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/20261219000000_init/migration.sql
│   │   └── seed.ts                  # Idempotent Bangladesh cold-chain dataset
│   ├── src/                         # NestJS modules (fleet, routes, capacity, bookings, idempotency, disruptions, rescue, dispatch, audit, notifications, workers)
│   ├── test/concurrency.e2e-spec.ts # Real PostgreSQL concurrency tests
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── public/reefer-truck.jpg
│   ├── src/
│   │   ├── app/                     # Next.js App Router pages
│   │   ├── components/              # AppShell, Leaflet map, KPI sparklines, shadcn/ui
│   │   ├── lib/                     # Types, raw API tester, utilities
│   │   └── store/                   # Redux Toolkit + RTK Query API slice
│   ├── Dockerfile
│   └── .env.example
├── docs/
│   ├── final-architecture.md
│   └── backend-architecture.md
├── docker-compose.yml
├── .env.example
├── .gitignore
├── README.md
└── git-log.md
```

---

## Local Development (Without Docker)

```bash
# 1. Copy example env files and configure PostgreSQL + Redis
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local

# 2. Backend
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run start:dev

# 3. Frontend (new terminal)
cd frontend
npm install
npm run dev
```

### Tests

```bash
cd backend
npm test           # Unit tests (no DB required)
npm run test:e2e   # Real PostgreSQL concurrency suite (requires running DB)
```

---

## Environment Variables & Security

Real `.env` and `.env.local` files are strictly excluded via `.gitignore` and never committed. Only safe templates (`.env.example`, `backend/.env.example`, `frontend/.env.example`) are tracked in Git.
