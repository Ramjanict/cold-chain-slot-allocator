# Cold-Chain Cargo Capacity & Emergency Re-allocation Platform — Backend Architecture

> **RajTech First Round — Scenario Based Assignment**  
> **Scope:** Phase 1 — Backend Core Engine (`NestJS` + `PostgreSQL 17` + `Prisma 6` + `Redis 7` + `BullMQ` + `Socket.IO`)  
> **No Authentication Mandate:** Pure core allocation, concurrency, idempotency, triage, and conflict-resolution logic (zero login/JWT/RBAC).

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["External Systems & Operators"]
        ERP["Warehouse ERP Systems<br/>(Flash-Surge Bookings + Retries)"]
        IOT["IoT Temp Sensors & Telematics<br/>(Cooling Alerts / Breakdowns)"]
        UI["Operations Console<br/>(Next.js Frontend — Phase 2)"]
    end

    subgraph API["NestJS Modular Monolith (:4000)"]
        GW["REST API (/api/v1) + Swagger (/api/docs)<br/>ValidationPipe · Global Exception Filter · Correlation ID"]
        WS["Socket.IO Gateway<br/>(Redis-backed live broadcast)"]

        subgraph Core["Core Business Modules"]
            FLEET["Fleet & Routes<br/>Trucks · Compartments · Hubs · Segments"]
            CAP["Capacity Engine<br/>(Single Source of Truth)<br/>Sorted Row Locks · Guarded Updates"]
            BOOK["Booking Engine<br/>Atomic Split-Shipment<br/>Allocation & Rollback"]
            IDEM["Idempotency Module<br/>SHA-256 Request Hash<br/>Replay & Conflict Guard"]
            DISR["Disruption Engine<br/>Webhook Deduplication<br/>Affected Cargo Triage"]
            RESCUE["AI-Assisted Rescue Planner<br/>1. Deterministic Filter<br/>2. Local Weighted Ranker<br/>3. Hard Validator"]
            DISP["Dispatch Engine<br/>Optimistic Version +<br/>Pessimistic Row Lock"]
            AUDIT["Audit & Outbox Module<br/>Append-only Trail +<br/>Transactional Outbox"]
        end
    end

    subgraph Infra["Infrastructure Layer"]
        PG[("PostgreSQL 17<br/>ACID Authority<br/>FOR UPDATE · CHECK · Partial Indexes")]
        REDIS[("Redis 7<br/>BullMQ Queues + Pub/Sub")]
        WORKER["BullMQ Worker Process<br/>Outbox Poller (SKIP LOCKED)<br/>Async Triage & Notifications"]
    end

    ERP -->|"POST /api/v1/bookings<br/>Idempotency-Key"| GW
    IOT -->|"POST /api/v1/webhooks/*"| GW
    UI -->|"REST + WebSocket"| GW
    UI <-->|"Real-time events"| WS

    GW --> FLEET & BOOK & DISR & DISP & AUDIT
    BOOK --> IDEM & CAP & AUDIT
    DISR --> IDEM & RESCUE & AUDIT
    RESCUE --> CAP
    DISP --> RESCUE & CAP & AUDIT

    FLEET & CAP & BOOK & IDEM & DISR & RESCUE & DISP & AUDIT --> PG
    WORKER -->|"Poll outbox_events<br/>FOR UPDATE SKIP LOCKED"| PG
    WORKER -->|"Enqueue & consume"| REDIS
    REDIS -->|"Pub/Sub channel"| WS
```

> **Architectural Invariant:** **PostgreSQL is the single source of truth** for pallet capacity, idempotency records, active rescue plans, and dispatcher approvals. Redis and BullMQ are used strictly for async work, outbox delivery, and real-time fan-out — never to decide whether capacity is available.

---

## 2. Database Schema & Invariants (PostgreSQL 17)

```mermaid
erDiagram
    HUBS ||--o{ ROUTES : "origin / destination"
    ROUTES ||--o{ ROUTE_SEGMENTS : contains
    TRUCKS ||--o{ TRUCK_COMPARTMENTS : has
    TEMPERATURE_ZONES ||--o{ TRUCK_COMPARTMENTS : defines
    TRUCKS ||--o{ TRUCK_JOURNEYS : operates
    ROUTES ||--o{ TRUCK_JOURNEYS : follows
    TRUCK_JOURNEYS ||--o{ CAPACITY_BUCKETS : tracks
    ROUTE_SEGMENTS ||--o{ CAPACITY_BUCKETS : scoped_to
    TRUCK_COMPARTMENTS ||--o{ CAPACITY_BUCKETS : allocates

    SHIPMENTS ||--o{ BOOKING_ALLOCATIONS : split_into
    TRUCK_COMPARTMENTS ||--o{ BOOKING_ALLOCATIONS : assigned_to
    TRUCK_JOURNEYS ||--o{ BOOKING_ALLOCATIONS : rides_on
    BOOKING_ALLOCATIONS ||--o{ BOOKING_ALLOCATION_SEGMENTS : occupies
    CAPACITY_BUCKETS ||--o{ BOOKING_ALLOCATION_SEGMENTS : reserves

    TRUCKS ||--o{ TEMPERATURE_READINGS : emits
    TRUCKS ||--o{ DISRUPTIONS : suffers
    DISRUPTIONS ||--o{ RESCUE_PLANS : generates
    RESCUE_PLANS ||--o{ RESCUE_CANDIDATES : evaluates
    RESCUE_PLANS ||--o{ RESCUE_ALLOCATIONS : transfers
    RESCUE_PLANS ||--o{ DISPATCH_DECISIONS : decides
```

### Hard Database Guarantees
| Invariant | PostgreSQL Enforcement | Problem Solved |
|---|---|---|
| No duplicate bucket per journey/segment/compartment | `UNIQUE(journey_id, route_segment_id, compartment_id)` | Capacity modeling integrity |
| Zero overselling & zero negative capacity | `CHECK (reserved_pallets >= 0 AND reserved_pallets <= total_pallets)` + guarded `UPDATE` + `FOR UPDATE` | Flash-surge overselling |
| No duplicate booking per idempotency key | `UNIQUE(scope, key)` + `request_hash` check | ERP retry storms |
| No duplicate webhook alert | `UNIQUE(provider, external_event_id)` | IoT webhook storms |
| At most **one** approved/dispatched rescue per disruption | Partial unique index `one_active_rescue_per_disruption ON rescue_plans(disruption_id) WHERE status IN ('APPROVED', 'DISPATCHED')` | Double-dispatched rescue trucks |
| Conflict-free dispatcher overrides | `disruptions.version` optimistic lock + `SELECT ... FOR UPDATE` | Simultaneous conflicting overrides |
| Valid temperature ranges | `CHECK (min_temp_c <= max_temp_c)` | Safe cold-chain guarantees |

---

## 3. How Each Business Problem Is Solved

### Problem 1: Flash-Surge Overselling & Split-Shipment Deadlocks
1. Booking request specifies `originHubId`, `destinationHubId`, `tempMinC`, `tempMaxC`, `palletQuantity`, and `spoilageDeadlineAt` (optional).
2. Planner finds contiguous route segments covering origin → destination and compatible compartments where **`compartment.minTempC <= cargo.tempMinC && compartment.maxTempC >= cargo.tempMaxC`** (strict numeric range containment, NOT string label matching).
3. Inside a single `prisma.$transaction()`:
   - Collect ALL required `capacity_bucket.id` values across all split trucks and all route segments.
   - **Sort UUIDs lexicographically** before executing `SELECT ... FROM capacity_buckets WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE` (eliminates circular wait deadlocks).
   - Run guarded SQL update on every bucket:
     ```sql
     UPDATE capacity_buckets
     SET reserved_pallets = reserved_pallets + $1, version = version + 1, updated_at = now()
     WHERE id = $2::uuid
       AND reserved_pallets + $1 <= total_pallets
     RETURNING id, total_pallets, reserved_pallets;
     ```
   - If **any** leg fails, throw `InsufficientCapacityException` → PostgreSQL rolls back the entire transaction (zero partial/stranded cargo).
   - Insert `shipments`, `booking_allocations`, `booking_allocation_segments`, `audit_logs`, and `outbox_events` atomically in the same transaction.
4. Supports bounded retry on PostgreSQL serialization/deadlock errors (`40001` / `40P01`).

### Problem 2: Duplicate Webhook & Retry Storms
- **Bookings (`POST /api/v1/bookings`)**:
  - Reads `Idempotency-Key` header (optional or required; strongly enforced when provided).
  - Computes canonical SHA-256 hash of request body.
  - Atomic insert into `idempotency_keys (scope, key, request_hash, status='PROCESSING')`.
  - If key exists:
    - Different `request_hash` → **`409 Conflict`** (`IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`).
    - Same hash + `COMPLETED` → return exact stored status & body with header `X-Idempotency-Replay: true`.
    - Same hash + `PROCESSING` → wait briefly or return **`409 Conflict`** (`IDEMPOTENCY_IN_PROGRESS`).
  - Final `response_body`, `response_status`, and `status='COMPLETED'` are saved **inside the exact same database transaction** as the booking allocation!
- **Webhooks (`POST /api/v1/webhooks/iot/temperature`, `POST /api/v1/webhooks/trucking/disruption`)**:
  - Deduplicated via `webhook_events` `UNIQUE(provider, external_event_id)`.
  - Duplicate event returns `200 OK` with `{ deduplicated: true, webhookEventId, disruptionId }` without creating duplicate disruptions or rescue plans.

### Problem 3: Mid-Route Cooling Failures & Local AI-Assisted Rescue Planner
Three strictly separated stages — **zero paid API keys required**:
1. **`CandidateFilterService` (Hard Deterministic Gate)**
   - Rejects any truck/compartment that is:
     - Not `ACTIVE` or is the disrupted truck itself
     - Temperature-incompatible (`comp.minTempC > cargo.tempMinC || comp.maxTempC < cargo.tempMaxC`)
     - Missing required segments covering the remaining journey
     - Insufficient available pallets across the bottleneck segment
     - ETA exceeding the cargo's remaining safe transport window (`estimatedArrivalMinutes > minutesUntilSpoilage`)
   - Stores **every evaluated candidate**, including rejected ones with structured `rejectionReason`, for full dispatcher transparency.
2. **`CandidateRankingService` (Local AI-Assisted Weighted Scorer)**
   - Normalized 0–100 score:
     $$\text{Score} = 0.45 \cdot E + 0.30 \cdot C + 0.25 \cdot R$$
     - $E$ = ETA margin before spoilage deadline
     - $C$ = Capacity fit score (prefers snug fit to preserve large blocks for future emergencies)
     - $R$ = Route proximity & corridor overlap score (Haversine distance + segment match)
   - Generates deterministic natural-language rationale (e.g., *"Ranks #1 (Score 89.4): arrives 68 min before vaccine spoilage deadline, exact 2–8°C containment, snug 12/14 pallet fit on Dhaka–Chattogram corridor."*).
   - Optional local Ollama adapter boundary (`OLLAMA_URL` env var) can enrich narrative text without ever influencing eligibility or capacity.
3. **`RescueValidatorService` (Non-Bypassable Safety Gate)**
   - Re-checks all hard constraints both when creating rescue plans AND again **inside the approval transaction** right after locking capacity buckets.
   - Calls the **same `CapacityEngineService`** used by normal bookings.

### Problem 4: Conflicting Dispatcher Overrides
- Every plan approval/override/rejection takes `{ expectedVersion, dispatcherRef, reason }`.
- Inside `prisma.$transaction()`:
  1. `SELECT id, version, status, truck_id FROM disruptions WHERE id = $1::uuid FOR UPDATE`
  2. If `disruption.version !== expectedVersion` OR `disruption.status` is already `RESOLVED` / `RESCUE_DISPATCHED` → record audit conflict event (in post-rollback safe logger or separate write) and throw **`409 Conflict`** (`RESCUE_PLAN_CONFLICT`).
  3. Lock target rescue plan AND re-validate candidate capacity via `RescueValidatorService` + `CapacityEngineService`.
  4. Atomically reserve rescue truck capacity buckets (sorted `FOR UPDATE`) and release old failed truck's remaining segment buckets.
  5. Mark winning plan `APPROVED` (or `DISPATCHED`), auto-mark competing `PENDING` plans `SUPERSEDED`.
  6. Increment `disruptions.version = version + 1`.
  7. Insert immutable `dispatch_decisions` row + `audit_logs` + `outbox_events`.
- Backed at DB level by partial unique index `one_active_rescue_per_disruption`.

---

## 4. Transactional Outbox & Real-Time Architecture

- Critical mutations append rows to `outbox_events` inside their ACID transaction.
- Dedicated `worker` process (`node dist/worker.main.js`) polls pending rows using:
  ```sql
  SELECT * FROM outbox_events
  WHERE published_at IS NULL
  ORDER BY created_at ASC
  LIMIT 50
  FOR UPDATE SKIP LOCKED
  ```
- Publishes jobs into **BullMQ** (`events` queue) on Redis 7.
- Queue processor marks event processed and publishes to Redis pub/sub channel `coldchain:events`.
- `backend` API subscribes to `coldchain:events` and broadcasts live updates over **Socket.IO** to connected operations console clients.

---

## 5. REST API Surface (`/api/v1`)

| Domain | Method | Path | Purpose |
|---|---|---|---|
| Health | `GET` | `/health` | DB + Redis readiness |
| Fleet | `GET/POST` | `/fleet/trucks` | List / create trucks + compartments |
| Fleet | `GET/PATCH` | `/fleet/trucks/:id`, `/status` | Truck detail & status update |
| Fleet | `GET/POST` | `/fleet/zones` | Temperature zones |
| Routes | `GET/POST` | `/routes/hubs`, `/routes` | Hubs, corridors, segments |
| Routes | `GET/POST` | `/routes/journeys` | Active truck journeys + auto-generated capacity buckets |
| Capacity | `GET` | `/capacity/availability` | Live segment-level availability matrix |
| Capacity | `GET` | `/capacity/trucks/:id` | Per-truck compartment & segment breakdown |
| Bookings | `POST` | `/bookings` | Atomic single/split booking (supports `Idempotency-Key`) |
| Bookings | `GET` | `/bookings`, `/bookings/:id` | List / inspect bookings & allocations |
| Bookings | `POST` | `/bookings/:id/cancel` | Cancel & atomically release segment buckets |
| Webhooks | `POST` | `/webhooks/iot/temperature` | Deduplicated IoT temperature reading & alert |
| Webhooks | `POST` | `/webhooks/trucking/disruption` | Deduplicated breakdown / delay disruption |
| Disruptions | `GET` | `/disruptions`, `/disruptions/:id` | Active/resolved disruptions + affected cargo |
| Disruptions | `POST` | `/disruptions/:id/rescue-plans` | Trigger deterministic filter + local AI ranking |
| Rescue | `GET` | `/rescue-plans/:id` | Plan, ranked candidates, rejected reasons |
| Dispatch | `POST` | `/rescue-plans/:id/approve` | Atomic approve with `expectedVersion` |
| Dispatch | `POST` | `/rescue-plans/:id/override` | Atomic override (supports custom candidate/note) |
| Dispatch | `POST` | `/rescue-plans/:id/reject` | Reject pending plan with audit record |
| Audit | `GET` | `/audit` | Paginated immutable audit trail |
| Outbox | `GET` | `/audit/outbox` | Outbox delivery visibility for evaluators |

### Socket.IO Events
`booking.confirmed` · `booking.cancelled` · `capacity.updated` · `truck.status.changed` · `truck.temperature.alert` · `disruption.created` · `disruption.updated` · `rescue.plan.generated` · `rescue.plan.approved` · `rescue.plan.rejected` · `rescue.plan.superseded`

---

## 6. Folder Structure

```text
d:\cold-chain-slot-allocator\
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   ├── src/
│   │   ├── main.ts
│   │   ├── worker.main.ts
│   │   ├── app.module.ts
│   │   ├── worker.module.ts
│   │   ├── config/
│   │   ├── common/
│   │   ├── database/
│   │   ├── fleet/
│   │   ├── routes/
│   │   ├── capacity/
│   │   ├── idempotency/
│   │   ├── bookings/
│   │   ├── disruptions/
│   │   ├── rescue/
│   │   ├── dispatch/
│   │   ├── audit/
│   │   ├── notifications/
│   │   └── workers/
│   ├── test/
│   │   └── concurrency.e2e-spec.ts
│   ├── Dockerfile
│   └── package.json
├── frontend/                  # Phase 2 (Next.js Operations Console)
├── docs/
│   └── backend-architecture.md
├── docker-compose.yml
├── .env.example
└── README.md
```
