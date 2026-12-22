import { useState } from 'react';
import { CreditCard, IndianRupee, ReceiptText, RotateCcw, Wallet } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDateTime, inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatCard, StatusBadge, TextArea, TableWrap } from '../../components/ui';

export default function AdminTransactions() {
  const toast = useToast();
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const { data, loading, error, reload } = useApi(() => get<any>(`/admin/transactions?type=${type}&status=${status}&category=${category}`), [type, status, category]);
  const [refund, setRefund] = useState<any | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const transactions = data?.transactions ?? [];
  const summary = data?.summary ?? { paid_service: 0, paid_charging: 0, pending: 0, refunded: 0, paid_count: 0 };

  const doRefund = async () => {
    if (!refund) return;
    setBusy(true);
    try {
      await post(`/payments/${refund.id}/refund`, { reason: reason.trim() });
      toast.success('Refund recorded (simulated).');
      setRefund(null);
      setReason('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not record the refund.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Transactions" subtitle="Service and charging payments across the platform. Refunds are recorded on the simulated gateway." />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Service collected" value={inr(summary.paid_service)} icon={<IndianRupee size={18} />} />
        <StatCard label="Charging collected" value={inr(summary.paid_charging)} icon={<CreditCard size={18} />} tone="blue" />
        <StatCard label="Pending" value={inr(summary.pending)} icon={<Wallet size={18} />} tone="amber" />
        <StatCard label="Refunded" value={inr(summary.refunded)} sub={`${summary.paid_count} paid transaction(s)`} icon={<RotateCcw size={18} />} tone="red" />
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:max-w-xl">
        <Select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All payment types</option>
          <option value="SERVICE">Service</option>
          <option value="CHARGING">Charging</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Any status</option>
          {['PAID', 'PENDING', 'REFUNDED', 'FAILED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">Any invoice category</option>
          <option value="SERVICE">Service invoice</option>
          <option value="CHARGING">Charging invoice</option>
        </Select>
      </div>

      {loading ? (
        <PageLoader label="Loading transactions…" />
      ) : error ? (
        <EmptyState title="Could not load transactions" text={error} />
      ) : transactions.length === 0 ? (
        <EmptyState icon={<ReceiptText size={22} />} title="No transactions match those filters" />
      ) : (
        <TableWrap>
          <thead><tr><th>Date</th><th>Customer</th><th>Invoice</th><th>Category</th><th>Business</th><th>Amount</th><th>Method / reference</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {transactions.map((t: any) => (
              <tr key={t.id}>
                <td className="whitespace-nowrap text-[11px]">{formatDateTime(t.created_at)}{t.paid_at && <span className="block text-[10px] text-brand-muted">paid {formatDateTime(t.paid_at)}</span>}</td>
                <td><p className="text-xs font-semibold">{t.customer_name}</p><p className="text-[10px] text-brand-muted">{t.customer_email}</p></td>
                <td className="font-mono text-[10px]">{t.invoice_number ?? '—'}{t.invoice_status && <span className="mt-1 block"><StatusBadge status={t.invoice_status} /></span>}</td>
                <td>{t.category ? <Badge tone={t.category === 'CHARGING' ? 'blue' : 'green'}>{t.category}</Badge> : '—'}</td>
                <td className="text-[11px]">{t.organization_name ?? 'Platform'}</td>
                <td className="text-xs font-bold">{inr(t.amount, 2)}</td>
                <td className="text-[11px]">{t.method ?? '—'}<span className="block font-mono text-[9px] text-brand-muted">{t.reference ?? ''} · {t.gateway}</span></td>
                <td><StatusBadge status={t.status} /></td>
                <td>{t.status === 'PAID' ? <Button size="sm" variant="outline" icon={<RotateCcw size={11} />} onClick={() => { setRefund(t); setReason(''); }}>Refund</Button> : <span className="text-[10px] text-brand-muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">All payments were processed by the simulated demo gateway. No real money moved. Refunds update both the payment and its invoice status.</p>

      <Modal
        open={Boolean(refund)}
        onClose={() => setRefund(null)}
        title="Record a refund"
        subtitle={refund ? `${refund.invoice_number ?? refund.id.slice(0, 8)} · ${refund.customer_name} · ${inr(refund.amount, 2)}` : undefined}
        footer={<><Button variant="ghost" onClick={() => setRefund(null)}>Cancel</Button><Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => void doRefund()}>Record refund</Button></>}
      >
        <div className="grid gap-3">
          <Field label="Reason" required hint="Stored on the payment record and shown to the customer.">
            <TextArea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Duplicate charging invoice for the same session." />
          </Field>
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">This is a simulated refund: the records are updated locally and no money is returned through a real gateway.</p>
        </div>
      </Modal>
    </div>
  );
}
