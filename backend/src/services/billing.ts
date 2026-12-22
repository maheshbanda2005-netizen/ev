import { get, run } from '../db/database.js';
import { TAX_RATE, makeInvoiceNumber, newId, notifyUser, nowIso, round2 } from '../utils/helpers.js';

export interface InvoiceRow {
  id: string;
  invoice_number: string;
  customer_id: string;
  organization_id: string | null;
  service_request_id: string | null;
  charging_session_id: string | null;
  category: 'SERVICE' | 'CHARGING';
  description: string | null;
  subtotal: number;
  tax: number;
  total: number;
  status: 'PENDING' | 'PAID' | 'REFUNDED' | 'CANCELLED';
  notes: string | null;
  due_date: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface PaymentRow {
  id: string;
  user_id: string;
  invoice_id: string | null;
  amount: number;
  type: 'SERVICE' | 'CHARGING';
  status: 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED';
  method: string | null;
  reference: string | null;
  gateway: string;
  notes: string | null;
  created_at: string;
  paid_at: string | null;
}

export function createServiceInvoice(params: {
  customerId: string;
  organizationId: string;
  serviceRequestId: string;
  subtotal: number;
  description: string;
  notes?: string | null;
  dueDate?: string | null;
}): { invoice: InvoiceRow; payment: PaymentRow } {
  const now = nowIso();
  const invoiceId = newId();
  const paymentId = newId();
  const subtotal = round2(params.subtotal);
  const tax = round2(subtotal * TAX_RATE);
  const total = round2(subtotal + tax);
  const invoiceNumber = makeInvoiceNumber('SERVICE');
  const dueDate = params.dueDate ?? new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  run(
    `INSERT INTO invoices (id, invoice_number, customer_id, organization_id, service_request_id, category, description, subtotal, tax, total, status, notes, due_date, created_at)
     VALUES (?, ?, ?, ?, ?, 'SERVICE', ?, ?, ?, ?, 'PENDING', ?, ?, ?)`,
    invoiceId,
    invoiceNumber,
    params.customerId,
    params.organizationId,
    params.serviceRequestId,
    params.description,
    subtotal,
    tax,
    total,
    params.notes ?? null,
    dueDate,
    now,
  );
  run(
    `INSERT INTO payments (id, user_id, invoice_id, amount, type, status, gateway, created_at)
     VALUES (?, ?, ?, ?, 'SERVICE', 'PENDING', 'SIMULATED', ?)`,
    paymentId,
    params.customerId,
    invoiceId,
    total,
    now,
  );
  notifyUser(params.customerId, {
    title: 'Service invoice ready',
    message: `Invoice ${invoiceNumber} for INR ${total.toLocaleString('en-IN')} is ready. You can review it and pay securely from Payments.`,
    type: 'PAYMENT',
    link: '/customer/payments',
  });
  return {
    invoice: get<InvoiceRow>('SELECT * FROM invoices WHERE id = ?', invoiceId)!,
    payment: get<PaymentRow>('SELECT * FROM payments WHERE id = ?', paymentId)!,
  };
}

export function createChargingInvoice(params: {
  customerId: string;
  organizationId: string | null;
  sessionId: string;
  subtotal: number;
  description: string;
  notes?: string | null;
}): { invoice: InvoiceRow; payment: PaymentRow } {
  const now = nowIso();
  const invoiceId = newId();
  const paymentId = newId();
  const subtotal = round2(params.subtotal);
  const tax = round2(subtotal * TAX_RATE);
  const total = round2(subtotal + tax);
  const invoiceNumber = makeInvoiceNumber('CHARGING');
  run(
    `INSERT INTO invoices (id, invoice_number, customer_id, organization_id, charging_session_id, category, description, subtotal, tax, total, status, notes, due_date, created_at)
     VALUES (?, ?, ?, ?, ?, 'CHARGING', ?, ?, ?, ?, 'PENDING', ?, ?, ?)`,
    invoiceId,
    invoiceNumber,
    params.customerId,
    params.organizationId,
    params.sessionId,
    params.description,
    subtotal,
    tax,
    total,
    params.notes ?? null,
    now.slice(0, 10),
    now,
  );
  run(
    `UPDATE charging_sessions SET invoice_id = ?, amount = ? WHERE id = ?`,
    invoiceId,
    total,
    params.sessionId,
  );
  run(
    `INSERT INTO payments (id, user_id, invoice_id, amount, type, status, gateway, created_at)
     VALUES (?, ?, ?, ?, 'CHARGING', 'PENDING', 'SIMULATED', ?)`,
    paymentId,
    params.customerId,
    invoiceId,
    total,
    now,
  );
  return {
    invoice: get<InvoiceRow>('SELECT * FROM invoices WHERE id = ?', invoiceId)!,
    payment: get<PaymentRow>('SELECT * FROM payments WHERE id = ?', paymentId)!,
  };
}
