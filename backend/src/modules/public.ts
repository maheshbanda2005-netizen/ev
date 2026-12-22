import { Router } from 'express';
import { z } from 'zod';
import { all, get, parseJson, run } from '../db/database.js';
import { DEFAULT_SERVICE_CATALOG, getPlatformConfig, getServiceCatalog, newId, nowIso, TIME_SLOTS } from '../utils/helpers.js';
import { notFound } from '../utils/errors.js';

const router = Router();

interface CenterListRow {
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
  services: string;
  operating_hours: string | null;
  description: string | null;
  org_name: string;
  org_status: string;
}

interface ChargerRow {
  id: string;
  station_id: string;
  name: string;
  model: string | null;
  power_kw: number;
  charger_type: 'AC' | 'DC';
  protocol: string;
  status: string;
  price_per_kwh: number;
}

interface ConnectorRow {
  id: string;
  charger_id: string;
  connector_type: string;
  power_kw: number;
  status: string;
}

interface StationRow {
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
  amenities: string;
  description: string | null;
  org_name: string;
  org_status: string;
}

export function getStationWithChargers(station: StationRow) {
  const chargers = all<ChargerRow>('SELECT * FROM chargers WHERE station_id = ? ORDER BY power_kw DESC, created_at ASC', station.id);
  const connectors = chargers.length
    ? all<ConnectorRow>(
        `SELECT c.* FROM connectors c JOIN chargers ch ON ch.id = c.charger_id WHERE ch.station_id = ? ORDER BY c.connector_type ASC`,
        station.id,
      )
    : [];
  return {
    ...station,
    amenities: parseJson<string[]>(station.amenities, []),
    chargers: chargers.map((ch) => ({
      ...ch,
      connectors: connectors.filter((c) => c.charger_id === ch.id),
    })),
  };
}

function approvedStations(where = '', params: (string | number)[] = []) {
  const rows = all<StationRow>(
    `SELECT s.*, o.name AS org_name, o.status AS org_status
     FROM charging_stations s JOIN organizations o ON o.id = s.organization_id
     WHERE s.status = 'APPROVED' AND o.status = 'APPROVED' ${where}
     ORDER BY s.created_at DESC`,
    ...params,
  );
  return rows.map(getStationWithChargers);
}

router.get('/public/stats', (_req, res) => {
  const serviceCenters = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE o.status = 'APPROVED'`,
  )?.n ?? 0;
  const stations = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM charging_stations s JOIN organizations o ON o.id = s.organization_id
     WHERE s.status = 'APPROVED' AND o.status = 'APPROVED'`,
  )?.n ?? 0;
  const connectors = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM connectors c JOIN chargers ch ON ch.id = c.charger_id
     JOIN charging_stations s ON s.id = ch.station_id JOIN organizations o ON o.id = s.organization_id
     WHERE s.status = 'APPROVED' AND o.status = 'APPROVED' AND c.status != 'OFFLINE'`,
  )?.n ?? 0;
  const customers = get<{ n: number }>(`SELECT COUNT(*) AS n FROM users WHERE role = 'customer'`)?.n ?? 0;
  const sessions = get<{ n: number; energy: number }>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(energy_kwh), 0) AS energy FROM charging_sessions WHERE status = 'COMPLETED'`,
  );
  res.json({
    service_centers: serviceCenters,
    charging_stations: stations,
    connectors,
    customers,
    completed_sessions: sessions?.n ?? 0,
    energy_delivered_kwh: Math.round((sessions?.energy ?? 0) * 10) / 10,
    demo_notice: 'Illustrative platform metrics based on seeded demonstration data.',
  });
});

router.get('/service-centers', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const city = String(req.query.city ?? '').trim().toLowerCase();
  const service = String(req.query.service ?? '').trim();

  const rows = all<CenterListRow>(
    `SELECT sc.*, o.name AS org_name, o.status AS org_status
     FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id
     WHERE o.status = 'APPROVED' ORDER BY sc.created_at ASC`,
  );

  const centers = rows
    .map((row) => {
      const rating = get<{ avg_rating: number | null; count: number }>(
        `SELECT AVG(r.rating) AS avg_rating, COUNT(*) AS count FROM reviews r WHERE r.organization_id = ?`,
        row.organization_id,
      );
      const completed = get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM service_requests sr WHERE sr.center_id = ? AND sr.status = 'COMPLETED'`,
        row.id,
      )?.n ?? 0;
      return {
        ...row,
        services: parseJson<string[]>(row.services, []),
        rating: rating?.avg_rating ? Math.round(rating.avg_rating * 10) / 10 : null,
        review_count: rating?.count ?? 0,
        completed_services: completed,
      };
    })
    .filter((c) => {
      if (city && (c.city ?? '').toLowerCase() !== city) return false;
      if (service && !c.services.includes(service)) return false;
      if (q) {
        const haystack = `${c.name} ${c.city ?? ''} ${c.state ?? ''} ${c.pincode ?? ''} ${c.address ?? ''} ${c.services.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

  res.json({ centers, total: centers.length });
});

router.get('/service-centers/:id', (req, res) => {
  const row = get<CenterListRow>(
    `SELECT sc.*, o.name AS org_name, o.status AS org_status
     FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE sc.id = ? AND o.status = 'APPROVED'`,
    String(req.params.id),
  );
  if (!row) throw notFound('Service center not found or not yet approved');
  const rating = get<{ avg_rating: number | null; count: number }>(
    `SELECT AVG(r.rating) AS avg_rating, COUNT(*) AS count FROM reviews r WHERE r.organization_id = ?`,
    row.organization_id,
  );
  const reviews = all(
    `SELECT r.id, r.rating, r.comment, r.response, r.responded_at, r.created_at, u.name AS customer_name
     FROM reviews r LEFT JOIN users u ON u.id = r.customer_id
     WHERE r.organization_id = ? ORDER BY r.created_at DESC LIMIT 10`,
    row.organization_id,
  );
  const branches = all(
    `SELECT id, name, address, city, state, pincode, phone, manager_name FROM provider_branches WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY created_at ASC`,
    row.organization_id,
  );
  const technicians = all(
    `SELECT id, name, specialization, availability FROM technicians WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY name ASC`,
    row.organization_id,
  );
  res.json({
    ...row,
    services: parseJson<string[]>(row.services, []),
    rating: rating?.avg_rating ? Math.round(rating.avg_rating * 10) / 10 : null,
    review_count: rating?.count ?? 0,
    reviews,
    branches,
    technicians,
  });
});

router.get('/charging-stations', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const city = String(req.query.city ?? '').trim().toLowerCase();
  const connector = String(req.query.connector ?? '').trim().toLowerCase();
  const minPower = Number(req.query.minPower ?? 0);
  const availableOnly = String(req.query.available ?? '') === 'true';

  let stations = approvedStations().map((station) => {
    const connectorsFlat = station.chargers.flatMap((ch) => ch.connectors.map((c) => ({ ...c, charger_status: ch.status })));
    const availableConnectors = connectorsFlat.filter((c) => c.status === 'AVAILABLE' && c.charger_status === 'AVAILABLE');
    const maxPower = connectorsFlat.reduce((m, c) => Math.max(m, c.power_kw), 0);
    return {
      ...station,
      available_connectors: availableConnectors.length,
      total_connectors: connectorsFlat.length,
      max_power_kw: maxPower,
    };
  });

  if (city) stations = stations.filter((s) => (s.city ?? '').toLowerCase() === city);
  if (q) {
    stations = stations.filter((s) =>
      `${s.name} ${s.city ?? ''} ${s.state ?? ''} ${s.address ?? ''} ${s.org_name}`.toLowerCase().includes(q),
    );
  }
  if (connector) {
    stations = stations.filter((s) =>
      s.chargers.some((ch) => ch.connectors.some((c) => c.connector_type.toLowerCase().includes(connector))),
    );
  }
  if (minPower > 0) {
    stations = stations.filter((s) => s.max_power_kw >= minPower);
  }
  if (availableOnly) {
    stations = stations.filter((s) => s.available_connectors > 0);
  }
  res.json({ stations, total: stations.length });
});

router.get('/charging-stations/:id', (req, res) => {
  const row = get<StationRow>(
    `SELECT s.*, o.name AS org_name, o.status AS org_status
     FROM charging_stations s JOIN organizations o ON o.id = s.organization_id
     WHERE s.id = ? AND s.status = 'APPROVED' AND o.status = 'APPROVED'`,
    String(req.params.id),
  );
  if (!row) throw notFound('Charging station not found or not yet approved');
  res.json(getStationWithChargers(row));
});

router.get('/catalog', (_req, res) => {
  const batteryModels = all(
    `SELECT id, brand, model, chemistry, capacity_kwh, nominal_voltage, notes FROM battery_models WHERE is_active = 1 ORDER BY brand, model`,
  );
  res.json({
    battery_models: batteryModels,
    service_catalog: getServiceCatalog(),
    platform_config: getPlatformConfig(),
    default_service_catalog: DEFAULT_SERVICE_CATALOG,
    time_slots: TIME_SLOTS,
    vehicle_categories: [
      { value: 'two_wheeler', label: 'Electric two-wheeler' },
      { value: 'three_wheeler', label: 'Electric three-wheeler' },
      { value: 'car', label: 'Electric car' },
      { value: 'bus', label: 'Electric bus' },
      { value: 'commercial', label: 'Commercial EV' },
      { value: 'fleet', label: 'Fleet vehicle' },
    ],
    connector_types: ['CCS2', 'CCS1', 'CHAdeMO', 'Type 2', 'GB/T', '15A Socket'],
    charger_types: ['AC', 'DC'],
    amenities: ['Parking', 'Restroom', 'Café', 'Wi-Fi', 'Waiting Lounge', 'Convenience Store', 'Restaurant', '24x7 Security'],
    battery_chemistries: ['LFP', 'NMC', 'NCA', 'LTO', 'Lead-acid', 'Other / Unknown'],
    bms_types: ['Smart BMS', 'CAN Bus BMS', 'Basic BMS', 'External BMS', 'Unknown'],
  });
});

router.get('/featured-reviews', (_req, res) => {
  const rows = all(
    `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS customer_name, o.name AS organization_name, o.business_type
     FROM reviews r JOIN organizations o ON o.id = r.organization_id LEFT JOIN users u ON u.id = r.customer_id
     WHERE r.rating >= 4 ORDER BY r.created_at DESC LIMIT 6`,
  );
  res.json({ reviews: rows });
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  subject: z.string().trim().min(3).max(160),
  message: z.string().trim().min(10).max(3000),
  organizationId: z.string().trim().optional().nullable(),
});

router.post('/contact', (req, res) => {
  const body = contactSchema.parse(req.body);
  const id = newId();
  const now = nowIso();
  const email = body.email.toLowerCase();
  const account = get<{ id: string; name: string }>('SELECT id, name FROM users WHERE email = ?', email);
  const ticketNumber = `SUP-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
  run(
    `INSERT INTO complaints (id, customer_id, name, email, organization_id, subject, message, category, status, ticket_number, priority, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'GENERAL', 'OPEN', ?, 'MEDIUM', ?, ?)`,
    id,
    account?.id ?? null,
    body.name,
    email,
    body.organizationId || null,
    body.subject,
    body.message,
    ticketNumber,
    now,
    now,
  );
  run(
    `INSERT INTO complaint_messages (id, complaint_id, sender_id, sender_name, sender_role, message, is_internal, created_at)
     VALUES (?, ?, ?, ?, 'customer', ?, 0, ?)`,
    newId(),
    id,
    account?.id ?? null,
    body.name,
    body.message,
    now,
  );
  res.status(201).json({ id, ticket_number: ticketNumber, message: 'Thank you. Our support team will get back to you within one business day.' });
});

export default router;
