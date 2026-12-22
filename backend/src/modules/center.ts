import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { all, get, parseJson, run, tx } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getCenterOrgLoose, requireCenterOrg, type CenterRow, type MembershipRow } from '../services/access.js';
import { createServiceInvoice, type InvoiceRow } from '../services/billing.js';
import { parsePrediction, type PredictionRow } from '../services/diagnostics.js';
import { ACTIVE_STATUSES, getServiceRequestDetail } from '../services/workflow.js';
import type { OrganizationRow } from '../types.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import {
  TIME_SLOTS,
  getServiceBasePrice,
  getServiceCatalog,
  newId,
  normaliseEmail,
  notifyUser,
  nowIso,
  recordAudit,
  round1,
  round2,
  toNumber,
} from '../utils/helpers.js';

const router = Router();

router.use('/center', requireAuth, requireRole('center_owner'));

const optionalDate = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format').optional(),
);
const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().finite().optional(),
);

function pendingPayload(ctx: { membership: MembershipRow; org: OrganizationRow; center: CenterRow | undefined }) {
  return {
    pending_approval: ctx.org.status !== 'APPROVED',
    organization: ctx.org,
    center: ctx.center ?? null,
    review_note: ctx.org.review_note,
  };
}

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

function checkJobCardOrg(jobCardId: string, organizationId: string) {
  const job = get<Record<string, any>>(
    `SELECT j.*, sr.id AS request_id, sr.reference, sr.customer_id, sr.service_type, sr.status AS request_status,
            sr.vehicle_id, v.brand, v.model, v.registration_number
     FROM job_cards j JOIN service_requests sr ON sr.id = j.service_request_id
     JOIN service_centers sc ON sc.id = sr.center_id JOIN vehicles v ON v.id = sr.vehicle_id
     WHERE j.id = ? AND sc.organization_id = ?`,
    jobCardId,
    organizationId,
  );
  if (!job) throw notFound('Job card not found');
  return job;
}

// ---------------------------------------------------------------- overview
router.get('/center/overview', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED' || !ctx.center) {
    return res.json({
      ...pendingPayload(ctx),
      overview: {
        total_requests: 0,
        active_requests: 0,
        pending_requests: 0,
        completed_requests: 0,
        revenue_paid: 0,
        revenue_pending: 0,
        average_rating: null,
        review_count: 0,
        technicians: 0,
        low_stock_count: 0,
        monthly_revenue: lastSixMonths().map((month) => ({ month, revenue: 0, invoices: 0 })),
        recent_requests: [],
        low_stock: [],
        recent_reviews: [],
      },
    });
  }
  const orgId = ctx.org.id;
  const centerId = ctx.center.id;

  const reqStats = get<{ total: number; pending: number; completed: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending,
            SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed
     FROM service_requests WHERE center_id = ?`,
    centerId,
  );
  const active = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM service_requests WHERE center_id = ? AND status IN (${ACTIVE_STATUSES.map(() => '?').join(',')})`,
    centerId,
    ...ACTIVE_STATUSES,
  )?.n ?? 0;
  const revenue = get<{ paid: number; pending: number }>(
    `SELECT COALESCE(SUM(CASE WHEN status = 'PAID' THEN total ELSE 0 END), 0) AS paid,
            COALESCE(SUM(CASE WHEN status = 'PENDING' THEN total ELSE 0 END), 0) AS pending
     FROM invoices WHERE organization_id = ?`,
    orgId,
  );
  const rating = get<{ avg_rating: number | null; count: number }>(
    'SELECT AVG(rating) AS avg_rating, COUNT(*) AS count FROM reviews WHERE organization_id = ?',
    orgId,
  );
  const techCount = get<{ n: number }>("SELECT COUNT(*) AS n FROM technicians WHERE organization_id = ? AND status = 'ACTIVE'", orgId)?.n ?? 0;
  const lowStock = all(
    `SELECT id, name, sku, quantity, reorder_level, unit_price FROM spare_parts WHERE organization_id = ? AND quantity <= reorder_level ORDER BY quantity ASC LIMIT 8`,
    orgId,
  );
  const monthlyRaw = all<{ month: string; revenue: number; invoices: number }>(
    `SELECT substr(paid_at, 1, 7) AS month, COALESCE(SUM(total), 0) AS revenue, COUNT(*) AS invoices
     FROM invoices WHERE organization_id = ? AND status = 'PAID' AND paid_at IS NOT NULL GROUP BY substr(paid_at, 1, 7)`,
    orgId,
  );
  const monthlyMap = new Map(monthlyRaw.map((m) => [m.month, m]));
  const monthlyRevenue = lastSixMonths().map((month) => ({
    month,
    revenue: round2(monthlyMap.get(month)?.revenue ?? 0),
    invoices: monthlyMap.get(month)?.invoices ?? 0,
  }));
  const recentRequests = all(
    `SELECT sr.id, sr.reference, sr.status, sr.service_type, sr.preferred_date, sr.time_slot, sr.created_at, sr.estimated_cost,
            u.name AS customer_name, v.brand, v.model, v.registration_number
     FROM service_requests sr JOIN users u ON u.id = sr.customer_id JOIN vehicles v ON v.id = sr.vehicle_id
     WHERE sr.center_id = ? ORDER BY sr.created_at DESC LIMIT 6`,
    centerId,
  );
  const recentReviews = all(
    `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS customer_name
     FROM reviews r LEFT JOIN users u ON u.id = r.customer_id WHERE r.organization_id = ? ORDER BY r.created_at DESC LIMIT 3`,
    orgId,
  );

  res.json({
    ...pendingPayload(ctx),
    overview: {
      total_requests: reqStats?.total ?? 0,
      active_requests: active,
      pending_requests: reqStats?.pending ?? 0,
      completed_requests: reqStats?.completed ?? 0,
      revenue_paid: round2(revenue?.paid ?? 0),
      revenue_pending: round2(revenue?.pending ?? 0),
      average_rating: rating?.avg_rating ? Math.round(rating.avg_rating * 10) / 10 : null,
      review_count: rating?.count ?? 0,
      technicians: techCount,
      low_stock_count: lowStock.length,
      monthly_revenue: monthlyRevenue,
      recent_requests: recentRequests,
      low_stock: lowStock,
      recent_reviews: recentReviews,
    },
  });
});

// ---------------------------------------------------------------- job cards
router.get('/center/job-cards', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED' || !ctx.center) return res.json({ jobs: [], ...pendingPayload(ctx) });
  const branchId = String(req.query.branch_id ?? '').trim();
  const jobs = all<Record<string, any>>(
    `SELECT j.id, j.status AS job_status, j.technician_id, j.final_report, j.total_minutes, j.timer_started_at, j.signed_by_name, j.signed_at, j.updated_at, j.created_at,
            t.name AS technician_name,
            sr.id AS request_id, sr.reference, sr.status AS request_status, sr.service_type, sr.preferred_date, sr.time_slot,
            sr.estimated_cost, sr.final_cost, sr.description, sr.branch_id, pb.name AS branch_name,
            v.id AS vehicle_id, v.brand, v.model, v.registration_number, v.category,
            u.id AS customer_id, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
            (SELECT COUNT(*) FROM repair_records rr WHERE rr.job_card_id = j.id) AS repair_count,
            (SELECT COALESCE(SUM(rr.cost), 0) FROM repair_records rr WHERE rr.job_card_id = j.id) AS repair_cost,
            (SELECT COUNT(*) FROM spare_part_requests pr WHERE pr.job_card_id = j.id AND pr.status = 'REQUESTED') AS pending_part_requests,
            (SELECT COUNT(*) FROM invoices i WHERE i.service_request_id = sr.id) AS invoice_count
     FROM job_cards j
     JOIN service_requests sr ON sr.id = j.service_request_id
     JOIN service_centers sc ON sc.id = sr.center_id
     LEFT JOIN provider_branches pb ON pb.id = sr.branch_id
     JOIN vehicles v ON v.id = sr.vehicle_id
     JOIN users u ON u.id = sr.customer_id
     LEFT JOIN technicians t ON t.id = j.technician_id
     WHERE sc.organization_id = ? ${branchId ? 'AND sr.branch_id = ?' : ''}
     ORDER BY CASE WHEN sr.status IN ('COMPLETED','CANCELLED','REJECTED') THEN 1 ELSE 0 END, j.updated_at DESC`,
    ctx.org.id,
    ...(branchId ? [branchId] : []),
  );
  const activeFilter = String(req.query.filter ?? 'all');
  const filtered = activeFilter === 'active'
    ? jobs.filter((j) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(j.request_status))
    : activeFilter === 'closed'
      ? jobs.filter((j) => ['COMPLETED', 'CANCELLED', 'REJECTED'].includes(j.request_status))
      : jobs;
  res.json({ jobs: filtered, ...pendingPayload(ctx) });
});

// ---------------------------------------------------------------- walk-in & branch transfer
router.post('/center/requests/:id/transfer', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const body = z
    .object({
      branch_id: z.string().min(1, 'Select a destination branch'),
      note: z.string().trim().max(500).optional().nullable(),
    })
    .parse(req.body);
  const request = get<Record<string, any>>(
    `SELECT sr.*, sc.organization_id FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id WHERE sr.id = ?`,
    String(req.params.id),
  );
  if (!request || request.organization_id !== org.id) throw notFound('Service request not found');
  if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(request.status)) {
    throw conflict('Closed requests cannot be transferred');
  }
  const branch = get<{ id: string; name: string }>('SELECT id, name FROM provider_branches WHERE id = ? AND organization_id = ?', body.branch_id, org.id);
  if (!branch) throw badRequest('Select an active branch belonging to your business');
  const now = nowIso();
  tx(() => {
    run('UPDATE service_requests SET branch_id = ?, updated_at = ? WHERE id = ?', branch.id, now, request.id);
    run('UPDATE job_cards SET branch_id = ?, updated_at = ? WHERE service_request_id = ?', branch.id, now, request.id);
    run(
      `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      request.id,
      request.status,
      `Transferred to branch: ${branch.name}.${body.note ? ` Note: ${body.note}` : ''}`,
      req.user!.id,
      req.user!.name,
      req.user!.role,
      now,
    );
  });
  recordAudit(req, 'REQUEST_BRANCH_TRANSFERRED', 'service_request', request.id, { branch_id: branch.id, branch_name: branch.name });
  res.json(getServiceRequestDetail(request.id));
});

router.post('/center/walk-in', (req, res) => {
  const { org, center } = requireCenterOrg(req.user!.id);
  const body = z
    .object({
      customer_email: z.string().trim().email('Enter a valid customer email'),
      vehicle_id: z.string().min(1, 'Select a vehicle'),
      service_type: z.string().trim().min(1, 'Select a service'),
      preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      time_slot: z.string().trim().optional(),
      branch_id: z.string().trim().optional().nullable(),
      description: z.string().trim().max(1500).optional().nullable(),
    })
    .parse(req.body);
  const customer = get<{ id: string; name: string }>('SELECT id, name FROM users WHERE email = ? AND role = ?', normaliseEmail(body.customer_email), 'customer');
  if (!customer) throw notFound('No registered EV owner found with that email');
  const vehicle = get<{ id: string; brand: string; model: string; registration_number: string }>(
    'SELECT id, brand, model, registration_number FROM vehicles WHERE id = ? AND owner_id = ?',
    body.vehicle_id,
    customer.id,
  );
  if (!vehicle) throw notFound('Vehicle not found for this customer');
  if (!getServiceCatalog().some((s) => s.name === body.service_type)) throw badRequest('Invalid service type');
  const active = get(
    `SELECT id FROM service_requests WHERE vehicle_id = ? AND status NOT IN ('COMPLETED','CANCELLED','REJECTED') LIMIT 1`,
    vehicle.id,
  );
  if (active) throw conflict('This vehicle already has an active service request');

  let branchId: string | null = null;
  if (body.branch_id) {
    const b = get<{ id: string }>('SELECT id FROM provider_branches WHERE id = ? AND organization_id = ?', body.branch_id, org.id);
    if (!b) throw badRequest('Invalid branch');
    branchId = b.id;
  }

  const now = nowIso();
  const id = newId();
  const reference = `SVC-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
  const dateStr = body.preferred_date ?? now.slice(0, 10);
  const slot = body.time_slot || TIME_SLOTS[0];
  const estimatedCost = getServiceBasePrice(body.service_type);

  tx(() => {
    run(
      `INSERT INTO service_requests (id, reference, customer_id, center_id, vehicle_id, service_type, description, preferred_date, time_slot, status, estimated_cost, service_mode, branch_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, 'walk_in', ?, ?, ?)`,
      id,
      reference,
      customer.id,
      center.id,
      vehicle.id,
      body.service_type,
      body.description || 'Walk-in service registered at front desk.',
      dateStr,
      slot,
      estimatedCost,
      branchId,
      now,
      now,
    );
    run(
      `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
       VALUES (?, ?, 'CONFIRMED', ?, ?, ?, 'center_owner', ?)`,
      newId(),
      id,
      `Walk-in booking registered by ${center.name}.`,
      req.user!.id,
      req.user!.name,
      now,
    );
  });
  notifyUser(customer.id, {
    title: `Walk-in booking registered · ${reference}`,
    message: `${center.name} registered your ${body.service_type} walk-in for ${vehicle.brand} ${vehicle.model} (${vehicle.registration_number}).`,
    type: 'BOOKING',
    link: `/customer/bookings/${id}`,
  });
  recordAudit(req, 'WALK_IN_REGISTERED', 'service_request', id, { reference, customer_id: customer.id });
  res.status(201).json(getServiceRequestDetail(id));
});

// ---------------------------------------------------------------- technicians
router.get('/center/technicians', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ technicians: [], ...pendingPayload(ctx) });
  const technicians = all<Record<string, any>>(
    `SELECT t.*, u.email AS login_email, u.status AS user_status,
            (SELECT COUNT(*) FROM job_cards j JOIN service_requests sr ON sr.id = j.service_request_id
              WHERE j.technician_id = t.id AND sr.status NOT IN ('COMPLETED','CANCELLED','REJECTED')) AS active_jobs,
            (SELECT COUNT(*) FROM job_cards j JOIN service_requests sr ON sr.id = j.service_request_id
              WHERE j.technician_id = t.id AND sr.status = 'COMPLETED') AS completed_jobs
     FROM technicians t LEFT JOIN users u ON u.id = t.user_id
     WHERE t.organization_id = ? ORDER BY t.created_at ASC`,
    ctx.org.id,
  );
  res.json({ technicians, ...pendingPayload(ctx) });
});

const technicianSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(20),
  specialization: z.string().trim().max(120).optional().nullable(),
  password: z.string().min(8, 'Initial password must be at least 8 characters').max(128),
});

router.post('/center/technicians', async (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const body = technicianSchema.parse(req.body);
  const email = normaliseEmail(body.email);
  if (get('SELECT id FROM users WHERE email = ?', email)) throw conflict('A user with this email already exists');
  const hash = await bcrypt.hash(body.password, 10);
  const now = nowIso();
  const userId = newId();
  const techId = newId();
  tx(() => {
    run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'technician', 'ACTIVE', ?, ?)`,
      userId,
      body.name,
      email,
      body.phone,
      hash,
      now,
      now,
    );
    run(
      `INSERT INTO memberships (id, user_id, organization_id, role, created_at) VALUES (?, ?, ?, 'technician', ?)`,
      newId(),
      userId,
      org.id,
      now,
    );
    run(
      `INSERT INTO technicians (id, organization_id, user_id, name, email, phone, specialization, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      techId,
      org.id,
      userId,
      body.name,
      email,
      body.phone,
      body.specialization || null,
      now,
    );
  });
  recordAudit(req, 'TECHNICIAN_ADDED', 'technician', techId, { email, organization_id: org.id });
  notifyUser(userId, {
    title: `Welcome to ${org.name}`,
    message: 'Your technician account is active. Sign in to view jobs assigned to you and record battery inspections.',
    type: 'SUCCESS',
    link: '/technician',
  });
  res.status(201).json({
    id: techId,
    user_id: userId,
    name: body.name,
    email,
    phone: body.phone,
    specialization: body.specialization || null,
    status: 'ACTIVE',
    active_jobs: 0,
    completed_jobs: 0,
  });
});

router.patch('/center/technicians/:id', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const tech = get<{ id: string; organization_id: string; user_id: string | null }>('SELECT * FROM technicians WHERE id = ?', String(req.params.id));
  if (!tech || tech.organization_id !== org.id) throw notFound('Technician not found');
  const body = z
    .object({
      status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
      availability: z.enum(['AVAILABLE', 'BUSY', 'ON_LEAVE']).optional(),
      branch_id: z.string().trim().nullable().optional(),
      specialization: z.string().trim().max(120).nullable().optional(),
      phone: z.string().trim().min(7).max(20).optional(),
    })
    .parse(req.body);
  if (body.status) run('UPDATE technicians SET status = ? WHERE id = ?', body.status, tech.id);
  if (body.availability) run('UPDATE technicians SET availability = ? WHERE id = ?', body.availability, tech.id);
  if (body.branch_id !== undefined) run('UPDATE technicians SET branch_id = ? WHERE id = ?', body.branch_id || null, tech.id);
  if (body.specialization !== undefined) run('UPDATE technicians SET specialization = ? WHERE id = ?', body.specialization || null, tech.id);
  if (body.phone) run('UPDATE technicians SET phone = ? WHERE id = ?', body.phone, tech.id);
  recordAudit(req, 'TECHNICIAN_UPDATED', 'technician', tech.id, body);
  res.json(get('SELECT t.*, u.email AS login_email, u.status AS user_status FROM technicians t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?', tech.id));
});

// ---------------------------------------------------------------- diagnostics
router.get('/center/diagnostics', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ diagnostics: [], ...pendingPayload(ctx) });
  const rows = all<Record<string, any>>(
    `SELECT DISTINCT b.id AS battery_id, b.serial_number, b.manufacturer, b.chemistry, b.capacity_kwh, b.nominal_voltage, b.bms_type,
            v.id AS vehicle_id, v.brand, v.model, v.registration_number, v.category,
            u.id AS customer_id, u.name AS customer_name, u.email AS customer_email
     FROM batteries b
     JOIN vehicles v ON v.id = b.vehicle_id
     JOIN users u ON u.id = v.owner_id
     WHERE EXISTS (
       SELECT 1 FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
       WHERE sr.vehicle_id = v.id AND sc.organization_id = ?
     )
     ORDER BY v.created_at DESC LIMIT 100`,
    ctx.org.id,
  );
  const diagnostics = rows.map((row) => {
    const latest = get('SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 1', row.battery_id) ?? null;
    const pred = get<PredictionRow>('SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1', row.battery_id);
    const reports = all(
      `SELECT r.id, r.title, r.soh, r.source, r.verified_at, r.created_at, u.name AS verifier_name
       FROM battery_reports r LEFT JOIN users u ON u.id = r.verified_by WHERE r.battery_id = ? ORDER BY r.created_at DESC LIMIT 3`,
      row.battery_id,
    );
    const readingCount = get<{ n: number }>('SELECT COUNT(*) AS n FROM battery_readings WHERE battery_id = ?', row.battery_id)?.n ?? 0;
    return { ...row, latest_reading: latest, latest_prediction: parsePrediction(pred), reports, reading_count: readingCount };
  });
  res.json({ diagnostics, ...pendingPayload(ctx) });
});

// ---------------------------------------------------------------- repairs & spare part requests
router.get('/center/repairs', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ repairs: [], ...pendingPayload(ctx) });
  const repairs = all<Record<string, any>>(
    `SELECT rr.*, j.id AS job_card_id, sr.reference, sr.service_type, sr.status AS request_status,
            v.brand, v.model, v.registration_number, t.name AS technician_name, u.name AS customer_name
     FROM repair_records rr
     JOIN job_cards j ON j.id = rr.job_card_id
     JOIN service_requests sr ON sr.id = j.service_request_id
     JOIN service_centers sc ON sc.id = sr.center_id
     JOIN vehicles v ON v.id = sr.vehicle_id
     JOIN users u ON u.id = sr.customer_id
     LEFT JOIN technicians t ON t.id = j.technician_id
     WHERE sc.organization_id = ? ORDER BY rr.created_at DESC LIMIT 300`,
    ctx.org.id,
  );
  res.json({ repairs: repairs.map((r) => ({ ...r, parts_used: parseJson<string[]>(r.parts_used, []) })), ...pendingPayload(ctx) });
});

const repairSchema = z.object({
  repair_type: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1500).optional().nullable(),
  parts_used: z.array(z.string().trim().max(120)).max(30).optional(),
  cost: z.coerce.number().min(0).max(10_000_000),
});

router.post('/center/job-cards/:jobCardId/repairs', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const job = checkJobCardOrg(String(req.params.jobCardId), org.id);
  if (['CANCELLED', 'REJECTED'].includes(job.request_status)) throw conflict('This job is closed and cannot receive repair records');
  const body = repairSchema.parse(req.body);
  const id = newId();
  run(
    `INSERT INTO repair_records (id, job_card_id, repair_type, description, parts_used, cost, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    job.id,
    body.repair_type,
    body.description || null,
    JSON.stringify(body.parts_used ?? []),
    round2(body.cost),
    req.user!.id,
    nowIso(),
  );
  recordAudit(req, 'REPAIR_RECORD_ADDED', 'job_card', job.id, { repair_id: id, repair_type: body.repair_type, cost: body.cost });
  res.status(201).json(get('SELECT * FROM repair_records WHERE id = ?', id));
});

router.patch('/center/spare-part-requests/:id', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const body = z.object({ status: z.enum(['FULFILLED', 'REJECTED']) }).parse(req.body);
  const request = get<Record<string, any>>('SELECT * FROM spare_part_requests WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!request) throw notFound('Spare part request not found');
  if (request.status !== 'REQUESTED') throw conflict('This spare part request has already been processed');
  const now = nowIso();
  tx(() => {
    if (body.status === 'FULFILLED') {
      const part = get<{ id: string; quantity: number }>(
        'SELECT id, quantity FROM spare_parts WHERE organization_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
        org.id,
        request.part_name,
      );
      if (part) {
        if (part.quantity < request.quantity) {
          throw conflict(`Insufficient stock for ${request.part_name}. Available: ${part.quantity}, requested: ${request.quantity}. Add stock first or reject the request.`);
        }
        run('UPDATE spare_parts SET quantity = quantity - ?, updated_at = ? WHERE id = ?', request.quantity, now, part.id);
        run(
          `INSERT INTO stock_movements (id, organization_id, part_id, delta, reason, reference_id, note, created_by, created_at)
           VALUES (?, ?, ?, ?, 'PART_ISSUE', ?, ?, ?, ?)`,
          newId(),
          org.id,
          part.id,
          -request.quantity,
          request.id,
          `Issued to job card ${request.job_card_id}`,
          req.user!.id,
          now,
        );
      }
    }
    run('UPDATE spare_part_requests SET status = ?, updated_at = ? WHERE id = ?', body.status, now, request.id);
  });
  if (request.requested_by) {
    notifyUser(request.requested_by, {
      title: body.status === 'FULFILLED' ? 'Spare part request fulfilled' : 'Spare part request rejected',
      message:
        body.status === 'FULFILLED'
          ? `${request.quantity} × ${request.part_name} is ready for the job.`
          : `${request.quantity} × ${request.part_name} could not be issued. Check with the service center manager.`,
      type: body.status === 'FULFILLED' ? 'SUCCESS' : 'WARNING',
      link: '/technician',
    });
  }
  recordAudit(req, `SPARE_PART_REQUEST_${body.status}`, 'spare_part_request', request.id, { part_name: request.part_name, quantity: request.quantity });
  res.json(get('SELECT * FROM spare_part_requests WHERE id = ?', request.id));
});

// ---------------------------------------------------------------- inventory
router.get('/center/inventory', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ inventory: [], ...pendingPayload(ctx) });
  const inventory = all('SELECT * FROM spare_parts WHERE organization_id = ? ORDER BY name ASC', ctx.org.id);
  res.json({ inventory, ...pendingPayload(ctx) });
});

const partSchema = z.object({
  name: z.string().trim().min(2).max(120),
  sku: z.string().trim().max(60).optional().nullable(),
  quantity: z.coerce.number().int().min(0).max(1_000_000).default(0),
  unit_price: z.coerce.number().min(0).max(10_000_000).default(0),
  reorder_level: z.coerce.number().int().min(0).max(100_000).default(5),
});

router.post('/center/inventory', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const body = partSchema.parse(req.body);
  const id = newId();
  const now = nowIso();
  tx(() => {
    run(
      `INSERT INTO spare_parts (id, organization_id, name, sku, quantity, unit_price, reorder_level, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      org.id,
      body.name,
      body.sku || null,
      body.quantity,
      round2(body.unit_price),
      body.reorder_level,
      now,
      now,
    );
    if (body.quantity > 0) {
      run(
        `INSERT INTO stock_movements (id, organization_id, part_id, delta, reason, note, created_by, created_at)
         VALUES (?, ?, ?, ?, 'INITIAL', 'Initial stock', ?, ?)`,
        newId(),
        org.id,
        id,
        body.quantity,
        req.user!.id,
        now,
      );
    }
  });
  recordAudit(req, 'SPARE_PART_ADDED', 'spare_part', id, { name: body.name, quantity: body.quantity });
  res.status(201).json(get('SELECT * FROM spare_parts WHERE id = ?', id));
});

const partUpdateSchema = partSchema.partial().extend({ adjust: z.coerce.number().int().optional() });

router.patch('/center/inventory/:id', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const part = get<Record<string, any>>('SELECT * FROM spare_parts WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!part) throw notFound('Spare part not found');
  const body = partUpdateSchema.parse(req.body);
  let quantity = part.quantity as number;
  if (body.adjust !== undefined) quantity = Math.max(0, quantity + body.adjust);
  if (body.quantity !== undefined) quantity = body.quantity;
  const delta = quantity - Number(part.quantity);
  const now = nowIso();
  tx(() => {
    run(
      `UPDATE spare_parts SET name = ?, sku = ?, quantity = ?, unit_price = ?, reorder_level = ?, updated_at = ? WHERE id = ?`,
      body.name ?? part.name,
      body.sku !== undefined ? body.sku || null : part.sku,
      quantity,
      body.unit_price !== undefined ? round2(body.unit_price) : part.unit_price,
      body.reorder_level ?? part.reorder_level,
      now,
      part.id,
    );
    if (delta !== 0) {
      run(
        `INSERT INTO stock_movements (id, organization_id, part_id, delta, reason, note, created_by, created_at)
         VALUES (?, ?, ?, ?, 'ADJUSTMENT', 'Manual stock adjustment', ?, ?)`,
        newId(),
        org.id,
        part.id,
        delta,
        req.user!.id,
        now,
      );
    }
  });
  recordAudit(req, 'SPARE_PART_UPDATED', 'spare_part', part.id, { quantity, adjust: body.adjust ?? null });
  res.json(get('SELECT * FROM spare_parts WHERE id = ?', part.id));
});

router.get('/center/inventory/movements', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ movements: [], purchases: [], ...pendingPayload(ctx) });
  const movements = all(
    `SELECT m.*, p.name AS part_name, p.sku, u.name AS actor_name
     FROM stock_movements m
     JOIN spare_parts p ON p.id = m.part_id
     LEFT JOIN users u ON u.id = m.created_by
     WHERE m.organization_id = ?
     ORDER BY m.created_at DESC LIMIT 100`,
    ctx.org.id,
  );
  const purchases = all(
    `SELECT sp.*, p.name AS part_name, p.sku, u.name AS actor_name
     FROM stock_purchases sp
     JOIN spare_parts p ON p.id = sp.part_id
     LEFT JOIN users u ON u.id = sp.created_by
     WHERE sp.organization_id = ?
     ORDER BY sp.purchased_at DESC, sp.created_at DESC LIMIT 100`,
    ctx.org.id,
  );
  res.json({ movements, purchases, ...pendingPayload(ctx) });
});

router.post('/center/inventory/purchases', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const body = z
    .object({
      part_id: z.string().min(1),
      supplier_name: z.string().trim().min(2).max(120),
      quantity: z.coerce.number().int().min(1).max(100_000),
      unit_cost: z.coerce.number().min(0).max(10_000_000),
      purchased_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      note: z.string().trim().max(500).optional().nullable(),
    })
    .parse(req.body);
  const part = get<{ id: string; name: string }>('SELECT id, name FROM spare_parts WHERE id = ? AND organization_id = ?', body.part_id, org.id);
  if (!part) throw notFound('Spare part not found');
  const now = nowIso();
  const purchaseId = newId();
  const purchasedAt = body.purchased_at ?? now.slice(0, 10);
  tx(() => {
    run('UPDATE spare_parts SET quantity = quantity + ?, updated_at = ? WHERE id = ?', body.quantity, now, part.id);
    run(
      `INSERT INTO stock_purchases (id, organization_id, part_id, supplier_name, quantity, unit_cost, purchased_at, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      purchaseId,
      org.id,
      part.id,
      body.supplier_name,
      body.quantity,
      round2(body.unit_cost),
      purchasedAt,
      body.note || null,
      req.user!.id,
      now,
    );
    run(
      `INSERT INTO stock_movements (id, organization_id, part_id, delta, reason, reference_id, note, created_by, created_at)
       VALUES (?, ?, ?, ?, 'PURCHASE', ?, ?, ?, ?)`,
      newId(),
      org.id,
      part.id,
      body.quantity,
      purchaseId,
      `Purchase from ${body.supplier_name}`,
      req.user!.id,
      now,
    );
  });
  recordAudit(req, 'STOCK_PURCHASE_RECORDED', 'stock_purchase', purchaseId, { part_id: part.id, quantity: body.quantity, supplier_name: body.supplier_name });
  res.status(201).json(get('SELECT * FROM stock_purchases WHERE id = ?', purchaseId));
});

router.delete('/center/inventory/:id', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const part = get<{ id: string; name: string }>('SELECT id, name FROM spare_parts WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!part) throw notFound('Spare part not found');
  run('DELETE FROM spare_parts WHERE id = ?', part.id);
  recordAudit(req, 'SPARE_PART_DELETED', 'spare_part', part.id, { name: part.name });
  res.json({ success: true });
});

// ---------------------------------------------------------------- warranties
router.get('/center/warranties', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ warranties: [], ...pendingPayload(ctx) });
  const today = new Date().toISOString().slice(0, 10);
  const rows = all<Record<string, any>>(
    `SELECT DISTINCT w.*, b.serial_number, b.manufacturer AS battery_manufacturer, b.chemistry,
            v.id AS vehicle_id, v.brand, v.model, v.registration_number, u.id AS customer_id, u.name AS customer_name, u.email AS customer_email
     FROM warranties w JOIN batteries b ON b.id = w.battery_id JOIN vehicles v ON v.id = b.vehicle_id JOIN users u ON u.id = v.owner_id
     WHERE EXISTS (
       SELECT 1 FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
       WHERE sr.vehicle_id = v.id AND sc.organization_id = ?
     )
     ORDER BY w.created_at DESC`,
    ctx.org.id,
  );
  res.json({
    warranties: rows.map((w) => ({
      ...w,
      is_active: !w.end_date || (w.end_date >= today && (!w.start_date || w.start_date <= today)),
    })),
    ...pendingPayload(ctx),
  });
});

router.post('/center/warranties', (req, res) => {
  const { org } = requireCenterOrg(req.user!.id);
  const body = z
    .object({
      battery_id: z.string().min(1),
      provider: z.string().trim().min(2).max(120),
      start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      terms: z.string().trim().max(1500).optional().nullable(),
    })
    .parse(req.body);
  if (body.end_date < body.start_date) throw badRequest('Warranty end date must be on or after the start date');
  const linked = get(
    `SELECT sr.id FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
     JOIN batteries b ON b.vehicle_id = sr.vehicle_id WHERE b.id = ? AND sc.organization_id = ? LIMIT 1`,
    body.battery_id,
    org.id,
  );
  if (!linked) throw notFound('Battery is not linked to a customer of your service center');
  const id = newId();
  run(
    `INSERT INTO warranties (id, battery_id, provider, start_date, end_date, terms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    body.battery_id,
    body.provider,
    body.start_date,
    body.end_date,
    body.terms || null,
    nowIso(),
  );
  recordAudit(req, 'WARRANTY_ADDED', 'warranty', id, { battery_id: body.battery_id, provider: body.provider });
  res.status(201).json(get('SELECT * FROM warranties WHERE id = ?', id));
});

// ---------------------------------------------------------------- customers
router.get('/center/customers', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED' || !ctx.center) return res.json({ customers: [], ...pendingPayload(ctx) });
  const rows = all<Record<string, any>>(
    `SELECT u.id, u.name, u.email, u.phone, u.created_at,
            COUNT(sr.id) AS total_requests,
            SUM(CASE WHEN sr.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_requests,
            MAX(sr.created_at) AS last_request_at,
            COALESCE(SUM(CASE WHEN i.status = 'PAID' THEN i.total ELSE 0 END), 0) AS total_paid
     FROM service_requests sr JOIN users u ON u.id = sr.customer_id
     LEFT JOIN invoices i ON i.service_request_id = sr.id
     WHERE sr.center_id = ? GROUP BY u.id ORDER BY last_request_at DESC`,
    ctx.center.id,
  );
  const customers = rows.map((c) => {
    const vehicles = all<{ id: string; brand: string; model: string; registration_number: string }>(
      `SELECT DISTINCT v.id, v.brand, v.model, v.registration_number
       FROM vehicles v JOIN service_requests sr ON sr.vehicle_id = v.id WHERE sr.customer_id = ? AND sr.center_id = ?`,
      c.id,
      ctx.center!.id,
    );
    return { ...c, vehicles, total_paid: round2(c.total_paid ?? 0) };
  });
  res.json({ customers, ...pendingPayload(ctx) });
});

// ---------------------------------------------------------------- invoices
router.get('/center/invoices', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED') return res.json({ invoices: [], summary: { paid: 0, pending: 0 }, ...pendingPayload(ctx) });
  const invoices = all<Record<string, any>>(
    `SELECT i.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
            sr.reference, sr.service_type, p.id AS payment_id, p.status AS payment_status, p.method AS payment_method, p.reference AS payment_reference
     FROM invoices i JOIN users u ON u.id = i.customer_id
     LEFT JOIN service_requests sr ON sr.id = i.service_request_id
     LEFT JOIN payments p ON p.invoice_id = i.id
     WHERE i.organization_id = ? AND i.category = 'SERVICE' ORDER BY i.created_at DESC LIMIT 300`,
    ctx.org.id,
  );
  const summary = get<{ paid: number; pending: number }>(
    `SELECT COALESCE(SUM(CASE WHEN status = 'PAID' THEN total ELSE 0 END), 0) AS paid,
            COALESCE(SUM(CASE WHEN status = 'PENDING' THEN total ELSE 0 END), 0) AS pending
     FROM invoices WHERE organization_id = ? AND category = 'SERVICE'`,
    ctx.org.id,
  );
  res.json({ invoices, summary: { paid: round2(summary?.paid ?? 0), pending: round2(summary?.pending ?? 0) }, ...pendingPayload(ctx) });
});

router.post('/center/invoices', (req, res) => {
  const { org, center } = requireCenterOrg(req.user!.id);
  const body = z
    .object({
      service_request_id: z.string().min(1),
      amount: optionalNumber,
      notes: z.string().trim().max(600).optional().nullable(),
    })
    .parse(req.body);
  const detail = getServiceRequestDetail(body.service_request_id);
  if (!detail.center || detail.center.organization_id !== org.id) throw notFound('Service request not found');
  if (!['QUALITY_CHECK', 'COMPLETED'].includes(detail.request.status)) {
    throw conflict('Invoices can be generated once the job reaches quality inspection or is completed');
  }
  if (detail.invoice) throw conflict(`An invoice (${detail.invoice.invoice_number}) already exists for this service request`);
  const repairsTotal = detail.job
    ? (detail.job as any).repairs.reduce((sum: number, r: { cost: number }) => sum + Number(r.cost), 0)
    : 0;
  const defaultAmount = detail.request.final_cost != null ? detail.request.final_cost : round2(getServiceBasePrice(detail.request.service_type) + repairsTotal);
  const subtotal = round2(body.amount != null ? body.amount : defaultAmount);
  if (subtotal <= 0) throw badRequest('Invoice amount must be greater than zero');
  const vehicle = detail.vehicle as { brand: string; model: string; registration_number: string };
  const created = createServiceInvoice({
    customerId: detail.request.customer_id,
    organizationId: org.id,
    serviceRequestId: detail.request.id,
    subtotal,
    description: `${detail.request.service_type} – ${vehicle.brand} ${vehicle.model} (${vehicle.registration_number}) • Ref ${detail.request.reference}`,
    notes: body.notes || `Generated by ${center.name}.`,
  });
  run('UPDATE service_requests SET final_cost = ?, updated_at = ? WHERE id = ?', subtotal, nowIso(), detail.request.id);
  recordAudit(req, 'SERVICE_INVOICE_CREATED', 'invoice', created.invoice.id, {
    service_request_id: detail.request.id,
    total: created.invoice.total,
  });
  res.status(201).json(created);
});

// ---------------------------------------------------------------- reports
router.get('/center/reports', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (ctx.org.status !== 'APPROVED' || !ctx.center) {
    return res.json({ pending_approval: ctx.org.status !== 'APPROVED', organization: ctx.org, center: ctx.center ?? null, report: null });
  }
  const centerId = ctx.center.id;
  const orgId = ctx.org.id;
  const branchId = String(req.query.branch_id ?? '').trim();
  const reqBranchClause = branchId ? ' AND branch_id = ?' : '';
  const reqBranchParams = branchId ? [centerId, branchId] : [centerId];

  const monthlyMap = new Map(
    all<{ month: string; revenue: number; invoices: number }>(
      `SELECT substr(paid_at, 1, 7) AS month, COALESCE(SUM(total), 0) AS revenue, COUNT(*) AS invoices
       FROM invoices WHERE organization_id = ? AND status = 'PAID' AND paid_at IS NOT NULL GROUP BY substr(paid_at, 1, 7)`,
      orgId,
    ).map((r) => [r.month, r]),
  );
  const revenueTrend = lastSixMonths().map((month) => ({
    month,
    revenue: round2(monthlyMap.get(month)?.revenue ?? 0),
    invoices: monthlyMap.get(month)?.invoices ?? 0,
  }));
  const jobsByStatus = all<{ status: string; count: number }>(
    `SELECT status, COUNT(*) AS count FROM service_requests WHERE center_id = ?${reqBranchClause} GROUP BY status ORDER BY count DESC`,
    ...reqBranchParams,
  );
  const serviceMix = all<{ service_type: string; jobs: number; completed: number; avg_estimate: number }>(
    `SELECT service_type, COUNT(*) AS jobs, SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
            COALESCE(AVG(estimated_cost), 0) AS avg_estimate
     FROM service_requests WHERE center_id = ?${reqBranchClause} GROUP BY service_type ORDER BY jobs DESC`,
    ...reqBranchParams,
  );
  const technicianPerformance = all<Record<string, any>>(
    `SELECT t.id, t.name, t.specialization, t.status, t.availability,
            COUNT(j.id) AS total_jobs,
            SUM(CASE WHEN sr.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_jobs,
            COALESCE(SUM((SELECT COALESCE(SUM(rr.cost), 0) FROM repair_records rr WHERE rr.job_card_id = j.id)), 0) AS repair_value
     FROM technicians t
     LEFT JOIN job_cards j ON j.technician_id = t.id
     LEFT JOIN service_requests sr ON sr.id = j.service_request_id AND sr.center_id = ?${branchId ? ' AND sr.branch_id = ?' : ''}
     WHERE t.organization_id = ? GROUP BY t.id ORDER BY completed_jobs DESC, total_jobs DESC`,
    ...reqBranchParams,
    orgId,
  );
  const branchComparison = all<Record<string, any>>(
    `SELECT pb.id, pb.name, pb.city, pb.status,
            COUNT(sr.id) AS total_jobs,
            SUM(CASE WHEN sr.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_jobs,
            COALESCE(SUM(CASE WHEN i.status = 'PAID' THEN i.total ELSE 0 END), 0) AS revenue_paid,
            (SELECT COUNT(*) FROM technicians t WHERE t.branch_id = pb.id AND t.status = 'ACTIVE') AS technicians
     FROM provider_branches pb
     LEFT JOIN service_requests sr ON sr.branch_id = pb.id
     LEFT JOIN invoices i ON i.service_request_id = sr.id
     WHERE pb.organization_id = ?
     GROUP BY pb.id ORDER BY total_jobs DESC`,
    orgId,
  );
  const totals = {
    jobs: get<{ n: number }>(`SELECT COUNT(*) AS n FROM service_requests WHERE center_id = ?${reqBranchClause}`, ...reqBranchParams)?.n ?? 0,
    completed: get<{ n: number }>(`SELECT COUNT(*) AS n FROM service_requests WHERE center_id = ? AND status = 'COMPLETED'${reqBranchClause}`, ...reqBranchParams)?.n ?? 0,
    revenue_paid: round2(get<{ v: number }>("SELECT COALESCE(SUM(total), 0) AS v FROM invoices WHERE organization_id = ? AND status = 'PAID'", orgId)?.v ?? 0),
    revenue_pending: round2(get<{ v: number }>("SELECT COALESCE(SUM(total), 0) AS v FROM invoices WHERE organization_id = ? AND status = 'PENDING'", orgId)?.v ?? 0),
    average_rating: round1(get<{ v: number }>('SELECT COALESCE(AVG(rating), 0) AS v FROM reviews WHERE organization_id = ?', orgId)?.v ?? 0),
    review_count: get<{ n: number }>('SELECT COUNT(*) AS n FROM reviews WHERE organization_id = ?', orgId)?.n ?? 0,
  };
  const recentReviews = all(
    `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS customer_name, sr.reference
     FROM reviews r LEFT JOIN users u ON u.id = r.customer_id LEFT JOIN service_requests sr ON sr.id = r.service_request_id
     WHERE r.organization_id = ? ORDER BY r.created_at DESC LIMIT 8`,
    orgId,
  );
  res.json({
    pending_approval: false,
    organization: ctx.org,
    center: ctx.center,
    report: {
      revenue_trend: revenueTrend,
      jobs_by_status: jobsByStatus,
      service_mix: serviceMix,
      technician_performance: technicianPerformance,
      branch_comparison: branchComparison,
      totals,
      recent_reviews: recentReviews,
    },
  });
});

// ---------------------------------------------------------------- settings
router.get('/center/settings', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  res.json({
    ...pendingPayload(ctx),
    organization: ctx.org,
    center: ctx.center ? { ...ctx.center, services: parseJson<string[]>(ctx.center.services, []) } : null,
    service_catalog: getServiceCatalog(),
  });
});

const settingsSchema = z.object({
  orgName: z.string().trim().min(2).max(160).optional(),
  gstin: z.string().trim().max(30).nullable().optional(),
  contact_phone: z.string().trim().min(7).max(20).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  pincode: z.string().trim().max(12).optional(),
  center_name: z.string().trim().min(2).max(160).optional(),
  center_phone: z.string().trim().min(7).max(20).optional(),
  operating_hours: z.string().trim().max(120).optional(),
  services: z.array(z.string()).min(1, 'Select at least one service').optional(),
  lat: z.coerce.number().min(-90).max(90).nullable().optional(),
  lng: z.coerce.number().min(-180).max(180).nullable().optional(),
});

router.patch('/center/settings', (req, res) => {
  const ctx = getCenterOrgLoose(req.user!.id);
  if (!ctx.center) throw notFound('Service center profile not found');
  const body = settingsSchema.parse(req.body);
  if (body.services) {
    const valid = new Set(getServiceCatalog().map((s) => s.name));
    if (body.services.some((s) => !valid.has(s))) throw badRequest('One or more selected services are not in the platform catalogue');
  }
  tx(() => {
    run(
      `UPDATE organizations SET name = ?, gstin = ?, contact_phone = ?, description = ?, address = ?, city = ?, state = ?, pincode = ? WHERE id = ?`,
      body.orgName ?? ctx.org.name,
      body.gstin !== undefined ? body.gstin || null : ctx.org.gstin,
      body.contact_phone ?? ctx.org.contact_phone,
      body.description !== undefined ? body.description || null : ctx.org.description,
      body.address ?? ctx.org.address,
      body.city ?? ctx.org.city,
      body.state ?? ctx.org.state,
      body.pincode ?? ctx.org.pincode,
      ctx.org.id,
    );
    run(
      `UPDATE service_centers SET name = ?, address = ?, city = ?, state = ?, pincode = ?, lat = ?, lng = ?, phone = ?, services = ?, operating_hours = ?, description = ? WHERE id = ?`,
      body.center_name ?? ctx.center!.name,
      body.address ?? ctx.center!.address,
      body.city ?? ctx.center!.city,
      body.state ?? ctx.center!.state,
      body.pincode ?? ctx.center!.pincode,
      body.lat !== undefined ? body.lat : ctx.center!.lat,
      body.lng !== undefined ? body.lng : ctx.center!.lng,
      body.center_phone ?? ctx.center!.phone,
      body.services ? JSON.stringify(body.services) : ctx.center!.services,
      body.operating_hours ?? ctx.center!.operating_hours,
      body.description !== undefined ? body.description || null : ctx.center!.description,
      ctx.center!.id,
    );
  });
  recordAudit(req, 'CENTER_SETTINGS_UPDATED', 'organization', ctx.org.id, { fields: Object.keys(body) });
  res.json({ success: true, message: 'Business settings updated.' });
});

export default router;
