import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { badRequest, notFound } from '../utils/errors.js';
import { newId, notifyUser, nowIso, recordAudit } from '../utils/helpers.js';

const router = Router();

// ================================================================ SUPPORT DESK
router.use('/support', requireAuth, requireRole('support_agent', 'super_admin'));

function ticketNumber(id: string, existing?: string | null): string {
  return existing || `SUP-${id.slice(0, 8).toUpperCase()}`;
}

function ticketRow(row: any) {
  return { ...row, ticket_number: ticketNumber(row.id, row.ticket_number) };
}

router.get('/support/overview', (req, res) => {
  const counts = get<Record<string, number>>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS open,
            SUM(CASE WHEN status = 'IN_REVIEW' THEN 1 ELSE 0 END) AS in_review,
            SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) AS resolved,
            SUM(CASE WHEN priority IN ('HIGH','URGENT') AND status != 'RESOLVED' THEN 1 ELSE 0 END) AS urgent,
            SUM(CASE WHEN assigned_to IS NULL AND status != 'RESOLVED' THEN 1 ELSE 0 END) AS unassigned
     FROM complaints`,
  );
  const recent = all<Record<string, any>>(
    `SELECT c.*, u.name AS account_name, u.email AS account_email, a.name AS assigned_name, o.name AS organization_name,
            (SELECT COUNT(*) FROM complaint_messages m WHERE m.complaint_id = c.id) AS message_count
     FROM complaints c LEFT JOIN users u ON u.id = c.customer_id LEFT JOIN users a ON a.id = c.assigned_to
     LEFT JOIN organizations o ON o.id = c.organization_id
     ORDER BY CASE WHEN c.status = 'OPEN' THEN 0 WHEN c.status = 'IN_REVIEW' THEN 1 ELSE 2 END, c.created_at DESC LIMIT 8`,
  ).map(ticketRow);
  res.json({
    counts: {
      total: counts?.total ?? 0,
      open: counts?.open ?? 0,
      in_review: counts?.in_review ?? 0,
      resolved: counts?.resolved ?? 0,
      urgent: counts?.urgent ?? 0,
      unassigned: counts?.unassigned ?? 0,
    },
    recent,
    me: { id: req.user!.id, name: req.user!.name, role: req.user!.role },
  });
});

router.get('/support/tickets', (req, res) => {
  const status = String(req.query.status ?? '').trim();
  const q = String(req.query.q ?? '').trim().toLowerCase();
  let tickets = all<Record<string, any>>(
    `SELECT c.*, u.name AS account_name, u.email AS account_email, a.name AS assigned_name, o.name AS organization_name,
            (SELECT COUNT(*) FROM complaint_messages m WHERE m.complaint_id = c.id) AS message_count,
            (SELECT MAX(m.created_at) FROM complaint_messages m WHERE m.complaint_id = c.id) AS last_message_at
     FROM complaints c LEFT JOIN users u ON u.id = c.customer_id LEFT JOIN users a ON a.id = c.assigned_to
     LEFT JOIN organizations o ON o.id = c.organization_id
     ORDER BY CASE WHEN c.status = 'OPEN' THEN 0 WHEN c.status = 'IN_REVIEW' THEN 1 ELSE 2 END, c.created_at DESC`,
  ).map(ticketRow);
  if (status && status !== 'all') tickets = tickets.filter((t) => t.status === status);
  if (q) tickets = tickets.filter((t) => `${t.ticket_number} ${t.subject} ${t.name ?? ''} ${t.email ?? ''} ${t.account_name ?? ''}`.toLowerCase().includes(q));
  res.json({ tickets, total: tickets.length });
});

router.get('/support/tickets/:id', (req, res) => {
  const ticket = get<Record<string, any>>(
    `SELECT c.*, u.name AS account_name, u.email AS account_email, a.name AS assigned_name, o.name AS organization_name
     FROM complaints c LEFT JOIN users u ON u.id = c.customer_id LEFT JOIN users a ON a.id = c.assigned_to
     LEFT JOIN organizations o ON o.id = c.organization_id WHERE c.id = ?`,
    String(req.params.id),
  );
  if (!ticket) throw notFound('Ticket not found');
  const messages = all<Record<string, any>>('SELECT * FROM complaint_messages WHERE complaint_id = ? ORDER BY created_at ASC', ticket.id);
  res.json({ ticket: ticketRow(ticket), messages });
});

router.patch('/support/tickets/:id', (req, res) => {
  const body = z
    .object({
      status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED']).optional(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
      resolution: z.string().trim().max(2000).optional().nullable(),
      assign_to_me: z.coerce.boolean().optional(),
    })
    .parse(req.body);
  const ticket = get<Record<string, any>>('SELECT * FROM complaints WHERE id = ?', String(req.params.id));
  if (!ticket) throw notFound('Ticket not found');
  const nextStatus = body.status ?? ticket.status;
  const resolution = body.resolution !== undefined ? body.resolution || null : ticket.resolution;
  if (nextStatus === 'RESOLVED' && !resolution?.trim()) throw badRequest('Add a resolution note before resolving the ticket');
  run(
    'UPDATE complaints SET status = ?, priority = ?, resolution = ?, assigned_to = ?, updated_at = ? WHERE id = ?',
    nextStatus,
    body.priority ?? ticket.priority ?? 'MEDIUM',
    resolution,
    body.assign_to_me ? req.user!.id : ticket.assigned_to,
    nowIso(),
    ticket.id,
  );
  if (ticket.customer_id) {
    notifyUser(ticket.customer_id, {
      title: nextStatus === 'RESOLVED' ? 'Support ticket resolved' : 'Support ticket updated',
      message:
        nextStatus === 'RESOLVED'
          ? `Your ticket "${ticket.subject}" was resolved. ${resolution ?? ''}`.trim()
          : `Your ticket "${ticket.subject}" is now ${nextStatus.replace('_', ' ').toLowerCase()}.`,
      type: nextStatus === 'RESOLVED' ? 'SUCCESS' : 'INFO',
      link: '/notifications',
    });
  }
  recordAudit(req, 'SUPPORT_TICKET_UPDATED', 'complaint', ticket.id, { status: nextStatus, priority: body.priority ?? ticket.priority, assigned_to_me: Boolean(body.assign_to_me) });
  res.json(ticketRow(get('SELECT * FROM complaints WHERE id = ?', ticket.id)));
});

router.post('/support/tickets/:id/messages', (req, res) => {
  const body = z.object({ message: z.string().trim().min(2).max(3000), is_internal: z.coerce.boolean().optional() }).parse(req.body);
  const ticket = get<Record<string, any>>('SELECT * FROM complaints WHERE id = ?', String(req.params.id));
  if (!ticket) throw notFound('Ticket not found');
  const id = newId();
  run(
    `INSERT INTO complaint_messages (id, complaint_id, sender_id, sender_name, sender_role, message, is_internal, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    ticket.id,
    req.user!.id,
    req.user!.name,
    req.user!.role,
    body.message,
    body.is_internal ? 1 : 0,
    nowIso(),
  );
  run('UPDATE complaints SET updated_at = ? WHERE id = ?', nowIso(), ticket.id);
  if (!body.is_internal && ticket.customer_id) {
    notifyUser(ticket.customer_id, {
      title: 'Support replied to your ticket',
      message: body.message.slice(0, 180),
      type: 'INFO',
      link: '/notifications',
    });
  }
  recordAudit(req, 'SUPPORT_MESSAGE_ADDED', 'complaint', ticket.id, { internal: Boolean(body.is_internal) });
  res.status(201).json(get('SELECT * FROM complaint_messages WHERE id = ?', id));
});

// ================================================================ CUSTOMER SUPPORT
router.get('/my-support-tickets', requireAuth, (req, res) => {
  const tickets = all<Record<string, any>>(
    `SELECT c.* FROM complaints c WHERE c.customer_id = ? OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER(?)) ORDER BY c.created_at DESC LIMIT 100`,
    req.user!.id,
    req.user!.email,
  ).map(ticketRow);
  res.json({ tickets });
});

router.get('/my-support-tickets/:id', requireAuth, (req, res) => {
  const ticket = get<Record<string, any>>('SELECT * FROM complaints WHERE id = ?', String(req.params.id));
  if (!ticket || (ticket.customer_id !== req.user!.id && String(ticket.email ?? '').toLowerCase() !== req.user!.email.toLowerCase())) throw notFound('Ticket not found');
  const messages = all('SELECT * FROM complaint_messages WHERE complaint_id = ? AND is_internal = 0 ORDER BY created_at ASC', ticket.id);
  res.json({ ticket: ticketRow(ticket), messages });
});

router.post('/my-support-tickets/:id/messages', requireAuth, (req, res) => {
  const body = z.object({ message: z.string().trim().min(2).max(3000) }).parse(req.body);
  const ticket = get<Record<string, any>>('SELECT * FROM complaints WHERE id = ?', String(req.params.id));
  if (!ticket || (ticket.customer_id !== req.user!.id && String(ticket.email ?? '').toLowerCase() !== req.user!.email.toLowerCase())) throw notFound('Ticket not found');
  const id = newId();
  run(
    `INSERT INTO complaint_messages (id, complaint_id, sender_id, sender_name, sender_role, message, is_internal, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    id,
    ticket.id,
    req.user!.id,
    req.user!.name,
    req.user!.role,
    body.message,
    nowIso(),
  );
  run("UPDATE complaints SET status = CASE WHEN status = 'RESOLVED' THEN 'OPEN' ELSE status END, updated_at = ? WHERE id = ?", nowIso(), ticket.id);
  if (ticket.assigned_to) {
    notifyUser(ticket.assigned_to, {
      title: 'Customer replied to a support ticket',
      message: `${req.user!.name}: ${body.message.slice(0, 160)}`,
      type: 'INFO',
      link: '/support/tickets',
    });
  }
  recordAudit(req, 'SUPPORT_CUSTOMER_MESSAGE', 'complaint', ticket.id, {});
  res.status(201).json(get('SELECT * FROM complaint_messages WHERE id = ?', id));
});

export default router;
