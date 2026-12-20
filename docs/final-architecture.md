# Final Full-Stack Architecture — Cold-Chain Cargo Capacity & Emergency Re-allocation Platform

> **RajTech First Round Assignment (No Authentication · TypeScript Ecosystem · Single Docker Command)**

---

## 1. End-to-End System Architecture

```mermaid
flowchart TB
    subgraph Users["Clients & External Feeds"]
        OPS["Operations Dispatcher<br/>(Browser — No Login/Auth)"]
        ERP["Partner Warehouse ERPs<br/>(Flash-Surge & Retries)"]
        IOT["IoT Temp Sensors & Telematics<br/>(Alerts & Breakdowns)"]
    end

    subgraph FE["Frontend Operations Console (:3000)"]
        NEXT["Next.js (App Router) + TypeScript<br/>Tailwind CSS · TanStack Query · Socket.IO Client<br/>Views: Overview · Fleet & Capacity · Bookings ·<br/>Disruptions & Rescue · Stress Simulator · Audit Log"]
    end

    subgraph BE["NestJS 11 Modular Monolith (:4000)"]
        API["REST API (/api/v1) + Swagger (/api/docs)<br/>ValidationPipe · ResponseTransformInterceptor<br/>({ success, statusCode, message, data })<br/>AllExceptionsFilter ({ success: false, ... })"]
        WS["Socket.IO Gateway (/events)<br/>Redis Pub/Sub Subscriber"]

        subgraph Modules["Core Domain Modules"]
            FLEET["Fleet & Routes<br/>Trucks · Compartments · Hubs · Segments"]
            CAP["Capacity Engine (Single Source of Truth)<br/>Sorted UUID FOR UPDATE · Guarded SQL UPDATE"]
            BOOK["Booking Engine<br/>Atomic Single & Multi-Truck Split Allocation"]
            IDEM["Idempotency Module<br/>SHA-256 Request Hash · Replay & 409 Guard"]
            DISR["Disruption & Webhook Engine<br/>UNIQUE(provider, external_event_id)"]
            RESCUE["Local AI-Assisted Rescue Planner<br/>1. Deterministic Filter<br/>2. Weighted Ranker (0.45E+0.30C+0.25R)<br/>3. Non-Bypassable Validator"]
            DISP["Dispatch Engine<br/>Optimistic Version + Row Lock +<br/>Partial Unique Index"]
            AUDIT["Audit & Outbox Module<br/>Append-only Logs + Transactional Outbox"]
        end
    end

    subgraph Infra["Docker Infrastructure Layer"]
        PG[("PostgreSQL 17<br/>ACID Authority<br/>CHECK Constraints · Partial Unique Index<br/>(Local Docker or Neon in dev)")]
        REDIS[("Redis 7<br/>BullMQ Queue + Pub/Sub")]
        WORKER["BullMQ Worker Process<br/>(dist/worker.main.js)<br/>FOR UPDATE SKIP LOCKED Outbox Poller"]
    end

    OPS --> NEXT
    NEXT -->|"REST (/api/v1/*)"| API
    NEXT <-->|"WebSocket (/events)"| WS
    ERP -->|"POST /bookings + Idempotency-Key"| API
    IOT -->|"POST /webhooks/*"| API

    API --> FLEET & CAP & BOOK & DISR & DISP & AUDIT
    BOOK --> IDEM & CAP & AUDIT
    DISR --> IDEM & RESCUE & AUDIT
    RESCUE --> CAP
    DISP --> RESCUE & CAP & AUDIT

    FLEET & CAP & BOOK & IDEM & DISR & RESCUE & DISP & AUDIT --> PG
    WORKER -->|"Poll unpublished outbox_events"| PG
    WORKER -->|"Enqueue & consume"| REDIS
    REDIS -->|"Pub/Sub: coldchain:events"| WS
```

---

## 2. PDF Requirement-to-Architecture Traceability Matrix

| RajTech PDF Requirement | Architectural Guarantee Implemented | Verified Files |
|---|---|---|
| **1. Flash-Surge Overselling & Split-Shipment Deadlocks** | Segment-level `capacity_buckets` locked in deterministic **sorted UUID order** (`SELECT ... FOR UPDATE`), guarded SQL `UPDATE ... WHERE reserved_pallets + $1 <= total_pallets`, PostgreSQL `CHECK (reserved_pallets >= 0 AND reserved_pallets <= total_pallets)`, and full atomic rollback across all split legs. Strict numeric temp-range containment (`comp.min <= cargo.min && comp.max >= cargo.max`). | `capacity-engine.service.ts`, `bookings.service.ts`, `migration.sql` |
| **2. Duplicate Webhook & Retry Storms** | Bookings: `idempotency_keys` (`UNIQUE(scope, key)`) with canonical SHA-256 `request_hash` inside the same ACID transaction; `ON CONFLICT DO NOTHING` + `FOR UPDATE` replays identical retries (`X-Idempotency-Replay: true`) and returns `409 Conflict` on payload mismatch. Webhooks: `webhook_events` (`UNIQUE(provider, external_event_id)`). | `idempotency.service.ts`, `disruptions.service.ts` |
| **3. Mid-Route Cooling Failures & Safe AI Triage** | Automatic disruption creation + affected cargo lookup → **3-stage local rescue planner** (zero paid API key required): (1) hard deterministic `CandidateFilterService`, (2) weighted local `CandidateRankingService` (optional local Ollama prose enhancer), (3) non-bypassable `RescueValidatorService` re-run inside approval transaction. Rejected candidates and reasons preserved. | `candidate-filter.service.ts`, `candidate-ranking.service.ts`, `rescue-validator.service.ts`, `rescue-planner.service.ts` |
| **4. Conflicting Dispatcher Overrides** | Optimistic concurrency (`disruptions.version`) + pessimistic row lock (`SELECT ... FOR UPDATE`) + DB partial unique index `one_active_rescue_per_disruption` (`WHERE status IN ('APPROVED', 'DISPATCHED')`). Exactly one concurrent dispatcher wins (`200 OK`); losers receive `409 Conflict` (`RESCUE_PLAN_CONFLICT`). Conflicted attempts logged in `audit_logs`. | `dispatch.service.ts`, `migration.sql` |
| **No Authentication** | Zero login, signup, JWT, or RBAC modules — 100% focus on core logistics engine and operational console. | `app.module.ts` |
| **TypeScript Ecosystem** | NestJS 11 + Prisma 6 + TypeScript backend; Next.js (or React) + TypeScript frontend. | `backend/`, `frontend/` |
| **Uniform API Envelope** | Global `ResponseTransformInterceptor` + `@ResponseMessage()` returns `{ success, statusCode, message, data }` with dynamic endpoint-specific messages; `AllExceptionsFilter` returns `{ success: false, statusCode, code, message, ... }`. | `response-transform.interceptor.ts`, `all-exceptions.filter.ts` |
| **Real-Time & Async** | Transactional `outbox_events` polled with `FOR UPDATE SKIP LOCKED` by dedicated BullMQ worker (`dist/worker.main.js`) → Redis Pub/Sub → Socket.IO `/events`. | `outbox-worker.service.ts`, `notifications.gateway.ts` |
| **Single-Command Docker** | `docker compose up --build -d` launches `postgres`, `redis`, `backend` (auto-migrates + idempotent seed), `worker`, and (Phase 2) `frontend`. | `docker-compose.yml`, `backend/Dockerfile`, `README.md` |

---

## 3. Core Race-Condition Flows

### A. Flash-Surge & Atomic Split-Booking
```mermaid
sequenceDiagram
    participant E as ERP Surge (100x)
    participant B as BookingService
    participant I as IdempotencyService
    participant C as CapacityEngine
    participant DB as PostgreSQL

    E->>B: POST /bookings + Idempotency-Key
    B->>DB: BEGIN TRANSACTION
    B->>I: INSERT ON CONFLICT DO NOTHING (scope, key)
    alt Replay / Payload Mismatch
        I-->>B: Replay stored response OR 409 Conflict
    else New Request
        B->>C: Find compatible segments & temp ranges
        B->>C: Sort bucket UUIDs -> SELECT ... FOR UPDATE
        B->>C: Guarded UPDATE reserved_pallets + qty <= total_pallets
        alt Any split leg fails
            DB-->>B: ROLLBACK (zero stranded pallets)
            B-->>E: 409 INSUFFICIENT_CAPACITY
        else All legs succeed
            B->>DB: Save Shipment + Allocations + Audit + Outbox + Idempotency
            B->>DB: COMMIT
            B-->>E: 201 Created ({ success, statusCode, message, data })
        end
    end
```

### B. Competing Dispatcher Overrides
```mermaid
sequenceDiagram
    participant A as Dispatcher A (v2)
    participant B as Dispatcher B (v2)
    participant D as DispatchService
    participant DB as PostgreSQL

    par Simultaneous Approval
        A->>D: POST /rescue-plans/A/approve (expectedVersion: 2)
        B->>D: POST /rescue-plans/B/approve (expectedVersion: 2)
    end
    D->>DB: Lock disruption row FOR UPDATE (Plan A enters first)
    DB-->>D: version = 2 (matches!)
    D->>DB: Revalidate capacity + reserve rescue + release old + version=3 + COMMIT
    D-->>A: 200 OK (DISPATCHED)
    D->>DB: Lock disruption row FOR UPDATE (Plan B unblocks)
    DB-->>D: version = 3 (mismatch!)
    D-->>B: 409 Conflict (RESCUE_PLAN_CONFLICT)
```

---

## 4. Planned Frontend Operations Console (`frontend/`)

1. **Overview Dashboard** — KPI strip (active trucks, available chilled/frozen pallets, open disruptions, rescued pallets), live Socket.IO event feed.
2. **Fleet & Segment Capacity Matrix** — Visual per-truck, per-compartment, per-segment utilization bars (`DHK → CML → CTG`), live temperature range badges.
3. **Booking & Atomic Split Lab** — Create normal/split bookings, copy/reuse `Idempotency-Key`, inspect atomic rollback results.
4. **Disruption Triage & Local AI Rescue Console** — Trigger IoT temp excursions or breakdowns, inspect ranked eligible vs rejected candidates (with rejection reasons & scores), approve / override / reject with `expectedVersion`.
5. **Stress & Concurrency Simulator (for RajTech evaluators!)** — One-click buttons to fire:
   - 50x Flash-Surge Booking Burst (prove 1 wins, 49 get `409`, 0 overselling)
   - Split-Shipment Atomic Rollback Test
   - 5x Duplicate ERP Retry Storm (`X-Idempotency-Replay: true`)
   - 4x Duplicate IoT Webhook Storm (1 disruption created)
   - 2x Simultaneous Dispatcher Override Race (`200 OK` vs `409 Conflict`)
6. **Immutable Audit & Outbox Explorer** — Searchable timeline of every booking, conflict, override, and outbox delivery.

---

## 5. Docker Deployment Topology (Phase 2 Complete)

```text
docker compose up --build -d
 ├── postgres (:5432)  — PostgreSQL 17 + healthcheck + persisted volume
 ├── redis    (:6379)  — Redis 7 + healthcheck
 ├── backend  (:4000)  — NestJS API (runs migrate deploy + idempotent seed on boot)
 ├── worker            — BullMQ outbox publisher (same image: node dist/worker.main.js)
 └── frontend (:3000)  — Next.js standalone production server
```
