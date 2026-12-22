export type Role = 'customer' | 'center_owner' | 'technician' | 'station_operator' | 'super_admin' | 'spare_parts_supplier' | 'support_agent';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status?: string;
}

export interface Organization {
  id: string;
  name: string;
  business_type: 'service_center' | 'charging_operator';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  review_note?: string | null;
  reviewed_at?: string | null;
  gstin?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  description?: string | null;
  created_at?: string;
}

export interface Center {
  id: string;
  organization_id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  email: string | null;
  services: string[];
  operating_hours: string | null;
  description: string | null;
}

export interface Technician {
  id: string;
  organization_id: string;
  user_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  specialization: string | null;
  status: string;
  login_email?: string | null;
  user_status?: string | null;
  active_jobs?: number;
  completed_jobs?: number;
}

export interface Me {
  user: User;
  organization: Organization | null;
  center: Center | null;
  technician: Technician | null;
}

export interface LoginResponse extends Me {
  token: string;
  pendingApproval?: boolean;
  message?: string;
}

export interface Battery {
  id: string;
  vehicle_id: string;
  serial_number: string | null;
  manufacturer: string | null;
  chemistry: string | null;
  capacity_kwh: number | null;
  nominal_voltage: number | null;
  bms_type: string | null;
  manufactured_date: string | null;
  created_at?: string;
}

export interface Warranty {
  id: string;
  battery_id: string;
  provider: string | null;
  start_date: string | null;
  end_date: string | null;
  terms: string | null;
  is_active?: boolean;
}

export interface Reading {
  id: string;
  battery_id: string;
  recorded_at: string;
  soh: number | null;
  soc: number | null;
  voltage: number | null;
  current: number | null;
  temperature: number | null;
  cycle_count: number | null;
  cell_voltage_min: number | null;
  cell_voltage_max: number | null;
  internal_resistance_mohm: number | null;
  source: 'REAL_BMS' | 'TEST_DEVICE' | 'TECHNICIAN' | 'SIMULATED' | string;
  notes: string | null;
  created_at: string;
}

export interface Prediction {
  id: string;
  battery_id: string;
  reading_id: string | null;
  soh_estimate: number;
  soh_measured: number | null;
  soh_confidence: number | null;
  degradation_rate_per_100_cycles: number | null;
  remaining_useful_life_cycles: number | null;
  anomaly_score: number | null;
  is_anomaly: boolean | number;
  anomaly_flags?: string[] | null;
  risk_level: 'low' | 'moderate' | 'high' | 'critical' | string;
  maintenance_recommendation: string | null;
  recommendation_priority?: string | null;
  model_version: string;
  data_source: string;
  explanation?: {
    summary?: string;
    factors?: Array<{ name?: string; label?: string; value?: string | number; impact?: string; description?: string }>;
    flags?: string[];
  } | null;
  created_at: string;
  [key: string]: unknown;
}

export interface BatteryReport {
  id: string;
  battery_id: string;
  reading_id: string | null;
  prediction_id: string | null;
  title: string;
  soh: number | null;
  soc: number | null;
  diagnosis: string | null;
  recommendations: string | null;
  source: string;
  created_by?: string | null;
  verified_by?: string | null;
  verified_at?: string | null;
  verifier_name?: string | null;
  created_at: string;
}

export interface Vehicle {
  id: string;
  owner_id: string;
  category: string;
  brand: string;
  model: string;
  registration_number: string;
  year: number | null;
  charger_compatibility: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  battery: Battery | null;
  warranty: Warranty | null;
  latest_reading: Reading | null;
  latest_prediction: Prediction | null;
  active_request: Record<string, any> | null;
}

export interface ServiceCatalogItem {
  name: string;
  base_price: number;
  duration: string;
  description: string;
}

export interface Catalog {
  battery_models: Array<Record<string, any>>;
  service_catalog: ServiceCatalogItem[];
  platform_config: Record<string, any>;
  default_service_catalog: ServiceCatalogItem[];
  time_slots: string[];
  vehicle_categories: Array<{ value: string; label: string }>;
  connector_types: string[];
  charger_types: string[];
  amenities: string[];
  battery_chemistries: string[];
  bms_types: string[];
}

export interface Connector {
  id: string;
  charger_id: string;
  connector_type: string;
  power_kw: number;
  status: 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'OFFLINE' | string;
  charger_status?: string;
  [key: string]: any;
}

export interface Charger {
  id: string;
  station_id: string;
  name: string;
  model: string | null;
  power_kw: number;
  charger_type: 'AC' | 'DC' | string;
  protocol: string;
  status: 'AVAILABLE' | 'CHARGING' | 'MAINTENANCE' | 'OFFLINE' | string;
  price_per_kwh: number;
  connectors: Connector[];
  active_session_id?: string | null;
  active_customer_name?: string | null;
  [key: string]: any;
}

export interface Station {
  id: string;
  organization_id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  status: string;
  operating_hours: string | null;
  amenities: string[];
  description: string | null;
  org_name?: string;
  organization_name?: string;
  review_note?: string | null;
  chargers: Charger[];
  available_connectors?: number;
  total_connectors?: number;
  max_power_kw?: number;
  [key: string]: any;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  customer_id: string;
  organization_id: string | null;
  category: 'SERVICE' | 'CHARGING' | string;
  service_request_id?: string | null;
  charging_session_id?: string | null;
  description: string | null;
  subtotal: number;
  tax: number;
  total: number;
  status: 'PENDING' | 'PAID' | 'REFUNDED' | 'CANCELLED' | string;
  paid_at?: string | null;
  created_at: string;
  organization_name?: string | null;
  payment_id?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  payment_reference?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  [key: string]: any;
}

export interface Payment {
  id: string;
  invoice_id: string | null;
  user_id: string;
  amount: number;
  type?: string;
  status: 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED' | string;
  method: string | null;
  reference: string | null;
  gateway: string;
  paid_at?: string | null;
  created_at: string;
  notes?: string | null;
  invoice_number?: string | null;
  category?: string | null;
  description?: string | null;
  invoice_status?: string | null;
  organization_name?: string | null;
  [key: string]: any;
}

export interface ChargingSession {
  id: string;
  customer_id: string;
  vehicle_id: string | null;
  charger_id: string;
  connector_id: string;
  status: 'CHARGING' | 'COMPLETED' | 'CANCELLED' | string;
  start_soc: number | null;
  end_soc: number | null;
  energy_kwh: number;
  start_time: string;
  end_time: string | null;
  simulated_minutes: number | null;
  unit_price: number;
  amount: number;
  invoice_id: string | null;
  mode: string;
  station_id?: string;
  station_name?: string;
  station_city?: string;
  charger_name?: string;
  power_kw?: number;
  charger_type?: string;
  connector_type?: string;
  connector_power_kw?: number;
  customer_name?: string;
  customer_email?: string;
  brand?: string | null;
  model?: string | null;
  registration_number?: string | null;
  invoice?: Invoice | null;
  payment?: Payment | null;
  live?: {
    elapsed_minutes: number;
    energy_kwh: number;
    estimated_end_soc: number;
    estimated_subtotal: number;
    estimated_total: number;
  } | null;
  summary?: { simulated_minutes: number; energy_kwh: number; end_soc: number; subtotal: number; tax: number; total: number };
  [key: string]: any;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string | null;
  is_read: number | boolean;
  created_at: string;
}

export interface ServiceRequestDetail {
  request: {
    id: string;
    reference: string;
    customer_id: string;
    center_id: string;
    vehicle_id: string;
    service_type: string;
    description: string | null;
    preferred_date: string | null;
    time_slot: string | null;
    status: string;
    estimated_cost: number | null;
    final_cost: number | null;
    service_mode?: string;
    pickup_address?: string | null;
    pickup_status?: string | null;
    pickup_person?: string | null;
    roadside_status?: string | null;
    assigned_mobile_tech?: string | null;
    emergency_contact?: string | null;
    created_at: string;
    updated_at: string;
  };
  center: Record<string, any>;
  customer: Record<string, any>;
  vehicle: Record<string, any>;
  battery: Battery | null;
  history: Array<{ id: string; status: string; note: string | null; changed_by_name: string | null; changed_by_role: string | null; created_at: string }>;
  job: Record<string, any> | null;
  invoice: Invoice | null;
  payment: Payment | null;
  review: Record<string, any> | null;
  latest_reading: Reading | null;
  latest_prediction: Prediction | null;
  allowed_transitions: string[];
  quotations?: Array<Record<string, any>>;
  organization?: Record<string, any> | null;
}
