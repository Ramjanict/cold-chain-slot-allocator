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

> **RajTech First Round — Backend & Full-Stack System Design Challenge**  
> **Scope:** 100% core allocation, concurrency, idempotency, disruption triage, and conflict-resolution depth _(no login/JWT/RBAC per assignment brief)_.

![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?style=flat-square&logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?style=flat-square&logo=prisma&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7%20%2B%20BullMQ-DC382D?style=flat-square&logo=redis&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15%20App%20Router-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Single%20Command-2496ED?style=flat-square&logo=docker&logoColor=white)

Unlike general dry-goods freight marketplaces, this platform dynamically allocates **temperature-controlled pallet slots** (e.g., `−25°C to −18°C` frozen seafood, `2°C to 8°C` chilled vaccines, `10°C to 15°C` controlled cool biologics) at the **route-segment level** and orchestrates **zero-spoilage emergency rescue transfers** when a truck loses cooling mid-route.

### Core Challenges Solved

|     # | Business Challenge                                     | What Goes Wrong Without Protection                                                                                                               | Solution & Engineering Guarantee                                                                                                                                                                                                                                                                                                            | Database-Level Enforcement                                                                                                           | Verify Live                                       |
| ----: | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| **1** | **Flash-Surge Overselling & Split-Shipment Deadlocks** | Hundreds of ERP bookings race for the last pallet slots, overselling trucks or committing Leg A while Leg B fails (stranded cargo)               | Single-source-of-truth `CapacityEngineService` locks all required buckets in **deterministic sorted UUID order** (`SELECT ... FOR UPDATE`), executes guarded updates, and rolls back the entire split transaction on any shortfall                                                                                                          | `UNIQUE(journey_id, route_segment_id, compartment_id)` + `CHECK (reserved_pallets >= 0 AND reserved_pallets <= total_pallets)`       | `/simulator` → Flash-Surge Burst & Split Rollback |
| **2** | **Duplicate Webhook & Retry Storms**                   | Timed-out ERP retries and repeated IoT sensors double-book scarce cold capacity or spawn duplicate alerts                                        | Bookings insert `idempotency_keys` with canonical SHA-256 `request_hash` inside the **same ACID transaction** (`ON CONFLICT DO NOTHING` + `FOR UPDATE` replay returning `X-Idempotency-Replay: true`; payload mismatch returns `409 Conflict`). Webhooks deduplicate via `webhook_events`                                                   | `UNIQUE(scope, key)` on `idempotency_keys` + `UNIQUE(provider, external_event_id)` on `webhook_events`                               | `/bookings` & `/simulator` → Retry / IoT Storm    |
| **3** | **Mid-Route Cooling Failures & Unsafe AI Triage**      | Flooded dispatchers take too long to match nearby trucks, while blind AI assignment risks moving vaccines into incompatible temps or late trucks | **3-stage local AI-assisted rescue planner** (zero paid API key required; optional local Ollama prose enhancer): **(1)** deterministic `CandidateFilterService`, **(2)** weighted `CandidateRankingService`, **(3)** non-bypassable `RescueValidatorService` re-run inside approval transaction. Rejected candidates and reasons are stored | `CHECK (min_temp_c <= max_temp_c)` + shared `CapacityEngineService` reservation path                                                 | `/disruptions` & `/rescue-planner`                |
| **4** | **Conflicting Dispatcher Overrides**                   | Two managers click approve/override on competing rescue plans at the same millisecond, double-dispatching trucks and corrupting audit trails     | Pessimistic row lock on `disruptions` (`SELECT ... FOR UPDATE`) + optimistic version check (`expectedVersion === disruption.version`). Exactly **one** dispatcher receives `200 OK`; losers get `409 Conflict` (`RESCUE_PLAN_CONFLICT`) and conflicted attempts are still logged                                                            | Partial unique index `one_active_rescue_per_disruption` on `rescue_plans (disruption_id) WHERE status IN ('APPROVED', 'DISPATCHED')` | `/simulator` → Competing Dispatcher Race          |

---

## Project Architecture

### High-Level System Architecture

```mermaid
flowchart TB
    subgraph External["External Systems & Operators"]
        OPS["Operations Dispatcher (Browser - No Auth)"]
        ERP["Warehouse ERP Systems (Bookings + Retries)"]
        IOT["IoT Temp Sensors & Telematics (Alerts)"]
    end

    subgraph FE["Next.js 15 Frontend Console (:3000)"]
        UI["App Router + Tailwind CSS 4 + shadcn/ui + Redux Toolkit"]
        VIZ["Leaflet Fleet Map + Recharts Analytics + Socket.IO Client"]
    end

    subgraph BE["NestJS 11 Modular Monolith (:4000)"]
        GW["REST API (/api/v1) + Swagger (/api/docs) + Uniform Envelope"]
        WS["Socket.IO Gateway (/events)"]

        subgraph Domain["Core Domain Modules"]
            FLEET["Fleet & Routes Module"]
            CAP["Capacity Engine (Single Source of Truth)"]
            BOOK["Booking & Atomic Split Engine"]
            IDEM["Idempotency Module (SHA-256)"]
            DISR["Disruption & Webhook Engine"]
            RESCUE["Local AI-Assisted Rescue Planner"]
            DISP["Dispatch Engine (Optimistic + Row Lock)"]
            AUDIT["Audit & Transactional Outbox"]
        end
    end

    subgraph Infra["Infrastructure Services"]
        PG[("PostgreSQL 17 - ACID Authority")]
        REDIS[("Redis 7 - BullMQ + Pub/Sub")]
        WORKER["BullMQ Outbox Worker (FOR UPDATE SKIP LOCKED)"]
    end

    OPS --> UI
    UI --> VIZ
    UI -->|"REST /api/v1"| GW
    VIZ <-->|"WebSocket /events"| WS
    ERP -->|"POST /bookings + Idempotency-Key"| GW
    IOT -->|"POST /webhooks/*"| GW

    GW --> FLEET & BOOK & DISR & DISP & AUDIT
    BOOK --> IDEM & CAP & AUDIT
    DISR --> IDEM & RESCUE & AUDIT
    RESCUE --> CAP
    DISP --> RESCUE & CAP & AUDIT

    FLEET & CAP & BOOK & IDEM & DISR & RESCUE & DISP & AUDIT --> PG
    WORKER -->|"Poll unpublished outbox_events"| PG
    WORKER -->|"Enqueue & process"| REDIS
    REDIS -->|"Pub/Sub channel: coldchain:events"| WS
```

> **Core Architectural Invariant:** **PostgreSQL is the sole source of truth** for capacity, idempotency, rescue plan exclusivity, and dispatcher approvals. Redis and BullMQ handle asynchronous outbox delivery and real-time Socket.IO fan-out only — never capacity decisions.

---

### Core Concurrency & Workflow Diagrams

#### A. Atomic Split-Booking & Idempotency Flow

```mermaid
sequenceDiagram
    participant ERP as Partner ERP (Concurrent Retries)
    participant API as BookingController
    participant IDEM as IdempotencyService
    participant CAP as CapacityEngine
    participant PG as PostgreSQL 17

    ERP->>API: POST /api/v1/bookings (Idempotency-Key)
    API->>PG: BEGIN TRANSACTION
    API->>IDEM: INSERT ON CONFLICT DO NOTHING (scope, key)
    alt Duplicate Key Already Exists
        IDEM->>PG: SELECT ... FOR UPDATE (waits for winner)
        IDEM-->>API: Same hash -> Replay (X-Idempotency-Replay) / Different hash -> 409
    else New Logical Request
        API->>CAP: Find compatible segment buckets (numeric temp containment)
        API->>CAP: Sort bucket UUIDs lexicographically -> SELECT ... FOR UPDATE
        API->>CAP: Guarded UPDATE reserved_pallets + qty <= total_pallets
        alt Any Split Leg Shortfall
            PG-->>API: ROLLBACK (zero stranded pallets)
            API-->>ERP: 409 INSUFFICIENT_CAPACITY
        else All Legs Succeed
            API->>PG: Insert Shipment + Allocations + Audit + Outbox + Idempotency Result
            PG-->>API: COMMIT
            API-->>ERP: 201 Created
        end
    end
```

#### B. 3-Stage Local AI-Assisted Rescue Pipeline

```mermaid
flowchart LR
    ALERT["IoT Alert / Breakdown Webhook"] --> DEDUP["Webhook Deduplication (UNIQUE provider + external_event_id)"]
    DEDUP --> DISR["Create Disruption + Flag Affected Cargo"]
    DISR --> S1["Stage 1: Deterministic Candidate Filter (Temp Range, Corridor, Capacity, Spoilage ETA)"]
    S1 --> S2["Stage 2: Local Weighted Ranker (0.45 ETA + 0.30 Capacity + 0.25 Route)"]
    S2 --> SAVE["Persist RescuePlan (Eligible + Rejected Candidates & Reasons)"]
    SAVE --> DISP["Dispatcher Approve / Override / Reject (expectedVersion)"]
    DISP --> S3["Stage 3: Non-Bypassable Validator + Sorted Bucket Lock inside Tx"]
    S3 --> DONE["Atomic Transfer: Reserve Rescue Truck + Release Failed Truck"]
```

#### C. Competing Dispatcher Override Resolution

```mermaid
sequenceDiagram
    participant A as Dispatcher A (v2)
    participant B as Dispatcher B (v2)
    participant D as DispatchService
    participant PG as PostgreSQL 17

    par Simultaneous Requests
        A->>D: POST /rescue-plans/A/approve (expectedVersion: 2)
        B->>D: POST /rescue-plans/B/approve (expectedVersion: 2)
    end
    D->>PG: SELECT ... FROM disruptions FOR UPDATE (A enters first)
    PG-->>D: version = 2 (matches)
    D->>PG: Revalidate + Reserve Rescue + Release Old + Mark DISPATCHED + version = 3
    PG-->>D: COMMIT
    D-->>A: 200 OK (DISPATCHED)
    D->>PG: SELECT ... FROM disruptions FOR UPDATE (B unblocks)
    PG-->>D: version = 3 (stale expectedVersion: 2)
    D-->>B: 409 Conflict (RESCUE_PLAN_CONFLICT)
```

---

## Data Model & Database Invariants

### Entity-Relationship Diagram (PostgreSQL 17 / Prisma 6 — 21 Tables)

```mermaid
erDiagram
    TEMPERATURE_ZONES ||--o{ TRUCK_COMPARTMENTS : defines
    TRUCKS ||--o{ TRUCK_COMPARTMENTS : contains
    TRUCKS ||--o{ TRUCK_JOURNEYS : operates
    HUBS ||--o{ ROUTES : "origin / destination"
    ROUTES ||--o{ ROUTE_SEGMENTS : splits_into
    HUBS ||--o{ ROUTE_SEGMENTS : "from / to"
    ROUTES ||--o{ TRUCK_JOURNEYS : followed_by

    TRUCK_JOURNEYS ||--o{ CAPACITY_BUCKETS : tracks
    ROUTE_SEGMENTS ||--o{ CAPACITY_BUCKETS : scoped_to
    TRUCK_COMPARTMENTS ||--o{ CAPACITY_BUCKETS : measures

    HUBS ||--o{ SHIPMENTS : "origin / destination"
    SHIPMENTS ||--o{ BOOKING_ALLOCATIONS : allocated_via
    TRUCK_JOURNEYS ||--o{ BOOKING_ALLOCATIONS : carries
    TRUCK_COMPARTMENTS ||--o{ BOOKING_ALLOCATIONS : assigned_to
    BOOKING_ALLOCATIONS ||--o{ BOOKING_ALLOCATION_SEGMENTS : occupies
    ROUTE_SEGMENTS ||--o{ BOOKING_ALLOCATION_SEGMENTS : spans
    CAPACITY_BUCKETS ||--o{ BOOKING_ALLOCATION_SEGMENTS : reserves

    TRUCKS ||--o{ TEMPERATURE_READINGS : emits
    TRUCKS ||--o{ DISRUPTIONS : suffers
    DISRUPTIONS ||--o{ RESCUE_PLANS : generates
    RESCUE_PLANS ||--o{ RESCUE_CANDIDATES : evaluates
    TRUCKS ||--o{ RESCUE_CANDIDATES : candidate_truck
    TRUCK_COMPARTMENTS ||--o{ RESCUE_CANDIDATES : candidate_comp
    RESCUE_PLANS ||--o{ RESCUE_ALLOCATIONS : proposes
    SHIPMENTS ||--o{ RESCUE_ALLOCATIONS : rescued_cargo
    RESCUE_PLANS ||--o{ DISPATCH_DECISIONS : decided_by

    IDEMPOTENCY_KEYS {
        uuid id PK
        string scope
        string key
        string request_hash
        enum status
    }
    WEBHOOK_EVENTS {
        uuid id PK
        string provider
        string external_event_id
        enum status
    }
    AUDIT_LOGS {
        uuid id PK
        string actor_ref
        string action
        string entity_type
        string entity_id
    }
    OUTBOX_EVENTS {
        uuid id PK
        string event_type
        string aggregate_id
        datetime published_at
    }
```

### Domain Table Catalog

| Domain                 | Tables                                                                                                                 | Responsibility                                                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fleet & Network**    | `temperature_zones`, `trucks`, `truck_compartments`, `hubs`, `routes`, `route_segments`, `truck_journeys`              | Multi-compartment trucks with certified temperature ranges, regional hub coordinates (WGS84), and ordered corridor segments allowing mid-route capacity reuse |
| **Capacity Engine**    | `capacity_buckets`                                                                                                     | Single source of truth for pallet availability per `(journey, segment, compartment)` with optimistic `version` counter                                        |
| **Bookings & Splits**  | `shipments`, `booking_allocations`, `booking_allocation_segments`                                                      | Customer cargo requirements, single or multi-truck split allocations, and exact segment bucket occupancy (`is_rescue` flag supported)                         |
| **Deduplication**      | `idempotency_keys`, `webhook_events`                                                                                   | Canonical SHA-256 request deduplication with stored replay response + IoT/telematics webhook uniqueness                                                       |
| **Emergency & Rescue** | `temperature_readings`, `disruptions`, `rescue_plans`, `rescue_candidates`, `rescue_allocations`, `dispatch_decisions` | Live telemetry history, optimistic-versioned disruptions, ranked eligible + rejected candidates with reasons, and immutable dispatcher decision log           |
| **Audit & Messaging**  | `audit_logs`, `outbox_events`                                                                                          | Append-only audit trail (including conflicted override attempts) and transactional outbox polled via `FOR UPDATE SKIP LOCKED`                                 |

### Hard PostgreSQL Constraints & Safety Rules

| Invariant                                    | SQL Enforcement (`migration.sql`)                                                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Zero overselling & zero negative capacity    | `CHECK ("reserved_pallets" >= 0 AND "reserved_pallets" <= "total_pallets")` on `capacity_buckets`                                           |
| Unique segment bucket                        | `UNIQUE ("journey_id", "route_segment_id", "compartment_id")` on `capacity_buckets`                                                         |
| Valid temperature intervals                  | `CHECK ("min_temp_c" <= "max_temp_c")` on `temperature_zones` & `truck_compartments`; `CHECK ("temp_min_c" <= "temp_max_c")` on `shipments` |
| Positive pallet quantities                   | `CHECK ("pallet_capacity" > 0)` & `CHECK ("pallet_quantity" > 0)`                                                                           |
| Single idempotent booking per ERP key        | `UNIQUE ("scope", "key")` on `idempotency_keys`                                                                                             |
| Single processed webhook per sensor event    | `UNIQUE ("provider", "external_event_id")` on `webhook_events`                                                                              |
| At most **one** active rescue per disruption | `CREATE UNIQUE INDEX "one_active_rescue_per_disruption" ON "rescue_plans" ("disruption_id") WHERE "status" IN ('APPROVED', 'DISPATCHED')`   |

### Deterministic Temperature Containment Formula

Temperature matching uses **strict numeric interval containment** — never string labels like `"CHILLED"`:

$$\text{compartment.minTempC} \le \text{cargo.tempMinC} \quad \land \quad \text{compartment.maxTempC} \ge \text{cargo.tempMaxC}$$

---

## Tech Stack

### Backend (`backend/`)

- **Framework:** NestJS 11 + TypeScript (modular monolith)
- **Database & ORM:** PostgreSQL 17 + Prisma 6
- **Queue & Real-Time:** Redis 7 + BullMQ transactional outbox worker (`FOR UPDATE SKIP LOCKED`) + Socket.IO Gateway (`/events`)
- **API Documentation:** Swagger / OpenAPI (`/api/docs`)
- **Testing:** Jest unit tests + real PostgreSQL concurrency E2E suite (`test/concurrency.e2e-spec.ts`)

### Frontend (`frontend/`)

- **Framework:** Next.js 15 (App Router) + TypeScript (`output: 'standalone'`)
- **Styling & UI:** Tailwind CSS 4 + shadcn/ui component primitives
- **State & Real-Time:** Redux Toolkit + RTK Query + Socket.IO Client (auto-invalidates cache on live events)
- **Visualization:** Recharts (sparkline KPIs, donuts, bar/area/line charts) + Leaflet interactive fleet map (`DHK → CML → CTG`, `DHK → SYL`, `DHK → BGR → KHL` — zero API key required)

---

## REST API Surface & Uniform Envelope

Every endpoint under `/api/v1` returns a consistent envelope with dynamic, endpoint-specific messages via global `ResponseTransformInterceptor` + `@ResponseMessage()`:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Audit logs retrieved successfully",
  "data": []
}
```

Errors follow the matching contract via `AllExceptionsFilter` (`success: false`, `statusCode`, `code`, `message`, `path`, `timestamp`).

| Domain                   | Endpoints                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| **Health**               | `GET /health`                                                                                                      |
| **Fleet & Zones**        | `GET/POST /fleet/zones`, `GET/POST /fleet/trucks`, `GET /fleet/trucks/:id`, `PATCH /fleet/trucks/:id/status`       |
| **Routes & Journeys**    | `GET/POST /routes/hubs`, `GET/POST /routes`, `GET/POST /routes/journeys`                                           |
| **Capacity Engine**      | `GET /capacity/availability`, `GET /capacity/trucks/:id`                                                           |
| **Bookings**             | `POST /bookings` _(supports `Idempotency-Key`)_, `GET /bookings`, `GET /bookings/:id`, `POST /bookings/:id/cancel` |
| **Webhooks**             | `POST /webhooks/iot/temperature`, `POST /webhooks/trucking/disruption`                                             |
| **Disruptions & Rescue** | `GET /disruptions`, `GET /disruptions/:id`, `POST /disruptions/:id/rescue-plans`, `GET /rescue-plans/:id`          |
| **Dispatcher Decisions** | `POST /rescue-plans/:id/approve`, `POST /rescue-plans/:id/override`, `POST /rescue-plans/:id/reject`               |
| **Audit & Outbox**       | `GET /audit`, `GET /audit/outbox`                                                                                  |

---

## Operations Console & Pre-Seeded Showcase Data

| Route             | View                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `/`               | **Operations Dashboard** — Sparkline KPIs, Leaflet Fleet Map, Alerts, Capacity Donut, 4-Step Emergency Stepper, Available Trucks |
| `/bookings`       | **Bookings** — KPIs, Status Donut, Atomic Split-Booking & Idempotency Replay / Mutation Lab                                      |
| `/fleet`          | **Fleet & Trucks** — Live Fleet Map, Truck Status Table, Segment Capacity Matrix, Register Truck & Assign Journey                |
| `/shipments`      | **Shipments** — Cargo Breakdown Chart, Searchable Shipments Table, Spoilage Deadlines                                            |
| `/disruptions`    | **Emergency Center** — IoT Alert Simulator, Disruptions Feed, Optimistic Version Dispatch Controls                               |
| `/rescue-planner` | **AI Rescue Planner** — 3-Column Details, Ranked Rescue Trucks, Deterministic Validation Checklist                               |
| `/analytics`      | **Analytics & Reports** — Segment Utilization, Temperature Distribution, JSON Report Export                                      |
| `/audit`          | **Audit Logs** — Immutable Activity Trail, Details Inspector, Transactional Outbox Explorer                                      |
| `/simulator`      | **Stress Simulator Lab** — 5 one-click live concurrency tests against PostgreSQL                                                 |

On first boot, `prisma/seed.ts` **idempotently** populates every single table so the console is immediately rich and interactive:

- **3 temperature zones** (`FROZEN`, `CHILLED`, `COOL`), **6 regional hubs**, **3 multi-segment routes**, **7 refrigerated trucks** (`TRK-001`–`TRK-007`)
- **7 shipments** covering every lifecycle state (`AFFECTED`, real atomic `SPLIT CONFIRMED`, `IN_TRANSIT`, `RESCUED`, `CANCELLED`)
- **Active disruption `DSR-SEED-001`** on `TRK-001` (`15.8°C` cooling failure, `10` affected vaccine pallets) with **`PENDING` plan `RPL-SEED-001`** (`TRK-002` Best Match `91.4%`, `TRK-003` backup `81.6%`, plus `TRK-004`/`TRK-005`/`TRK-006` deterministically rejected with exact reasons — and approving succeeds live!)
- **Historical disruption `DSR-SEED-002`** (`DISPATCHED` plan + `SUPERSEDED` peer + `DispatchDecision`), **10 temperature readings**, **3 idempotency keys**, **3 webhook events**, **10 audit logs** _(including `RESCUE_DISPATCH_CONFLICT`)_, and **7 outbox events** _(published + pending)_

---

## Repository Structure

```text
cold-chain-slot-allocator/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/20261219000000_init/migration.sql
│   │   └── seed.ts                  # Idempotent full-showcase seed dataset
│   ├── src/                         # NestJS modules (fleet, routes, capacity, bookings, idempotency, disruptions, rescue, dispatch, audit, notifications, workers)
│   ├── test/concurrency.e2e-spec.ts # Real PostgreSQL concurrency tests
│   └── Dockerfile
├── frontend/
│   ├── public/reefer-truck.jpg
│   ├── src/
│   │   ├── app/                     # Next.js App Router pages (9 routes)
│   │   ├── components/              # AppShell, Leaflet map, KPI sparklines, stepper, shadcn/ui
│   │   ├── lib/                     # Types, raw API tester, utilities
│   │   └── store/                   # Redux Toolkit + RTK Query API slice
│   └── Dockerfile
├── docker-compose.yml
├── README.md
└── git-log.md
```

---

## Local Development (Without Docker)

```bash
# 1. Configure DATABASE_URL in backend/.env and NEXT_PUBLIC_API_URL in frontend/.env.local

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

### Automated Tests

```bash
cd backend
npm test           # Unit tests (no DB required)
npm run test:e2e   # Real PostgreSQL concurrency suite (requires running DB)
```

---

## Security Hygiene

Real `.env` and `.env.local` files are strictly excluded locally and never committed to version control.
