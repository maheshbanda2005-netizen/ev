import type { Request } from 'express';
import { all, get, parseJson, run, tx } from '../db/database.js';
import type { AuthUser } from '../types.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import {
  getServiceBasePrice,
  newId,
  notifyUser,
  nowIso,
  recordAudit,
  round1,
  round2,
  toNumber,
} from '../utils/helpers.js';
import { getTechnicianContext, requireCenterOrg } from './access.js';
import { createServiceInvoice, type InvoiceRow, type PaymentRow } from './billing.js';
import { parsePrediction, type PredictionRow, type ReadingRow } from './diagnostics.js';

export type ServiceStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'VEHICLE_RECEIVED'
  | 'INSPECTION'
  | 'DIAGNOSIS_COMPLETED'
  | 'REPAIR_APPROVED'
  | 'REPAIR_IN_PROGRESS'
  | 'QUALITY_CHECK'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';

export const ACTIVE_STATUSES: ServiceStatus[] = [
  'PENDING',
  'CONFIRMED',
  'VEHICLE_RECEIVED',
  'INSPECTION',
  'DIAGNOSIS_COMPLETED',
  'REPAIR_APPROVED',
  'REPAIR_IN_PROGRESS',
  'QUALITY_CHECK',
];

export const TERMINAL_STATUSES: ServiceStatus[] = ['COMPLETED', 'CANCELLED', 'REJECTED'];

export const VALID_TRANSITIONS: Record<ServiceStatus, ServiceStatus[]> = {
  PENDING: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
  CONFIRMED: ['VEHICLE_RECEIVED', 'CANCELLED'],
  VEHICLE_RECEIVED: ['INSPECTION', 'CANCELLED'],
  INSPECTION: ['DIAGNOSIS_COMPLETED', 'CANCELLED'],
  DIAGNOSIS_COMPLETED: ['REPAIR_APPROVED', 'CANCELLED'],
  REPAIR_APPROVED: ['REPAIR_IN_PROGRESS', 'CANCELLED'],
  REPAIR_IN_PROGRESS: ['QUALITY_CHECK'],
  QUALITY_CHECK: ['COMPLETED', 'REPAIR_IN_PROGRESS'],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

export const STATUS_LABELS: Record<ServiceStatus, string> = {
  PENDING: 'New service request',
  CONFIRMED: 'Booking confirmed',
  VEHICLE_RECEIVED: 'Vehicle received',
  INSPECTION: 'Battery inspection',
  DIAGNOSIS_COMPLETED: 'Diagnosis completed',
  REPAIR_APPROVED: 'Repair approved',
  REPAIR_IN_PROGRESS: 'Repair in progress',
  QUALITY_CHECK: 'Quality inspection',
  COMPLETED: 'Completed and delivered',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
};

export interface ServiceRequestRow {
  id: string;
  reference: string;
  customer_id: string;
  center_id: string;
  vehicle_id: string;
  service_type: string;
  description: string | null;
  preferred_date: string | null;
  time_slot: string | null;
  status: ServiceStatus;
  estimated_cost: number | null;
  final_cost: number | null;
  created_at: string;
  updated_at: string;
}

export interface JobCardRow {
  id: string;
  service_request_id: string;
  technician_id: string | null;
  checklist: string;
  inspection_notes: string | null;
  diagnosis: string | null;
  repair_notes: string | null;
  photos: string;
  final_report: string | null;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export function getRequestOr404(requestId: string): ServiceRequestRow {
  const row = get<ServiceRequestRow>('SELECT * FROM service_requests WHERE id = ?', requestId);
  if (!row) throw notFound('Service request not found');
  return row;
}

export function getJobByRequest(requestId: string) {
  const job = get<JobCardRow & { technician_name?: string | null; technician_email?: string | null; technician_user_id?: string | null }>(
    `SELECT j.*, t.name AS technician_name, t.email AS technician_email, t.user_id AS technician_user_id
     FROM job_cards j LEFT JOIN technicians t ON t.id = j.technician_id WHERE j.service_request_id = ?`,
    requestId,
  );
  if (!job) return null;
  return {
    ...job,
    checklist: parseJson<Array<Record<string, unknown>>>(job.checklist, []),
    photos: parseJson<string[]>(job.photos, []),
    repairs: all('SELECT * FROM repair_records WHERE job_card_id = ? ORDER BY created_at ASC', job.id),
    part_requests: all(
      `SELECT pr.*, u.name AS requested_by_name FROM spare_part_requests pr LEFT JOIN users u ON u.id = pr.requested_by
       WHERE pr.job_card_id = ? ORDER BY pr.created_at ASC`,
      job.id,
    ),
  };
}

export function getServiceRequestDetail(requestId: string) {
  const request = get<ServiceRequestRow>('SELECT * FROM service_requests WHERE id = ?', requestId);
  if (!request) throw notFound('Service request not found');
  const center = get<Record<string, any>>(
    `SELECT sc.*, o.name AS organization_name, o.status AS organization_status, o.contact_email AS organization_email
     FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE sc.id = ?`,
    request.center_id,
  );
  const customer = get('SELECT id, name, email, phone FROM users WHERE id = ?', request.customer_id);
  const vehicle = get('SELECT * FROM vehicles WHERE id = ?', request.vehicle_id);
  const battery = get<{ id: string; [key: string]: any }>('SELECT * FROM batteries WHERE vehicle_id = ? ORDER BY created_at ASC LIMIT 1', request.vehicle_id);
  const history = all(
    'SELECT * FROM service_status_history WHERE service_request_id = ? ORDER BY created_at ASC, rowid ASC',
    request.id,
  );
  const job = getJobByRequest(request.id);
  const invoice = get<InvoiceRow>(
    'SELECT * FROM invoices WHERE service_request_id = ? ORDER BY created_at DESC LIMIT 1',
    request.id,
  ) ?? null;
  const payment = invoice
    ? get<PaymentRow>('SELECT * FROM payments WHERE invoice_id = ? ORDER BY created_at DESC LIMIT 1', invoice.id) ?? null
    : null;
  const review = get('SELECT * FROM reviews WHERE service_request_id = ?', request.id) ?? null;
  const quotations = all<Record<string, any>>(
    'SELECT * FROM quotations WHERE service_request_id = ? ORDER BY version DESC, created_at DESC',
    request.id,
  ).map((q) => ({ ...q, items: parseJson<Array<Record<string, unknown>>>(q.items, []) }));
  let latestReading: ReadingRow | null = null;
  let latestPrediction = null;
  if (battery) {
    latestReading = get<ReadingRow>(
      'SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 1',
      battery.id,
    ) ?? null;
    const predRow = get<PredictionRow>('SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1', battery.id);
    latestPrediction = parsePrediction(predRow);
  }
  return {
    request,
    center,
    customer,
    vehicle,
    battery,
    history,
    job,
    invoice,
    payment,
    review,
    quotations,
    latest_reading: latestReading,
    latest_prediction: latestPrediction,
    allowed_transitions: VALID_TRANSITIONS[request.status] ?? [],
  };
}

function statusNotification(status: ServiceStatus): { title: string; message: string; type: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER' | 'BOOKING' | 'PAYMENT' | 'DIAGNOSIS' } {
  switch (status) {
    case 'CONFIRMED':
      return { title: 'Booking confirmed', message: 'Your service center confirmed the appointment. Please arrive at the selected time slot.', type: 'BOOKING' };
    case 'REJECTED':
      return { title: 'Booking could not be accepted', message: 'The service center could not accept this request. Please choose another center or time.', type: 'WARNING' };
    case 'VEHICLE_RECEIVED':
      return { title: 'Vehicle received', message: 'The service center has received your EV and will begin the battery inspection.', type: 'INFO' };
    case 'INSPECTION':
      return { title: 'Battery inspection in progress', message: 'A technician has been assigned and the battery inspection is underway.', type: 'INFO' };
    case 'DIAGNOSIS_COMPLETED':
      return { title: 'Diagnosis completed – report available', message: 'Battery inspection is complete and a diagnostic report is available. Review the findings and approve any recommended repair.', type: 'DIAGNOSIS' };
    case 'REPAIR_APPROVED':
      return { title: 'Repair approved', message: 'Repair work has been approved and will start shortly.', type: 'INFO' };
    case 'REPAIR_IN_PROGRESS':
      return { title: 'Repair started', message: 'The technician has started the repair / replacement work on your EV.', type: 'INFO' };
    case 'QUALITY_CHECK':
      return { title: 'Repair completed – quality check underway', message: 'The repair is complete and the vehicle is undergoing final quality inspection.', type: 'INFO' };
    case 'COMPLETED':
      return { title: 'Service completed – ready for delivery', message: 'Your EV service is complete. Review the final report and invoice in your dashboard.', type: 'SUCCESS' };
    case 'CANCELLED':
      return { title: 'Booking cancelled', message: 'This service booking has been cancelled. No further work will be carried out.', type: 'WARNING' };
    default:
      return { title: 'Booking updated', message: 'Your service booking status has been updated.', type: 'INFO' };
  }
}

function updateJobStatus(jobId: string, requestStatus: ServiceStatus, now: string): void {
  const mapping: Partial<Record<ServiceStatus, string>> = {
    INSPECTION: 'ASSIGNED',
    DIAGNOSIS_COMPLETED: 'DIAGNOSIS_COMPLETE',
    REPAIR_APPROVED: 'REPAIR_APPROVED',
    REPAIR_IN_PROGRESS: 'IN_PROGRESS',
    QUALITY_CHECK: 'QUALITY_CHECK',
    COMPLETED: 'COMPLETED',
    CANCELLED: 'CANCELLED',
    REJECTED: 'CANCELLED',
  };
  const jobStatus = mapping[requestStatus];
  if (!jobStatus) return;
  if (requestStatus === 'COMPLETED') {
    run('UPDATE job_cards SET status = ?, completed_at = COALESCE(completed_at, ?), updated_at = ? WHERE id = ?', jobStatus, now, now, jobId);
  } else if (requestStatus === 'REPAIR_IN_PROGRESS') {
    run('UPDATE job_cards SET status = ?, started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?', jobStatus, now, now, jobId);
  } else {
    run('UPDATE job_cards SET status = ?, updated_at = ? WHERE id = ?', jobStatus, now, jobId);
  }
}

export function assignTechnician(params: { req: Request; requestId: string; technicianId: string; note?: string | null }) {
  const user = params.req.user!;
  const { org } = requireCenterOrg(user.id);
  const request = getRequestOr404(params.requestId);
  const center = get<{ organization_id: string; name: string }>('SELECT organization_id, name FROM service_centers WHERE id = ?', request.center_id);
  if (!center || center.organization_id !== org.id) throw notFound('Service request not found');
  if (TERMINAL_STATUSES.includes(request.status)) throw conflict('This service request is already closed and cannot be assigned');

  const tech = get<{ id: string; organization_id: string; name: string; user_id: string | null; status: string }>(
    'SELECT id, organization_id, name, user_id, status FROM technicians WHERE id = ?',
    params.technicianId,
  );
  if (!tech || tech.organization_id !== org.id) throw badRequest('Select a technician from your service center');
  if (tech.status !== 'ACTIVE') throw badRequest('This technician is inactive');

  const now = nowIso();
  const existingJob = get<JobCardRow>('SELECT * FROM job_cards WHERE service_request_id = ?', request.id);
  const moveToInspection = ['PENDING', 'CONFIRMED', 'VEHICLE_RECEIVED'].includes(request.status);
  const note = params.note?.trim() || `Assigned to ${tech.name}.`;

  tx(() => {
    if (existingJob) {
      run('UPDATE job_cards SET technician_id = ?, updated_at = ? WHERE id = ?', tech.id, now, existingJob.id);
    } else {
      run(
        `INSERT INTO job_cards (id, service_request_id, technician_id, checklist, photos, status, created_at, updated_at)
         VALUES (?, ?, ?, '[]', '[]', 'ASSIGNED', ?, ?)`,
        newId(),
        request.id,
        tech.id,
        now,
        now,
      );
    }
    if (moveToInspection) {
      run('UPDATE service_requests SET status = ?, updated_at = ? WHERE id = ?', 'INSPECTION', now, request.id);
      const job = get<{ id: string }>('SELECT id FROM job_cards WHERE service_request_id = ?', request.id)!;
      updateJobStatus(job.id, 'INSPECTION', now);
      run(
        `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
         VALUES (?, ?, 'INSPECTION', ?, ?, ?, ?, ?)`,
        newId(),
        request.id,
        note,
        user.id,
        user.name,
        user.role,
        now,
      );
    } else {
      run(
        `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        newId(),
        request.id,
        request.status,
        note,
        user.id,
        user.name,
        user.role,
        now,
      );
    }
  });

  if (tech.user_id) {
    notifyUser(tech.user_id, {
      title: 'New job assigned',
      message: `${request.reference}: ${request.service_type} for ${request.preferred_date ?? 'the next available slot'}. Please review the job card.`,
      type: 'BOOKING',
      link: '/technician',
    });
  }
  const n = statusNotification('INSPECTION');
  notifyUser(request.customer_id, {
    title: 'Technician assigned – inspection in progress',
    message: `${tech.name} from ${center.name} has been assigned to ${request.reference}. ${n.message}`,
    type: 'INFO',
    link: '/customer/bookings',
  });
  recordAudit(params.req, 'TECHNICIAN_ASSIGNED', 'service_request', request.id, { technician_id: tech.id, technician_name: tech.name });
  return getServiceRequestDetail(request.id);
}

export function transitionServiceRequest(params: {
  req: Request;
  requestId: string;
  toStatus: ServiceStatus;
  note?: string | null;
  finalCost?: number | null;
}) {
  const user: AuthUser = params.req.user!;
  const request = getRequestOr404(params.requestId);
  const center = get<{ organization_id: string; name: string; city: string | null; organization_created_by?: string | null; org_email?: string | null }>(
    `SELECT sc.organization_id, sc.name, sc.city, o.created_by AS organization_created_by, o.contact_email AS org_email
     FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE sc.id = ?`,
    request.center_id,
  );
  if (!center) throw notFound('Service center not found');
  const orgOwnerId = center.organization_created_by ?? null;
  const job = get<JobCardRow>('SELECT * FROM job_cards WHERE service_request_id = ?', request.id);
  const now = nowIso();

  // Authorization & role-specific transitions
  if (user.role === 'customer') {
    if (request.customer_id !== user.id) throw notFound('Service request not found');
    const allowed: ServiceStatus[] =
      request.status === 'DIAGNOSIS_COMPLETED'
        ? ['REPAIR_APPROVED', 'CANCELLED']
        : ['PENDING', 'CONFIRMED'].includes(request.status)
          ? ['CANCELLED']
          : [];
    if (!allowed.includes(params.toStatus)) {
      throw forbidden(
        request.status === 'DIAGNOSIS_COMPLETED'
          ? 'You can approve the repair or cancel this booking at this stage.'
          : 'You can only cancel a booking before the vehicle is received, or approve a repair after diagnosis.',
      );
    }
  } else if (user.role === 'technician') {
    const { technician } = getTechnicianContext(user.id);
    if (!job || job.technician_id !== technician.id) throw forbidden('This job is not assigned to you');
    const allowedTechTargets: ServiceStatus[] = ['DIAGNOSIS_COMPLETED', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK'];
    if (!allowedTechTargets.includes(params.toStatus)) {
      throw forbidden('Technicians can only move a job through diagnosis, repair and quality-check stages');
    }
  } else if (user.role === 'center_owner') {
    const { org } = requireCenterOrg(user.id);
    if (center.organization_id !== org.id) throw notFound('Service request not found');
  } else if (user.role !== 'super_admin') {
    throw forbidden();
  }

  if (!VALID_TRANSITIONS[request.status].includes(params.toStatus)) {
    throw conflict(
      `Cannot move a service request from "${STATUS_LABELS[request.status]}" to "${STATUS_LABELS[params.toStatus]}".`,
    );
  }

  // Stage preconditions
  if (['INSPECTION', 'DIAGNOSIS_COMPLETED', 'REPAIR_APPROVED', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK', 'COMPLETED'].includes(params.toStatus) && !job) {
    throw conflict('Assign a technician and create a job card before advancing this request.');
  }
  if (params.toStatus === 'DIAGNOSIS_COMPLETED') {
    const hasDiagnosis = Boolean(job?.diagnosis?.trim() || job?.inspection_notes?.trim() || job?.final_report?.trim());
    if (!hasDiagnosis) throw conflict('Add inspection notes or a diagnosis on the job card before completing the diagnosis.');
  }
  if (params.toStatus === 'QUALITY_CHECK') {
    const repairs = job ? all<{ n: number }>('SELECT COUNT(*) AS n FROM repair_records WHERE job_card_id = ?', job.id)[0]?.n ?? 0 : 0;
    if (!job?.final_report?.trim() && !job?.repair_notes?.trim() && repairs === 0) {
      throw conflict('Add repair details or a final report before sending the job for quality inspection.');
    }
  }
  if (params.toStatus === 'COMPLETED') {
    if (!job?.final_report?.trim()) {
      throw conflict('The technician must submit a final inspection report before the job can be completed.');
    }
  }

  let finalCost: number | null = request.final_cost;
  if (['center_owner', 'super_admin'].includes(user.role) && params.finalCost !== undefined && params.finalCost !== null) {
    const parsed = toNumber(params.finalCost, Number.NaN);
    if (!Number.isFinite(parsed) || parsed < 0) throw badRequest('Service charges must be a positive number');
    finalCost = round2(parsed);
  }

  let autoInvoiceId: string | null = null;
  const eventNote = params.note?.trim() || null;

  tx(() => {
    run(
      'UPDATE service_requests SET status = ?, final_cost = ?, updated_at = ? WHERE id = ?',
      params.toStatus,
      finalCost,
      now,
      request.id,
    );
    if (job) updateJobStatus(job.id, params.toStatus, now);
    run(
      `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      request.id,
      params.toStatus,
      eventNote,
      user.id,
      user.name,
      user.role,
      now,
    );
  });

  // Auto-generate the service invoice when a job is completed and no invoice exists yet.
  if (params.toStatus === 'COMPLETED') {
    const existingInvoice = get<InvoiceRow>('SELECT * FROM invoices WHERE service_request_id = ?', request.id);
    if (!existingInvoice) {
      const repairsTotal = job
        ? all<{ total: number | null }>('SELECT COALESCE(SUM(cost), 0) AS total FROM repair_records WHERE job_card_id = ?', job.id)[0]?.total ?? 0
        : 0;
      const base = getServiceBasePrice(request.service_type);
      const subtotal = finalCost != null ? finalCost : round2(base + Number(repairsTotal));
      const vehicle = get<{ brand: string; model: string; registration_number: string }>(
        'SELECT brand, model, registration_number FROM vehicles WHERE id = ?',
        request.vehicle_id,
      );
      const invoiceResult = createServiceInvoice({
        customerId: request.customer_id,
        organizationId: center.organization_id,
        serviceRequestId: request.id,
        subtotal: round2(subtotal),
        description: `${request.service_type} – ${vehicle?.brand ?? ''} ${vehicle?.model ?? ''} (${vehicle?.registration_number ?? ''}) • Ref ${request.reference}`,
        notes: `Auto-generated when service ${request.reference} was marked completed.`,
      });
      autoInvoiceId = invoiceResult.invoice.id;
      run('UPDATE service_requests SET final_cost = ? WHERE id = ?', round2(subtotal), request.id);
      finalCost = round2(subtotal);
    }
  }

  // Notifications & audit
  const info = statusNotification(params.toStatus);
  const link = '/customer/bookings';
  if (params.toStatus === 'COMPLETED') {
    notifyUser(request.customer_id, {
      title: info.title,
      message: `${info.message}${autoInvoiceId ? ' Your invoice is ready in Payments.' : ''}`,
      type: 'SUCCESS',
      link: '/customer/service-history',
    });
  } else if (params.toStatus === 'CANCELLED' && user.role === 'customer') {
    if (orgOwnerId) {
      notifyUser(orgOwnerId, {
        title: 'Customer cancelled a booking',
        message: `${user.name} cancelled ${request.reference} (${request.service_type}).`,
        type: 'WARNING',
        link: '/center/requests',
      });
    }
  } else if (params.toStatus === 'REPAIR_APPROVED' && user.role === 'customer') {
    if (orgOwnerId) {
      notifyUser(orgOwnerId, {
        title: 'Customer approved repair',
        message: `${user.name} approved the repair for ${request.reference}. You can start the work and assign a technician.`,
        type: 'SUCCESS',
        link: '/center/job-cards',
      });
    }
    notifyUser(request.customer_id, {
      title: 'Repair approved',
      message: 'Thank you. The service center has been notified and will begin the repair shortly.',
      type: 'INFO',
      link,
    });
  } else if (params.toStatus === 'DIAGNOSIS_COMPLETED') {
    notifyUser(request.customer_id, {
      title: info.title,
      message: `${info.message} Open the booking to review the diagnosis and approve the repair if you wish to proceed.`,
      type: 'DIAGNOSIS',
      link,
    });
    if (orgOwnerId) {
      notifyUser(orgOwnerId, {
        title: 'Diagnosis completed',
        message: `${request.reference}: the technician completed the diagnosis. Awaiting customer approval or your review.`,
        type: 'INFO',
        link: '/center/requests',
      });
    }
  } else if (params.toStatus !== 'CANCELLED') {
    notifyUser(request.customer_id, {
      title: info.title,
      message: `${info.message} Reference: ${request.reference}.`,
      type: info.type,
      link,
    });
  }

  recordAudit(params.req, 'SERVICE_STATUS_CHANGED', 'service_request', request.id, {
    from: request.status,
    to: params.toStatus,
    note: eventNote,
    final_cost: finalCost,
    invoice_id: autoInvoiceId,
  });

  return getServiceRequestDetail(request.id);
}

export function canViewServiceRequest(user: AuthUser, request: ServiceRequestRow): boolean {
  if (user.role === 'super_admin') return true;
  if (user.role === 'customer') return request.customer_id === user.id;
  if (user.role === 'center_owner') {
    const center = get<{ organization_id: string }>('SELECT organization_id FROM service_centers WHERE id = ?', request.center_id);
    if (!center) return false;
    const membership = get<{ organization_id: string }>('SELECT organization_id FROM memberships WHERE user_id = ? LIMIT 1', user.id);
    return membership?.organization_id === center.organization_id;
  }
  if (user.role === 'technician') {
    const job = get<{ technician_id: string | null }>('SELECT technician_id FROM job_cards WHERE service_request_id = ?', request.id);
    const tech = get<{ id: string }>('SELECT id FROM technicians WHERE user_id = ?', user.id);
    return Boolean(job && tech && job.technician_id === tech.id);
  }
  return false;
}

export { round1 };
