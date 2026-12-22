# EV Care & Charge

**Smart EV Battery Service & Charging Management System** — a full-stack, multi-tenant demonstration platform for EV owners, battery service centers, technicians, charging operators, spare-parts suppliers, support agents and platform administrators.

> **Demo build.** Payments use a simulated gateway, charging sessions are simulated, and the AI models are trained on synthetic data. This is not a certified battery safety product.

---

## What it does

EV Care & Charge connects seven participants in one platform:

| Role | Dashboard | Main capabilities |
| --- | --- | --- |
| **EV owner** (`customer`) | `/customer` | Add EVs and battery details, run/simulate battery readings, review AI battery insights and PDF reports, book service (center, home, pickup & drop, roadside, walk-in), approve quotations, track repairs, find chargers, run simulated charging sessions, buy spare parts, get support, pay invoices, manage warranty/profile |
| **Service center owner** (`center_owner`) | `/center` | Accept/reject bookings, assign technicians, manage the 9-stage service workflow, quotations, provider services & pricing, job cards, repairs, pickup & drop, roadside assistance, spare inventory, warranty records, branches, invoices, staff, reviews, reports and business settings |
| **Technician** (`technician`) | `/technician` | Assigned jobs only, inspection checklist, diagnostic readings, photos, diagnosis/repair notes, spare part requests, final report, stage advancement |
| **Charging operator** (`station_operator`) | `/operator` | Stations, chargers and connectors, pricing, availability, monitor/stop/cancel simulated sessions, energy and revenue reports |
| **Spare-parts supplier** (`spare_parts_supplier`) | `/supplier` | Product catalogue, stock management, marketplace orders, order fulfilment and revenue |
| **Support agent** (`support_agent`) | `/support` | Ticket queue, triage, assignment, customer conversations, internal notes and resolutions |
| **Super admin** (`super_admin`) | `/admin` | Business and station verification, users, transactions and refunds, complaints, platform reports, AI model monitoring, audit logs, battery catalogue, platform settings |

A single service center can run on the platform alone, or many independent businesses can operate in isolated tenants.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS v4, React Router 7, Recharts, Leaflet (OpenStreetMap), lucide-react |
| Backend | Node.js 22+, Express 5, TypeScript (ESM), built-in `node:sqlite` (`DatabaseSync`), JWT, bcryptjs, zod v4, pdfkit, multer |
| AI service | Python 3.12, FastAPI, uvicorn, scikit-learn, pandas, numpy, joblib |
| Database | SQLite file at `backend/data/evcare.db` (self-contained demo; PostgreSQL/Supabase would be the production choice) |
| Maps | Leaflet + OpenStreetMap tiles (no API key) |

All dependencies are hoisted into the root `node_modules` through npm workspaces.

---

## Quick start

Requirements: **Node.js ≥ 22.5** (for `node:sqlite`) and npm. Python is only needed for the AI service; a portable Python is already present in this workspace at `.tools/python` on Windows.

```powershell
# from D:\ev
npm install
npm run seed      # reset the demo database and seed demo data
npm run dev       # AI (8000) + API (4000) + web (5173) together
```

Open **http://localhost:5173**.

The API runs at `http://localhost:4000`, the AI service at `http://127.0.0.1:8000`.
If the AI service is not running, the API still works in fallback mode and labels the engine `node_fallback`.

On Windows PowerShell use `npm.cmd` if script execution policy blocks `npm.ps1`.

### Other scripts

```powershell
npm run dev:web        # only Vite
npm run dev:api        # only Express API
npm run dev:ai         # only FastAPI AI service
npm run build          # type-check/build backend + frontend
npm start              # production backend (serves frontend/dist if built)
npm test               # backend integration tests (node:test)
npm run typecheck      # backend + frontend TypeScript
npm run seed           # re-seed the demo database
npm run train:ai       # retrain the synthetic-data AI models
```

---

## Demo accounts

All demo accounts use password **`Demo@123`** except the super admin.

| Role | Account | Password | Notes |
| --- | --- | --- | --- |
| Super admin | `admin@evcare.in` | `Admin@123` | Platform administration |
| EV owner | `arjun@example.com` | `Demo@123` | Tata Nexon EV + Ola S1 Pro, seeded history |
| EV owner | `priya@example.com`, `rohan@example.com`, `meera@example.com` | `Demo@123` | Additional customer records |
| EV owner (suspended) | `rahul@example.com` | `Demo@123` | Sign-in is blocked with a clear message |
| Service center | `owner@voltguru.in` | `Demo@123` | VoltGuru EV Care, Hyderabad — approved |
| Service center | `owner@ecovolt.in` | `Demo@123` | EcoVolt EV Service — approved |
| Service center | `owner@sparkev.in` | `Demo@123` | SparkEV Diagnostics — **pending verification** |
| Service center | `owner@chargeright.in` | `Demo@123` | ChargeRight Auto EV — **rejected** |
| Technician | `tech@voltguru.in`, `kavita@voltguru.in` | `Demo@123` | VoltGuru technicians |
| Technician | `tech@ecovolt.in` | `Demo@123` | EcoVolt technician |
| Charging operator | `operator@chargehub.in`, `operator@ecocharge.in` | `Demo@123` | Approved operators |
| Charging operator | `operator@voltpulse.in` | `Demo@123` | **Pending verification** |
| Spare-parts supplier | `supplier@evparts.in` | `Demo@123` | Ravi Menon · EV Parts India |
| Support agent | `support@evcare.in` | `Demo@123` | Ishita Bose · support desk |

The sign-in page has one-click demo account fill buttons.

---

## Suggested end-to-end demo flow

1. Register as a customer (or sign in as `arjun@example.com`) and add an EV under **My EVs & batteries**.
2. Open the vehicle and run a **simulated reading** (normal, high temperature, cell imbalance or accelerated degradation). Review the SOH estimate, degradation, anomaly flags, recommendation, readings chart and generated PDF report.
3. **Book a service**: choose a center, EV, service, date and time slot.
4. Sign in as `owner@voltguru.in`: confirm the request and **assign a technician**.
5. Sign in as `tech@voltguru.in`: record a reading, update the checklist/diagnosis, request a spare part, submit the final report and advance the stage.
6. Back as the owner: issue the spare part, add repair records, run the workflow to completion and generate/auto-generate the invoice.
7. Back as the customer: track the timeline, approve the repair quotation when the diagnosis is ready, review the final report, pay the simulated invoice and download the receipt.
8. Find a charging station, start a **simulated charging session**, stop it with a simulated duration, and pay the resulting charging invoice.
9. Browse the **spare-parts marketplace**, place an order, then sign in as `supplier@evparts.in` to confirm and ship it.
10. Submit a complaint from the contact page, then sign in as `support@evcare.in` to triage, reply and resolve the ticket.
11. Sign in as `admin@evcare.in` to approve a pending business/station, manage users, inspect audit logs and AI model monitoring.

---

## Project structure

```
ev/
├── backend/                 Express + TypeScript API
│   ├── src/
│   │   ├── modules/         auth, vehicles, batteries, serviceRequests, center,
│   │   │                    technician, charging, payments, admin, dashboard,
│   │   │                    notifications, profile, public, uploads
│   │   ├── services/        access control, workflow, diagnostics, AI client, billing
│   │   ├── middleware/      auth, errors, rate limits
│   │   ├── db/              schema, database helpers, seed
│   │   ├── utils/           PDF generation, helpers, errors
│   │   └── tests/           node:test integration suites
│   └── data/                SQLite database (generated)
├── frontend/                React + Vite SPA
│   └── src/
│       ├── pages/           public, customer, center, technician, operator, admin, shared
│       ├── layouts/         role-specific dashboard shells
│       ├── components/      UI kit, charts, map, layouts, profile forms
│       ├── contexts/        auth + toast
│       ├── lib/             API client, formatting
│       └── hooks/           data-loading hook
├── ai-engine/               FastAPI + scikit-learn service and training
├── documentation/           architecture, database/ER, testing notes
└── README.md
```

---

## AI battery analysis

Four components work together:

1. **SOH estimation** — Random Forest regressor over cycle count, temperatures, depth of discharge, fast-charge share, capacity/voltage specs, internal resistance, cell imbalance and age.
2. **Degradation prediction** — degradation rate per 100 cycles and an indicative remaining useful life in cycles.
3. **Anomaly detection** — Isolation Forest plus hard deterministic safety rules (for example high pack temperature or a wide cell-voltage spread).
4. **Maintenance recommendation** — rule-based priority and plain-language next step derived from the above.

Every prediction stores its **model version** and **data source**. Raw readings are stored separately from predictions and reports and are never overwritten.

**Honest limitations:** the demo models are trained on a synthetic physics-inspired dataset, not on real customer batteries. The metrics (MAE ≈ 0.65 %, R² ≈ 0.994) describe that synthetic held-out test set only. AI output is decision support, **not** a certified safety diagnosis. Physical inspection by a qualified technician is required.

If a reading shows high temperature or cell imbalance, the UI always shows safety instructions: stop charging, do not drive a hot/swollen/smoking pack, cool it in a ventilated area, and call emergency services (112 in India) if there is smoke, fire or swelling.

---

## Data honesty rules

- Unknown battery specs stay **NULL**; the platform never invents stored specifications.
- Simulated readings are labelled `SIMULATED`; other sources are `REAL_BMS`, `TEST_DEVICE` and `TECHNICIAN`.
- Charging sessions are labelled `SIMULATED`. No real charger is controlled.
- Payments are labelled as a simulated gateway (`SIM-...` references). No real money moves.
- Invoices apply an **illustrative 18% tax** and are in INR (initial market: India).
- Demo stations and centers are fictional. Station coordinates are for demonstration.

---

## Security & multi-tenancy

- JWT authentication with hashed passwords (bcrypt).
- Role-based route guards and organization-level isolation on every business record.
- Pending/rejected businesses can sign in but their operational actions are locked until admin approval.
- Input validation with zod, API rate limiting, Helmet headers, restricted CORS and validated file uploads.
- Audit logs for verification, workflow, payment, settings and AI actions.
- Account suspension takes effect immediately for existing tokens.
- Customers can delete their own account from the profile page.

---

## Known limitations / future integrations

- **SQLite instead of PostgreSQL/Supabase** for a self-contained demo. A production deployment would use PostgreSQL with row-level security.
- **No real payment gateway.** The simulated gateway should be replaced with an India-supported provider (e.g. Razorpay) after business verification.
- **No OCPP/CSMS integration.** Charger status is database state, not hardware telemetry. OCPP 1.6/2.0.1 would be required for live charger control and metering.
- **No real BMS/CAN integration.** Readings are simulated or manually entered; real BMS adapters depend on vehicle interfaces.
- **Synthetic AI training data.** Models must be retrained and validated on labelled field data before operational use.
- Email/SMS/WhatsApp/push delivery is not wired up: preferences are stored for future channel integrations, while in-app notifications work today.
- Spare-parts marketplace orders are recorded and fulfilled by the supplier; no marketplace payment is collected in this demo.
- Google Maps was replaced with OpenStreetMap/Leaflet to avoid an API-key dependency.

---

## Documentation

- [`documentation/project-overview.md`](documentation/project-overview.md) — abstract, problem statement, objectives and scope
- [`documentation/architecture.md`](documentation/architecture.md) — system design, modules, roles and data flow
- [`documentation/database-design.md`](documentation/database-design.md) — tables and ER diagram
- [`documentation/testing.md`](documentation/testing.md) — automated and manual test coverage
- [`ai-engine/README.md`](ai-engine/README.md) — models, training, API and metrics

---

*Prototype demonstration build. Not affiliated with any vehicle or charging hardware manufacturer.*
