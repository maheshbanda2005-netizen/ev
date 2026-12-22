import { useMemo, useState } from 'react';
import { CreditCard, Download, FileText, ReceiptText, Wallet } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { downloadFile, get, post } from '../../lib/api';
import { formatDate, formatDateTime, inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardTitle, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatCard, StatusBadge, Tabs, TableWrap } from '../../components/ui';
import { DemoBanner } from '../../components/common';
import type { Invoice, Payment } from '../../types';

export default function CustomerPayments() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ payments: Payment[]; invoices: Invoice[] }>('/payments'), []);
  const [tab, setTab] = useState('invoices');
  const [payFor, setPayFor] = useState<Invoice | null>(null);
  const [method, setMethod] = useState('UPI');
  const [busy, setBusy] = useState(false);

  const invoices = data?.invoices ?? [];
  const payments = data?.payments ?? [];
  const totals = useMemo(
    () => ({
      pending: invoices.filter((i) => i.status === 'PENDING').reduce((s, i) => s + Number(i.total), 0),
      paid: invoices.filter((i) => i.status === 'PAID').reduce((s, i) => s + Number(i.total), 0),
      refunded: invoices.filter((i) => i.status === 'REFUNDED').reduce((s, i) => s + Number(i.total), 0),
      count: invoices.length,
    }),
    [invoices],
  );

  const pay = async () => {
    if (!payFor) return;
    setBusy(true);
    try {
      await post('/payments/create', { invoice_id: payFor.id, method });
      toast.success('Payment recorded. A receipt is ready.');
      setPayFor(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not complete the payment.');
    } finally {
      setBusy(false);
    }
  };

  const receipt = async (paymentId: string, invoiceNumber?: string | null) => {
    try {
      await downloadFile(`/payments/${paymentId}/receipt`, `receipt-${invoiceNumber ?? paymentId}.pdf`);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not download the receipt.');
    }
  };

  return (
    <div>
      <PageHeader title="Invoices & payments" subtitle="Service and charging bills, with PDF receipts for paid transactions." />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Invoices" value={totals.count} icon={<ReceiptText size={18} />} />
        <StatCard label="Amount due" value={inr(totals.pending)} sub="Pending payment" icon={<Wallet size={18} />} tone="amber" />
        <StatCard label="Paid" value={inr(totals.paid)} sub="Across all invoices" icon={<CreditCard size={18} />} />
        <StatCard label="Refunded" value={inr(totals.refunded)} sub="Simulated refunds" icon={<Download size={18} />} tone="blue" />
      </div>

      <Tabs
        className="mb-4 max-w-sm"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'invoices', label: 'Invoices', count: invoices.length },
          { value: 'payments', label: 'Transactions', count: payments.length },
        ]}
      />

      {loading ? (
        <PageLoader label="Loading billing records…" />
      ) : error ? (
        <EmptyState title="Could not load billing records" text={error} />
      ) : tab === 'invoices' ? (
        invoices.length === 0 ? (
          <EmptyState icon={<ReceiptText size={22} />} title="No invoices yet" text="Invoices are generated when a service is completed or a charging session ends." />
        ) : (
          <TableWrap>
            <thead>
              <tr><th>Invoice</th><th>Category</th><th>Business</th><th>Amount</th><th>Status</th><th>Created</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td>
                    <p className="font-mono text-[11px] font-bold text-brand-deep">{i.invoice_number}</p>
                    <p className="max-w-[220px] truncate text-[10px] text-brand-muted">{i.description}</p>
                  </td>
                  <td><Badge tone={i.category === 'CHARGING' ? 'blue' : 'green'}>{i.category}</Badge></td>
                  <td className="text-xs">{i.organization_name ?? 'Platform'}</td>
                  <td className="text-xs font-bold">{inr(i.total, 2)}<span className="block text-[10px] font-medium text-brand-muted">incl. {inr(i.tax, 2)} tax</span></td>
                  <td><StatusBadge status={i.status} /></td>
                  <td className="whitespace-nowrap text-[11px] text-brand-muted">{formatDate(i.created_at)}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {i.status === 'PENDING' && <Button size="sm" icon={<CreditCard size={12} />} onClick={() => setPayFor(i)}>Pay</Button>}
                      {i.payment_status === 'PAID' && i.payment_id && <Button size="sm" variant="outline" icon={<Download size={12} />} onClick={() => void receipt(i.payment_id!, i.invoice_number)}>Receipt</Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )
      ) : payments.length === 0 ? (
        <EmptyState icon={<CreditCard size={22} />} title="No transactions yet" text="Payments appear here after you pay an invoice." />
      ) : (
        <TableWrap>
          <thead>
            <tr><th>Date</th><th>Invoice</th><th>Category</th><th>Amount</th><th>Method</th><th>Status</th><th>Gateway reference</th><th>Receipt</th></tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap text-[11px]">{formatDateTime(p.created_at)}</td>
                <td className="font-mono text-[11px]">{p.invoice_number ?? '—'}</td>
                <td>{p.category ? <Badge tone={p.category === 'CHARGING' ? 'blue' : 'green'}>{p.category}</Badge> : '—'}</td>
                <td className="text-xs font-bold">{inr(p.amount, 2)}</td>
                <td className="text-xs">{p.method ?? '—'}</td>
                <td><StatusBadge status={p.status} /></td>
                <td className="font-mono text-[10px] text-brand-muted">{p.reference ?? '—'}<span className="block">{p.gateway}</span></td>
                <td>{p.status === 'PAID' && <Button size="sm" variant="outline" icon={<Download size={12} />} onClick={() => void receipt(p.id, p.invoice_number)}>PDF</Button>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <DemoBanner className="mt-5">
        <strong>Simulated payment gateway.</strong> No real money is charged, no card details are stored, and refunds are recorded locally. This demo uses an 18% illustrative tax on invoices. A real India-supported gateway (e.g. Razorpay) would replace this after business verification.
      </DemoBanner>

      <Card className="mt-5">
        <CardTitle title="How billing works in this demo" icon={<FileText size={18} />} />
        <div className="grid gap-2 text-[13px] leading-relaxed text-brand-muted sm:grid-cols-2">
          <p>• Service invoices are created when a job is completed (or manually by the center at quality check).</p>
          <p>• Charging invoices are created when a simulated charging session is stopped.</p>
          <p>• Paying an invoice marks both the invoice and its payment as PAID with a simulated reference.</p>
          <p>• PDF receipts are generated on the server and downloaded through your authenticated session.</p>
        </div>
      </Card>

      <Modal
        open={Boolean(payFor)}
        onClose={() => setPayFor(null)}
        title="Pay invoice"
        subtitle={payFor ? `${payFor.invoice_number} · ${inr(payFor.total, 2)} · ${payFor.organization_name ?? 'Platform'}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPayFor(null)}>Cancel</Button>
            <Button loading={busy} icon={<CreditCard size={14} />} onClick={() => void pay()}>Pay {payFor ? inr(payFor.total, 2) : ''}</Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Payment method">
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {['UPI', 'Card', 'Net Banking', 'Wallet'].map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Field>
          {payFor && (
            <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-sm">
              <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{inr(payFor.subtotal, 2)}</span></div>
              <div className="flex justify-between"><span className="text-brand-muted">Tax (18%)</span><span>{inr(payFor.tax, 2)}</span></div>
              <div className="mt-1 flex justify-between border-t border-brand-line pt-1 font-extrabold text-brand-deep"><span>Total</span><span>{inr(payFor.total, 2)}</span></div>
            </div>
          )}
          <p className="text-xs leading-relaxed text-brand-muted">This is a simulated gateway. Nothing is charged. Do not enter real card data anywhere in this demo.</p>
        </div>
      </Modal>
    </div>
  );
}
