import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getTechnicianContext, getOrgContext } from '../services/access.js';
import {
  ACTIVE_STATUSES,
  assignTechnician,
  canViewServiceRequest,
  getRequestOr404,
  getServiceRequestDetail,
  transitionServiceRequest,
  type ServiceRequestRow,
  type ServiceStatus,
} from '../services/workflow.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import {
  getServiceBasePrice,
  getServiceCatalog,
  newId,
  notifyUser,
  nowIso,
  recordAudit,
  round2,
  toNumberOrNull,
  TIME_SLOTS,
} from '../utils/helpers.js';

const router = Router();

export { TIME_SLOTS };

const createSchema = z.object({
  center_id: z.string().min(1, 'Select a service center'),
  vehicle_id: z.string().min(1, 'Select a vehicle'),
  service_type: z.string().trim().min(1, 'Select a service'),
  description: z.string().trim().max(1500).optional().nullable(),
  preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a preferred date'),
  time_slot: z.string().trim().min(1, 'Choose a time slot'),
  service_mode: z.enum(['center', 'home', 'pickup_drop', 'roadside', 'walk_in']).default('center'),
  pickup_address: z.string().trim().max(300).optional().nullable(),
  emergency_contact: z.string().trim().max(30).optional().nullable(),
  branch_id: z.string().trim().optional().nullable(),
  preferred_technician_id: z.string().trim().optional().nullable(),
});

router.get('/service-requests', requireAuth, (req, res) => {
  const user = req.user!;
  let where = '1 = 1';
  const params: Array<string | number> = [];
  if (user.role === 'customer') {
    where += ' AND sr.customer_id = ?';
    params.push(user.id);
  } else if (user.role === 'center_owner') {
    const ctx = getOrgContext(user.id, 'service_center');
    where += ' AND sc.organization_id = ?';
    params.push(ctx.org.id);
  } else if (user.role === 'technician') {
    const { technician } = getTechnicianContext(user.id);
    where += ' AND j.technician_id = ?';
    params.push(technician.id);
  } else if (user.role !== 'super_admin') {
    throw forbidden();
  }

  const statusFilter = String(req.query.status ?? '').trim().toUpperCase();
  if (statusFilter === 'ACTIVE') {
    where += ` AND sr.status IN (${ACTIVE_STATUSES.map(() => '?').join(',')})`;
    params.push(...ACTIVE_STATUSES);
  } else if (statusFilter && statusFilter !== 'ALL') {
    where += ' AND sr.status = ?';
    params.push(statusFilter);
  }
  const branchFilter = String(req.query.branch_id ?? '').trim();
  if (branchFilter) {
    where += ' AND sr.branch_id = ?';
    params.push(branchFilter);
  }

  const rows = all<Record<string, any>>(
    `SELECT sr.*, sc.name AS center_name, sc.city AS center_city, sc.organization_id,
            o.name AS organization_name, o.created_by AS organization_owner_id,
            pb.name AS branch_name,
            v.brand, v.model, v.registration_number, v.category,
            u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
            t.name AS technician_name, j.id AS job_card_id,
            (SELECT COUNT(*) FROM invoices i WHERE i.service_request_id = sr.id) AS invoice_count
     FROM service_requests sr
     JOIN service_centers sc ON sc.id = sr.center_id
     JOIN organizations o ON o.id = sc.organization_id
     LEFT JOIN provider_branches pb ON pb.id = sr.branch_id
     JOIN vehicles v ON v.id = sr.vehicle_id
     JOIN users u ON u.id = sr.customer_id
     LEFT JOIN job_cards j ON j.service_request_id = sr.id
     LEFT JOIN technicians t ON t.id = j.technician_id
     WHERE ${where}
     ORDER BY sr.created_at DESC LIMIT 300`,
    ...params,
  );
  res.json({
    requests: rows.map((r) => ({ ...r, is_active: ACTIVE_STATUSES.includes(r.status) })),
    active_statuses: ACTIVE_STATUSES,
  });
});

router.post('/service-requests', requireAuth, requireRole('customer'), (req, res) => {
  const user = req.user!;
  const body = createSchema.parse(req.body);
  const center = get<{ id: string; name: string; organization_id: string; org_status: string; org_owner: string | null }>(
    `SELECT sc.id, sc.name, sc.organization_id, o.status AS org_status, o.created_by AS org_owner
     FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE sc.id = ?`,
    body.center_id,
  );
  if (!center || center.org_status !== 'APPROVED') throw notFound('Selected service center is not available');
  const vehicle = get<{ id: string; owner_id: string; brand: string; model: string; registration_number: string }>(
    'SELECT id, owner_id, brand, model, registration_number FROM vehicles WHERE id = ?',
    body.vehicle_id,
  );
  if (!vehicle || vehicle.owner_id !== user.id) throw notFound('Selected vehicle not found');
  if (!getServiceCatalog().some((s) => s.name === body.service_type)) throw badRequest('Selected service is not offered on the platform');
  if (!TIME_SLOTS.includes(body.time_slot)) throw badRequest('Choose a valid time slot');
  const today = new Date().toISOString().slice(0, 10);
  if (body.preferred_date < today) throw badRequest('Preferred date cannot be in the past');
  if (body.service_mode === 'pickup_drop' && !body.pickup_address) throw badRequest('Add the address where the vehicle should be picked up');
  if (body.service_mode === 'roadside' && !body.pickup_address) throw badRequest('Add the location where roadside assistance is needed');
  if (body.service_mode === 'roadside' && !body.emergency_contact) throw badRequest('Add an emergency contact number for roadside assistance');

  const activeForVehicle = get(
    `SELECT id FROM service_requests WHERE vehicle_id = ? AND status NOT IN ('COMPLETED','CANCELLED','REJECTED') LIMIT 1`,
    body.vehicle_id,
  );
  if (activeForVehicle) throw conflict('This vehicle already has an active service request. Track or cancel it before booking another.');

  let branchId: string | null = null;
  if (body.branch_id) {
    const branch = get<{ id: string }>('SELECT id FROM provider_branches WHERE id = ? AND organization_id = ?', body.branch_id, center.organization_id);
    if (!branch) throw badRequest('Selected branch does not belong to this service center');
    branchId = branch.id;
  }

  let prefNote = '';
  if (body.preferred_technician_id) {
    const prefTech = get<{ name: string }>('SELECT name FROM technicians WHERE id = ? AND organization_id = ? AND status = ?', body.preferred_technician_id, center.organization_id, 'ACTIVE');
    if (prefTech) prefNote = ` (Preferred technician requested: ${prefTech.name})`;
  }

  const id = newId();
  const now = nowIso();
  const reference = `SVC-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
  const estimatedCost = getServiceBasePrice(body.service_type);
  run(
    `INSERT INTO service_requests (id, reference, customer_id, center_id, vehicle_id, service_type, description, preferred_date, time_slot, status, estimated_cost, service_mode, pickup_address, pickup_status, roadside_status, emergency_contact, branch_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    reference,
    user.id,
    body.center_id,
    body.vehicle_id,
    body.service_type,
    (body.description ? `${body.description}${prefNote}` : prefNote.trim() || null),
    body.preferred_date,
    body.time_slot,
    estimatedCost,
    body.service_mode,
    body.pickup_address || null,
    body.service_mode === 'pickup_drop' ? 'REQUESTED' : null,
    body.service_mode === 'roadside' ? 'REQUESTED' : null,
    body.emergency_contact || null,
    branchId,
    now,
    now,
  );
  run(
    `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
     VALUES (?, ?, 'PENDING', ?, ?, ?, 'customer', ?)`,
    newId(),
    id,
    'Service request submitted by customer.',
    user.id,
    user.name,
    now,
  );

  notifyUser(user.id, {
    title: 'Service request submitted',
    message: `Your ${body.service_type} request ${reference} at ${center.name} has been sent. You will be notified when the center confirms your appointment.`,
    type: 'BOOKING',
    link: '/customer/bookings',
  });
  if (center.org_owner) {
    notifyUser(center.org_owner, {
      title: 'New service request received',
      message: `${user.name} requested ${body.service_type} for ${vehicle.brand} ${vehicle.model} (${vehicle.registration_number}) on ${body.preferred_date}, ${body.time_slot}.`,
      type: 'BOOKING',
      link: '/center/requests',
    });
  }
  recordAudit(req, 'SERVICE_REQUEST_CREATED', 'service_request', id, {
    reference,
    center_id: body.center_id,
    vehicle_id: body.vehicle_id,
    service_type: body.service_type,
  });
  res.status(201).json(getServiceRequestDetail(id));
});

router.get('/service-requests/:id', requireAuth, (req, res) => {
  const row = getRequestOr404(String(req.params.id));
  if (!canViewServiceRequest(req.user!, row)) throw notFound('Service request not found');
  res.json(getServiceRequestDetail(row.id));
});

const statusSchema = z.object({
  status: z.enum([
    'PENDING',
    'CONFIRMED',
    'VEHICLE_RECEIVED',
    'INSPECTION',
    'DIAGNOSIS_COMPLETED',
    'REPAIR_APPROVED',
    'REPAIR_IN_PROGRESS',
    'QUALITY_CHECK',
    'COMPLETED',
    'CANCELLED',
    'REJECTED',
  ]),
  note: z.string().trim().max(1000).optional().nullable(),
  final_cost: z.union([z.coerce.number().min(0).max(10_000_000), z.null()]).optional(),
});

router.patch('/service-requests/:id/status', requireAuth, (req, res) => {
  const user = req.user!;
  if (user.role === 'station_operator') throw forbidden();
  const body = statusSchema.parse(req.body);
  const detail = transitionServiceRequest({
    req,
    requestId: String(req.params.id),
    toStatus: body.status as ServiceStatus,
    note: body.note,
    finalCost: body.final_cost,
  });
  res.json(detail);
});

router.patch('/service-requests/:id/reschedule', requireAuth, (req, res) => {
  const user = req.user!;
  const request = getRequestOr404(String(req.params.id));
  const center = get<{ organization_id: string; name: string; org_owner: string | null }>(
    `SELECT sc.organization_id, sc.name, o.created_by AS org_owner FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE sc.id = ?`,
    request.center_id,
  );
  if (!center) throw notFound('Service center not found');

  if (user.role === 'customer') {
    if (request.customer_id !== user.id) throw notFound('Service request not found');
  } else if (user.role === 'center_owner') {
    const ctx = getOrgContext(user.id, 'service_center');
    if (ctx.org.status !== 'APPROVED') throw forbidden('Organization is awaiting verification');
    if (center.organization_id !== ctx.org.id) throw notFound('Service request not found');
  } else if (user.role !== 'super_admin') {
    throw forbidden();
  }

  if (!['PENDING', 'CONFIRMED'].includes(request.status)) {
    throw conflict('Bookings can only be rescheduled while Pending or Confirmed');
  }

  const body = z
    .object({
      preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date'),
      time_slot: z.string().trim().min(1, 'Choose a valid time slot'),
      note: z.string().trim().max(500).optional().nullable(),
    })
    .parse(req.body);

  const today = new Date().toISOString().slice(0, 10);
  if (body.preferred_date < today) throw badRequest('Preferred date cannot be in the past');
  if (!TIME_SLOTS.includes(body.time_slot)) throw badRequest('Choose a valid time slot');

  const now = nowIso();
  const prevSlot = `${request.preferred_date ?? '—'} · ${request.time_slot ?? '—'}`;
  const nextSlot = `${body.preferred_date} · ${body.time_slot}`;
  const noteText = `Rescheduled from ${prevSlot} to ${nextSlot}.${body.note ? ` Note: ${body.note}` : ''}`;

  run(
    'UPDATE service_requests SET preferred_date = ?, time_slot = ?, updated_at = ? WHERE id = ?',
    body.preferred_date,
    body.time_slot,
    now,
    request.id,
  );
  run(
    `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    request.id,
    request.status,
    noteText,
    user.id,
    user.name,
    user.role,
    now,
  );

  if (user.role === 'customer' && center.org_owner) {
    notifyUser(center.org_owner, {
      title: `Booking rescheduled · ${request.reference}`,
      message: `${user.name} rescheduled ${request.reference} to ${nextSlot}.`,
      type: 'BOOKING',
      link: `/center/requests/${request.id}`,
    });
  } else if (user.role !== 'customer') {
    notifyUser(request.customer_id, {
      title: `Appointment rescheduled · ${request.reference}`,
      message: `${center.name} updated your appointment to ${nextSlot}.`,
      type: 'BOOKING',
      link: `/customer/bookings/${request.id}`,
    });
  }
  recordAudit(req, 'SERVICE_REQUEST_RESCHEDULED', 'service_request', request.id, { from: prevSlot, to: nextSlot });
  res.json(getServiceRequestDetail(request.id));
});

router.post('/service-requests/:id/assign', requireAuth, requireRole('center_owner'), (req, res) => {
  const body = z.object({ technician_id: z.string().min(1, 'Select a technician'), note: z.string().trim().max(500).optional().nullable() }).parse(req.body);
  const detail = assignTechnician({ req, requestId: String(req.params.id), technicianId: body.technician_id, note: body.note });
  res.json(detail);
});

const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(3, 'Share a few words about your experience').max(1000),
});

router.post('/service-requests/:id/review', requireAuth, requireRole('customer'), (req, res) => {
  const user = req.user!;
  const request = getRequestOr404(String(req.params.id));
  if (request.customer_id !== user.id) throw notFound('Service request not found');
  if (request.status !== 'COMPLETED') throw conflict('You can review a service after it has been completed');
  if (get('SELECT id FROM reviews WHERE service_request_id = ?', request.id)) throw conflict('You have already reviewed this service');
  const body = reviewSchema.parse(req.body);
  const center = get<{ organization_id: string; name: string; org_owner: string | null }>(
    `SELECT sc.organization_id, sc.name, o.created_by AS org_owner FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE sc.id = ?`,
    request.center_id,
  )!;
  const id = newId();
  run(
    `INSERT INTO reviews (id, customer_id, organization_id, service_request_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    user.id,
    center.organization_id,
    request.id,
    body.rating,
    body.comment,
    nowIso(),
  );
  if (center.org_owner) {
    notifyUser(center.org_owner, {
      title: `New ${body.rating}-star review`,
      message: `${user.name} reviewed ${request.reference}: "${body.comment.slice(0, 120)}"`,
      type: 'INFO',
      link: '/center/reports',
    });
  }
  recordAudit(req, 'SERVICE_REVIEW_SUBMITTED', 'service_request', request.id, { rating: body.rating });
  res.status(201).json({ id, rating: body.rating, comment: body.comment });
});

export default router;
