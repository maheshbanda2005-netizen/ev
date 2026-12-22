import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, tx } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { streamInvoicePdf } from '../utils/pdf.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { newId, notifyUser, nowIso, recordAudit } from '../utils/helpers.js';

const router = Router();

function canViewBilling(user: { id: string; role: string }, payment: { user_id?: string }): boolean {
  return user.role === 'super_admin' || (user.role === 'customer' && payment.user_id === user.id);
}

router.get('/payments', requireAuth, (req, res) => {
  const user = req.user!;
  let where = '1 = 1';
  const params: string[] = [];
  if (user.role === 'customer') {
    where += ' AND p.user_id = ?';
    params.push(user.id);
  } else if (user.role !== 'super_admin') {
    throw forbidden('Use your business dashboard for billing records');
  }
  const payments = all<Record<string, any>>(
    `SELECT p.*, i.invoice_number, i.category, i.description, i.subtotal, i.tax, i.total AS invoice_total, i.status AS invoice_status,
            i.organization_id, o.name AS organization_name, sr.reference AS service_reference, sr.service_type,
            cs.energy_kwh, cs.simulated_minutes
     FROM payments p LEFT JOIN invoices i ON i.id = p.invoice_id LEFT JOIN organizations o ON o.id = i.organization_id
     LEFT JOIN service_requests sr ON sr.id = i.service_request_id LEFT JOIN charging_sessions cs ON cs.id = i.charging_session_id
     WHERE ${where} ORDER BY p.created_at DESC LIMIT 300`,
    ...params,
  );
  const invoiceWhere = user.role === 'customer' ? 'WHERE i.customer_id = ?' : '';
  const invoices = all<Record<string, any>>(
    `SELECT i.*, o.name AS organization_name, p.id AS payment_id, p.status AS payment_status, p.method AS payment_method, p.reference AS payment_reference,
            u.name AS customer_name, u.email AS customer_email
     FROM invoices i LEFT JOIN organizations o ON o.id = i.organization_id LEFT JOIN payments p ON p.invoice_id = i.id
     JOIN users u ON u.id = i.customer_id ${invoiceWhere} ORDER BY i.created_at DESC LIMIT 300`,
    ...(user.role === 'customer' ? [user.id] : []),
  );
  res.json({ payments, invoices });
});

const paySchema = z.object({
  invoice_id: z.string().min(1),
  method: z.enum(['UPI', 'Card', 'Net Banking', 'Wallet']).default('UPI'),
});

router.post('/payments/create', requireAuth, requireRole('customer'), (req, res) => {
  const user = req.user!;
  const body = paySchema.parse(req.body);
  const invoice = get<Record<string, any>>('SELECT * FROM invoices WHERE id = ? AND customer_id = ?', body.invoice_id, user.id);
  if (!invoice) throw notFound('Invoice not found');
  if (invoice.status === 'PAID') throw conflict('This invoice has already been paid');
  if (invoice.status !== 'PENDING') throw conflict(`This invoice is ${invoice.status.toLowerCase()} and cannot be paid`);
  const payment = get<Record<string, any>>("SELECT * FROM payments WHERE invoice_id = ? AND status = 'PENDING' ORDER BY created_at DESC LIMIT 1", invoice.id);
  if (!payment) throw conflict('No pending payment record exists for this invoice');
  const now = nowIso();
  const reference = `SIM-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  tx(() => {
    run(
      `UPDATE payments SET status = 'PAID', method = ?, reference = ?, gateway = 'SIMULATED', paid_at = ?, notes = ? WHERE id = ?`,
      body.method,
      reference,
      now,
      'Payment simulated locally – no real money moved. Replace with an India-supported gateway (e.g. Razorpay) after business verification.',
      payment.id,
    );
    run("UPDATE invoices SET status = 'PAID', paid_at = ? WHERE id = ?", now, invoice.id);
  });
  const org = invoice.organization_id
    ? get<{ name: string; created_by: string | null }>('SELECT name, created_by FROM organizations WHERE id = ?', invoice.organization_id)
    : null;
  if (org?.created_by) {
    notifyUser(org.created_by, {
      title: 'Payment received',
      message: `${user.name} paid invoice ${invoice.invoice_number} (INR ${Number(invoice.total).toLocaleString('en-IN')}) via simulated ${body.method}.`,
      type: 'PAYMENT',
      link: org.name ? (invoice.category === 'CHARGING' ? '/operator/sessions' : '/center/invoices') : '/center/invoices',
    });
  }
  notifyUser(user.id, {
    title: 'Payment successful',
    message: `Your payment of INR ${Number(invoice.total).toLocaleString('en-IN')} for invoice ${invoice.invoice_number} was successful (simulated gateway). A receipt is available to download.`,
    type: 'PAYMENT',
    link: invoice.category === 'CHARGING' ? '/customer/charging-history' : '/customer/payments',
  });
  recordAudit(req, 'PAYMENT_COMPLETED', 'payment', payment.id, {
    invoice_id: invoice.id,
    invoice_number: invoice.invoice_number,
    amount: invoice.total,
    method: body.method,
    gateway: 'SIMULATED',
    reference,
  });
  res.json({
    success: true,
    simulated: true,
    payment: get('SELECT * FROM payments WHERE id = ?', payment.id),
    invoice: get('SELECT * FROM invoices WHERE id = ?', invoice.id),
    message: 'Payment recorded using the simulated demo gateway. No real money was moved.',
  });
});

router.get('/payments/:id/receipt', requireAuth, (req, res) => {
  const payment = get<Record<string, any>>('SELECT * FROM payments WHERE id = ?', String(req.params.id));
  if (!payment) throw notFound('Payment not found');
  if (!canViewBilling(req.user!, payment)) throw notFound('Payment not found');
  if (!payment.invoice_id) throw badRequest('Payment is not linked to an invoice');
  const invoice = get<Record<string, any>>('SELECT * FROM invoices WHERE id = ?', payment.invoice_id);
  if (!invoice) throw notFound('Invoice not found');
  const customer = get<{ name: string; email: string; phone: string | null }>('SELECT name, email, phone FROM users WHERE id = ?', invoice.customer_id)!;
  const organization = invoice.organization_id
    ? get<Record<string, any>>('SELECT * FROM organizations WHERE id = ?', invoice.organization_id) ?? null
    : null;
  const center = organization
    ? get<Record<string, any>>("SELECT * FROM service_centers WHERE organization_id = ? LIMIT 1", organization.id) ?? null
    : null;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="receipt-${invoice.invoice_number}.pdf"`);
  streamInvoicePdf(res, {
    invoice,
    payment,
    organization,
    center,
    customer,
    lineItems: [{ description: invoice.description ?? `${invoice.category} charges`, amount: invoice.subtotal }],
  });
});

router.post('/payments/:id/refund', requireAuth, requireRole('super_admin'), (req, res) => {
  const payment = get<Record<string, any>>('SELECT * FROM payments WHERE id = ?', String(req.params.id));
  if (!payment) throw notFound('Payment not found');
  if (payment.status !== 'PAID') throw conflict('Only paid transactions can be refunded');
  const body = z.object({ reason: z.string().trim().min(3).max(500).default('Refund initiated by platform admin') }).parse(req.body ?? {});
  const now = nowIso();
  tx(() => {
    run("UPDATE payments SET status = 'REFUNDED', notes = COALESCE(notes, '') || ? WHERE id = ?", ` Refund: ${body.reason}`, payment.id);
    if (payment.invoice_id) run("UPDATE invoices SET status = 'REFUNDED' WHERE id = ?", payment.invoice_id);
  });
  notifyUser(payment.user_id, {
    title: 'Refund processed (simulated)',
    message: `A refund of INR ${Number(payment.amount).toLocaleString('en-IN')} has been recorded against payment ${payment.reference ?? payment.id.slice(0, 8)}. Gateway refunds are simulated in this prototype.`,
    type: 'PAYMENT',
    link: '/customer/payments',
  });
  recordAudit(req, 'PAYMENT_REFUNDED', 'payment', payment.id, { reason: body.reason, amount: payment.amount });
  res.json({ success: true, payment: get('SELECT * FROM payments WHERE id = ?', payment.id), message: 'Refund recorded (simulated).' });
});

export default router;
