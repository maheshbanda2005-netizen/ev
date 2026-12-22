import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getTechnicianContext } from '../services/access.js';
import { getServiceRequestDetail, type JobCardRow } from '../services/workflow.js';
import { conflict, forbidden, notFound } from '../utils/errors.js';
import { newId, notifyUser, nowIso, recordAudit } from '../utils/helpers.js';

const router = Router();

router.use('/technician', requireAuth, requireRole('technician'));

function getAssignedJob(jobId: string, technicianId: string) {
  const job = get<JobCardRow & { request_id: string; request_status: string; reference: string }>(
    `SELECT j.*, sr.id AS request_id, sr.status AS request_status, sr.reference
     FROM job_cards j JOIN service_requests sr ON sr.id = j.service_request_id
     WHERE j.id = ? AND j.technician_id = ?`,
    jobId,
    technicianId,
  );
  if (!job) throw notFound('Job not found or not assigned to you');
  return job;
}

function jobList(technicianId: string) {
  return all<Record<string, any>>(
    `SELECT j.id, j.status AS job_status, j.updated_at, j.created_at,
            sr.id AS request_id, sr.reference, sr.status AS request_status, sr.service_type, sr.preferred_date, sr.time_slot, sr.description,
            v.id AS vehicle_id, v.brand, v.model, v.registration_number, v.category, v.year,
            u.name AS customer_name, u.phone AS customer_phone,
            (SELECT COUNT(*) FROM spare_part_requests pr WHERE pr.job_card_id = j.id AND pr.status = 'REQUESTED') AS pending_part_requests,
            (SELECT COUNT(*) FROM repair_records rr WHERE rr.job_card_id = j.id) AS repair_count,
            (SELECT COUNT(*) FROM battery_readings br JOIN batteries b ON b.id = br.battery_id
              WHERE b.vehicle_id = v.id AND br.source IN ('TEST_DEVICE','TECHNICIAN','REAL_BMS')) AS diagnostic_readings
     FROM job_cards j
     JOIN service_requests sr ON sr.id = j.service_request_id
     JOIN vehicles v ON v.id = sr.vehicle_id
     JOIN users u ON u.id = sr.customer_id
     WHERE j.technician_id = ?
     ORDER BY CASE WHEN sr.status IN ('COMPLETED','CANCELLED','REJECTED') THEN 1 ELSE 0 END, j.updated_at DESC`,
    technicianId,
  );
}

router.get('/technician/overview', (req, res) => {
  const { technician, org } = getTechnicianContext(req.user!.id);
  const jobs = jobList(technician.id);
  const active = jobs.filter((j) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(j.request_status));
  const completed = jobs.filter((j) => j.request_status === 'COMPLETED');
  const pendingParts = jobs.reduce((sum, j) => sum + Number(j.pending_part_requests ?? 0), 0);
  res.json({
    technician,
    organization: { id: org.id, name: org.name },
    overview: {
      active_jobs: active.length,
      completed_jobs: completed.length,
      total_jobs: jobs.length,
      pending_part_requests: pendingParts,
      awaiting_quality_check: active.filter((j) => j.request_status === 'QUALITY_CHECK').length,
    },
    jobs,
  });
});

router.get('/technician/jobs', (req, res) => {
  const { technician } = getTechnicianContext(req.user!.id);
  res.json({ jobs: jobList(technician.id) });
});

router.get('/technician/jobs/:id', (req, res) => {
  const { technician, org } = getTechnicianContext(req.user!.id);
  const job = getAssignedJob(String(req.params.id), technician.id);
  const detail = getServiceRequestDetail(job.request_id);
  res.json({
    ...detail,
    // Technicians do not need access to billing records.
    invoice: null,
    payment: null,
    organization: { id: org.id, name: org.name },
  });
});

const jobUpdateSchema = z.object({
  checklist: z
    .array(
      z.object({
        id: z.string().max(60),
        label: z.string().max(200),
        checked: z.boolean(),
        note: z.string().max(500).optional().nullable(),
      }),
    )
    .max(40)
    .optional(),
  inspection_notes: z.string().trim().max(3000).nullable().optional(),
  diagnosis: z.string().trim().max(3000).nullable().optional(),
  repair_notes: z.string().trim().max(3000).nullable().optional(),
  photos: z.array(z.string().trim().max(500)).max(20).optional(),
});

router.patch('/technician/jobs/:id', (req, res) => {
  const { technician } = getTechnicianContext(req.user!.id);
  const job = getAssignedJob(String(req.params.id), technician.id);
  if (['CANCELLED', 'REJECTED'].includes(job.request_status)) throw conflict('This job is closed and cannot be edited');
  const body = jobUpdateSchema.parse(req.body);
  const now = nowIso();
  run(
    `UPDATE job_cards SET checklist = ?, inspection_notes = ?, diagnosis = ?, repair_notes = ?, photos = ?, updated_at = ? WHERE id = ?`,
    body.checklist !== undefined ? JSON.stringify(body.checklist) : job.checklist,
    body.inspection_notes !== undefined ? body.inspection_notes || null : job.inspection_notes,
    body.diagnosis !== undefined ? body.diagnosis || null : job.diagnosis,
    body.repair_notes !== undefined ? body.repair_notes || null : job.repair_notes,
    body.photos !== undefined ? JSON.stringify(body.photos) : job.photos,
    now,
    job.id,
  );
  recordAudit(req, 'JOB_CARD_UPDATED', 'job_card', job.id, { fields: Object.keys(body) });
  res.json({ success: true, updated_at: now });
});

router.post('/technician/jobs/:id/final-report', (req, res) => {
  const { technician } = getTechnicianContext(req.user!.id);
  const job = getAssignedJob(String(req.params.id), technician.id);
  if (['CANCELLED', 'REJECTED'].includes(job.request_status)) throw conflict('This job is closed');
  const body = z
    .object({
      final_report: z.string().trim().min(20, 'Final report must be at least 20 characters').max(5000),
      signed_by_name: z.string().trim().min(2).max(120).optional(),
    })
    .parse(req.body);
  const now = nowIso();
  const signer = body.signed_by_name || technician.name;
  run('UPDATE job_cards SET final_report = ?, signed_by_name = ?, signed_at = ?, updated_at = ? WHERE id = ?', body.final_report, signer, now, now, job.id);
  recordAudit(req, 'FINAL_REPORT_SUBMITTED', 'job_card', job.id, { request_reference: job.reference, signed_by_name: signer });
  res.json({ success: true, final_report: body.final_report, signed_by_name: signer, signed_at: now, updated_at: now });
});

router.post('/technician/jobs/:id/respond', (req, res) => {
  const { technician, org } = getTechnicianContext(req.user!.id);
  const job = getAssignedJob(String(req.params.id), technician.id);
  if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(job.request_status)) throw conflict('This job is closed');
  const body = z
    .object({
      decision: z.enum(['ACCEPT', 'DECLINE']),
      reason: z.string().trim().max(500).optional().nullable(),
    })
    .parse(req.body);
  const now = nowIso();
  if (body.decision === 'ACCEPT') {
    run("UPDATE job_cards SET status = 'ACCEPTED', updated_at = ? WHERE id = ?", now, job.id);
    run(
      `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'technician', ?)`,
      newId(),
      job.request_id,
      job.request_status,
      `Technician ${technician.name} accepted the job assignment.`,
      req.user!.id,
      req.user!.name,
      now,
    );
    recordAudit(req, 'JOB_ACCEPTED', 'job_card', job.id, { reference: job.reference });
    return res.json({ success: true, decision: 'ACCEPT' });
  }

  run("UPDATE job_cards SET technician_id = NULL, status = 'DECLINED', updated_at = ? WHERE id = ?", now, job.id);
  run(
    `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'technician', ?)`,
    newId(),
    job.request_id,
    job.request_status,
    `Technician ${technician.name} declined the assignment.${body.reason ? ` Reason: ${body.reason}` : ''}`,
    req.user!.id,
    req.user!.name,
    now,
  );
  const ownerId = get<{ created_by: string | null }>('SELECT created_by FROM organizations WHERE id = ?', org.id)?.created_by;
  if (ownerId) {
    notifyUser(ownerId, {
      title: `Job declined · ${job.reference}`,
      message: `${technician.name} declined ${job.reference}.${body.reason ? ` Reason: ${body.reason}` : ''} Please reassign another technician.`,
      type: 'WARNING',
      link: `/center/requests/${job.request_id}`,
    });
  }
  recordAudit(req, 'JOB_DECLINED', 'job_card', job.id, { reference: job.reference, reason: body.reason ?? null });
  res.json({ success: true, decision: 'DECLINE' });
});

router.post('/technician/jobs/:id/timer', (req, res) => {
  const { technician } = getTechnicianContext(req.user!.id);
  const job = getAssignedJob(String(req.params.id), technician.id) as JobCardRow & { request_id: string; request_status: string; reference: string; timer_started_at?: string | null; total_minutes?: number };
  if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(job.request_status)) throw conflict('This job is closed');
  const body = z.object({ action: z.enum(['START', 'PAUSE']) }).parse(req.body);
  const now = nowIso();
  let totalMinutes = Number(job.total_minutes ?? 0);
  if (body.action === 'START') {
    if (!job.timer_started_at) {
      run('UPDATE job_cards SET timer_started_at = ?, updated_at = ? WHERE id = ?', now, now, job.id);
    }
    return res.json({ timer_started_at: job.timer_started_at || now, total_minutes: totalMinutes });
  }
  if (job.timer_started_at) {
    const elapsed = Math.max(1, Math.round((Date.now() - new Date(job.timer_started_at).getTime()) / 60000));
    totalMinutes += elapsed;
  }
  run('UPDATE job_cards SET timer_started_at = NULL, total_minutes = ?, updated_at = ? WHERE id = ?', totalMinutes, now, job.id);
  res.json({ timer_started_at: null, total_minutes: totalMinutes });
});

router.patch('/technician/availability', (req, res) => {
  const { technician } = getTechnicianContext(req.user!.id);
  const body = z.object({ availability: z.enum(['AVAILABLE', 'BUSY', 'ON_LEAVE']) }).parse(req.body);
  run('UPDATE technicians SET availability = ? WHERE id = ?', body.availability, technician.id);
  recordAudit(req, 'TECHNICIAN_AVAILABILITY_UPDATED', 'technician', technician.id, { availability: body.availability });
  res.json({ availability: body.availability });
});

router.post('/technician/jobs/:id/spare-requests', (req, res) => {
  const { technician, org } = getTechnicianContext(req.user!.id);
  const job = getAssignedJob(String(req.params.id), technician.id);
  if (['CANCELLED', 'REJECTED', 'COMPLETED'].includes(job.request_status)) throw conflict('This job is closed');
  const body = z
    .object({
      part_name: z.string().trim().min(2).max(120),
      quantity: z.coerce.number().int().min(1).max(1000),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .parse(req.body);
  const id = newId();
  const now = nowIso();
  run(
    `INSERT INTO spare_part_requests (id, job_card_id, organization_id, requested_by, part_name, quantity, notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?, ?)`,
    id,
    job.id,
    org.id,
    req.user!.id,
    body.part_name,
    body.quantity,
    body.notes || null,
    now,
    now,
  );
  const ownerId = get<{ created_by: string | null }>('SELECT created_by FROM organizations WHERE id = ?', org.id)?.created_by;
  if (ownerId) {
    notifyUser(ownerId, {
      title: 'Spare part requested',
      message: `${technician.name} requested ${body.quantity} × ${body.part_name} for job ${job.reference}. Review it in Job Cards.`,
      type: 'INFO',
      link: '/center/job-cards',
    });
  }
  recordAudit(req, 'SPARE_PART_REQUESTED', 'spare_part_request', id, { job_card_id: job.id, part_name: body.part_name, quantity: body.quantity });
  res.status(201).json(get('SELECT * FROM spare_part_requests WHERE id = ?', id));
});

export default router;
