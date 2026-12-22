# Architecture

## System context

EV Care & Charge is a three-tier web application: a React SPA, an Express REST API and a Python ML service, backed by SQLite in this demo.

```mermaid
flowchart LR
  U[Browser<br/>EV owner · Center owner · Technician<br/>Charging operator · Super admin]
  W[React SPA<br/>Vite + Tailwind]
  A[Express API<br/>TypeScript · JWT · RBAC]
  M[FastAPI AI service<br/>scikit-learn]
  D[(SQLite<br/>evcare.db)]
  F[Local uploads<br/>photos & documents]

  U -->|HTTPS / JSON| W
  W -->|/api + Bearer token| A
  A -->|/predict · /model-info| M
  A --> D
  A --> F
  M -.->|synthetic demo models| A
```

In development, Vite proxies `/api` and `/uploads` to the API on port 4000. In production, the Express app serves `frontend/dist` with an SPA fallback.

## Backend modules

| Module | Responsibilities |
| --- | --- |
| `auth.ts` | Register (customer/business), login, `/auth/me`, session payload |
| `vehicles.ts` | EV CRUD, battery + warranty records, per-owner isolation |
| `batteries.ts` | Readings, simulation, AI analysis, predictions, insights, reports, PDFs, verification |
| `serviceRequests.ts` | Booking creation, listing, detail, status transitions, technician assignment, reviews |
| `center.ts` | Center-owner workspace: overview, job cards, technicians, diagnostics, repairs, spare parts, inventory, warranties, invoices, customers, reports, settings |
| `provider.ts` | Provider services & pricing, branches, quotations (provider + customer approval), pickup & drop, roadside assistance, review replies |
| `technician.ts` | Assigned jobs, job-card updates, final report, spare requests |
| `charging.ts` | Operator stations/chargers/connectors, customer sessions, stop/cancel, operator reports |
| `supplier.ts` | Supplier catalogue, stock and order fulfilment, customer spare-parts marketplace |
| `support.ts` | Support ticket queue, conversations, assignment and resolution |
| `payments.ts` | Invoices/payments listing, simulated payment, receipt PDF, admin refund |
| `admin.ts` | Business/station verification, users, transactions, complaints, reports, AI monitoring, audit logs, catalogue, platform settings |
| `dashboard.ts` | Aggregated customer dashboard |
| `notifications.ts` | In-app notification list, read one/all |
| `profile.ts` | Profile update, password change, account deletion |
| `public.ts` | Public stats, center discovery, charging discovery, catalogue, reviews, contact |
| `uploads.ts` | Authenticated multipart file uploads |

Cross-cutting services:

- `services/access.ts` — membership/organization lookup, center/technician context, vehicle/battery access assertions.
- `services/workflow.ts` — valid service status transitions, detail aggregation, technician assignment, notifications and audit on transition.
- `services/diagnostics.ts` — feature extraction, AI client call, prediction/report persistence.
- `services/ai-client.ts` — FastAPI call with a deterministic Node fallback.
- `services/billing.ts` — service/charging invoice + pending payment creation.

## Frontend structure

```
src/
├── App.tsx              route table + role guards
├── layouts/             one dashboard shell per role
├── pages/
│   ├── public/          landing, discovery, AI explainer, safety, contact, auth
│   ├── customer/        overview, vehicles, battery health, bookings, charging, payments
│   ├── center/          requests, job cards, diagnostics, staff, inventory, billing…
│   ├── technician/      overview, jobs, job detail
│   ├── operator/        overview, stations, sessions, reports, settings
│   ├── supplier/        overview, products, orders
│   ├── support/         overview, ticket queue
│   ├── admin/           verification, users, transactions, complaints, reports…
│   └── shared/          profile, notifications
├── components/          UI kit, charts, Leaflet map, layouts, profile forms
├── contexts/            AuthContext, ToastContext
├── hooks/useApi.ts      async data loading + reload
├── lib/                 fetch wrapper, formatters
└── types.ts             shared domain types
```

## Authentication & authorization

```mermaid
sequenceDiagram
  participant User
  participant SPA
  participant API
  User->>SPA: email + password
  SPA->>API: POST /api/auth/login
  API->>API: bcrypt.compare + status check
  API-->>SPA: JWT + user/organization/center/technician
  SPA->>SPA: store token (localStorage)
  SPA->>API: subsequent /api calls with Bearer token
  API->>API: verify JWT, load user, check role & organization
  API-->>SPA: authorized data only
```

- Passwords are hashed with bcrypt; JWT secrets and DB paths come from environment variables.
- Route middleware enforces authentication and roles (`requireAuth`, `requireRole`).
- Business records are additionally scoped by `organization_id` or ownership checks in the query itself.
- Suspended users are rejected on every request (existing tokens included).
- Pending or rejected organizations can sign in but `requireCenterOrg` / `requireOperatorOrg` block operational writes; read endpoints use loose context and return `pending_approval: true`.

### Role capability matrix (summary)

| Capability | Customer | Center owner | Technician | Operator | Super admin |
| --- | :-: | :-: | :-: | :-: | :-: |
| Own vehicles & battery records | ✓ | read (linked) | read (assigned) | — | ✓ |
| Simulated readings | own | linked | assigned | — | ✓ |
| Manual diagnostic readings | — | linked | assigned | — | ✓ |
| Book service / approve repair / review | ✓ | — | — | — | — |
| Manage center requests & staff | — | own org | — | — | ✓ |
| Update job card | — | own org | assigned only | — | ✓ |
| Manage stations / chargers | — | — | — | own org | ✓ |
| Provider services, branches, quotations | — | own org | — | — | ✓ |
| Pickup / roadside updates | — | own org | — | — | ✓ |
| Supplier catalogue & orders | — | — | — | — | ✓ (supplier) |
| Support ticket queue | — | — | — | — | ✓ (support) |
| Start charging session | ✓ | — | — | — | ✓ |
| Stop/cancel sessions | own | — | — | own org | ✓ |
| Verify businesses/stations | — | — | — | — | ✓ |
| Refund payments | — | — | — | — | ✓ |
| Platform settings & catalogue | — | — | — | — | ✓ |

## Battery diagnostic data flow

```mermaid
sequenceDiagram
  participant Owner
  participant API
  participant DB
  participant AI
  Owner->>API: POST /batteries/:id/simulate (or technician reading)
  API->>DB: insert battery_readings (source, raw values)
  API->>AI: POST /predict (reading + battery + history)
  AI-->>API: SOH, degradation, anomaly, risk, recommendation, model version
  API->>DB: insert ai_predictions
  API->>DB: insert battery_reports (snapshot)
  API-->>Owner: reading + prediction + report + engine
```

Raw readings, predictions and reports are separate rows/tables. A report is an immutable snapshot linked to the reading and prediction that produced it, and can be verified by a technician (stored separately).

## Service workflow

```
PENDING → CONFIRMED → VEHICLE_RECEIVED → INSPECTION → DIAGNOSIS_COMPLETED
        → REPAIR_APPROVED → REPAIR_IN_PROGRESS → QUALITY_CHECK → COMPLETED
                                                  ↘ CANCELLED / REJECTED
```

- Customers can cancel before hand-over and approve or decline a repair after diagnosis.
- Technicians advance diagnosis, repair and quality-check stages for their own jobs.
- Center owners manage the whole flow for their organization.
- Each transition writes `service_status_history`, an audit log, and notifications.
- Completion auto-generates a service invoice when none exists.

## Charging session lifecycle (simulated)

1. Customer selects an approved station, charger and available connector.
2. API creates a `CHARGING` session, marks the connector `IN_USE`, and the charger `CHARGING`.
3. Energy is computed from charger power × simulated duration × efficiency, capped by battery headroom.
4. Stopping creates a charging invoice + pending payment, restores the connector and refreshes charger status.
5. The customer pays through the simulated gateway; cancelling before stop leaves no charge.

## AI fallback

If the FastAPI service is unreachable or times out, `ai-client.ts` produces a deterministic estimate in Node, labelled `engine: node_fallback` with model version `evcare-soh-fallback-v1.0`. The UI always shows the engine and model version, so a fallback result is never presented as the trained model.

## Security notes

- Helmet, CORS allow-list, JSON body limits, rate limiting on auth and general API routes.
- zod validation for request bodies and query values.
- Upload restrictions (MIME/extension and size) with authenticated access.
- Organization-scoped queries for multi-tenant isolation.
- Audit logging of sensitive actions.
- Account deletion for customers with password + typed confirmation.
- Card data is never collected or stored; the gateway is simulated.

## Production path

| Demo | Production recommendation |
| --- | --- |
| SQLite file | PostgreSQL / Supabase with row-level security |
| Simulated gateway | India-supported gateway (e.g. Razorpay) after verification |
| Database charger state | OCPP 1.6/2.0.1 CSMS integration |
| Synthetic AI models | Retrain/validate on labelled field battery data |
| Vite proxy / Express static | Managed frontend hosting + CDN |
| In-app notifications | Email / FCM push / SMS / WhatsApp providers |
