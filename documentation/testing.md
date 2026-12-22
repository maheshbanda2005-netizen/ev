# Testing

## Automated tests

The backend has five integration suites using Node's built-in test runner (`node:test`) with `tsx`. They exercise the real Express app against a temporary SQLite database, and force the deterministic Node AI fallback (`AI_SERVICE_URL=http://127.0.0.1:9`) so results do not depend on the Python service.

```powershell
npm test                 # from the repository root
# or
npm test --workspace backend
# single file
npx tsx --test src/tests/workflow.test.ts   # from backend/
```

| Suite | Tests | What it covers |
| --- | ---: | --- |
| `auth.test.ts` | 6 | Health check, every seeded role can sign in, wrong password/suspended login, customer registration validation + duplicates, business registration creates a pending organization and locks actions, pending/rejected businesses can sign in but cannot act, cross-role boundaries |
| `batteries.test.ts` | 4 | Vehicle ownership + unknown-spec handling + CRUD, customer isolation, simulated readings → AI analysis → stored report → PDF, manual reading restrictions and validation |
| `workflow.test.ts` | 3 | Full booking → confirm → assign → diagnose → approve → repair → complete → invoice → simulated payment → review, cancellation/rejection/re-booking rules, center read endpoints and role rejection |
| `platform.test.ts` | 5 | Charging session start/stop/invoice/payment/cancel + isolation, operator pending lock + station/charger/connector management + admin approval, super-admin org approval & immediate suspension, catalogue/settings/complaints, profile update/password change/account deletion |
| `provider.test.ts` | 6 | Provider services & branches (org-scoped, pending lock), quotation create/send/approve/reject + workflow advance, pickup/roadside updates, supplier catalogue + marketplace orders + stock transitions, support triage/replies/resolution rules, notification preferences |

Latest run: **24/24 passing**.

Other static checks:

```powershell
npm run typecheck        # backend tsc --noEmit + frontend tsc -b --noEmit
npm run build            # backend tsc build + frontend vite production build
```

## Browser smoke test

All 61 authenticated dashboard routes were rendered in headless Chrome against the live seeded API with a real JWT per role (public pages were separately checked with headless DOM dumps):

- 13 customer pages (overview, vehicles, vehicle battery health, bookings, booking detail, book service, charging, charging history, marketplace, support, payments, notifications, profile)
- 20 center-owner pages (overview, requests, request detail, quotations, services, pickup & drop, roadside, job cards, job-card detail, diagnostics, technicians, inventory, warranties, invoices, customers, reviews, branches, reports, settings, profile)
- 3 technician pages (overview, jobs, job detail)
- 5 operator pages (overview, stations, sessions, reports, settings)
- 4 supplier pages (overview, products, orders, profile)
- 3 support pages (overview, tickets, profile)
- 13 super-admin pages (overview, organizations, centers, stations, users, transactions, complaints, reports, AI models, audit logs, battery models, settings, profile)

60/61 passed with no React runtime exceptions or Vite error overlays. The single “failure” was a label check: the operator overview heading is the organization name rather than the literal string “Charging operator overview”; the page rendered correctly.

## Manual end-to-end checklist

Use the seeded demo accounts from the README.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Register a customer (or sign in as `arjun@example.com`) | Lands on `/customer` |
| 2 | Add an EV with partial battery specs | Vehicle saved; unknown fields stay blank |
| 3 | Open the vehicle → simulate **normal** reading | SOH estimate, reading chart and report created |
| 4 | Simulate **high temperature** | Anomaly flag, high/critical risk and safety instructions shown |
| 5 | Download the report PDF | PDF opens with reading, prediction, disclaimer |
| 6 | Book a service at VoltGuru | Booking appears in customer and center dashboards |
| 7 | Sign in as `owner@voltguru.in` → confirm → assign `tech@voltguru.in` | Status becomes INSPECTION; technician notified |
| 8 | Sign in as `tech@voltguru.in` → add reading, checklist, diagnosis, final report → advance | Customer sees diagnosis; history updated |
| 9 | Customer approves repair | Status becomes REPAIR_APPROVED |
| 10 | Owner/technician completes repair → quality check → complete | Invoice auto-generated |
| 11 | Customer pays the invoice | Status PAID; receipt PDF downloadable |
| 12 | Find a charging station → start session → stop with 30 simulated minutes | Energy, invoice and pending payment created |
| 13 | Pay the charging invoice | Paid; appears in charging history and payments |
| 14 | Sign in as `admin@evcare.in` | Pending businesses/stations visible; approve/reject works; audit log records it |
| 15 | Center creates a quotation for the seeded diagnosis request, signs in as `priya@example.com` and approves it | Request moves to repair-approved; quote becomes APPROVED |
| 16 | Center updates the seeded pickup & drop request, then the seeded roadside request | Customer sees the new status in the booking detail |
| 17 | Customer orders a spare part; sign in as `supplier@evparts.in` and ship it | Stock reduced; order status updated; customer notified |
| 18 | Submit a complaint, then sign in as `support@evcare.in` | Ticket can be triaged, replied to and resolved with a note |
| 19 | Sign in as `owner@sparkev.in` (pending) | Can sign in, sees pending banner, operational writes return 403 |
| 20 | Sign in as `rahul@example.com` (suspended) | Login blocked with a clear message |

## Permission spot-checks

- A customer cannot open another customer's vehicle or booking (404).
- A center owner cannot read another organization's requests, job cards, inventory or invoices.
- A technician only sees jobs assigned to them.
- A station operator only sees sessions at their own stations.
- Suspending a user invalidates existing tokens immediately.
- Pending/rejected organizations cannot create stations, technicians, invoices or settings changes.

## Known gaps

- No automated frontend unit/component tests; browser smoke testing was manual/headless.
- No load, penetration or accessibility audit yet.
- Hardware integration (OCPP/BMS) and a real payment gateway are out of scope, so those paths are not tested.
