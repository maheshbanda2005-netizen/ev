import { Router } from 'express';
import { z } from 'zod';
import { all, get, parseJson, run } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getAiModelInfo } from '../services/ai-client.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import {
  DEFAULT_PLATFORM_CONFIG,
  getPlatformConfig,
  getServiceCatalog,
  newId,
  notifyUser,
  nowIso,
  recordAudit,
  round1,
  round2,
} from '../utils/helpers.js';

const router = Router();

router.use('/admin', requireAuth, requireRole('super_admin'));

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().finite().optional(),
);

function lastSixMonths(): string[] {
  const months: string[] = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = 5; i >= 0; i -= 1) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    months.push(`${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}

// ---------------------------------------------------------------- overview
router.get('/admin/overview', (_req, res) => {
  const userCounts = get<Record<string, number>>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN role = 'customer' THEN 1 ELSE 0 END) AS customers,
            SUM(CASE WHEN role = 'center_owner' THEN 1 ELSE 0 END) AS center_owners,
            SUM(CASE WHEN role = 'technician' THEN 1 ELSE 0 END) AS technicians,
            SUM(CASE WHEN role = 'station_operator' THEN 1 ELSE 0 END) AS station_operators,
            SUM(CASE WHEN role = 'spare_parts_supplier' THEN 1 ELSE 0 END) AS suppliers,
            SUM(CASE WHEN role = 'support_agent' THEN 1 ELSE 0 END) AS support_agents,
            SUM(CASE WHEN role = 'super_admin' THEN 1 ELSE 0 END) AS admins,
            SUM(CASE WHEN status = 'SUSPENDED' THEN 1 ELSE 0 END) AS suspended
     FROM users`,
  );
  const orgCounts = get<Record<string, number>>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending,
            SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
            SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
            SUM(CASE WHEN business_type = 'service_center' THEN 1 ELSE 0 END) AS service_centers,
            SUM(CASE WHEN business_type = 'charging_operator' THEN 1 ELSE 0 END) AS charging_operators
     FROM organizations`,
  );
  const stationCounts = get<Record<string, number>>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
            SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending
     FROM charging_stations`,
  );
  const centerCount = get<{ n: number }>('SELECT COUNT(*) AS n FROM service_centers')?.n ?? 0;
  const requestCounts = get<Record<string, number>>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN status IN ('PENDING','CONFIRMED','VEHICLE_RECEIVED','INSPECTION','DIAGNOSIS_COMPLETED','REPAIR_APPROVED','REPAIR_IN_PROGRESS','QUALITY_CHECK') THEN 1 ELSE 0 END) AS active
     FROM service_requests`,
  );
  const revenue = get<Record<string, number>>(
    `SELECT COALESCE(SUM(CASE WHEN status = 'PAID' THEN total ELSE 0 END), 0) AS paid_total,
            COALESCE(SUM(CASE WHEN status = 'PAID' AND category = 'SERVICE' THEN total ELSE 0 END), 0) AS service_paid,
            COALESCE(SUM(CASE WHEN status = 'PAID' AND category = 'CHARGING' THEN total ELSE 0 END), 0) AS charging_paid,
            COALESCE(SUM(CASE WHEN status = 'PENDING' THEN total ELSE 0 END), 0) AS pending_total,
            COALESCE(SUM(CASE WHEN status = 'REFUNDED' THEN total ELSE 0 END), 0) AS refunded_total
     FROM invoices`,
  );
  const month = new Date().toISOString().slice(0, 7);
  const monthPaid = get<{ v: number }>(
    "SELECT COALESCE(SUM(total), 0) AS v FROM invoices WHERE status = 'PAID' AND substr(paid_at, 1, 7) = ?",
    month,
  )?.v ?? 0;
  const ai = get<Record<string, number>>(
    `SELECT COUNT(*) AS predictions,
            COALESCE(SUM(is_anomaly), 0) AS anomalies,
            SUM(CASE WHEN risk_level IN ('high','critical') THEN 1 ELSE 0 END) AS high_risk,
            COALESCE(AVG(soh_confidence), 0) AS avg_confidence
     FROM ai_predictions`,
  );
  const complaintsOpen = get<{ n: number }>("SELECT COUNT(*) AS n FROM complaints WHERE status != 'RESOLVED'")?.n ?? 0;

  const monthlyRaw = all<{ month: string; service: number; charging: number; total: number }>(
    `SELECT substr(paid_at, 1, 7) AS month,
            COALESCE(SUM(CASE WHEN category = 'SERVICE' THEN total ELSE 0 END), 0) AS service,
            COALESCE(SUM(CASE WHEN category = 'CHARGING' THEN total ELSE 0 END), 0) AS charging,
            COALESCE(SUM(total), 0) AS total
     FROM invoices WHERE status = 'PAID' AND paid_at IS NOT NULL GROUP BY substr(paid_at, 1, 7)`,
  );
  const monthlyMap = new Map(monthlyRaw.map((m) => [m.month, m]));
  const monthly = lastSixMonths().map((m) => ({
    month: m,
    service: round2(monthlyMap.get(m)?.service ?? 0),
    charging: round2(monthlyMap.get(m)?.charging ?? 0),
    total: round2(monthlyMap.get(m)?.total ?? 0),
  }));

  const pendingOrganizations = all(
    `SELECT o.id, o.name, o.business_type, o.city, o.state, o.created_at, u.name AS owner_name, u.email AS owner_email
     FROM organizations o LEFT JOIN users u ON u.id = o.created_by WHERE o.status = 'PENDING' ORDER BY o.created_at DESC LIMIT 6`,
  );
  const pendingStations = all(
    `SELECT s.id, s.name, s.city, s.state, s.created_at, o.name AS organization_name, o.status AS org_status, o.created_at AS org_created_at
     FROM charging_stations s JOIN organizations o ON o.id = s.organization_id WHERE s.status = 'PENDING' ORDER BY s.created_at DESC LIMIT 6`,
  );
  const recentAudit = all(
    `SELECT id, actor_name, actor_role, action, entity, entity_id, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 8`,
  );
  res.json({
    users: userCounts,
    organizations: orgCounts,
    stations: stationCounts,
    service_centers: centerCount,
    requests: requestCounts,
    revenue: {
      paid_total: round2(revenue?.paid_total ?? 0),
      service_paid: round2(revenue?.service_paid ?? 0),
      charging_paid: round2(revenue?.charging_paid ?? 0),
      pending_total: round2(revenue?.pending_total ?? 0),
      refunded_total: round2(revenue?.refunded_total ?? 0),
      month_paid: round2(monthPaid),
    },
    ai: {
      predictions: ai?.predictions ?? 0,
      anomalies: ai?.anomalies ?? 0,
      high_risk: ai?.high_risk ?? 0,
      avg_confidence: Math.round((ai?.avg_confidence ?? 0) * 100) / 100,
    },
    open_complaints: complaintsOpen,
    monthly_gmv: monthly,
    pending_organizations: pendingOrganizations,
    pending_stations: pendingStations,
    recent_audit: recentAudit,
  });
});

// ---------------------------------------------------------------- users
router.get('/admin/users', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const role = String(req.query.role ?? '').trim();
  const status = String(req.query.status ?? '').trim();
  let users = all<Record<string, any>>(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.created_at, u.updated_at,
            (SELECT o.name FROM memberships m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = u.id LIMIT 1) AS organization_name,
            (SELECT o.status FROM memberships m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = u.id LIMIT 1) AS organization_status
     FROM users u ORDER BY u.created_at DESC`,
  );
  if (role && role !== 'all') users = users.filter((u) => u.role === role);
  if (status && status !== 'all') users = users.filter((u) => u.status === status);
  if (q) users = users.filter((u) => `${u.name} ${u.email} ${u.phone ?? ''} ${u.organization_name ?? ''}`.toLowerCase().includes(q));
  res.json({ users, total: users.length });
});

router.patch('/admin/users/:id/status', (req, res) => {
  const body = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).parse(req.body);
  const target = get<{ id: string; name: string; role: string; status: string }>('SELECT id, name, role, status FROM users WHERE id = ?', String(req.params.id));
  if (!target) throw notFound('User not found');
  if (target.id === req.user!.id) throw badRequest('You cannot change the status of your own account');
  if (target.role === 'super_admin') throw forbidden('Super admin accounts cannot be suspended from the console');
  if (target.status === body.status) return res.json({ success: true, unchanged: true });
  run('UPDATE users SET status = ?, updated_at = ? WHERE id = ?', body.status, nowIso(), target.id);
  if (body.status === 'ACTIVE') {
    notifyUser(target.id, {
      title: 'Account reinstated',
      message: 'Your EV Care & Charge account has been reactivated by platform support. You can sign in again.',
      type: 'SUCCESS',
      link: '/login',
    });
  }
  recordAudit(req, body.status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REACTIVATED', 'user', target.id, { role: target.role, name: target.name });
  res.json({ success: true, user: get('SELECT id, name, email, phone, role, status, created_at, updated_at FROM users WHERE id = ?', target.id) });
});

// ---------------------------------------------------------------- organizations / business verification
router.get('/admin/organizations', (req, res) => {
  const status = String(req.query.status ?? '').trim();
  const type = String(req.query.type ?? '').trim();
  let organizations = all<Record<string, any>>(
    `SELECT o.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, u.status AS owner_status,
            (SELECT COUNT(*) FROM service_centers sc WHERE sc.organization_id = o.id) AS center_count,
            (SELECT COUNT(*) FROM charging_stations s WHERE s.organization_id = o.id) AS station_count,
            (SELECT COUNT(*) FROM charging_stations s WHERE s.organization_id = o.id AND s.status = 'APPROVED') AS approved_station_count,
            (SELECT COUNT(*) FROM chargers ch JOIN charging_stations s ON s.id = ch.station_id WHERE s.organization_id = o.id) AS charger_count
     FROM organizations o LEFT JOIN users u ON u.id = o.created_by ORDER BY CASE WHEN o.status = 'PENDING' THEN 0 ELSE 1 END, o.created_at DESC`,
  );
  if (status && status !== 'all') organizations = organizations.filter((o) => o.status === status);
  if (type && type !== 'all') organizations = organizations.filter((o) => o.business_type === type);
  res.json({ organizations, total: organizations.length });
});

router.patch('/admin/organizations/:id/status', (req, res) => {
  const body = z
    .object({
      status: z.enum(['APPROVED', 'REJECTED', 'PENDING']),
      note: z.string().trim().max(1000).optional().nullable(),
    })
    .parse(req.body);
  const org = get<Record<string, any>>('SELECT * FROM organizations WHERE id = ?', String(req.params.id));
  if (!org) throw notFound('Organization not found');
  if (body.status === 'REJECTED' && !body.note?.trim()) throw badRequest('Add a short reason so the business knows what to correct');
  const now = nowIso();
  run(
    'UPDATE organizations SET status = ?, review_note = ?, reviewed_at = ? WHERE id = ?',
    body.status,
    body.note?.trim() || null,
    body.status === 'PENDING' ? null : now,
    org.id,
  );
  const owner = get<{ id: string; name: string; email: string }>('SELECT id, name, email FROM users WHERE id = ?', org.created_by);
  if (owner) {
    if (body.status === 'APPROVED') {
      notifyUser(owner.id, {
        title: `${org.name} is verified`,
        message:
          org.business_type === 'service_center'
            ? 'Your service center is now approved and visible on the platform. You can start accepting bookings, adding technicians and issuing invoices.'
            : 'Your charging business is verified. Any station you submitted still needs separate approval on the Charging Stations page before it appears publicly.',
        type: 'SUCCESS',
        link: org.business_type === 'service_center' ? '/center' : '/operator',
      });
    } else if (body.status === 'REJECTED') {
      notifyUser(owner.id, {
        title: 'Business verification needs attention',
        message: `Your verification for ${org.name} was not approved. Reason: ${body.note?.trim()}. Update your details and contact support to re-submit.`,
        type: 'WARNING',
        link: org.business_type === 'service_center' ? '/center/settings' : '/operator/stations',
      });
    }
  }
  recordAudit(req, `ORGANIZATION_${body.status}`, 'organization', org.id, { name: org.name, business_type: org.business_type, note: body.note ?? null });
  res.json(get('SELECT * FROM organizations WHERE id = ?', org.id));
});

// ---------------------------------------------------------------- service centers
router.get('/admin/service-centers', (_req, res) => {
  const centers = all<Record<string, any>>(
    `SELECT sc.*, o.name AS organization_name, o.status AS organization_status, o.gstin, o.created_at AS organization_created_at,
            u.name AS owner_name, u.email AS owner_email,
            (SELECT COUNT(*) FROM service_requests sr WHERE sr.center_id = sc.id) AS total_requests,
            (SELECT COUNT(*) FROM service_requests sr WHERE sr.center_id = sc.id AND sr.status = 'COMPLETED') AS completed_requests,
            (SELECT COALESCE(SUM(i.total), 0) FROM invoices i WHERE i.organization_id = o.id AND i.status = 'PAID' AND i.category = 'SERVICE') AS revenue_paid,
            (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.organization_id = o.id) AS avg_rating,
            (SELECT COUNT(*) FROM reviews r WHERE r.organization_id = o.id) AS review_count
     FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id
     LEFT JOIN users u ON u.id = o.created_by ORDER BY CASE WHEN o.status = 'PENDING' THEN 0 ELSE 1 END, sc.created_at DESC`,
  );
  res.json({ centers: centers.map((c) => ({ ...c, services: parseJson<string[]>(c.services, []), revenue_paid: round2(c.revenue_paid ?? 0) })) });
});

// ---------------------------------------------------------------- charging stations
function adminStations() {
  const stations = all<Record<string, any>>(
    `SELECT s.*, o.name AS organization_name, o.status AS organization_status, o.created_by AS org_owner_id,
            u.name AS owner_name, u.email AS owner_email
     FROM charging_stations s JOIN organizations o ON o.id = s.organization_id
     LEFT JOIN users u ON u.id = o.created_by
     ORDER BY CASE WHEN s.status = 'PENDING' THEN 0 ELSE 1 END, s.created_at DESC`,
  );
  return stations.map((s): Record<string, any> => {
    const chargers = all<Record<string, any>>('SELECT * FROM chargers WHERE station_id = ? ORDER BY power_kw DESC', s.id);
    const connectors = chargers.length
      ? all<Record<string, any>>(
          `SELECT c.* FROM connectors c JOIN chargers ch ON ch.id = c.charger_id WHERE ch.station_id = ?`,
          s.id,
        )
      : [];
    const stats = get<{ sessions: number; energy: number; collected: number }>(
      `SELECT COUNT(cs.id) AS sessions,
              COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.energy_kwh ELSE 0 END), 0) AS energy,
              COALESCE(SUM(CASE WHEN i.status = 'PAID' THEN i.total ELSE 0 END), 0) AS collected
       FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id LEFT JOIN invoices i ON i.id = cs.invoice_id
       WHERE ch.station_id = ?`,
      s.id,
    );
    return {
      ...s,
      amenities: parseJson<string[]>(s.amenities, []),
      charger_count: chargers.length,
      connector_count: connectors.length,
      available_connectors: connectors.filter((c) => c.status === 'AVAILABLE').length,
      chargers: chargers.map((ch) => ({ ...ch, connectors: connectors.filter((c) => c.charger_id === ch.id) })),
      sessions: stats?.sessions ?? 0,
      energy_kwh: round1(stats?.energy ?? 0),
      collected: round2(stats?.collected ?? 0),
    };
  });
}

router.get('/admin/stations', (req, res) => {
  const status = String(req.query.status ?? '').trim();
  let stations = adminStations();
  if (status && status !== 'all') stations = stations.filter((s) => s.status === status);
  res.json({ stations, total: stations.length });
});

router.patch('/admin/stations/:id/status', (req, res) => {
  const body = z
    .object({
      status: z.enum(['APPROVED', 'REJECTED', 'PENDING', 'INACTIVE']),
      note: z.string().trim().max(1000).optional().nullable(),
    })
    .parse(req.body);
  const station = get<Record<string, any>>(
    `SELECT s.*, o.status AS org_status, o.business_type, o.created_by AS org_owner_id, o.name AS org_name
     FROM charging_stations s JOIN organizations o ON o.id = s.organization_id WHERE s.id = ?`,
    String(req.params.id),
  );
  if (!station) throw notFound('Charging station not found');
  if (station.org_status !== 'APPROVED') throw conflict('Approve the charging operator business before approving its station');
  if (['REJECTED', 'INACTIVE'].includes(body.status)) {
    const active = get("SELECT cs.id FROM charging_sessions cs JOIN chargers ch ON ch.id = cs.charger_id WHERE ch.station_id = ? AND cs.status = 'CHARGING' LIMIT 1", station.id);
    if (active) throw conflict('This station has an active charging session. Wait for it to finish before changing its status.');
  }
  if (body.status === 'REJECTED' && !body.note?.trim()) throw badRequest('Add a short reason for rejecting the station');
  const now = nowIso();
  run(
    'UPDATE charging_stations SET status = ?, review_note = ?, reviewed_at = ? WHERE id = ?',
    body.status,
    body.note?.trim() || null,
    now,
    station.id,
  );
  if (station.org_owner_id) {
    if (body.status === 'APPROVED') {
      notifyUser(station.org_owner_id, {
        title: 'Charging station approved',
        message: `${station.name} is now live on the public charging map. Keep charger availability and pricing up to date.`,
        type: 'SUCCESS',
        link: '/operator/stations',
      });
    } else if (body.status === 'REJECTED') {
      notifyUser(station.org_owner_id, {
        title: 'Charging station not approved',
        message: `${station.name} was not approved. Reason: ${body.note?.trim()}. Update the station details and contact support.`,
        type: 'WARNING',
        link: '/operator/stations',
      });
    }
  }
  recordAudit(req, `STATION_${body.status}`, 'charging_station', station.id, { name: station.name, note: body.note ?? null });
  res.json(get('SELECT * FROM charging_stations WHERE id = ?', station.id));
});

// ---------------------------------------------------------------- transactions
router.get('/admin/transactions', (req, res) => {
  const type = String(req.query.type ?? '').trim();
  const status = String(req.query.status ?? '').trim();
  const category = String(req.query.category ?? '').trim();
  let transactions = all<Record<string, any>>(
    `SELECT p.id, p.user_id, p.invoice_id, p.amount, p.type, p.status, p.method, p.reference, p.gateway, p.paid_at, p.created_at,
            u.name AS customer_name, u.email AS customer_email,
            i.invoice_number, i.category, i.total AS invoice_total, i.status AS invoice_status, i.organization_id,
            o.name AS organization_name
     FROM payments p JOIN users u ON u.id = p.user_id LEFT JOIN invoices i ON i.id = p.invoice_id
     LEFT JOIN organizations o ON o.id = i.organization_id ORDER BY p.created_at DESC LIMIT 500`,
  );
  if (type && type !== 'all') transactions = transactions.filter((t) => t.type === type);
  if (status && status !== 'all') transactions = transactions.filter((t) => t.status === status);
  if (category && category !== 'all') transactions = transactions.filter((t) => t.category === category);
  const base = all<{ status: string; type: string; amount: number }>('SELECT status, type, amount FROM payments');
  const summary = {
    paid_service: round2(base.filter((p) => p.status === 'PAID' && p.type === 'SERVICE').reduce((s, p) => s + p.amount, 0)),
    paid_charging: round2(base.filter((p) => p.status === 'PAID' && p.type === 'CHARGING').reduce((s, p) => s + p.amount, 0)),
    pending: round2(base.filter((p) => p.status === 'PENDING').reduce((s, p) => s + p.amount, 0)),
    refunded: round2(base.filter((p) => p.status === 'REFUNDED').reduce((s, p) => s + p.amount, 0)),
    paid_count: base.filter((p) => p.status === 'PAID').length,
  };
  res.json({ transactions, summary, total: transactions.length });
});

// ---------------------------------------------------------------- complaints
router.get('/admin/complaints', (req, res) => {
  const status = String(req.query.status ?? '').trim();
  let complaints = all<Record<string, any>>(
    `SELECT c.*, u.name AS account_name, u.email AS account_email, o.name AS organization_name
     FROM complaints c LEFT JOIN users u ON u.id = c.customer_id LEFT JOIN organizations o ON o.id = c.organization_id
     ORDER BY CASE WHEN c.status = 'OPEN' THEN 0 WHEN c.status = 'IN_REVIEW' THEN 1 ELSE 2 END, c.created_at DESC`,
  );
  if (status && status !== 'all') complaints = complaints.filter((c) => c.status === status);
  res.json({ complaints, total: complaints.length });
});

router.patch('/admin/complaints/:id', (req, res) => {
  const body = z
    .object({
      status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED']),
      resolution: z.string().trim().max(2000).optional().nullable(),
    })
    .parse(req.body);
  const complaint = get<Record<string, any>>('SELECT * FROM complaints WHERE id = ?', String(req.params.id));
  if (!complaint) throw notFound('Complaint not found');
  if (body.status === 'RESOLVED' && !body.resolution?.trim() && !complaint.resolution) {
    throw badRequest('Add a resolution note before resolving the complaint');
  }
  const resolution = body.resolution !== undefined ? body.resolution || null : complaint.resolution;
  run('UPDATE complaints SET status = ?, resolution = ?, updated_at = ? WHERE id = ?', body.status, resolution, nowIso(), complaint.id);
  if (complaint.customer_id) {
    notifyUser(complaint.customer_id, {
      title: body.status === 'RESOLVED' ? 'Complaint resolved' : 'Complaint status updated',
      message:
        body.status === 'RESOLVED'
          ? `Your complaint "${complaint.subject}" has been resolved. ${resolution ?? ''}`.trim()
          : `Your complaint "${complaint.subject}" is now ${body.status.replace('_', ' ').toLowerCase()}.`,
      type: body.status === 'RESOLVED' ? 'SUCCESS' : 'INFO',
      link: '/customer/notifications',
    });
  }
  recordAudit(req, 'COMPLAINT_UPDATED', 'complaint', complaint.id, { status: body.status, resolution });
  res.json(get('SELECT * FROM complaints WHERE id = ?', complaint.id));
});

// ---------------------------------------------------------------- reports
router.get('/admin/reports', (_req, res) => {
  const monthlyRaw = all<{ month: string; service: number; charging: number; total: number; invoices: number }>(
    `SELECT substr(paid_at, 1, 7) AS month,
            COALESCE(SUM(CASE WHEN category = 'SERVICE' THEN total ELSE 0 END), 0) AS service,
            COALESCE(SUM(CASE WHEN category = 'CHARGING' THEN total ELSE 0 END), 0) AS charging,
            COALESCE(SUM(total), 0) AS total, COUNT(*) AS invoices
     FROM invoices WHERE status = 'PAID' AND paid_at IS NOT NULL GROUP BY substr(paid_at, 1, 7)`,
  );
  const monthlyMap = new Map(monthlyRaw.map((m) => [m.month, m]));
  const months = lastSixMonths();
  const monthlyGmv = months.map((m) => ({
    month: m,
    service: round2(monthlyMap.get(m)?.service ?? 0),
    charging: round2(monthlyMap.get(m)?.charging ?? 0),
    total: round2(monthlyMap.get(m)?.total ?? 0),
    invoices: monthlyMap.get(m)?.invoices ?? 0,
  }));
  const categorySplit = all<{ category: string; total: number; invoices: number }>(
    "SELECT category, COALESCE(SUM(total), 0) AS total, COUNT(*) AS invoices FROM invoices WHERE status = 'PAID' GROUP BY category",
  );
  const topCenters = all<Record<string, any>>(
    `SELECT o.id, o.name, o.city, o.state,
            COUNT(DISTINCT CASE WHEN i.status = 'PAID' THEN i.id END) AS paid_invoices,
            COALESCE(SUM(CASE WHEN i.status = 'PAID' THEN i.total ELSE 0 END), 0) AS revenue,
            (SELECT COUNT(*) FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id WHERE sc.organization_id = o.id) AS total_jobs,
            (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.organization_id = o.id) AS avg_rating
     FROM organizations o LEFT JOIN invoices i ON i.organization_id = o.id AND i.category = 'SERVICE'
     WHERE o.business_type = 'service_center' AND o.status = 'APPROVED'
     GROUP BY o.id ORDER BY revenue DESC LIMIT 6`,
  );
  const topStations = all<Record<string, any>>(
    `SELECT s.id, s.name, s.city, o.name AS organization_name,
            COUNT(cs.id) AS sessions,
            COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.energy_kwh ELSE 0 END), 0) AS energy_kwh,
            COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.amount ELSE 0 END), 0) AS billed_amount
     FROM charging_stations s JOIN organizations o ON o.id = s.organization_id
     LEFT JOIN chargers ch ON ch.station_id = s.id LEFT JOIN charging_sessions cs ON cs.charger_id = ch.id
     WHERE s.status = 'APPROVED' GROUP BY s.id ORDER BY energy_kwh DESC LIMIT 6`,
  );
  const userGrowthRaw = all<{ month: string; users: number; customers: number }>(
    `SELECT substr(created_at, 1, 7) AS month, COUNT(*) AS users, SUM(CASE WHEN role = 'customer' THEN 1 ELSE 0 END) AS customers
     FROM users GROUP BY substr(created_at, 1, 7)`,
  );
  const growthMap = new Map(userGrowthRaw.map((u) => [u.month, u]));
  const userGrowth = months.map((m) => ({
    month: m,
    users: growthMap.get(m)?.users ?? 0,
    customers: growthMap.get(m)?.customers ?? 0,
  }));
  const aiRisk = all<{ risk_level: string; count: number }>('SELECT risk_level, COUNT(*) AS count FROM ai_predictions GROUP BY risk_level');
  const jobsByStatus = all<{ status: string; count: number }>('SELECT status, COUNT(*) AS count FROM service_requests GROUP BY status ORDER BY count DESC');
  const vehiclesByCategory = all<{ category: string; count: number }>('SELECT category, COUNT(*) AS count FROM vehicles GROUP BY category ORDER BY count DESC');
  const connectorUsage = all<{ connector_type: string; sessions: number; energy_kwh: number }>(
    `SELECT c.connector_type, COUNT(cs.id) AS sessions, COALESCE(SUM(CASE WHEN cs.status = 'COMPLETED' THEN cs.energy_kwh ELSE 0 END), 0) AS energy_kwh
     FROM charging_sessions cs JOIN connectors c ON c.id = cs.connector_id GROUP BY c.connector_type ORDER BY sessions DESC`,
  );
  res.json({
    monthly_gmv: monthlyGmv,
    category_split: categorySplit.map((c) => ({ ...c, total: round2(c.total) })),
    top_centers: topCenters.map((c) => ({ ...c, revenue: round2(c.revenue), avg_rating: round1(c.avg_rating ?? 0) })),
    top_stations: topStations.map((s) => ({ ...s, energy_kwh: round1(s.energy_kwh), billed_amount: round2(s.billed_amount) })),
    user_growth: userGrowth,
    ai_risk: aiRisk,
    jobs_by_status: jobsByStatus,
    vehicles_by_category: vehiclesByCategory,
    connector_usage: connectorUsage.map((c) => ({ ...c, energy_kwh: round1(c.energy_kwh) })),
  });
});

// ---------------------------------------------------------------- AI model monitoring
router.get('/admin/ai-models', async (_req, res) => {
  const modelInfo = await getAiModelInfo();
  const stats = get<Record<string, number>>(
    `SELECT COUNT(*) AS total_predictions, COALESCE(SUM(is_anomaly), 0) AS anomalies,
            SUM(CASE WHEN risk_level IN ('high','critical') THEN 1 ELSE 0 END) AS high_risk,
            COALESCE(AVG(soh_confidence), 0) AS avg_confidence, COALESCE(AVG(soh_estimate), 0) AS avg_soh
     FROM ai_predictions`,
  );
  const byRisk = all('SELECT risk_level, COUNT(*) AS count FROM ai_predictions GROUP BY risk_level ORDER BY count DESC');
  const byVersion = all('SELECT model_version, COUNT(*) AS count FROM ai_predictions GROUP BY model_version ORDER BY count DESC');
  const bySource = all('SELECT data_source, COUNT(*) AS count FROM ai_predictions GROUP BY data_source ORDER BY count DESC');
  const byEngine = all<{ model_version: string; c: number }>(
    "SELECT model_version, COUNT(*) AS c FROM ai_predictions WHERE model_version LIKE '%fallback%' GROUP BY model_version",
  );
  const recent = all<Record<string, any>>(
    `SELECT p.id, p.created_at, p.model_version, p.soh_estimate, p.soh_measured, p.soh_confidence, p.risk_level, p.anomaly_score, p.is_anomaly,
            p.degradation_rate_per_100_cycles, p.data_source, v.brand, v.model, v.registration_number, u.name AS owner_name
     FROM ai_predictions p JOIN batteries b ON b.id = p.battery_id JOIN vehicles v ON v.id = b.vehicle_id JOIN users u ON u.id = v.owner_id
     ORDER BY p.created_at DESC LIMIT 20`,
  );
  res.json({
    model_info: modelInfo,
    stats: {
      total_predictions: stats?.total_predictions ?? 0,
      anomalies: stats?.anomalies ?? 0,
      high_risk: stats?.high_risk ?? 0,
      avg_confidence: round2(stats?.avg_confidence ?? 0),
      avg_soh: round1(stats?.avg_soh ?? 0),
      fallback_count: byEngine.reduce((s, r) => s + r.c, 0),
    },
    by_risk: byRisk,
    by_version: byVersion,
    by_source: bySource,
    recent,
  });
});

// ---------------------------------------------------------------- audit logs
router.get('/admin/audit-logs', (req, res) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit ?? 200)));
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const action = String(req.query.action ?? '').trim();
  const params: Array<string | number> = [];
  let where = '1 = 1';
  if (action && action !== 'all') {
    where += ' AND action = ?';
    params.push(action);
  }
  const logs = all<Record<string, any>>(
    `SELECT * FROM audit_logs WHERE ${where} ORDER BY created_at DESC LIMIT 500`,
    ...params,
  );
  const filtered = q
    ? logs.filter((l) => `${l.actor_name ?? ''} ${l.action} ${l.entity ?? ''} ${l.entity_id ?? ''} ${l.details ?? ''}`.toLowerCase().includes(q))
    : logs;
  const actions = all<{ action: string }>('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC');
  res.json({ logs: filtered.slice(0, limit), total: filtered.length, actions: actions.map((a) => a.action) });
});

// ---------------------------------------------------------------- battery catalogue
router.get('/admin/battery-models', (_req, res) => {
  const models = all('SELECT * FROM battery_models ORDER BY brand ASC, model ASC');
  res.json({ models });
});

const batteryModelSchema = z.object({
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  chemistry: z.string().trim().max(60).optional().nullable(),
  capacity_kwh: optionalNumber,
  nominal_voltage: optionalNumber,
  notes: z.string().trim().max(1000).optional().nullable(),
  is_active: z.coerce.boolean().optional(),
});

router.post('/admin/battery-models', (req, res) => {
  const body = batteryModelSchema.parse(req.body);
  const duplicate = get('SELECT id FROM battery_models WHERE LOWER(brand) = LOWER(?) AND LOWER(model) = LOWER(?)', body.brand, body.model);
  if (duplicate) throw conflict('This battery model already exists in the catalogue');
  const id = newId();
  run(
    `INSERT INTO battery_models (id, brand, model, chemistry, capacity_kwh, nominal_voltage, notes, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    body.brand,
    body.model,
    body.chemistry || null,
    body.capacity_kwh ?? null,
    body.nominal_voltage ?? null,
    body.notes || null,
    body.is_active === false ? 0 : 1,
    nowIso(),
  );
  recordAudit(req, 'BATTERY_MODEL_ADDED', 'battery_model', id, { brand: body.brand, model: body.model });
  res.status(201).json(get('SELECT * FROM battery_models WHERE id = ?', id));
});

router.patch('/admin/battery-models/:id', (req, res) => {
  const existing = get<Record<string, any>>('SELECT * FROM battery_models WHERE id = ?', String(req.params.id));
  if (!existing) throw notFound('Battery model not found');
  const body = batteryModelSchema.partial().parse(req.body);
  run(
    `UPDATE battery_models SET brand = ?, model = ?, chemistry = ?, capacity_kwh = ?, nominal_voltage = ?, notes = ?, is_active = ? WHERE id = ?`,
    body.brand ?? existing.brand,
    body.model ?? existing.model,
    body.chemistry !== undefined ? body.chemistry || null : existing.chemistry,
    body.capacity_kwh !== undefined ? body.capacity_kwh : existing.capacity_kwh,
    body.nominal_voltage !== undefined ? body.nominal_voltage : existing.nominal_voltage,
    body.notes !== undefined ? body.notes || null : existing.notes,
    body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active,
    existing.id,
  );
  recordAudit(req, 'BATTERY_MODEL_UPDATED', 'battery_model', existing.id, { fields: Object.keys(body) });
  res.json(get('SELECT * FROM battery_models WHERE id = ?', existing.id));
});

router.delete('/admin/battery-models/:id', (req, res) => {
  const existing = get<{ id: string; brand: string; model: string }>('SELECT id, brand, model FROM battery_models WHERE id = ?', String(req.params.id));
  if (!existing) throw notFound('Battery model not found');
  run('DELETE FROM battery_models WHERE id = ?', existing.id);
  recordAudit(req, 'BATTERY_MODEL_DELETED', 'battery_model', existing.id, { brand: existing.brand, model: existing.model });
  res.json({ success: true });
});

// ---------------------------------------------------------------- platform settings
router.get('/admin/settings', (_req, res) => {
  res.json({
    platform: getPlatformConfig(),
    defaults: DEFAULT_PLATFORM_CONFIG,
    service_catalog: getServiceCatalog(),
  });
});

const catalogItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  base_price: z.coerce.number().min(0).max(1_000_000),
  duration: z.string().trim().min(1).max(60),
  description: z.string().trim().max(500).default(''),
});

const settingsSchema = z.object({
  platform: z
    .object({
      platform_name: z.string().trim().min(2).max(120).optional(),
      support_email: z.string().trim().email().optional(),
      support_phone: z.string().trim().min(7).max(24).optional(),
      demo_mode: z.boolean().optional(),
      safety_notice: z.string().trim().min(20).max(1500).optional(),
      default_city: z.string().trim().min(2).max(80).optional(),
    })
    .optional(),
  service_catalog: z.array(catalogItemSchema).min(1).max(30).optional(),
});

router.patch('/admin/settings', (req, res) => {
  const body = settingsSchema.parse(req.body);
  const now = nowIso();
  if (body.platform) {
    const current = getPlatformConfig();
    const next = { ...current, ...body.platform };
    run(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES ('platform_config', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      JSON.stringify(next),
      now,
    );
  }
  if (body.service_catalog) {
    const names = body.service_catalog.map((s) => s.name.toLowerCase());
    if (new Set(names).size !== names.length) throw badRequest('Service names must be unique');
    run(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES ('service_catalog', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      JSON.stringify(body.service_catalog.map((s) => ({ ...s, name: s.name.trim() }))),
      now,
    );
  }
  recordAudit(req, 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', null, { fields: Object.keys(body) });
  res.json({
    success: true,
    platform: getPlatformConfig(),
    service_catalog: getServiceCatalog(),
  });
});

// ---------------------------------------------------------------- verification documents
router.get('/admin/organizations/:id/documents', (req, res) => {
  const org = get<{ id: string; name: string; business_type: string; status: string }>('SELECT id, name, business_type, status FROM organizations WHERE id = ?', String(req.params.id));
  if (!org) throw notFound('Organization not found');
  const documents = all(
    `SELECT d.*, u.name AS uploaded_by_name, ru.name AS reviewed_by_name
     FROM provider_documents d
     LEFT JOIN users u ON u.id = d.uploaded_by
     LEFT JOIN users ru ON ru.id = d.reviewed_by
     WHERE d.organization_id = ? ORDER BY d.created_at DESC`,
    org.id,
  );
  res.json({ organization: org, documents });
});

router.patch('/admin/documents/:id', (req, res) => {
  const body = z
    .object({
      status: z.enum(['APPROVED', 'REJECTED', 'PENDING']),
      note: z.string().trim().max(500).optional().nullable(),
    })
    .parse(req.body);
  const doc = get<Record<string, any>>('SELECT * FROM provider_documents WHERE id = ?', String(req.params.id));
  if (!doc) throw notFound('Document not found');
  if (body.status === 'REJECTED' && !body.note?.trim()) {
    throw badRequest('Add a short note explaining why the document was rejected');
  }
  const now = nowIso();
  run(
    'UPDATE provider_documents SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?',
    body.status,
    body.note?.trim() || null,
    body.status === 'PENDING' ? null : req.user!.id,
    body.status === 'PENDING' ? null : now,
    doc.id,
  );
  recordAudit(req, `PROVIDER_DOCUMENT_${body.status}`, 'provider_document', doc.id, {
    organization_id: doc.organization_id,
    doc_type: doc.doc_type,
    note: body.note ?? null,
  });
  res.json(get('SELECT * FROM provider_documents WHERE id = ?', doc.id));
});

// ---------------------------------------------------------------- error logs & system health
router.get('/admin/error-logs', (_req, res) => {
  const logs = all('SELECT * FROM error_logs ORDER BY created_at DESC LIMIT 100');
  res.json({ logs });
});

router.get('/admin/system-health', async (_req, res) => {
  const ai = await getAiModelInfo();
  const counts = {
    users: get<{ n: number }>('SELECT COUNT(*) AS n FROM users')?.n ?? 0,
    organizations_pending: get<{ n: number }>("SELECT COUNT(*) AS n FROM organizations WHERE status = 'PENDING'")?.n ?? 0,
    stations_pending: get<{ n: number }>("SELECT COUNT(*) AS n FROM charging_stations WHERE status = 'PENDING'")?.n ?? 0,
    open_tickets: get<{ n: number }>("SELECT COUNT(*) AS n FROM complaints WHERE status != 'RESOLVED'")?.n ?? 0,
    error_logs: get<{ n: number }>('SELECT COUNT(*) AS n FROM error_logs')?.n ?? 0,
  };
  res.json({
    api: 'ok',
    ai_online: Boolean(ai.online),
    ai_version: ai.model_version ?? null,
    counts,
    time: nowIso(),
  });
});

export default router;
