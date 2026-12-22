# Database Design

The demo uses SQLite (`backend/data/evcare.db`) with `PRAGMA foreign_keys = ON`. The schema is created in `backend/src/db/schema.ts` and seeded by `backend/src/db/seed.ts`.

In production this maps directly to PostgreSQL/Supabase with row-level security. Primary keys are text UUIDs, timestamps are stored as ISO UTC strings, and money is stored as REAL (use NUMERIC/DECIMAL in PostgreSQL for real billing).

## Entity–relationship overview

```mermaid
erDiagram
  USERS ||--o{ MEMBERSHIPS : has
  ORGANIZATIONS ||--o{ MEMBERSHIPS : includes
  ORGANIZATIONS ||--o{ SERVICE_CENTERS : operates
  ORGANIZATIONS ||--o{ TECHNICIANS : employs
  ORGANIZATIONS ||--o{ CHARGING_STATIONS : operates
  ORGANIZATIONS ||--o{ SPARE_PARTS : stocks
  ORGANIZATIONS ||--o{ INVOICES : issues

  USERS ||--o{ VEHICLES : owns
  VEHICLES ||--o{ BATTERIES : has
  BATTERIES ||--o{ BATTERY_READINGS : records
  BATTERIES ||--o{ AI_PREDICTIONS : analysed
  BATTERIES ||--o{ BATTERY_REPORTS : snapshots
  BATTERIES ||--o{ WARRANTIES : covered

  USERS ||--o{ SERVICE_REQUESTS : books
  SERVICE_CENTERS ||--o{ SERVICE_REQUESTS : receives
  VEHICLES ||--o{ SERVICE_REQUESTS : serviced
  SERVICE_REQUESTS ||--o{ SERVICE_STATUS_HISTORY : logs
  SERVICE_REQUESTS ||--o| JOB_CARDS : creates
  JOB_CARDS ||--o{ REPAIR_RECORDS : contains
  JOB_CARDS ||--o{ SPARE_PART_REQUESTS : requests
  TECHNICIANS ||--o{ JOB_CARDS : assigned
  SERVICE_REQUESTS ||--o{ REVIEWS : rated
  SERVICE_REQUESTS ||--o{ INVOICES : billed

  CHARGING_STATIONS ||--o{ CHARGERS : hosts
  CHARGERS ||--o{ CONNECTORS : provides
  USERS ||--o{ CHARGING_SESSIONS : starts
  VEHICLES ||--o{ CHARGING_SESSIONS : charged
  CHARGERS ||--o{ CHARGING_SESSIONS : delivers
  CONNECTORS ||--o{ CHARGING_SESSIONS : connects
  CHARGING_SESSIONS ||--o| INVOICES : billed
  INVOICES ||--o{ PAYMENTS : settled

  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ COMPLAINTS : submits
  USERS ||--o{ AUDIT_LOGS : acts
```

## Tables

### Identity & tenancy

| Table | Purpose | Key columns |
| --- | --- | --- |
| `users` | All accounts | `id`, `name`, `email` UNIQUE, `phone`, `password_hash`, `role`, `status` |
| `organizations` | Business tenants (service center or charging operator) | `id`, `name`, `business_type`, `status` (PENDING/APPROVED/REJECTED), `gstin`, contact/address fields, `created_by`, `reviewed_at`, `review_note` |
| `memberships` | User ↔ organization link | `user_id`, `organization_id`, `role`, UNIQUE(user, org) |

### Service center domain

| Table | Purpose | Key columns |
| --- | --- | --- |
| `service_centers` | Physical workshop profile | `organization_id`, `name`, address, `lat/lng`, `phone`, `services` JSON, `operating_hours` |
| `technicians` | Staff profile linked to a user login | `organization_id`, `user_id` UNIQUE, `name`, `specialization`, `status` |
| `spare_parts` | Spare-part inventory | `organization_id`, `name`, `sku`, `quantity`, `unit_price`, `reorder_level` |
| `service_requests` | Customer bookings | `reference`, `customer_id`, `center_id`, `vehicle_id`, `service_type`, `preferred_date`, `time_slot`, `status`, `estimated_cost`, `final_cost` |
| `service_status_history` | Append-only status timeline | `service_request_id`, `status`, `note`, `changed_by`, `changed_by_name`, `changed_by_role` |
| `job_cards` | Work order per booking | `service_request_id`, `technician_id`, `checklist` JSON, `inspection_notes`, `diagnosis`, `repair_notes`, `photos` JSON, `final_report`, `status` |
| `repair_records` | Parts/labour performed | `job_card_id`, `repair_type`, `description`, `parts_used` JSON, `cost`, `created_by` |
| `spare_part_requests` | Technician → center stock requests | `job_card_id`, `organization_id`, `requested_by`, `part_name`, `quantity`, `status` |
| `reviews` | Post-service ratings | `customer_id`, `organization_id`, `service_request_id`, `rating`, `comment` |

### Vehicle & battery domain

| Table | Purpose | Key columns |
| --- | --- | --- |
| `vehicles` | Registered EVs (all categories) | `owner_id`, `category`, `brand`, `model`, `registration_number`, `year`, `charger_compatibility` |
| `batteries` | One battery record per vehicle | `vehicle_id`, `serial_number`, `manufacturer`, `chemistry`, `capacity_kwh`, `nominal_voltage`, `bms_type`, `manufactured_date` |
| `warranties` | Battery warranty | `battery_id`, `provider`, `start_date`, `end_date`, `terms` |
| `battery_readings` | Raw time-series readings | `battery_id`, `recorded_at`, `soh`, `soc`, `voltage`, `current`, `temperature`, `cycle_count`, cell min/max, `internal_resistance_mohm`, `source`, `created_by` |
| `ai_predictions` | AI output per analysis | `battery_id`, `reading_id`, `soh_estimate`, `soh_measured`, `soh_confidence`, `degradation_rate_per_100_cycles`, `remaining_useful_life_cycles`, `anomaly_score`, `is_anomaly`, `risk_level`, `maintenance_recommendation`, `model_version`, `data_source`, `explanation` JSON |
| `battery_reports` | Immutable report snapshot | `battery_id`, `reading_id`, `prediction_id`, `title`, `soh`, `soc`, `diagnosis`, `recommendations`, `source`, `verified_by`, `verified_at` |

Unknown battery specifications are stored as `NULL`; the platform never fills them with invented values.

### Charging domain

| Table | Purpose | Key columns |
| --- | --- | --- |
| `charging_stations` | Operator station | `organization_id`, `name`, address, `lat/lng`, `status` (PENDING/APPROVED/REJECTED/INACTIVE), `operating_hours`, `amenities` JSON, `review_note` |
| `chargers` | Charger hardware record | `station_id`, `name`, `model`, `power_kw`, `charger_type` AC/DC, `protocol`, `status`, `price_per_kwh` |
| `connectors` | Plugs on a charger | `charger_id`, `connector_type`, `power_kw`, `status` (AVAILABLE/IN_USE/MAINTENANCE/OFFLINE) |
| `charging_sessions` | Simulated session | `customer_id`, `vehicle_id`, `charger_id`, `connector_id`, `status`, `start_soc`, `end_soc`, `energy_kwh`, `start_time`, `end_time`, `simulated_minutes`, `unit_price`, `amount`, `invoice_id`, `mode` |

### Billing, communication & governance

| Table | Purpose | Key columns |
| --- | --- | --- |
| `invoices` | Service and charging bills | `invoice_number`, `customer_id`, `organization_id`, `category`, `service_request_id`, `charging_session_id`, `subtotal`, `tax`, `total`, `status`, `paid_at` |
| `payments` | Payment attempts/settlements | `invoice_id`, `user_id`, `amount`, `type`, `status`, `method`, `reference`, `gateway`, `paid_at`, `notes` |
| `notifications` | In-app notifications | `user_id`, `title`, `message`, `type`, `link`, `is_read` |
| `complaints` | Contact-form / account complaints | `customer_id`, `name`, `email`, `organization_id`, `subject`, `message`, `category`, `status`, `resolution` |
| `audit_logs` | Sensitive action trail | `actor_id`, `actor_name`, `actor_role`, `action`, `entity`, `entity_id`, `details` JSON, `ip_address` |
| `battery_models` | Reference battery catalogue | `brand`, `model`, `chemistry`, `capacity_kwh`, `nominal_voltage`, `notes`, `is_active` |
| `platform_settings` | Key/value configuration | `key` (`platform_config`, `service_catalog`), `value` JSON, `updated_at` |

### Provider, supplier & support extensions

| Table | Purpose | Key columns |
| --- | --- | --- |
| `provider_services` | Services the center offers | `organization_id`, `name`, `brands`/`categories`/`required_skills` JSON, `duration`, `starting_price`, `quotation_based`, `status` |
| `provider_branches` | Multiple workshop locations | `organization_id`, `name`, address, `lat/lng`, `phone`, `manager_name`, `status` |
| `quotations` | Versioned written estimates | `service_request_id`, `organization_id`, `version`, `items` JSON, `labour_charge`, `parts_charge`, `tax`, `total`, `status` (DRAFT/SENT/APPROVED/REJECTED/SUPERSEDED), `response_note` |
| `supplier_products` | Spare-parts catalogue | `supplier_id`, `name`, `brand`, `category`, `part_number`, `compatible_models` JSON, `price`, `stock`, `warranty`, `condition`, `status` |
| `supplier_orders` | Marketplace orders | `order_number`, `customer_id`, `supplier_id`, `product_id`, `quantity`, `unit_price`, `total`, `status`, `shipping_address` |
| `complaint_messages` | Support conversation history | `complaint_id`, `sender_id`, `sender_name`, `sender_role`, `message`, `is_internal` |
| `notification_preferences` | Per-user channel/event preferences | `user_id` PK, `in_app`, `email`, `sms`, `whatsapp`, `push`, event flags, `updated_at` |

`service_requests` also stores `service_mode` (`center`, `home`, `pickup_drop`, `roadside`, `walk_in`), `pickup_address`, `pickup_status`, `pickup_person`, `roadside_status`, `assigned_mobile_tech` and `emergency_contact`. `reviews` stores the provider's public `response`, and `complaints` stores `ticket_number`, `priority` and `assigned_to`.

## Important data rules

- Raw readings are never overwritten by predictions; each prediction references its reading and model version.
- AI results store both the model version and the reading source so synthetic/fallback output stays traceable.
- Business data is scoped by `organization_id`; customer data by ownership.
- Service status changes are append-only in `service_status_history`.
- Charging session energy/amount is 0 until the session is stopped; cancelling never creates an invoice.
- Payment card details are never stored.
- Invoice tax is an illustrative 18% (`TAX_RATE` in `services/billing.ts`).

## Reset / inspect

```powershell
npm run seed                      # drop & reseed the demo database
```

```ts
// backend/ scripts or REPL
import { all } from './src/db/database.js';
console.log(all('SELECT name FROM sqlite_master WHERE type = ?', 'table'));
```
