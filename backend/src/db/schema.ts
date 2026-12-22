export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer','center_owner','technician','station_operator','super_admin','spare_parts_supplier','support_agent')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  business_type TEXT NOT NULL CHECK (business_type IN ('service_center','charging_operator')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  gstin TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  description TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, organization_id)
);

CREATE TABLE IF NOT EXISTS service_centers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  lat REAL,
  lng REAL,
  phone TEXT,
  email TEXT,
  services TEXT NOT NULL DEFAULT '[]',
  operating_hours TEXT,
  description TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS technicians (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  specialization TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('two_wheeler','three_wheeler','car','bus','commercial','fleet')),
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  registration_number TEXT NOT NULL,
  year INTEGER,
  charger_compatibility TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS batteries (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  serial_number TEXT,
  manufacturer TEXT,
  chemistry TEXT,
  capacity_kwh REAL,
  nominal_voltage REAL,
  bms_type TEXT,
  manufactured_date TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warranties (
  id TEXT PRIMARY KEY,
  battery_id TEXT NOT NULL REFERENCES batteries(id) ON DELETE CASCADE,
  provider TEXT,
  start_date TEXT,
  end_date TEXT,
  terms TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS battery_readings (
  id TEXT PRIMARY KEY,
  battery_id TEXT NOT NULL REFERENCES batteries(id) ON DELETE CASCADE,
  recorded_at TEXT NOT NULL,
  soh REAL,
  soc REAL,
  voltage REAL,
  current REAL,
  temperature REAL,
  cycle_count INTEGER,
  cell_voltage_min REAL,
  cell_voltage_max REAL,
  internal_resistance_mohm REAL,
  source TEXT NOT NULL CHECK (source IN ('REAL_BMS','TEST_DEVICE','TECHNICIAN','SIMULATED')),
  notes TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_readings_battery_time ON battery_readings (battery_id, recorded_at);

CREATE TABLE IF NOT EXISTS ai_predictions (
  id TEXT PRIMARY KEY,
  battery_id TEXT NOT NULL REFERENCES batteries(id) ON DELETE CASCADE,
  reading_id TEXT REFERENCES battery_readings(id) ON DELETE SET NULL,
  model_version TEXT NOT NULL,
  anomaly_model_version TEXT,
  soh_estimate REAL,
  soh_measured REAL,
  soh_confidence REAL,
  degradation_rate_per_100_cycles REAL,
  predicted_soh_next_100_cycles REAL,
  remaining_cycles_to_80 INTEGER,
  anomaly_score REAL,
  is_anomaly INTEGER NOT NULL DEFAULT 0,
  risk_level TEXT,
  maintenance_recommendation TEXT,
  recommendation_priority TEXT,
  explanation TEXT,
  raw_response TEXT,
  data_source TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_predictions_battery_time ON ai_predictions (battery_id, created_at);

CREATE TABLE IF NOT EXISTS battery_reports (
  id TEXT PRIMARY KEY,
  battery_id TEXT NOT NULL REFERENCES batteries(id) ON DELETE CASCADE,
  reading_id TEXT REFERENCES battery_readings(id) ON DELETE SET NULL,
  prediction_id TEXT REFERENCES ai_predictions(id) ON DELETE SET NULL,
  title TEXT,
  soh REAL,
  soc REAL,
  diagnosis TEXT,
  recommendations TEXT,
  source TEXT,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_battery_time ON battery_reports (battery_id, created_at);

CREATE TABLE IF NOT EXISTS service_requests (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  center_id TEXT NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL,
  description TEXT,
  preferred_date TEXT,
  time_slot TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  estimated_cost REAL,
  final_cost REAL,
  service_mode TEXT NOT NULL DEFAULT 'center',
  pickup_address TEXT,
  pickup_status TEXT,
  pickup_person TEXT,
  roadside_status TEXT,
  assigned_mobile_tech TEXT,
  emergency_contact TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_center ON service_requests (center_id, created_at);
CREATE INDEX IF NOT EXISTS idx_requests_customer ON service_requests (customer_id, created_at);

CREATE TABLE IF NOT EXISTS service_status_history (
  id TEXT PRIMARY KEY,
  service_request_id TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  changed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name TEXT,
  changed_by_role TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_cards (
  id TEXT PRIMARY KEY,
  service_request_id TEXT NOT NULL UNIQUE REFERENCES service_requests(id) ON DELETE CASCADE,
  technician_id TEXT REFERENCES technicians(id) ON DELETE SET NULL,
  checklist TEXT NOT NULL DEFAULT '[]',
  inspection_notes TEXT,
  diagnosis TEXT,
  repair_notes TEXT,
  photos TEXT NOT NULL DEFAULT '[]',
  final_report TEXT,
  status TEXT NOT NULL DEFAULT 'ASSIGNED',
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repair_records (
  id TEXT PRIMARY KEY,
  job_card_id TEXT NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
  repair_type TEXT NOT NULL,
  description TEXT,
  parts_used TEXT NOT NULL DEFAULT '[]',
  cost REAL NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS spare_parts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sku TEXT,
  quantity INTEGER NOT NULL DEFAULT 0,
  unit_price REAL NOT NULL DEFAULT 0,
  reorder_level INTEGER NOT NULL DEFAULT 5,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS spare_part_requests (
  id TEXT PRIMARY KEY,
  job_card_id TEXT NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  requested_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  part_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','FULFILLED','REJECTED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS charging_stations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  lat REAL,
  lng REAL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','INACTIVE')),
  operating_hours TEXT,
  amenities TEXT NOT NULL DEFAULT '[]',
  description TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  review_note TEXT
);

CREATE TABLE IF NOT EXISTS chargers (
  id TEXT PRIMARY KEY,
  station_id TEXT NOT NULL REFERENCES charging_stations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  model TEXT,
  power_kw REAL NOT NULL,
  charger_type TEXT NOT NULL DEFAULT 'AC' CHECK (charger_type IN ('AC','DC')),
  protocol TEXT NOT NULL DEFAULT 'OCPP 1.6J',
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','CHARGING','MAINTENANCE','OFFLINE')),
  price_per_kwh REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connectors (
  id TEXT PRIMARY KEY,
  charger_id TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  connector_type TEXT NOT NULL,
  power_kw REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','IN_USE','MAINTENANCE','OFFLINE')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS charging_sessions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
  charger_id TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  connector_id TEXT NOT NULL REFERENCES connectors(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'CHARGING' CHECK (status IN ('CHARGING','COMPLETED','CANCELLED')),
  start_soc REAL,
  end_soc REAL,
  energy_kwh REAL NOT NULL DEFAULT 0,
  start_time TEXT NOT NULL,
  end_time TEXT,
  simulated_minutes REAL,
  unit_price REAL NOT NULL DEFAULT 0,
  amount REAL NOT NULL DEFAULT 0,
  invoice_id TEXT,
  mode TEXT NOT NULL DEFAULT 'SIMULATED',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_customer ON charging_sessions (customer_id, start_time);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  service_request_id TEXT REFERENCES service_requests(id) ON DELETE SET NULL,
  charging_session_id TEXT REFERENCES charging_sessions(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('SERVICE','CHARGING')),
  description TEXT,
  subtotal REAL NOT NULL,
  tax REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','REFUNDED','CANCELLED')),
  notes TEXT,
  due_date TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  amount REAL NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('SERVICE','CHARGING')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','REFUNDED','FAILED')),
  method TEXT,
  reference TEXT,
  gateway TEXT NOT NULL DEFAULT 'SIMULATED',
  notes TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'INFO',
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  service_request_id TEXT REFERENCES service_requests(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  response TEXT,
  responded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  responded_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT,
  email TEXT,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'GENERAL',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_REVIEW','RESOLVED')),
  resolution TEXT,
  ticket_number TEXT,
  priority TEXT NOT NULL DEFAULT 'MEDIUM',
  assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  details TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs (created_at);

CREATE TABLE IF NOT EXISTS battery_models (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  chemistry TEXT,
  capacity_kwh REAL,
  nominal_voltage REAL,
  notes TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ============================================================================
-- Service provider extensions
-- ============================================================================
CREATE TABLE IF NOT EXISTS provider_services (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  brands TEXT NOT NULL DEFAULT '[]',
  categories TEXT NOT NULL DEFAULT '[]',
  duration TEXT,
  starting_price REAL,
  quotation_based INTEGER NOT NULL DEFAULT 0,
  required_skills TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_services_org ON provider_services (organization_id);

CREATE TABLE IF NOT EXISTS provider_branches (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  lat REAL,
  lng REAL,
  phone TEXT,
  manager_name TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_branches_org ON provider_branches (organization_id);

CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  service_request_id TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  items TEXT NOT NULL DEFAULT '[]',
  labour_charge REAL NOT NULL DEFAULT 0,
  parts_charge REAL NOT NULL DEFAULT 0,
  tax_rate REAL NOT NULL DEFAULT 0.18,
  tax REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SENT','APPROVED','REJECTED','SUPERSEDED')),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  responded_at TEXT,
  response_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_quotations_request ON quotations (service_request_id, created_at);
CREATE INDEX IF NOT EXISTS idx_quotations_org ON quotations (organization_id, created_at);

-- ============================================================================
-- Spare parts supplier + marketplace
-- ============================================================================
CREATE TABLE IF NOT EXISTS supplier_products (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brand TEXT,
  category TEXT,
  part_number TEXT,
  compatible_models TEXT NOT NULL DEFAULT '[]',
  description TEXT,
  price REAL NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  warranty TEXT,
  condition TEXT NOT NULL DEFAULT 'NEW',
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_products_supplier ON supplier_products (supplier_id);

CREATE TABLE IF NOT EXISTS supplier_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  supplier_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES supplier_products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED','SHIPPED','DELIVERED','CANCELLED')),
  shipping_address TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_orders_supplier ON supplier_orders (supplier_id, created_at);
CREATE INDEX IF NOT EXISTS idx_supplier_orders_customer ON supplier_orders (customer_id, created_at);

-- ============================================================================
-- Support desk + notification preferences
-- ============================================================================
CREATE TABLE IF NOT EXISTS complaint_messages (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  sender_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  sender_name TEXT,
  sender_role TEXT,
  message TEXT NOT NULL,
  is_internal INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_complaint_messages ON complaint_messages (complaint_id, created_at);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  in_app INTEGER NOT NULL DEFAULT 1,
  email INTEGER NOT NULL DEFAULT 1,
  sms INTEGER NOT NULL DEFAULT 0,
  whatsapp INTEGER NOT NULL DEFAULT 0,
  push INTEGER NOT NULL DEFAULT 1,
  booking_updates INTEGER NOT NULL DEFAULT 1,
  payment_updates INTEGER NOT NULL DEFAULT 1,
  battery_alerts INTEGER NOT NULL DEFAULT 1,
  warranty_reminders INTEGER NOT NULL DEFAULT 1,
  marketing INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- ============================================================================
-- Phase 1-4 extensions: error logs, password resets, verification docs,
-- saved customer items, inventory purchases/movements & delivery logs
-- ============================================================================
CREATE TABLE IF NOT EXISTS error_logs (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  method TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 500,
  user_id TEXT,
  user_role TEXT,
  message TEXT NOT NULL,
  stack TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_error_logs_time ON error_logs (created_at);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets (user_id, created_at);

CREATE TABLE IF NOT EXISTS provider_documents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('BUSINESS_REG','GST_CERT','DEALERSHIP_CERT','OWNER_ID','WORKSHOP_PHOTO','TECH_CERT')),
  title TEXT NOT NULL,
  file_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  review_note TEXT,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_docs_org ON provider_documents (organization_id, created_at);

CREATE TABLE IF NOT EXISTS saved_centers (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  center_id TEXT NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE (customer_id, center_id)
);

CREATE TABLE IF NOT EXISTS saved_addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT,
  state TEXT,
  pincode TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_saved_addresses_customer ON saved_addresses (customer_id);

CREATE TABLE IF NOT EXISTS stock_purchases (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  part_id TEXT NOT NULL REFERENCES spare_parts(id) ON DELETE CASCADE,
  supplier_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_cost REAL NOT NULL DEFAULT 0,
  purchased_at TEXT NOT NULL,
  note TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stock_purchases_org ON stock_purchases (organization_id, purchased_at);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  part_id TEXT NOT NULL REFERENCES spare_parts(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('PURCHASE','ADJUSTMENT','PART_ISSUE','RETURN','INITIAL')),
  reference_id TEXT,
  note TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_part ON stock_movements (part_id, created_at);

CREATE TABLE IF NOT EXISTS notification_delivery_logs (
  id TEXT PRIMARY KEY,
  notification_id TEXT REFERENCES notifications(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_response TEXT,
  created_at TEXT NOT NULL
);
`;
