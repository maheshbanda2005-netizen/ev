import { Router } from 'express';
import { z } from 'zod';
import { all, get, parseJson, run, tx } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getOrgContext, requireOperatorOrg } from '../services/access.js';
import { createChargingInvoice, type InvoiceRow, type PaymentRow } from '../services/billing.js';
import type { OrganizationRow } from '../types.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { newId, notifyUser, nowIso, recordAudit, round1, round2 } from '../utils/helpers.js';

const router = Router();

router.use('/operator', requireAuth, requireRole('station_operator'));

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().finite().optional(),
);

interface StationRecord {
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
  created_at: string;
  reviewed_at?: string | null;
  review_note?: string | null;
}

function getStationWithChargers(station: StationRecord) {
  const chargers = all<Record<string, any>>('SELECT * FROM chargers WHERE station_id = ? ORDER BY power_kw DESC, created_at ASC', station.id);
  const connectors = chargers.length
    ? all<Record<string, any>>(
        `SELECT c.* FROM connectors c JOIN chargers ch ON ch.id = c.charger_id WHERE ch.station_id = ? ORDER BY c.connector_type ASC`,
        station.id,
      )
    : [];
  const enriched = chargers.map((ch) => {
    const chConnectors = connectors.filter((c) => c.charger_id === ch.id);
    const activeSession = get<{ id: string; customer_name: string | null }>(
      `SELECT cs.id, u.name AS customer_name FROM charging_sessions cs LEFT JOIN users u ON u.id = cs.customer_id
       WHERE cs.charger_id = ? AND cs.status = 'CHARGING' LIMIT 1`,
      ch.id,
    );
    return {
      ...ch,
      connectors: chConnectors,
      active_session_id: activeSession?.id ?? null,
      active_customer_name: activeSession?.customer_name ?? null,
    };
  });
  return {
    ...station,
    amenities: parseJson<string[]>(station.amenities, []),
    chargers: enriched,
    total_connectors: connectors.length,
    available_connectors: connectors.filter((c) => c.status === 'AVAILABLE').length,
  };
}

function orgStations(orgId: string) {
  return all<StationRecord>('SELECT * FROM charging_stations WHERE organization_id = ? ORDER BY created_at ASC', orgId).map(getStationWithChargers);
}

function operatorCtxLoose(userId: string) {
  return getOrgContext(userId, 'charging_operator');
}

function ensureOperatorStation(orgId: string, stationId: string) {
  const station = get<StationRecord>('SELECT * FROM charging_stations WHERE id = ? AND organization_id = ?', stationId, orgId);
  if (!station) throw notFound('Charging station not found');
  return station;
}

function ensureOperatorCharger(orgId: string, chargerId: string) {
  const charger = get<Record<string, any>>(
    `SELECT ch.*, s.organization_id, s.name AS station_name, s.status AS station_status
     FROM chargers ch JOIN charging_stations s ON s.id = ch.station_id WHERE ch.id = ? AND s.organization_id = ?`,
    chargerId,
    orgId,
  );
  if (!charger) throw notFound('Charger not found');
  return charger;
}

function hasActiveSessionForCharger(chargerId: string): boolean {
  return Boolean(get("SELECT id FROM charging_sessions WHERE charger_id = ? AND status = 'CHARGING' LIMIT 1", chargerId));
}

function refreshChargerStatus(chargerId: string): void {
  const charger = get<{ id: string; status: string }>('SELECT id, status FROM chargers WHERE id = ?', chargerId);
  if (!charger || ['MAINTENANCE', 'OFFLINE'].includes(charger.status)) return;
  const inUse = get<{ n: number }>("SELECT COUNT(*) AS n FROM connectors WHERE charger_id = ? AND status = 'IN_USE'", chargerId)?.n ?? 0;
  const anyAvailable = get<{ n: number }>("SELECT COUNT(*) AS n FROM connectors WHERE charger_id = ? AND status = 'AVAILABLE'", chargerId)?.n ?? 0;
  let next = 'AVAILABLE';
  if (inUse > 0) next = 'CHARGING';
  else if (anyAvailable === 0) next = 'MAINTENANCE';
  run('UPDATE chargers SET status = ?, updated_at = ? WHERE id = ?', next, nowIso(), chargerId);
}

// ================================================================ OPERATOR
router.get('/operator/overview', (req, res) => {
  const ctx = operatorCtxLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') {
    return res.json({
      pending_approval: true,
      organization: ctx.org,
      stations: orgStations(ctx.org.id),
      overview: null,
    });
  }
  const orgId = ctx.org.id;
  const stations = orgStations(orgId);
  const chargers = stations.flatMap((s) => s.chargers);
  const connectors = chargers.flatMap((c: any) => c.connectors);
  const orgSessionStats = get<{ total: number; completed: number; active: number; energy: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN cs.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN cs.status = 'CHARGING' THEN 1 ELSE 0 END) AS active,
            COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.energy_kwh ELSE 0 END), 0) AS energy
     FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id JOIN charging_stations s ON s.id = ch.station_id
     WHERE s.organization_id = ?`,
    orgId,
  );
  const revenue = get<{ paid: number; pending: number }>(
    `SELECT COALESCE(SUM(CASE WHEN status = 'PAID' THEN total ELSE 0 END), 0) AS paid,
            COALESCE(SUM(CASE WHEN status = 'PENDING' THEN total ELSE 0 END), 0) AS pending
     FROM invoices WHERE organization_id = ? AND category = 'CHARGING'`,
    orgId,
  );
  const monthlyRaw = all<{ month: string; energy: number; revenue: number }>(
    `SELECT substr(cs.start_time, 1, 7) AS month, COALESCE(SUM(cs.energy_kwh), 0) AS energy, COALESCE(SUM(cs.amount), 0) AS revenue
     FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id JOIN charging_stations s ON s.id = ch.station_id
     WHERE s.organization_id = ? AND cs.status = 'COMPLETED' GROUP BY substr(cs.start_time, 1, 7)`,
    orgId,
  );
  const monthlyMap = new Map(monthlyRaw.map((m) => [m.month, m]));
  const months: string[] = [];
  const base = new Date();
  base.setUTCDate(1);
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const activeSessions = all<Record<string, any>>(
    `SELECT cs.*, s.name AS station_name, ch.name AS charger_name, u.name AS customer_name, c.connector_type
     FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id JOIN charging_stations s ON s.id = ch.station_id
     JOIN connectors c ON c.id = cs.connector_id LEFT JOIN users u ON u.id = cs.customer_id
     WHERE s.organization_id = ? AND cs.status = 'CHARGING' ORDER BY cs.start_time DESC`,
    orgId,
  );
  res.json({
    pending_approval: false,
    organization: ctx.org,
    stations,
    overview: {
      station_count: stations.length,
      approved_station_count: stations.filter((s) => s.status === 'APPROVED').length,
      charger_count: chargers.length,
      available_chargers: chargers.filter((c: any) => c.status === 'AVAILABLE').length,
      charging_chargers: chargers.filter((c: any) => c.status === 'CHARGING').length,
      maintenance_chargers: chargers.filter((c: any) => ['MAINTENANCE', 'OFFLINE'].includes(c.status)).length,
      connector_count: connectors.length,
      available_connectors: connectors.filter((c: any) => c.status === 'AVAILABLE').length,
      total_sessions: orgSessionStats?.total ?? 0,
      completed_sessions: orgSessionStats?.completed ?? 0,
      active_sessions: orgSessionStats?.active ?? 0,
      energy_delivered_kwh: round1(orgSessionStats?.energy ?? 0),
      revenue_paid: round2(revenue?.paid ?? 0),
      revenue_pending: round2(revenue?.pending ?? 0),
      monthly: months.map((month) => ({
        month,
        energy_kwh: round1(monthlyMap.get(month)?.energy ?? 0),
        revenue: round2(monthlyMap.get(month)?.revenue ?? 0),
      })),
      active_session_list: activeSessions,
    },
  });
});

router.get('/operator/stations', (req, res) => {
  const ctx = operatorCtxLoose(req.user!.id);
  res.json({ stations: orgStations(ctx.org.id), pending_approval: ctx.org.status !== 'APPROVED', organization: ctx.org });
});

const stationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode: z.string().trim().min(4).max(12),
  lat: z.coerce.number().min(-90).max(90).optional().nullable(),
  lng: z.coerce.number().min(-180).max(180).optional().nullable(),
  operating_hours: z.string().trim().max(120).optional().nullable(),
  amenities: z.array(z.string().trim().max(60)).max(20).optional(),
  description: z.string().trim().max(1500).optional().nullable(),
});

router.post('/operator/stations', (req, res) => {
  const ctx = getOrgContext(req.user!.id, 'charging_operator');
  if (ctx.org.status !== 'APPROVED') throw forbidden('Your charging business must be approved before adding new stations');
  const body = stationSchema.parse(req.body);
  const id = newId();
  const now = nowIso();
  run(
    `INSERT INTO charging_stations (id, organization_id, name, address, city, state, pincode, lat, lng, status, operating_hours, amenities, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
    id,
    ctx.org.id,
    body.name,
    body.address,
    body.city,
    body.state,
    body.pincode,
    body.lat ?? null,
    body.lng ?? null,
    body.operating_hours || '24 hours',
    JSON.stringify(body.amenities ?? ['Parking']),
    body.description || null,
    now,
  );
  recordAudit(req, 'STATION_SUBMITTED', 'charging_station', id, { name: body.name, city: body.city });
  res.status(201).json({ ...getStationWithChargers(get<StationRecord>('SELECT * FROM charging_stations WHERE id = ?', id)!), message: 'Station submitted for admin approval.' });
});

router.patch('/operator/stations/:id', (req, res) => {
  const { org } = requireOperatorOrg(req.user!.id);
  const station = ensureOperatorStation(org.id, String(req.params.id));
  const body = stationSchema.partial().parse(req.body);
  run(
    `UPDATE charging_stations SET name = ?, address = ?, city = ?, state = ?, pincode = ?, lat = ?, lng = ?, operating_hours = ?, amenities = ?, description = ? WHERE id = ?`,
    body.name ?? station.name,
    body.address ?? station.address,
    body.city ?? station.city,
    body.state ?? station.state,
    body.pincode ?? station.pincode,
    body.lat !== undefined ? body.lat : station.lat,
    body.lng !== undefined ? body.lng : station.lng,
    body.operating_hours !== undefined ? body.operating_hours || null : station.operating_hours,
    body.amenities !== undefined ? JSON.stringify(body.amenities) : station.amenities,
    body.description !== undefined ? body.description || null : station.description,
    station.id,
  );
  recordAudit(req, 'STATION_UPDATED', 'charging_station', station.id, { fields: Object.keys(body) });
  res.json(getStationWithChargers(get<StationRecord>('SELECT * FROM charging_stations WHERE id = ?', station.id)!));
});

const connectorInput = z.object({
  connector_type: z.string().trim().min(1).max(60),
  power_kw: optionalNumber,
  status: z.enum(['AVAILABLE', 'MAINTENANCE', 'OFFLINE']).optional(),
});

const chargerCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  model: z.string().trim().max(100).optional().nullable(),
  power_kw: z.coerce.number().min(0.5).max(1000),
  charger_type: z.enum(['AC', 'DC']),
  protocol: z.string().trim().max(60).optional().nullable(),
  price_per_kwh: z.coerce.number().min(0).max(1000),
  connectors: z.array(connectorInput).min(1, 'Add at least one connector').max(10),
});

router.post('/operator/stations/:id/chargers', (req, res) => {
  const { org } = requireOperatorOrg(req.user!.id);
  const station = ensureOperatorStation(org.id, String(req.params.id));
  if (station.status === 'REJECTED') throw conflict('This station was rejected and cannot receive chargers');
  const body = chargerCreateSchema.parse(req.body);
  const chargerId = newId();
  const now = nowIso();
  tx(() => {
    run(
      `INSERT INTO chargers (id, station_id, name, model, power_kw, charger_type, protocol, status, price_per_kwh, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?, ?)`,
      chargerId,
      station.id,
      body.name,
      body.model || null,
      body.power_kw,
      body.charger_type,
      body.protocol || 'OCPP 1.6J',
      round2(body.price_per_kwh),
      now,
      now,
    );
    for (const c of body.connectors) {
      run(
        `INSERT INTO connectors (id, charger_id, connector_type, power_kw, status, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        newId(),
        chargerId,
        c.connector_type,
        c.power_kw ?? body.power_kw,
        c.status ?? 'AVAILABLE',
        now,
      );
    }
  });
  refreshChargerStatus(chargerId);
  recordAudit(req, 'CHARGER_ADDED', 'charger', chargerId, { station_id: station.id, power_kw: body.power_kw, connectors: body.connectors.length });
  res.status(201).json({ success: true, charger_id: chargerId });
});

router.patch('/operator/chargers/:id', (req, res) => {
  const { org } = requireOperatorOrg(req.user!.id);
  const charger = ensureOperatorCharger(org.id, String(req.params.id));
  const body = z
    .object({
      name: z.string().trim().min(1).max(100).optional(),
      model: z.string().trim().max(100).nullable().optional(),
      power_kw: optionalNumber,
      charger_type: z.enum(['AC', 'DC']).optional(),
      protocol: z.string().trim().max(60).nullable().optional(),
      price_per_kwh: optionalNumber,
      status: z.enum(['AVAILABLE', 'MAINTENANCE', 'OFFLINE']).optional(),
    })
    .parse(req.body);
  const now = nowIso();
  if (body.status && ['MAINTENANCE', 'OFFLINE'].includes(body.status) && hasActiveSessionForCharger(charger.id)) {
    throw conflict('An active charging session is using this charger. Stop the session before changing its status.');
  }
  tx(() => {
    run(
      `UPDATE chargers SET name = ?, model = ?, power_kw = ?, charger_type = ?, protocol = ?, price_per_kwh = ?, updated_at = ? WHERE id = ?`,
      body.name ?? charger.name,
      body.model !== undefined ? body.model || null : charger.model,
      body.power_kw !== undefined ? body.power_kw : charger.power_kw,
      body.charger_type ?? charger.charger_type,
      body.protocol !== undefined ? body.protocol || 'OCPP 1.6J' : charger.protocol,
      body.price_per_kwh !== undefined ? round2(body.price_per_kwh) : charger.price_per_kwh,
      now,
      charger.id,
    );
    if (body.status) {
      if (body.status === 'AVAILABLE') {
        run("UPDATE connectors SET status = 'AVAILABLE' WHERE charger_id = ? AND status NOT IN ('IN_USE')", charger.id);
      } else {
        run('UPDATE connectors SET status = ? WHERE charger_id = ? AND status != ?', body.status, charger.id, 'IN_USE');
      }
      run('UPDATE chargers SET status = ? WHERE id = ?', body.status, charger.id);
    }
  });
  if (body.status === 'AVAILABLE') refreshChargerStatus(charger.id);
  recordAudit(req, 'CHARGER_UPDATED', 'charger', charger.id, { fields: Object.keys(body) });
  res.json(ensureOperatorCharger(org.id, charger.id));
});

router.patch('/operator/connectors/:id', (req, res) => {
  const { org } = requireOperatorOrg(req.user!.id);
  const connector = get<Record<string, any>>(
    `SELECT c.*, ch.station_id FROM connectors c JOIN chargers ch ON ch.id = c.charger_id JOIN charging_stations s ON s.id = ch.station_id
     WHERE c.id = ? AND s.organization_id = ?`,
    String(req.params.id),
    org.id,
  );
  if (!connector) throw notFound('Connector not found');
  if (connector.status === 'IN_USE') throw conflict('This connector is currently in use by an active charging session.');
  const body = z
    .object({
      connector_type: z.string().trim().min(1).max(60).optional(),
      power_kw: optionalNumber,
      status: z.enum(['AVAILABLE', 'MAINTENANCE', 'OFFLINE']).optional(),
    })
    .parse(req.body);
  const charger = get<{ status: string }>('SELECT status FROM chargers WHERE id = ?', connector.charger_id)!;
  if (body.status === 'AVAILABLE' && ['MAINTENANCE', 'OFFLINE'].includes(charger.status)) {
    throw conflict('This connector belongs to a charger under maintenance. Set the charger to available first.');
  }
  run(
    'UPDATE connectors SET connector_type = ?, power_kw = ?, status = ? WHERE id = ?',
    body.connector_type ?? connector.connector_type,
    body.power_kw !== undefined ? body.power_kw : connector.power_kw,
    body.status ?? connector.status,
    connector.id,
  );
  refreshChargerStatus(connector.charger_id);
  recordAudit(req, 'CONNECTOR_UPDATED', 'connector', connector.id, { fields: Object.keys(body) });
  res.json(get('SELECT * FROM connectors WHERE id = ?', connector.id));
});

router.delete('/operator/chargers/:id', (req, res) => {
  const { org } = requireOperatorOrg(req.user!.id);
  const charger = ensureOperatorCharger(org.id, String(req.params.id));
  const sessions = get<{ n: number }>('SELECT COUNT(*) AS n FROM charging_sessions WHERE charger_id = ?', charger.id)?.n ?? 0;
  if (sessions > 0) throw conflict('This charger has charging session history and cannot be deleted. Mark it under maintenance or offline instead.');
  run('DELETE FROM chargers WHERE id = ?', charger.id);
  recordAudit(req, 'CHARGER_DELETED', 'charger', charger.id, { station_id: charger.station_id });
  res.json({ success: true });
});

router.get('/operator/sessions', (req, res) => {
  const ctx = operatorCtxLoose(req.user!.id);
  const sessions = all<Record<string, any>>(
    `SELECT cs.*, s.id AS station_id, s.name AS station_name, ch.name AS charger_name, ch.power_kw, ch.charger_type,
            c.connector_type, u.name AS customer_name, u.email AS customer_email,
            v.brand, v.model, v.registration_number,
            i.invoice_number, i.total AS invoice_total, i.status AS invoice_status, i.paid_at
     FROM charging_sessions cs
     JOIN chargers ch ON ch.id = cs.charger_id
     JOIN charging_stations s ON s.id = ch.station_id
     JOIN connectors c ON c.id = cs.connector_id
     JOIN users u ON u.id = cs.customer_id
     LEFT JOIN vehicles v ON v.id = cs.vehicle_id
     LEFT JOIN invoices i ON i.id = cs.invoice_id
     WHERE s.organization_id = ? ORDER BY cs.start_time DESC LIMIT 300`,
    ctx.org.id,
  );
  res.json({ sessions });
});

router.get('/operator/reports', (req, res) => {
  const ctx = operatorCtxLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ pending_approval: true, organization: ctx.org, report: null });
  const orgId = ctx.org.id;
  const byStation = all<Record<string, any>>(
    `SELECT s.id, s.name, s.city, s.status, COUNT(cs.id) AS sessions,
            COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.energy_kwh ELSE 0 END), 0) AS energy_kwh,
            COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.amount ELSE 0 END), 0) AS billed_amount,
            COALESCE(SUM(CASE WHEN i.status = 'PAID' THEN i.total ELSE 0 END), 0) AS collected
     FROM charging_stations s
     LEFT JOIN chargers ch ON ch.station_id = s.id
     LEFT JOIN charging_sessions cs ON cs.charger_id = ch.id
     LEFT JOIN invoices i ON i.id = cs.invoice_id
     WHERE s.organization_id = ? GROUP BY s.id ORDER BY energy_kwh DESC`,
    orgId,
  );
  const byCharger = all<Record<string, any>>(
    `SELECT ch.id, ch.name, ch.power_kw, ch.charger_type, ch.status, s.name AS station_name,
            COUNT(cs.id) AS sessions, COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.energy_kwh ELSE 0 END), 0) AS energy_kwh
     FROM chargers ch JOIN charging_stations s ON s.id = ch.station_id
     LEFT JOIN charging_sessions cs ON cs.charger_id = ch.id
     WHERE s.organization_id = ? GROUP BY ch.id ORDER BY energy_kwh DESC`,
    orgId,
  );
  const totals = get<{ sessions: number; completed: number; energy: number; billed: number }>(
    `SELECT COUNT(cs.id) AS sessions,
            SUM(CASE WHEN cs.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
            COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.energy_kwh ELSE 0 END), 0) AS energy,
            COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.amount ELSE 0 END), 0) AS billed
     FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id JOIN charging_stations s ON s.id = ch.station_id
     WHERE s.organization_id = ?`,
    orgId,
  );
  const collected = get<{ v: number }>(
    `SELECT COALESCE(SUM(total), 0) AS v FROM invoices WHERE organization_id = ? AND category = 'CHARGING' AND status = 'PAID'`,
    orgId,
  )?.v ?? 0;
  const monthlyRaw = all<{ month: string; energy: number; sessions: number; amount: number }>(
    `SELECT substr(cs.start_time, 1, 7) AS month, COALESCE(SUM(cs.energy_kwh), 0) AS energy, COUNT(*) AS sessions, COALESCE(SUM(cs.amount), 0) AS amount
     FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id JOIN charging_stations s ON s.id = ch.station_id
     WHERE s.organization_id = ? AND cs.status = 'COMPLETED' GROUP BY substr(cs.start_time, 1, 7)`,
    orgId,
  );
  const map = new Map(monthlyRaw.map((m) => [m.month, m]));
  const months: string[] = [];
  const base = new Date();
  base.setUTCDate(1);
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  res.json({
    pending_approval: false,
    organization: ctx.org,
    report: {
      totals: {
        sessions: totals?.sessions ?? 0,
        completed_sessions: totals?.completed ?? 0,
        energy_kwh: round1(totals?.energy ?? 0),
        billed_amount: round2(totals?.billed ?? 0),
        collected: round2(collected),
      },
      monthly: months.map((month) => ({
        month,
        energy_kwh: round1(map.get(month)?.energy ?? 0),
        sessions: map.get(month)?.sessions ?? 0,
        billed_amount: round2(map.get(month)?.amount ?? 0),
      })),
      by_station: byStation,
      by_charger: byCharger,
    },
  });
});

// ================================================================ CUSTOMER SESSIONS
interface SessionRow {
  id: string;
  customer_id: string;
  vehicle_id: string | null;
  charger_id: string;
  connector_id: string;
  status: 'CHARGING' | 'COMPLETED' | 'CANCELLED';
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
  created_at: string;
}

function getSessionDetail(sessionId: string) {
  const session = get<SessionRow & Record<string, any>>(
    `SELECT cs.*, s.id AS station_id, s.name AS station_name, s.address AS station_address, s.city AS station_city,
            s.organization_id, o.created_by AS org_owner_id,
            ch.name AS charger_name, ch.power_kw, ch.charger_type, ch.protocol,
            c.connector_type, c.power_kw AS connector_power_kw,
            u.name AS customer_name, u.email AS customer_email,
            v.brand, v.model, v.registration_number, v.category AS vehicle_category,
            b.capacity_kwh AS battery_capacity_kwh, b.nominal_voltage AS battery_nominal_voltage
     FROM charging_sessions cs
     JOIN chargers ch ON ch.id = cs.charger_id
     JOIN charging_stations s ON s.id = ch.station_id
     JOIN organizations o ON o.id = s.organization_id
     JOIN connectors c ON c.id = cs.connector_id
     JOIN users u ON u.id = cs.customer_id
     LEFT JOIN vehicles v ON v.id = cs.vehicle_id
     LEFT JOIN batteries b ON b.vehicle_id = v.id
     WHERE cs.id = ?`,
    sessionId,
  );
  if (!session) throw notFound('Charging session not found');
  const invoice = session.invoice_id ? get<InvoiceRow>('SELECT * FROM invoices WHERE id = ?', session.invoice_id) ?? null : null;
  const payment = invoice ? get<PaymentRow>('SELECT * FROM payments WHERE invoice_id = ? ORDER BY created_at DESC LIMIT 1', invoice.id) ?? null : null;
  let live: Record<string, any> | null = null;
  if (session.status === 'CHARGING') {
    const elapsedMinutes = Math.max(0, (Date.now() - new Date(session.start_time).getTime()) / 60_000);
    const capacity = session.battery_capacity_kwh ?? defaultCapacityForCategory(session.vehicle_category);
    const rawEnergy = (session.power_kw * Math.min(elapsedMinutes, 720) / 60) * 0.92;
    const headroom = Math.max(0, capacity * (0.9 - (session.start_soc ?? 30) / 100));
    const energy = Math.min(rawEnergy, headroom);
    live = {
      elapsed_minutes: round1(elapsedMinutes),
      energy_kwh: round2(energy),
      estimated_end_soc: round1(Math.min(95, (session.start_soc ?? 30) + (energy / capacity) * 100)),
      estimated_subtotal: round2(energy * session.unit_price),
      estimated_total: round2(energy * session.unit_price * 1.18),
    };
  }
  return { ...session, invoice, payment, live };
}

function defaultCapacityForCategory(category: string | null | undefined): number {
  if (category === 'bus') return 200;
  if (category === 'car' || category === 'fleet') return 35;
  if (category === 'commercial') return 15;
  if (category === 'three_wheeler') return 8;
  return 3.5;
}

function assertSessionViewer(user: { id: string; role: string }, session: SessionRow & Record<string, any>): void {
  if (user.role === 'super_admin') return;
  if (user.role === 'customer' && session.customer_id === user.id) return;
  if (user.role === 'station_operator') {
    const membership = get<{ organization_id: string }>('SELECT organization_id FROM memberships WHERE user_id = ? LIMIT 1', user.id);
    if (membership?.organization_id === session.organization_id) return;
  }
  throw notFound('Charging session not found');
}

router.post('/charging-sessions', requireAuth, requireRole('customer'), (req, res) => {
  const user = req.user!;
  const body = z
    .object({
      charger_id: z.string().min(1, 'Select a charger'),
      connector_id: z.string().min(1, 'Select a connector'),
      vehicle_id: z.string().min(1, 'Select your vehicle'),
      start_soc: z.coerce.number().min(5).max(95),
    })
    .parse(req.body);

  const existingActive = get("SELECT id FROM charging_sessions WHERE customer_id = ? AND status = 'CHARGING' LIMIT 1", user.id);
  if (existingActive) throw conflict('You already have a charging session in progress. Stop it before starting another.');

  const charger = get<Record<string, any>>(
    `SELECT ch.*, s.name AS station_name, s.status AS station_status, s.organization_id, o.status AS org_status, o.created_by AS org_owner_id
     FROM chargers ch JOIN charging_stations s ON s.id = ch.station_id JOIN organizations o ON o.id = s.organization_id
     WHERE ch.id = ?`,
    body.charger_id,
  );
  if (!charger) throw notFound('Charger not found');
  if (charger.station_status !== 'APPROVED' || charger.org_status !== 'APPROVED') throw conflict('This charging station is not yet approved for public use');
  if (charger.status !== 'AVAILABLE') throw conflict(`This charger is currently ${charger.status.toLowerCase().replace('_', ' ')} and cannot start a session`);
  const connector = get<{ id: string; charger_id: string; status: string; connector_type: string; power_kw: number }>(
    'SELECT * FROM connectors WHERE id = ?',
    body.connector_id,
  );
  if (!connector || connector.charger_id !== charger.id) throw badRequest('Selected connector does not belong to this charger');
  if (connector.status !== 'AVAILABLE') throw conflict(`This connector is currently ${connector.status.toLowerCase().replace('_', ' ')}`);

  const vehicle = get<{ id: string; owner_id: string; brand: string; model: string; registration_number: string; category: string }>(
    'SELECT id, owner_id, brand, model, registration_number, category FROM vehicles WHERE id = ?',
    body.vehicle_id,
  );
  if (!vehicle || vehicle.owner_id !== user.id) throw notFound('Selected vehicle not found');

  const sessionId = newId();
  const now = nowIso();
  tx(() => {
    run(
      `INSERT INTO charging_sessions (id, customer_id, vehicle_id, charger_id, connector_id, status, start_soc, start_time, unit_price, amount, mode, created_at)
       VALUES (?, ?, ?, ?, ?, 'CHARGING', ?, ?, ?, 0, 'SIMULATED', ?)`,
      sessionId,
      user.id,
      vehicle.id,
      charger.id,
      connector.id,
      body.start_soc,
      now,
      round2(charger.price_per_kwh),
      now,
    );
    run("UPDATE connectors SET status = 'IN_USE' WHERE id = ?", connector.id);
    run("UPDATE chargers SET status = 'CHARGING', updated_at = ? WHERE id = ?", now, charger.id);
  });
  if (charger.org_owner_id) {
    notifyUser(charger.org_owner_id, {
      title: 'Charging session started',
      message: `${user.name} started a simulated session at ${charger.station_name} (${charger.name}, ${connector.connector_type}) from ${body.start_soc}% SOC.`,
      type: 'CHARGING',
      link: '/operator/sessions',
    });
  }
  recordAudit(req, 'CHARGING_SESSION_STARTED', 'charging_session', sessionId, {
    charger_id: charger.id,
    connector_id: connector.id,
    vehicle_id: vehicle.id,
    station_name: charger.station_name,
    mode: 'SIMULATED',
  });
  res.status(201).json(getSessionDetail(sessionId));
});

router.get('/charging-sessions', requireAuth, (req, res) => {
  const user = req.user!;
  let where = '1 = 1';
  const params: string[] = [];
  if (user.role === 'customer') {
    where += ' AND cs.customer_id = ?';
    params.push(user.id);
  } else if (user.role === 'station_operator') {
    const membership = get<{ organization_id: string }>('SELECT organization_id FROM memberships WHERE user_id = ? LIMIT 1', user.id);
    if (!membership) return res.json({ sessions: [] });
    where += ' AND s.organization_id = ?';
    params.push(membership.organization_id);
  } else if (user.role !== 'super_admin') {
    throw forbidden();
  }
  const statusFilter = String(req.query.status ?? '').trim().toLowerCase();
  if (statusFilter === 'active') where += " AND cs.status = 'CHARGING'";
  else if (statusFilter === 'completed') where += " AND cs.status = 'COMPLETED'";

  const sessions = all<Record<string, any>>(
    `SELECT cs.*, s.id AS station_id, s.name AS station_name, s.city AS station_city, s.organization_id,
            ch.name AS charger_name, ch.power_kw, ch.charger_type, c.connector_type, c.power_kw AS connector_power_kw,
            v.brand, v.model, v.registration_number,
            i.invoice_number, i.total AS invoice_total, i.status AS invoice_status, i.paid_at,
            p.id AS payment_id, p.status AS payment_status
     FROM charging_sessions cs
     JOIN chargers ch ON ch.id = cs.charger_id
     JOIN charging_stations s ON s.id = ch.station_id
     JOIN connectors c ON c.id = cs.connector_id
     LEFT JOIN vehicles v ON v.id = cs.vehicle_id
     LEFT JOIN invoices i ON i.id = cs.invoice_id
     LEFT JOIN payments p ON p.invoice_id = i.id
     WHERE ${where} ORDER BY cs.start_time DESC LIMIT 200`,
    ...params,
  );
  res.json({ sessions });
});

router.get('/charging-sessions/:id', requireAuth, (req, res) => {
  const detail = getSessionDetail(String(req.params.id));
  assertSessionViewer(req.user!, detail);
  res.json(detail);
});

router.post('/charging-sessions/:id/stop', requireAuth, (req, res) => {
  const user = req.user!;
  const body = z.object({ simulate_minutes: optionalNumber }).parse(req.body ?? {});
  const session = get<SessionRow & Record<string, any>>(
    `SELECT cs.*, s.id AS station_id, s.name AS station_name, s.organization_id, o.created_by AS org_owner_id,
            ch.id AS charger_id, ch.power_kw, ch.name AS charger_name, ch.status AS charger_status,
            c.connector_type, c.power_kw AS connector_power_kw,
            v.category AS vehicle_category, b.capacity_kwh AS battery_capacity_kwh
     FROM charging_sessions cs
     JOIN chargers ch ON ch.id = cs.charger_id JOIN charging_stations s ON s.id = ch.station_id JOIN organizations o ON o.id = s.organization_id
     JOIN connectors c ON c.id = cs.connector_id
     LEFT JOIN vehicles v ON v.id = cs.vehicle_id LEFT JOIN batteries b ON b.vehicle_id = v.id
     WHERE cs.id = ?`,
    String(req.params.id),
  );
  if (!session) throw notFound('Charging session not found');
  if (user.role === 'customer' && session.customer_id !== user.id) throw notFound('Charging session not found');
  if (!['customer', 'station_operator', 'super_admin'].includes(user.role)) throw forbidden();
  if (user.role === 'station_operator') {
    const membership = get<{ organization_id: string }>('SELECT organization_id FROM memberships WHERE user_id = ? LIMIT 1', user.id);
    if (membership?.organization_id !== session.organization_id) throw notFound('Charging session not found');
  }
  if (session.status !== 'CHARGING') throw conflict(`This charging session is already ${session.status.toLowerCase()}`);

  const realElapsed = Math.max(0.1, (Date.now() - new Date(session.start_time).getTime()) / 60_000);
  let minutes = body.simulate_minutes != null ? Math.min(720, Math.max(1, body.simulate_minutes)) : realElapsed;
  minutes = Math.round(minutes * 10) / 10;

  const capacity = session.battery_capacity_kwh ?? defaultCapacityForCategory(session.vehicle_category);
  const startSoc = session.start_soc ?? 30;
  const rawEnergy = (session.power_kw * (minutes / 60)) * 0.92;
  const headroom = Math.max(0, capacity * (0.9 - startSoc / 100));
  const energy = round2(Math.max(0.05, Math.min(rawEnergy, headroom)));
  const endSoc = round1(Math.min(95, startSoc + (energy / capacity) * 100));
  const subtotal = round2(energy * session.unit_price);
  const now = nowIso();

  tx(() => {
    run("UPDATE connectors SET status = 'AVAILABLE' WHERE id = ?", session.connector_id);
  });
  refreshChargerStatus(session.charger_id);

  const invoiceResult = createChargingInvoice({
    customerId: session.customer_id,
    organizationId: session.organization_id,
    sessionId: session.id,
    subtotal,
    description: `EV charging: ${energy.toFixed(2)} kWh at ${session.station_name} – ${session.charger_name} (${session.connector_type}), ${minutes} simulated min @ INR ${session.unit_price}/kWh`,
    notes: 'Simulated charging session. Energy values are simulated for demonstration and were not measured by a charger.',
  });
  run(
    `UPDATE charging_sessions SET status = 'COMPLETED', end_soc = ?, energy_kwh = ?, end_time = ?, simulated_minutes = ?, amount = ? WHERE id = ?`,
    endSoc,
    energy,
    now,
    minutes,
    invoiceResult.invoice.total,
    session.id,
  );
  if (session.org_owner_id) {
    notifyUser(session.org_owner_id, {
      title: 'Charging session completed',
      message: `A simulated session at ${session.station_name} delivered ${energy.toFixed(2)} kWh (${minutes} simulated minutes).`,
      type: 'CHARGING',
      link: '/operator/sessions',
    });
  }
  notifyUser(session.customer_id, {
    title: 'Charging session completed',
    message: `${energy.toFixed(2)} kWh delivered at ${session.station_name}. Invoice ${invoiceResult.invoice.invoice_number} for INR ${invoiceResult.invoice.total.toLocaleString('en-IN')} is ready to pay.`,
    type: 'CHARGING',
    link: '/customer/charging-history',
  });
  recordAudit(req, 'CHARGING_SESSION_COMPLETED', 'charging_session', session.id, {
    energy_kwh: energy,
    simulated_minutes: minutes,
    subtotal,
    invoice_id: invoiceResult.invoice.id,
  });
  res.json({
    ...getSessionDetail(session.id),
    simulated: true,
    summary: { simulated_minutes: minutes, energy_kwh: energy, end_soc: endSoc, subtotal, tax: invoiceResult.invoice.tax, total: invoiceResult.invoice.total },
  });
});

router.post('/charging-sessions/:id/cancel', requireAuth, (req, res) => {
  const user = req.user!;
  const session = get<SessionRow & Record<string, any>>(
    `SELECT cs.*, s.id AS station_id, s.name AS station_name, s.organization_id, o.created_by AS org_owner_id
     FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id JOIN charging_stations s ON s.id = ch.station_id
     JOIN organizations o ON o.id = s.organization_id WHERE cs.id = ?`,
    String(req.params.id),
  );
  if (!session) throw notFound('Charging session not found');
  if (user.role === 'customer' && session.customer_id !== user.id) throw notFound('Charging session not found');
  if (!['customer', 'station_operator', 'super_admin'].includes(user.role)) throw forbidden();
  if (user.role === 'station_operator') {
    const membership = get<{ organization_id: string }>('SELECT organization_id FROM memberships WHERE user_id = ? LIMIT 1', user.id);
    if (membership?.organization_id !== session.organization_id) throw notFound('Charging session not found');
  }
  if (session.status !== 'CHARGING') throw conflict(`This charging session is already ${session.status.toLowerCase()}`);
  const now = nowIso();
  tx(() => {
    run("UPDATE charging_sessions SET status = 'CANCELLED', end_time = ?, energy_kwh = 0, amount = 0 WHERE id = ?", now, session.id);
    run("UPDATE connectors SET status = 'AVAILABLE' WHERE id = ?", session.connector_id);
  });
  refreshChargerStatus(session.charger_id);
  if (session.org_owner_id) {
    notifyUser(session.org_owner_id, {
      title: 'Charging session cancelled',
      message: `A charging session at ${session.station_name} (${session.charger_name}) was cancelled before energy delivery.`,
      type: 'WARNING',
      link: '/operator/sessions',
    });
  }
  recordAudit(req, 'CHARGING_SESSION_CANCELLED', 'charging_session', session.id, {});
  res.json(getSessionDetail(session.id));
});

export default router;
