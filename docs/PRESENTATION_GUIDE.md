# CareSlot — Complete Presentation & Viva Guide

> **Project Title:** CareSlot — Multi-Service Clinic Appointment & Token Scheduling System  
> **Architecture:** 4-Microservice Polyglot Platform (Node.js 18+ & Java 17) + MySQL 8.0 + Embedded H2 + Vanilla SPA  
> **Target Audience:** Project Evaluators, Technical Reviewers, Viva Examiners, and Demo Viewers

---

## 1. Elevator Pitch & Problem Statement

### What Problem Does CareSlot Solve?
Traditional hospital/clinic OPDs suffer from four operational failures:
1. **Unpredictable Waiting Times:** Patients do not know which token is currently inside the doctor's cabin or how many patients are ahead.
2. **Double-Booking Race Conditions:** Concurrent booking requests for the same doctor and time slot can overwrite each other without proper locking.
3. **Emergency Disruptions:** Walk-in emergencies need immediate preemption without corrupting normal sequential tokens.
4. **Queue Stalling from Absent Patients:** Calling an absent patient stalls the doctor's room unless there is a structured reporting buffer and reschedule/waitlist workflow.

### How CareSlot Solves It
CareSlot decomposes the clinic scheduling domain into **four specialized microservices** representing core Computer Science disciplines:
- **Team A (Operating Systems):** Queue data structures, CPU-style scheduling policies, mutex/semaphore slot leases, wait-for-graph deadlock detection & recovery, starvation alerts.
- **Team B (Data Structures & Algorithms):** AVL-balanced Augmented Interval Tree, Sorted-Array Binary Search, Sweep-Line conflict analytics, Red-Black Tree & HashMap slot indexing, versioned caching.
- **Team C (Database Management Systems):** 3NF relational schema in MySQL 8.0, `READ COMMITTED` + `SELECT ... FOR UPDATE` row locks, DB-level generated unique constraint `uq_live_slot`, idempotency keys, append-only audit log triggers, transactional outbox.
- **Team D (Web Engineering & BFF Gateway + Frontend):** Scrypt authentication, role-based access control (Admin / Doctor / Patient), 2-minute patient availability buffer, "Consultancy Going On" mode, real-time Server-Sent Events (SSE), and graceful offline fallback (`store.json`).

---

## 2. System Architecture & Data Flow

```mermaid
flowchart TD
    UI["Frontend SPA (frontend/index.html + script.js + style.css)"]
    D["Team D: BFF Gateway (Node.js, Port 3000)"]
    A["Team A: OS Scheduling Engine (Java 17, Port 4001)"]
    B["Team B: Availability Search Engine (Java 17 + Maven, Port 4002)"]
    C["Team C: DBMS & Transaction Manager (Node.js, Port 4000)"]
    MySQL[("MySQL 8.0: HospitalAppointmentDB")]
    H2[("Embedded H2 DB: availabilitydb")]

    UI <-->|"REST + SSE (/api/v1/ui/stream)"| D
    D -->|"Queue, Leases, Deadlocks, Metrics"| A
    D -->|"Free Slot Search, Conflicts, Calendars"| B
    D -->|"Bookings, Transitions, Audit, Outbox Polling (3s)"| C
    C -->|"ACID SQL + Row Locks + Triggers"| MySQL
    B -->|"5s Background Sync"| C
    B -->|"Local Fallback / Seed Cache"| H2
    A -->|"Read Confirmed Bookings"| C
```

### End-to-End Booking Sequence
1. **Search:** Patient selects a doctor & date -> Frontend calls `GET /api/v1/ui/calendars` / `POST /api/v1/availability/search` -> Team B queries its **AVL Augmented Interval Tree** (`O(k + log N)`) and ranks earliest free slots.
2. **Book:** Patient submits booking -> Team D generates `X-Correlation-ID` and `Idempotency-Key`, calls Team C `POST /api/v1/appointments`.
3. **Lock & Commit:** Team C acquires a MySQL `SELECT ... FOR UPDATE` row lock on the `Doctor` row, verifies working hours (`Doctor_Schedule`) and daily token limit, assigns the next sequential `token_number` (or `WAITLISTED` if capacity is full), inserts into `Appointment`, `Audit_Log`, and `Outbox_Event` inside one `READ COMMITTED` ACID transaction.
4. **Saga / Lease Coordination:** Team A provides `POST /internal/v1/locks/acquire` (TTL-based `SlotLeaseManager`) paired with Team C's `/internal/v1/appointments/commit` and `/internal/v1/appointments/compensate` rollback endpoints.
5. **Live Broadcast:** Team D broadcasts `appointment.created` (and polls Team C's `Outbox_Event` every 3 seconds) over **Server-Sent Events** (`GET /api/v1/ui/stream`), updating Patient, Doctor, and Admin dashboards immediately.

---

## 3. Complete Project Structure (File-by-File Inventory)

```text
Mini_ProjCombine/
├── frontend/                              # Static SPA (deployable on Vercel or served by Team D)
│   ├── index.html                         # Login/Register shell, sidebar nav, token slip & limit dialogs
│   ├── config.js                          # Runtime API_BASE override (empty locally, Render URL on Vercel)
│   ├── script.js                          # 1,600+ line SPA: views, SSE listener, 2-min countdown ticker
│   ├── style.css                          # Glassmorphism mesh UI, responsive cards, badges, print styles
│   └── vercel.json                        # Vercel static security headers & cleanUrls config
│
├── backend/
│   ├── team-a-scheduler/                  # Team A — Pure Java 17 OS Scheduler (Port 4001)
│   │   ├── AppointmentScheduler.java      # Queues, policies, SlotLeaseManager, WaitForGraph, Metrics
│   │   ├── SchedulerServer.java           # com.sun.net.httpserver REST + SSE server
│   │   ├── Json.java                      # Zero-dependency JSON parser/serializer
│   │   ├── TeamCClient.java               # java.net.http client reading live bookings from Team C
│   │   ├── TeamATest.java                 # 30-test unit + concurrency + benchmark suite
│   │   ├── Dockerfile                     # Java 17 container build for Render
│   │   └── .env.example                   # PORT, SERVICE_KEY, POLICY, TEAM_C_URL, TEAM_C_KEY
│   │
│   ├── team-b-availability/               # Team B — Java 17 + Maven Availability Engine (Port 4002)
│   │   ├── pom.xml                        # Jackson 2.17.2, H2 2.3.232, JUnit 5.10.3
│   │   ├── Dockerfile                     # Multi-stage Maven build -> JRE 17 Alpine runtime
│   │   ├── .env.example                   # PORT, SERVICE_KEY, TEAM_C_URL, TEAM_C_KEY
│   │   └── src/main/java/com/teamb/scheduler/
│   │       ├── Main.java                  # Bootstraps H2, IntervalIndex, 5s Team C sync, HTTP server
│   │       ├── api/AvailabilityServer.java# REST endpoints + built-in demo UI
│   │       ├── api/ApiKeyManager.java     # Fixed env key or auto-generated data/api-key.txt
│   │       ├── index/IntervalTree.java    # Self-balancing AVL Augmented Interval Tree
│   │       ├── index/IntervalIndex.java   # Dual index: IntervalTree + Sorted Array Binary Search
│   │       ├── index/SlotIndexManager.java# TreeMap (Red-Black) + HashMap + versioned search cache
│   │       ├── index/VersionRegistry.java # Monotonic calendar version counter for cache invalidation
│   │       ├── conflict/ConflictAnalytics.java # O(N log N) Sweep-Line overlap & utilization analyzer
│   │       ├── search/SearchRanking.java  # Free slot generation & earliest-start ranking
│   │       ├── db/SlotRepository.java     # Embedded H2 persistence (jdbc:h2:./data/availabilitydb)
│   │       ├── client/TeamCClient.java    # Pulls active appointments from Team C
│   │       ├── model/                     # Appointment.java, TimeSlot.java
│   │       ├── validator/RequestValidator.java
│   │       ├── result/ResultBuilder.java
│   │       └── exception/                 # InvalidSlotException.java, SlotAlreadyBookedException.java
│   │
│   ├── team-c-database-service/           # Team C — Node.js + MySQL 8.0 DBMS Service (Port 4000)
│   │   ├── src/server.js                  # 931-line HTTP REST server, ACID tx manager, audit, outbox
│   │   ├── db/careslot_team_c.sql         # Complete MySQL schema, triggers, views, seed data
│   │   ├── openapi.yaml                   # OpenAPI 3.0 specification for Team C
│   │   ├── tests/api-tests.js             # Functional, concurrency, idempotency & audit tests
│   │   ├── tests/load-test.js             # Load/stress benchmark script
│   │   ├── tests/recovery-drill.js        # Recovery verification drill
│   │   └── .env.example                   # DB_HOST/PORT/USER/PASSWORD/NAME/SSL, SERVICE_KEY
│   │
│   └── team-d-gateway/                    # Team D — Node.js Zero-Dep BFF Gateway (Port 3000)
│       ├── server.js                      # 1,650+ line BFF: Auth, RBAC, token queue, SSE, static serve
│       ├── teamA-client.js                # REST client -> Team A
│       ├── teamB-client.js                # REST client -> Team B
│       ├── teamC-client.js                # REST client -> Team C
│       ├── practice-teams.js              # Mock Teams A/B/C for isolated gateway testing
│       ├── data/store.json                # Local JSON store (standalone fallback mode)
│       ├── openapi-team-d.yaml            # OpenAPI 3.0 specification for Team D
│       └── .env.example                   # PORT, TEAM_A/B/C_URL & KEY, ALLOWED_ORIGINS
│
├── database/
│   ├── careslot_team_c.sql                # Canonical MySQL 8.0 schema + seed data
│   ├── availabilitydb.mv.db               # Pre-seeded H2 database file
│   └── README.md                          # Schema & setup documentation
│
├── docs/
│   ├── INTEGRATION_REPORT.md              # Cross-team contracts, sequence diagram, defect fixes
│   ├── PROJECT_AUDIT_REPORT.md            # Compliance matrix & measured KPIs
│   ├── TEST_RESULTS.md                    # Unit & E2E verification logs
│   ├── DATABASE_RESET_PLAN.md             # Safe data reset procedures
│   ├── REMAINING_TASKS.md                 # Phase tracker & startup reference
│   ├── PRESENTATION_GUIDE.md              # This presentation & viva reference
│   └── DEPLOYMENT_RENDER_VERCEL.md        # Step-by-step cloud deployment guide
│
├── render.yaml                            # Render Blueprint (Teams C, A, B, D)
├── start-all.bat / start-all.sh           # One-click local startup scripts
└── stop-all.bat / stop-all.sh             # One-click local shutdown scripts
```

---

## 4. Deep-Dive Technical Details (For Viva & Technical Slides)

### 4.1 Team A — Operating Systems Concepts (`backend/team-a-scheduler/`)
| Concept | Implementation in Code | Key Details to Mention |
| :--- | :--- | :--- |
| **Process Control Block Analogy** | `AppointmentScheduler.RequestControlBlock` | Wraps each `SchedulingRequest` with `arrivalTime`, `status` (`QUEUED`, `READY`, `SLOT_LOCKED`, `SCHEDULED`, `NO_SLOT`, `CONFLICT`, `WAITLISTED`, `REJECTED`), `queuePosition`, and `estimatedStart`. |
| **4 Queue Data Structures** | `ISchedulingQueue` interface | 1) `FifoQueue` (`ConcurrentLinkedQueue`), 2) `CircularQueue` (bounded ring buffer with dynamic 2× resize + `ReentrantLock`), 3) `PriorityQueueAdapter` (`PriorityBlockingQueue`), 4) `HeapQueue` (binary min-heap guarded by `ReentrantLock`). |
| **4 Scheduling Policies** | `createComparator(Policy)` | `FCFS` (arrival time), `PRIORITY` (priority descending + arrival tie-breaker), `EARLIEST_FIT` (preferred start time + arrival), `URGENCY` (weighted score `-(priority * 100 - durationMinutes)`). |
| **Mutual Exclusion & Leases** | `TimeSlot.lock`, `Semaphore(1)`, `SlotLeaseManager` | `SlotLeaseManager.acquire(slotId, holderId, timeoutSec)` grants exclusive TTL-expiring leases, cleans expired leases automatically, and supports idempotent re-acquisition by the same holder. |
| **Deadlock Detection & Recovery** | `WaitForGraph` (`detectCycles()`, `resolveDeadlock()`) | Maintains directed wait-for edges (`waitingTx -> holdingTx`). Uses **Depth-First Search (DFS)** with recursion stack (`onStack`) to find cycles; `resolveDeadlock()` selects a victim transaction and calls `removeNode(victim)` to break the cycle. |
| **Starvation Detection** | `starvationAlerts(List<QueueEntry>)` | Flags starvation if 3 or more `EMERGENCY` tokens jump ahead of a normal request whose `queuePosition > 8`. |
| **Telemetry & Streaming** | `MetricsCollector` & `/api/v1/stream/scheduling` | Tracks `received`, `scheduled`, `rejected`, `avg_wait_seconds`, and per-priority `count`/`avg_sec`/`max_sec`. |

### 4.2 Team B — Data Structures & Algorithms (`backend/team-b-availability/`)
| Structure / Algorithm | Class & File | Time Complexity | Key Details to Mention |
| :--- | :--- | :--- | :--- |
| **AVL Augmented Interval Tree** | `IntervalTree.java` | Insert: $O(\log N)$<br>Overlap Query: $O(k + \log N)$ | Self-balancing via LL, RR, LR, RL rotations. Each node stores `start`, `end`, `height`, and augmented `maxEnd` (maximum end time in its subtree) to prune subtrees during overlap queries. |
| **Sorted-Array Binary Search** | `IntervalIndex.lookupWithBinarySearch()` | $O(\log N + k)$ | Binary-searches `sortedAppointments` for the first booking `>= dayStart`, then scans until `>= dayEnd`. Used as a direct comparison variant against the Interval Tree. |
| **Sweep-Line Conflict Analytics** | `ConflictAnalytics.java` | $O(N \log N)$ | Emits `START` and `END` boundary `EndpointEvent`s, sorts chronologically (`END` sorted before `START` on equal timestamps so back-to-back slots do not false-conflict), and sweeps an active set to detect overlaps and compute `utilization_rate`. |
| **Red-Black Tree & Hash Slot Index** | `SlotIndexManager.java` | RB-Tree: $O(\log N)$<br>HashMap: $O(1)$ | Maintains both `TreeMap` (Red-Black Tree) and `ConcurrentHashMap` for slot key lookups, recording `lookup_time_us` in microseconds. |
| **Version-Aware Caching** | `VersionRegistry` + `SlotIndexManager` | $O(1)$ cache hit | Cache entries store `calendarVersion`; any interval update or 5-second Team C refresh increments the version, immediately invalidating stale cached searches. |

### 4.3 Team C — Database Management & Transactions (`backend/team-c-database-service/` & `database/`)
- **3NF Relational Schema (8 Tables, 2 Views):**
  - `Department` (6 seeded departments: Cardiology, Neurology, Orthopedics, Dermatology, Pediatrics, General)
  - `Users` (`public_id` like `AD-001`, `DR-001`, `PT-0001`; **stores zero passwords** — separation of concerns with Team D)
  - `Doctor` (`specialization`, `service`, `status` `ACTIVE`/`INACTIVE`, `daily_token_limit` with `CHECK (daily_token_limit > 0)`)
  - `Patient` (`date_of_birth`, `gender`, `address`)
  - `Doctor_Schedule` (date-specific working hours; `UNIQUE KEY uq_schedule`)
  - `Appointment` (10-state enum, `token_number`, `priority` `NORMAL`/`EMERGENCY`, optimistic lock `version`, `idempotency_key`)
  - `Audit_Log` (UUID PK, `before_json`, `after_json`, `correlation_id`, `source_service`)
  - `Outbox_Event` (`BIGINT AUTO_INCREMENT` cursor `event_id`, `type`, `payload_json`, `delivered`)
- **Double-Booking Prevention (Two Independent Layers):**
  1. **Service-Level Pessimistic Lock:** Every booking executes inside `tx()` with `SET TRANSACTION ISOLATION LEVEL READ COMMITTED` and `SELECT ... FROM Doctor WHERE public_id = ? FOR UPDATE` (plus automatic deadlock retry up to 3 attempts on `ER_LOCK_DEADLOCK`).
  2. **Database-Level Generated Unique Key:** Because MySQL lacks partial unique indexes, `Appointment` defines a stored generated column:
     ```sql
     live_start DATETIME GENERATED ALWAYS AS (
       CASE WHEN state IN ('REQUESTED','CONFIRMED','RESCHEDULED','CALLED','IN_CONSULTATION')
            THEN start_time ELSE NULL END
     ) STORED,
     UNIQUE KEY uq_live_slot (doctor_id, live_start)
     ```
     Since `NULL` values never collide in MySQL `UNIQUE` keys, cancelled/completed slots free up immediately while live double bookings are physically impossible at the storage engine level.
- **Immutable Audit Trail:** MySQL triggers `trg_audit_no_update` and `trg_audit_no_delete` raise `SQLSTATE '45000'` on any `UPDATE` or `DELETE` attempt against `Audit_Log`.
- **Idempotency:** `UNIQUE KEY uq_appt_idem (idempotency_key)` ensures retried `POST /api/v1/appointments` requests return HTTP `201` with header `Idempotent-Replay: true` and the original appointment.

### 4.4 Team D — BFF Gateway, Security & Clinic Workflow (`backend/team-d-gateway/` & `frontend/`)
- **Authentication & Security:**
  - Passwords hashed with `crypto.scryptSync(pw, salt, 32)` + 16-byte random salt, verified via `crypto.timingSafeEqual`.
  - Session tokens: 32-byte random hex Bearer tokens with 12-hour TTL.
  - Inter-service keys: `Authorization: Bearer <SERVICE_KEY>` verified with SHA-256 + `timingSafeEqual`.
  - Per-IP rate limiting: 30 req/min on `/session` and `/register`, 1,200 req/min on general routes.
  - Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- **Core Clinic Token Lifecycle:**
  1. **Sequential Daily Tokens:** Normal bookings receive sequential daily tokens (`#1`, `#2`, ... up to `daily_token_limit`, default `30`).
  2. **Emergency Priority:** Emergency requests (`POST /api/v1/ui/emergency`) receive `EM-xxx` codes and jump to the front of the queue ahead of normal tokens.
  3. **Call Next Token (`POST /api/v1/ui/tokens/call-next`):** Moves the next queued patient to `CALLED` and starts a **2-minute (120s) Availability Buffer** (`WAITING_PATIENT`), broadcasting `token.called` via SSE.
  4. **Mark Present -> Consultancy Going On (`POST /api/v1/ui/tokens/mark-present`):** Transitions token to `IN_CONSULTATION` and **stops the countdown timer** (displays *"🩺 Consultancy Going On"* with no rush timer during actual diagnosis).
  5. **Buffer Expiry Handling:** If 2 minutes elapse without check-in (`BUFFER_EXPIRED`), Admin can either **Reschedule Absent** (moves patient to end of queue with a new token) or **Put in Waitlist** (frees active slot; can restore later via `/tokens/restore-waitlist`).
  6. **Terminate Token (`POST /api/v1/ui/tokens/terminate`):** Marks consultation `COMPLETED` and clears the doctor's station for the next token.
  7. **Developer Reset (`POST /api/v1/ui/dev/reset-data`):** Clears operational appointments/tokens for clean demos while preserving all user login credentials.
- **Graceful Degradation:** If Team C, A, or B is offline, Team D continues serving the frontend and operating via `backend/team-d-gateway/data/store.json`.

---

## 5. Complete API Endpoint Summary

### Team D — BFF Gateway (`Port 3000`, Prefix `/api/v1/ui` unless noted)
- `GET /api/v1/health` — Public gateway health check
- `POST /session`, `DELETE /session`, `POST /register`, `GET /me`, `PATCH /me` — Auth & profile
- `GET /dashboard` — Role-aware live dashboard aggregation
- `GET /providers`, `POST /providers`, `PATCH /providers/:id`, `POST /providers/:id/token-limit`, `PUT /providers/:id/schedule` — Doctor & capacity management
- `GET /calendars`, `GET /availability`, `GET /tokens/date-info` — Slot lookup & daily token counts
- `POST /appointments`, `GET /appointments`, `GET /appointments/:id`, `POST /appointments/:id/cancel`, `POST /appointments/:id/reminders` — Bookings
- `POST /emergency` — Emergency priority token creation
- `GET /tokens/live`, `POST /tokens/call-next`, `POST /tokens/mark-present`, `POST /tokens/terminate`, `POST /tokens/reschedule-absent`, `POST /tokens/waitlist-absent`, `POST /tokens/restore-waitlist` — Queue state machine
- `GET /scheduling/metrics`, `GET /providers/:id/queue` — Proxied Team A telemetry
- `GET /reports/utilization`, `GET /audit`, `GET /notifications`, `GET /patients`, `POST /dev/reset-data` — Admin & reporting
- `GET /stream` — Server-Sent Events (SSE) live push channel

### Team C — DBMS Service (`Port 4000`)
- `GET /health` | `POST/GET /api/v1/users` | `GET /api/v1/providers` | `PATCH /internal/v1/providers/{id}` | `GET /api/v1/providers/{id}/calendar` | `PUT /internal/v1/providers/{id}/schedule`
- `POST/GET /api/v1/appointments` | `POST /api/v1/appointments/{id}/cancel` | `POST /internal/v1/appointments/{id}/transition`
- `POST /internal/v1/appointments/commit` | `POST /internal/v1/appointments/compensate`
- `GET /api/v1/reports/utilization` | `GET /api/v1/audit` | `GET /api/v1/events` | `POST /internal/v1/recovery/verify` | `POST /internal/v1/dev/reset-appointments`

### Team A — OS Scheduler (`Port 4001`)
- `GET /health` | `POST/GET /api/v1/scheduling/requests` | `POST /internal/v1/scheduler/run` | `GET /api/v1/scheduling/decisions/{id}`
- `POST /internal/v1/locks/acquire` | `DELETE /internal/v1/locks/{leaseId}` | `POST /internal/v1/deadlocks/analyse`
- `GET /api/v1/providers/{id}/queue` | `GET /api/v1/metrics/scheduling` | `GET /api/v1/stream/scheduling`

### Team B — Availability Engine (`Port 4002`)
- `GET /health` | `POST /api/v1/availability/search` | `GET /api/v1/availability/{searchId}` | `GET /api/v1/calendars` | `PUT /internal/v1/calendars/{id}/intervals`
- `POST /api/v1/calendars/analyse` | `GET /api/v1/metrics/availability` | `GET /internal/v1/slot-index/{key}` | `POST /internal/v1/slot-cache/invalidate`

---

## 6. Verified Benchmark & Test Metrics

| Suite | Command | Result | Key Measured Metric |
| :--- | :--- | :--- | :--- |
| **Team A Unit & Concurrency** | `javac TeamATest.java AppointmentScheduler.java Json.java && java TeamATest` | **30 / 30 PASS** | 1,000 queued requests processed in ~60–140 ms (target ≤ 200 ms); 0 duplicate leases across 50 parallel threads; DFS deadlock recovery verified. |
| **Team B Maven JUnit** | `mvn test` in `backend/team-b-availability` | **8 / 8 PASS** | 1,000 Interval Tree queries over 5,000 intervals in **2–3 ms** (target ≤ 100 ms); Sweep-line & validator tests pass. |
| **Team C Integration & Integrity** | `node tests/api-tests.js` (requires running MySQL + Team C) | **15 / 15 PASS** (documented) | Idempotent replay, parallel slot conflict `409`, illegal transition `409`, emergency preemption, audit trail verified. |
| **End-to-End Integration** | Cross-service API audit (documented in `docs/TEST_RESULTS.md`) | **29 / 29 PASS** | Full Team A + B + C + D API contract verification. |

---

## 7. Suggested 10-Slide Presentation Deck Outline

1. **Slide 1 — Title & Team Overview:** CareSlot: Distributed Clinic Appointment & Token Scheduling Platform (4-Team Microservice Architecture).
2. **Slide 2 — Problem Statement & Real-World Motivation:** Double-booking races, opaque wait times, emergency preemption, absent-patient bottlenecks.
3. **Slide 3 — High-Level Architecture:** Diagram showing Browser SPA -> Team D (BFF, 3000) -> Teams A (4001), B (4002), C (4000) -> MySQL 8.0 & H2.
4. **Slide 4 — Team A (Operating Systems Engine):** Queue implementations (FIFO, Circular, Priority, Heap), scheduling policies, `SlotLeaseManager` mutexes, `WaitForGraph` DFS deadlock resolution, starvation alerts.
5. **Slide 5 — Team B (Data Structures & Algorithms):** AVL Augmented Interval Tree (`O(k + log N)`), Sorted-Array Binary Search, `O(N log N)` Sweep-Line conflict detection, `TreeMap`/`HashMap` cache.
6. **Slide 6 — Team C (DBMS & Transaction Authority):** 3NF ERD (8 tables), `SELECT ... FOR UPDATE`, generated `uq_live_slot` column, idempotency, append-only `Audit_Log` triggers, `Outbox_Event`.
7. **Slide 7 — Team D (BFF, Security & Real-Time UX):** Scrypt hashing, server-side RBAC, correlation IDs, SSE live updates, standalone fallback resilience.
8. **Slide 8 — Key Clinic Workflows (Visual Walkthrough):** Patient booking -> Admin "Call Next" -> 2-Minute Availability Buffer -> "Consultancy Going On" -> Emergency Jump -> Absent Reschedule/Waitlist.
9. **Slide 9 — Verification & Performance Benchmarks:** 30/30 Team A tests (140 ms / 1k requests), 8/8 Team B tests (2 ms / 1k queries over 5k intervals), ACID conflict tests.
10. **Slide 10 — Live Demo & Future Scope:** Live walkthrough + cloud deployment (Vercel + Render + Cloud MySQL) + future extensions (SMS/WhatsApp alerts, multi-clinic sharding).

---

## 8. Live Demo Script (5 Minutes) & Default Credentials

| Role | Email / ID | Password | Demo Action |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@gmail.com` | `A@1234567` | Manage doctors, set daily token limit, call next token, trigger emergency, developer reset |
| **Doctor** | `rahul@hospital.com` | `Doctor@123` | View Dr. Rahul Patil (DR-001, Cardiologist) station, mark present, terminate token |
| **Doctor** | `sneha@hospital.com` | `Doctor@123` | DR-002 (Neurologist) |
| **Doctor** | `amit@hospital.com` | `Doctor@123` | DR-003 (Orthopedic Surgeon) |
| **Doctor** | `priya@hospital.com` | `Doctor@123` | DR-004 (Dermatologist) |
| **Patient** | *Register on UI* | *Any (≥ 6 chars)* | Book token, view live SSE countdown, view token slip |

**Step-by-Step Live Demo Sequence:**
1. Open **2 browser windows** side by side: Window 1 logged in as **Admin** (`admin@gmail.com`), Window 2 as a **Patient** (self-register in 10 seconds).
2. In Window 2 (Patient), open **Book Token**, pick Dr. Rahul Patil, book a slot -> show sequential Token `#1` and live wait estimate.
3. Book a second normal patient (or use Emergency) -> show **Emergency Priority** jumping to the front and activating the Emergency Banner on both screens via SSE without page refresh.
4. In Window 1 (Admin), click **Call Next Token** -> show the **2-Minute Availability Check** countdown bar updating simultaneously on Admin and Patient screens.
5. Click **Mark Present** -> show the countdown disappearing and switching to **🩺 Consultancy Going On**.
6. Click **Terminate & Complete Token** -> queue advances cleanly.

---

## 9. Anticipated Viva / Examiner Q&A

1. **Q: How do you guarantee zero double-bookings even if two patients click "Book" in the exact same millisecond?**  
   *A:* Defense in depth: Team C locks the `Doctor` row with `SELECT ... FOR UPDATE` inside a `READ COMMITTED` transaction, AND MySQL enforces a unique index `uq_live_slot (doctor_id, live_start)` via a stored generated column that is `NULL` only for terminal/cancelled states. Even if service logic failed, the database refuses a second live row for the same doctor and start time.
2. **Q: Why use an Augmented Interval Tree instead of scanning a list of appointments?**  
   *A:* Scanning takes $O(N)$ per query. By storing `maxEnd` at every node of an AVL-balanced tree, overlap queries prune entire subtrees whose `maxEnd < queryStart`, achieving $O(k + \log N)$ query time (verified at 2 ms for 1,000 queries over 5,000 intervals).
3. **Q: How does `Audit_Log` guarantee tamper-resistance?**  
   *A:* Two MySQL `BEFORE` triggers (`trg_audit_no_update` and `trg_audit_no_delete`) execute `SIGNAL SQLSTATE '45000'`, making the audit table strictly append-only.
4. **Q: Why Server-Sent Events (SSE) instead of WebSockets or polling?**  
   *A:* Queue updates are server-to-client broadcasts over standard HTTP/1.1 (`text/event-stream`), requiring zero extra libraries in Node.js and automatic reconnection in the browser's native `EventSource` API.
5. **Q: What happens if MySQL or Teams A/B go down during a presentation?**  
   *A:* Team D is engineered for **graceful degradation**: it detects unreachable downstream services and falls back seamlessly to its local `data/store.json` persistence so the UI and token queue remain operational.
