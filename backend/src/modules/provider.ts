import { Router } from 'express';
import { z } from 'zod';
import { all, get, parseJson, run } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getCenterOrgLoose, getOrgContext, requireCenterOrg } from '../services/access.js';
import { transitionServiceRequest } from '../services/workflow.js';
import type { OrganizationRow } from '../types.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { newId, notifyUser, nowIso, recordAudit, round2, TAX_RATE } from '../utils/helpers.js';

const router = Router();

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().finite().optional(),
);

function requireOrg(userId: string) {
  return requireCenterOrg(userId);
}

function orgOf(userId: string) {
  return getCenterOrgLoose(userId);
}

function orgOfAnyBusiness(user: { id: string; role: string }) {
  return getOrgContext(user.id, user.role === 'station_operator' ? 'charging_operator' : 'service_center');
}

// ================================================================ PROVIDER: VERIFICATION DOCUMENTS (center_owner + station_operator)
router.get('/provider/documents', requireAuth, requireRole('center_owner', 'station_operator'), (req, res) => {
  const ctx = orgOfAnyBusiness(req.user!);
  const documents = all(
    `SELECT d.*, u.name AS reviewed_by_name FROM provider_documents d LEFT JOIN users u ON u.id = d.reviewed_by WHERE d.organization_id = ? ORDER BY d.created_at DESC`,
    ctx.org.id,
  );
  res.json({ documents, organization: ctx.org });
});

const docSchema = z.object({
  doc_type: z.enum(['BUSINESS_REG', 'GST_CERT', 'DEALERSHIP_CERT', 'OWNER_ID', 'WORKSHOP_PHOTO', 'TECH_CERT']),
  title: z.string().trim().min(2).max(160),
  file_url: z.string().trim().min(1).max(500),
});

router.post('/provider/documents', requireAuth, requireRole('center_owner', 'station_operator'), (req, res) => {
  const ctx = orgOfAnyBusiness(req.user!);
  const body = docSchema.parse(req.body);
  if (!body.file_url.startsWith('/uploads/') && !body.file_url.startsWith('http')) {
    throw badRequest('Upload the document file first');
  }
  const id = newId();
  run(
    `INSERT INTO provider_documents (id, organization_id, doc_type, title, file_url, status, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
    id,
    ctx.org.id,
    body.doc_type,
    body.title,
    body.file_url,
    req.user!.id,
    nowIso(),
  );
  recordAudit(req, 'PROVIDER_DOCUMENT_UPLOADED', 'provider_document', id, { organization_id: ctx.org.id, doc_type: body.doc_type });
  res.status(201).json(get('SELECT * FROM provider_documents WHERE id = ?', id));
});

router.delete('/provider/documents/:id', requireAuth, requireRole('center_owner', 'station_operator'), (req, res) => {
  const ctx = orgOfAnyBusiness(req.user!);
  const doc = get<{ id: string; status: string }>('SELECT id, status FROM provider_documents WHERE id = ? AND organization_id = ?', String(req.params.id), ctx.org.id);
  if (!doc) throw notFound('Document not found');
  if (doc.status === 'APPROVED') throw forbidden('Approved verification documents cannot be deleted');
  run('DELETE FROM provider_documents WHERE id = ?', doc.id);
  recordAudit(req, 'PROVIDER_DOCUMENT_DELETED', 'provider_document', doc.id, { organization_id: ctx.org.id });
  res.json({ success: true });
});

// ================================================================ PROVIDER: SERVICES
router.use('/provider', requireAuth, requireRole('center_owner'));

const serviceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1500).optional().nullable(),
  brands: z.array(z.string().trim().max(80)).max(50).optional(),
  categories: z.array(z.string().trim().max(40)).max(20).optional(),
  duration: z.string().trim().max(60).optional().nullable(),
  starting_price: optionalNumber.nullable(),
  quotation_based: z.coerce.boolean().optional(),
  required_skills: z.array(z.string().trim().max(80)).max(20).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

router.get('/provider/services', (req, res) => {
  const ctx = orgOf(req.user!.id);
  const services = all(
    'SELECT * FROM provider_services WHERE organization_id = ? ORDER BY created_at DESC',
    ctx.org.id,
  ).map((s: any) => ({ ...s, brands: parseJson<string[]>(s.brands, []), categories: parseJson<string[]>(s.categories, []), required_skills: parseJson<string[]>(s.required_skills, []) }));
  res.json({ services, pending_approval: ctx.org.status !== 'APPROVED', organization: ctx.org });
});

router.post('/provider/services', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const body = serviceSchema.parse(req.body);
  const id = newId();
  const now = nowIso();
  run(
    `INSERT INTO provider_services (id, organization_id, name, description, brands, categories, duration, starting_price, quotation_based, required_skills, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    org.id,
    body.name,
    body.description || null,
    JSON.stringify(body.brands ?? []),
    JSON.stringify(body.categories ?? []),
    body.duration || null,
    body.starting_price ?? null,
    body.quotation_based ? 1 : 0,
    JSON.stringify(body.required_skills ?? []),
    body.status ?? 'ACTIVE',
    now,
    now,
  );
  recordAudit(req, 'PROVIDER_SERVICE_ADDED', 'provider_service', id, { name: body.name, organization_id: org.id });
  res.status(201).json(get('SELECT * FROM provider_services WHERE id = ?', id));
});

router.patch('/provider/services/:id', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const existing = get<any>('SELECT * FROM provider_services WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!existing) throw notFound('Service not found');
  const body = serviceSchema.partial().parse(req.body);
  run(
    `UPDATE provider_services SET name = ?, description = ?, brands = ?, categories = ?, duration = ?, starting_price = ?, quotation_based = ?, required_skills = ?, status = ?, updated_at = ? WHERE id = ?`,
    body.name ?? existing.name,
    body.description !== undefined ? body.description || null : existing.description,
    body.brands !== undefined ? JSON.stringify(body.brands) : existing.brands,
    body.categories !== undefined ? JSON.stringify(body.categories) : existing.categories,
    body.duration !== undefined ? body.duration || null : existing.duration,
    body.starting_price !== undefined ? body.starting_price ?? null : existing.starting_price,
    body.quotation_based !== undefined ? (body.quotation_based ? 1 : 0) : existing.quotation_based,
    body.required_skills !== undefined ? JSON.stringify(body.required_skills) : existing.required_skills,
    body.status ?? existing.status,
    nowIso(),
    existing.id,
  );
  recordAudit(req, 'PROVIDER_SERVICE_UPDATED', 'provider_service', existing.id, { fields: Object.keys(body) });
  res.json(get('SELECT * FROM provider_services WHERE id = ?', existing.id));
});

router.delete('/provider/services/:id', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const existing = get<{ id: string; name: string }>('SELECT id, name FROM provider_services WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!existing) throw notFound('Service not found');
  run('DELETE FROM provider_services WHERE id = ?', existing.id);
  recordAudit(req, 'PROVIDER_SERVICE_REMOVED', 'provider_service', existing.id, { name: existing.name });
  res.json({ success: true });
});

// ================================================================ PROVIDER: BRANCHES
const branchSchema = z.object({
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  pincode: z.string().trim().max(12).optional().nullable(),
  lat: optionalNumber.nullable(),
  lng: optionalNumber.nullable(),
  phone: z.string().trim().max(20).optional().nullable(),
  manager_name: z.string().trim().max(120).optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

router.get('/provider/branches', (req, res) => {
  const ctx = orgOf(req.user!.id);
  res.json({ branches: all('SELECT * FROM provider_branches WHERE organization_id = ? ORDER BY created_at ASC', ctx.org.id), pending_approval: ctx.org.status !== 'APPROVED' });
});

router.post('/provider/branches', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const body = branchSchema.parse(req.body);
  const id = newId();
  run(
    `INSERT INTO provider_branches (id, organization_id, name, address, city, state, pincode, lat, lng, phone, manager_name, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    org.id,
    body.name,
    body.address ?? null,
    body.city ?? null,
    body.state ?? null,
    body.pincode ?? null,
    body.lat ?? null,
    body.lng ?? null,
    body.phone ?? null,
    body.manager_name ?? null,
    body.status ?? 'ACTIVE',
    nowIso(),
  );
  recordAudit(req, 'BRANCH_ADDED', 'provider_branch', id, { name: body.name, organization_id: org.id });
  res.status(201).json(get('SELECT * FROM provider_branches WHERE id = ?', id));
});

router.patch('/provider/branches/:id', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const existing = get<any>('SELECT * FROM provider_branches WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!existing) throw notFound('Branch not found');
  const body = branchSchema.partial().parse(req.body);
  run(
    `UPDATE provider_branches SET name = ?, address = ?, city = ?, state = ?, pincode = ?, lat = ?, lng = ?, phone = ?, manager_name = ?, status = ? WHERE id = ?`,
    body.name ?? existing.name,
    body.address !== undefined ? body.address || null : existing.address,
    body.city !== undefined ? body.city || null : existing.city,
    body.state !== undefined ? body.state || null : existing.state,
    body.pincode !== undefined ? body.pincode || null : existing.pincode,
    body.lat !== undefined ? body.lat ?? null : existing.lat,
    body.lng !== undefined ? body.lng ?? null : existing.lng,
    body.phone !== undefined ? body.phone || null : existing.phone,
    body.manager_name !== undefined ? body.manager_name || null : existing.manager_name,
    body.status ?? existing.status,
    existing.id,
  );
  recordAudit(req, 'BRANCH_UPDATED', 'provider_branch', existing.id, { fields: Object.keys(body) });
  res.json(get('SELECT * FROM provider_branches WHERE id = ?', existing.id));
});

router.delete('/provider/branches/:id', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const existing = get<{ id: string; name: string }>('SELECT id, name FROM provider_branches WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!existing) throw notFound('Branch not found');
  run('DELETE FROM provider_branches WHERE id = ?', existing.id);
  recordAudit(req, 'BRANCH_REMOVED', 'provider_branch', existing.id, { name: existing.name });
  res.json({ success: true });
});

// ================================================================ QUOTATIONS
const quoteItemSchema = z.object({
  description: z.string().trim().min(1).max(200),
  type: z.enum(['service', 'labour', 'part', 'other']).default('service'),
  quantity: z.coerce.number().positive().max(1000).default(1),
  unit_price: z.coerce.number().min(0).max(10_000_000),
});

const quoteSchema = z.object({
  service_request_id: z.string().min(1),
  items: z.array(quoteItemSchema).max(50).default([]),
  labour_charge: z.coerce.number().min(0).max(10_000_000).default(0),
  parts_charge: z.coerce.number().min(0).max(10_000_000).default(0),
  notes: z.string().trim().max(1500).optional().nullable(),
  send: z.coerce.boolean().optional(),
});

function computeQuote(items: Array<{ quantity: number; unit_price: number }>, labour: number, parts: number) {
  const itemsTotal = items.reduce((sum, i) => sum + Number(i.quantity) * Number(i.unit_price), 0);
  const subtotal = round2(itemsTotal + labour + parts);
  const tax = round2(subtotal * TAX_RATE);
  return { subtotal, tax, total: round2(subtotal + tax) };
}

function quoteDetail(row: any) {
  return row
    ? {
        ...row,
        items: parseJson<Array<Record<string, unknown>>>(row.items, []),
      }
    : null;
}

router.get('/provider/quotations', (req, res) => {
  const ctx = orgOf(req.user!.id);
  const status = String(req.query.status ?? '').trim().toUpperCase();
  const rows = all<Record<string, any>>(
    `SELECT q.*, sr.reference, sr.status AS request_status, sr.service_type, u.name AS customer_name, u.email AS customer_email,
            v.brand, v.model, v.registration_number
     FROM quotations q JOIN service_requests sr ON sr.id = q.service_request_id
     JOIN users u ON u.id = sr.customer_id JOIN vehicles v ON v.id = sr.vehicle_id
     WHERE q.organization_id = ? ${status && status !== 'ALL' ? 'AND q.status = ?' : ''} ORDER BY q.created_at DESC LIMIT 300`,
    ctx.org.id,
    ...(status && status !== 'ALL' ? [status] : []),
  );
  res.json({ quotations: rows.map(quoteDetail), pending_approval: ctx.org.status !== 'APPROVED' });
});

router.post('/provider/quotations', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const body = quoteSchema.parse(req.body);
  const request = get<{ id: string; center_id: string; customer_id: string; reference: string; organization_id: string }>(
    `SELECT sr.id, sr.center_id, sr.customer_id, sr.reference, sc.organization_id
     FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id WHERE sr.id = ?`,
    body.service_request_id,
  );
  if (!request || request.organization_id !== org.id) throw notFound('Service request not found');
  if (['CANCELLED', 'REJECTED'].includes(String(get<{ status: string }>('SELECT status FROM service_requests WHERE id = ?', request.id)?.status))) {
    throw conflict('This service request is closed');
  }
  const version = (get<{ v: number | null }>('SELECT MAX(version) AS v FROM quotations WHERE service_request_id = ?', request.id)?.v ?? 0) + 1;
  const { tax, total } = computeQuote(body.items, body.labour_charge, body.parts_charge);
  const id = newId();
  const now = nowIso();
  run(
    `INSERT INTO quotations (id, service_request_id, organization_id, version, items, labour_charge, parts_charge, tax_rate, tax, total, notes, status, created_by, created_at, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    request.id,
    org.id,
    version,
    JSON.stringify(body.items),
    round2(body.labour_charge),
    round2(body.parts_charge),
    TAX_RATE,
    tax,
    total,
    body.notes || null,
    body.send ? 'SENT' : 'DRAFT',
    req.user!.id,
    now,
    body.send ? now : null,
  );
  if (body.send) {
    run("UPDATE quotations SET status = 'SUPERSEDED' WHERE service_request_id = ? AND id != ? AND status IN ('SENT','APPROVED')", request.id, id);
    notifyUser(request.customer_id, {
      title: `Quotation ready for ${request.reference}`,
      message: `Your service center sent quotation v${version} for INR ${total.toLocaleString('en-IN')}. Review and approve it from your booking.`,
      type: 'DIAGNOSIS',
      link: `/customer/bookings/${request.id}`,
    });
  }
  recordAudit(req, 'QUOTATION_CREATED', 'quotation', id, { service_request_id: request.id, version, total, sent: Boolean(body.send) });
  res.status(201).json(get('SELECT * FROM quotations WHERE id = ?', id));
});

router.patch('/provider/quotations/:id', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const existing = get<any>('SELECT * FROM quotations WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!existing) throw notFound('Quotation not found');
  if (existing.status !== 'DRAFT') throw conflict('Only draft quotations can be edited. Create a revised quotation instead.');
  const body = quoteSchema.omit({ service_request_id: true, send: true }).partial().parse(req.body);
  const items = body.items ?? parseJson<any[]>(existing.items, []);
  const labour = body.labour_charge ?? existing.labour_charge;
  const parts = body.parts_charge ?? existing.parts_charge;
  const { tax, total } = computeQuote(items, labour, parts);
  run(
    'UPDATE quotations SET items = ?, labour_charge = ?, parts_charge = ?, tax = ?, total = ?, notes = ? WHERE id = ?',
    JSON.stringify(items),
    round2(labour),
    round2(parts),
    tax,
    total,
    body.notes !== undefined ? body.notes || null : existing.notes,
    existing.id,
  );
  recordAudit(req, 'QUOTATION_UPDATED', 'quotation', existing.id, { total });
  res.json(get('SELECT * FROM quotations WHERE id = ?', existing.id));
});

router.post('/provider/quotations/:id/send', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const existing = get<any>('SELECT * FROM quotations WHERE id = ? AND organization_id = ?', String(req.params.id), org.id);
  if (!existing) throw notFound('Quotation not found');
  if (existing.status !== 'DRAFT') throw conflict('Only a draft quotation can be sent');
  const now = nowIso();
  run("UPDATE quotations SET status = 'SENT', sent_at = ? WHERE id = ?", now, existing.id);
  run("UPDATE quotations SET status = 'SUPERSEDED' WHERE service_request_id = ? AND id != ? AND status IN ('SENT','APPROVED')", existing.service_request_id, existing.id);
  const request = get<{ customer_id: string; reference: string }>('SELECT customer_id, reference FROM service_requests WHERE id = ?', existing.service_request_id)!;
  notifyUser(request.customer_id, {
    title: `Quotation ready for ${request.reference}`,
    message: `Your service center sent quotation v${existing.version} for INR ${Number(existing.total).toLocaleString('en-IN')}. Review and approve it from your booking.`,
    type: 'DIAGNOSIS',
    link: `/customer/bookings/${existing.service_request_id}`,
  });
  recordAudit(req, 'QUOTATION_SENT', 'quotation', existing.id, { version: existing.version, total: existing.total });
  res.json(get('SELECT * FROM quotations WHERE id = ?', existing.id));
});

// Customer-side quotation access
router.get('/quotations', requireAuth, requireRole('customer'), (req, res) => {
  const rows = all<Record<string, any>>(
    `SELECT q.*, sr.reference, sr.status AS request_status, sr.service_type, sc.name AS center_name, sc.city AS center_city,
            v.brand, v.model, v.registration_number
     FROM quotations q JOIN service_requests sr ON sr.id = q.service_request_id
     JOIN service_centers sc ON sc.id = sr.center_id JOIN vehicles v ON v.id = sr.vehicle_id
     WHERE sr.customer_id = ? ORDER BY q.created_at DESC LIMIT 200`,
    req.user!.id,
  );
  res.json({ quotations: rows.map(quoteDetail) });
});

router.post('/quotations/:id/respond', requireAuth, requireRole('customer'), (req, res) => {
  const body = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().trim().max(1000).optional().nullable() }).parse(req.body);
  const quote = get<any>('SELECT * FROM quotations WHERE id = ?', String(req.params.id));
  if (!quote) throw notFound('Quotation not found');
  const request = get<{ id: string; customer_id: string; reference: string; status: string; center_id: string }>('SELECT id, customer_id, reference, status, center_id FROM service_requests WHERE id = ?', quote.service_request_id);
  if (!request || request.customer_id !== req.user!.id) throw notFound('Quotation not found');
  if (quote.status !== 'SENT') throw conflict(`This quotation is ${String(quote.status).toLowerCase()} and cannot be answered`);
  const now = nowIso();
  run('UPDATE quotations SET status = ?, responded_at = ?, response_note = ? WHERE id = ?', body.decision, now, body.note?.trim() || null, quote.id);
  if (body.decision === 'APPROVED' && request.status === 'DIAGNOSIS_COMPLETED') {
    transitionServiceRequest({ req, requestId: request.id, toStatus: 'REPAIR_APPROVED', note: `Customer approved quotation v${quote.version} (INR ${Number(quote.total).toLocaleString('en-IN')}).` });
  }
  const center = get<{ organization_id: string }>('SELECT organization_id FROM service_centers WHERE id = ?', request.center_id);
  const owner = center ? get<{ created_by: string | null }>('SELECT created_by FROM organizations WHERE id = ?', center.organization_id) : undefined;
  if (owner?.created_by) {
    notifyUser(owner.created_by, {
      title: body.decision === 'APPROVED' ? 'Customer approved your quotation' : 'Customer requested changes',
      message: `${req.user!.name} ${body.decision === 'APPROVED' ? 'approved' : 'rejected'} quotation v${quote.version} for ${request.reference}.${body.note ? ` Note: ${body.note}` : ''}`,
      type: body.decision === 'APPROVED' ? 'SUCCESS' : 'WARNING',
      link: `/center/requests/${request.id}`,
    });
  }
  recordAudit(req, `QUOTATION_${body.decision}`, 'quotation', quote.id, { service_request_id: request.id, version: quote.version, total: quote.total });
  res.json(get('SELECT * FROM quotations WHERE id = ?', quote.id));
});

// ================================================================ PICKUP & DROP / ROADSIDE
function serviceRequestRows(org: OrganizationRow, mode: string) {
  return all<Record<string, any>>(
    `SELECT sr.*, u.name AS customer_name, u.phone AS customer_phone, u.email AS customer_email,
            v.brand, v.model, v.registration_number, v.category, sc.name AS center_name
     FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id JOIN users u ON u.id = sr.customer_id JOIN vehicles v ON v.id = sr.vehicle_id
     WHERE sc.organization_id = ? AND sr.service_mode = ? ORDER BY sr.created_at DESC LIMIT 200`,
    org.id,
    mode,
  );
}

router.get('/provider/pickups', (req, res) => {
  const ctx = orgOf(req.user!.id);
  res.json({ pickups: serviceRequestRows(ctx.org, 'pickup_drop'), pending_approval: ctx.org.status !== 'APPROVED' });
});

router.patch('/provider/pickups/:id', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const body = z.object({
    pickup_status: z.enum(['REQUESTED', 'ASSIGNED', 'PICKED_UP', 'DELIVERED', 'CANCELLED']),
    pickup_person: z.string().trim().max(120).optional().nullable(),
    note: z.string().trim().max(500).optional().nullable(),
  }).parse(req.body);
  const row = get<{ id: string; customer_id: string; reference: string; pickup_person: string | null }>(
    `SELECT sr.id, sr.customer_id, sr.reference, sr.pickup_person FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
     WHERE sr.id = ? AND sc.organization_id = ? AND sr.service_mode = 'pickup_drop'`,
    String(req.params.id),
    org.id,
  );
  if (!row) throw notFound('Pickup request not found');
  run('UPDATE service_requests SET pickup_status = ?, pickup_person = ?, updated_at = ? WHERE id = ?', body.pickup_status, body.pickup_person !== undefined ? body.pickup_person || null : row.pickup_person, nowIso(), row.id);
  notifyUser(row.customer_id, {
    title: `Pickup update for ${row.reference}`,
    message: `Your vehicle pickup status is now ${body.pickup_status.replace('_', ' ').toLowerCase()}.${body.note ? ` ${body.note}` : ''}`,
    type: 'INFO',
    link: `/customer/bookings/${row.id}`,
  });
  recordAudit(req, 'PICKUP_STATUS_UPDATED', 'service_request', row.id, { pickup_status: body.pickup_status, pickup_person: body.pickup_person ?? null });
  res.json(get('SELECT * FROM service_requests WHERE id = ?', row.id));
});

router.get('/provider/roadside', (req, res) => {
  const ctx = orgOf(req.user!.id);
  res.json({ assistance: serviceRequestRows(ctx.org, 'roadside'), pending_approval: ctx.org.status !== 'APPROVED' });
});

router.patch('/provider/roadside/:id', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const body = z.object({
    roadside_status: z.enum(['REQUESTED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'COMPLETED', 'CANCELLED']),
    assigned_mobile_tech: z.string().trim().max(120).optional().nullable(),
    note: z.string().trim().max(500).optional().nullable(),
  }).parse(req.body);
  const row = get<{ id: string; customer_id: string; reference: string; assigned_mobile_tech: string | null }>(
    `SELECT sr.id, sr.customer_id, sr.reference, sr.assigned_mobile_tech FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
     WHERE sr.id = ? AND sc.organization_id = ? AND sr.service_mode = 'roadside'`,
    String(req.params.id),
    org.id,
  );
  if (!row) throw notFound('Assistance request not found');
  run('UPDATE service_requests SET roadside_status = ?, assigned_mobile_tech = ?, updated_at = ? WHERE id = ?', body.roadside_status, body.assigned_mobile_tech !== undefined ? body.assigned_mobile_tech || null : row.assigned_mobile_tech, nowIso(), row.id);
  notifyUser(row.customer_id, {
    title: `Roadside assistance update for ${row.reference}`,
    message: `Your assistance status is now ${body.roadside_status.replace('_', ' ').toLowerCase()}.${body.note ? ` ${body.note}` : ''}`,
    type: 'WARNING',
    link: `/customer/bookings/${row.id}`,
  });
  recordAudit(req, 'ROADSIDE_STATUS_UPDATED', 'service_request', row.id, { roadside_status: body.roadside_status, assigned_mobile_tech: body.assigned_mobile_tech ?? null });
  res.json(get('SELECT * FROM service_requests WHERE id = ?', row.id));
});

// ================================================================ REVIEWS
router.get('/provider/reviews', (req, res) => {
  const ctx = orgOf(req.user!.id);
  const reviews = all<Record<string, any>>(
    `SELECT r.*, u.name AS customer_name, sr.reference, sr.service_type
     FROM reviews r LEFT JOIN users u ON u.id = r.customer_id LEFT JOIN service_requests sr ON sr.id = r.service_request_id
     WHERE r.organization_id = ? ORDER BY r.created_at DESC`,
    ctx.org.id,
  );
  res.json({ reviews });
});

router.post('/provider/reviews/:id/respond', (req, res) => {
  const { org } = requireOrg(req.user!.id);
  const body = z.object({ response: z.string().trim().min(3, 'Write a short reply').max(1000) }).parse(req.body);
  const review = get<{ id: string; organization_id: string; customer_id: string | null }>('SELECT id, organization_id, customer_id FROM reviews WHERE id = ?', String(req.params.id));
  if (!review || review.organization_id !== org.id) throw notFound('Review not found');
  run('UPDATE reviews SET response = ?, responded_by = ?, responded_at = ? WHERE id = ?', body.response, req.user!.id, nowIso(), review.id);
  if (review.customer_id) {
    notifyUser(review.customer_id, {
      title: 'The service center replied to your review',
      message: `${org.name}: ${body.response.slice(0, 160)}`,
      type: 'INFO',
      link: '/customer/bookings',
    });
  }
  recordAudit(req, 'REVIEW_RESPONSE_ADDED', 'review', review.id, { organization_id: org.id });
  res.json(get('SELECT * FROM reviews WHERE id = ?', review.id));
});

// ================================================================ PROVIDER: SERVICE CATALOGUE
router.get('/provider/overview-extras', (req, res) => {
  const ctx = orgOf(req.user!.id);
  const quotes = get<{ total: number; sent: number; approved: number }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'SENT' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) AS approved
     FROM quotations WHERE organization_id = ?`,
    ctx.org.id,
  );
  const pickups = get<{ n: number }>("SELECT COUNT(*) AS n FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id WHERE sc.organization_id = ? AND sr.service_mode = 'pickup_drop' AND sr.pickup_status NOT IN ('DELIVERED','CANCELLED')", ctx.org.id)?.n ?? 0;
  const roadside = get<{ n: number }>("SELECT COUNT(*) AS n FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id WHERE sc.organization_id = ? AND sr.service_mode = 'roadside' AND sr.roadside_status NOT IN ('COMPLETED','CANCELLED')", ctx.org.id)?.n ?? 0;
  const services = get<{ n: number }>('SELECT COUNT(*) AS n FROM provider_services WHERE organization_id = ? AND status = ?', ctx.org.id, 'ACTIVE')?.n ?? 0;
  const branches = get<{ n: number }>('SELECT COUNT(*) AS n FROM provider_branches WHERE organization_id = ? AND status = ?', ctx.org.id, 'ACTIVE')?.n ?? 0;
  res.json({ quotations: { total: quotes?.total ?? 0, sent: quotes?.sent ?? 0, approved: quotes?.approved ?? 0 }, pickups, roadside, services, branches });
});

export default router;
