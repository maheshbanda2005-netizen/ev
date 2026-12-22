import { useState, type FormEvent } from 'react';
import { IndianRupee, Plus, ReceiptText, Wallet } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatCard, StatusBadge, TextArea, TextInput, TableWrap } from '../../components/ui';

export default function CenterInvoices() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ invoices: any[]; summary: { paid: number; pending: number } }>('/center/invoices'), []);
  const [open, setOpen] = useState(false);
  const [eligible, setEligible] = useState<any[]>([]);
  const [form, setForm] = useState({ service_request_id: '', amount: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [loadingEligible, setLoadingEligible] = useState(false);

  const invoices = data?.invoices ?? [];
  const summary = data?.summary ?? { paid: 0, pending: 0 };

  const openGenerate = async () => {
    setOpen(true);
    setLoadingEligible(true);
    try {
      const res = await get<{ requests: any[] }>('/service-requests');
      setEligible(
        res.requests.filter(
          (r) => ['QUALITY_CHECK', 'COMPLETED'].includes(r.status) && Number(r.invoice_count ?? 0) === 0,
        ),
      );
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not load eligible service requests.');
    } finally {
      setLoadingEligible(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post('/center/invoices', {
        service_request_id: form.service_request_id,
        amount: form.amount ? Number(form.amount) : undefined,
        notes: form.notes.trim() || undefined,
      });
      toast.success('Invoice generated.');
      setOpen(false);
      setForm({ service_request_id: '', amount: '', notes: '' });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not generate the invoice.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Invoices" subtitle="Service billing for your center. Customers pay from their dashboard." actions={<Button icon={<Plus size={15} />} onClick={() => void openGenerate()}>Generate invoice</Button>} />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Collected" value={inr(summary.paid)} icon={<IndianRupee size={18} />} />
        <StatCard label="Pending" value={inr(summary.pending)} icon={<Wallet size={18} />} tone="amber" />
        <StatCard label="Invoices" value={invoices.length} icon={<ReceiptText size={18} />} tone="blue" />
      </div>

      {loading ? (
        <PageLoader label="Loading invoices…" />
      ) : error ? (
        <EmptyState title="Could not load invoices" text={error} />
      ) : invoices.length === 0 ? (
        <EmptyState icon={<ReceiptText size={22} />} title="No service invoices yet" text="Complete a job or generate an invoice at quality-check stage." action={<Button onClick={() => void openGenerate()}>Generate invoice</Button>} />
      ) : (
        <TableWrap>
          <thead><tr><th>Invoice</th><th>Customer</th><th>Service</th><th>Amount</th><th>Status</th><th>Payment</th><th>Created</th></tr></thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td className="font-mono text-[11px] font-bold">{i.invoice_number}<span className="block text-[10px] font-normal text-brand-muted">{i.category}</span></td>
                <td><p className="text-xs font-semibold">{i.customer_name}</p><p className="text-[10px] text-brand-muted">{i.customer_email}</p></td>
                <td className="text-[11px]">{i.service_type ?? '—'}<span className="block text-[10px] text-brand-muted">{i.reference ?? ''}</span></td>
                <td className="text-xs font-bold">{inr(i.total, 2)}<span className="block text-[10px] font-medium text-brand-muted">incl. {inr(i.tax, 2)} tax</span></td>
                <td><StatusBadge status={i.status} /></td>
                <td>
                  {i.payment_status ? (
                    <span className="flex flex-col gap-1"><StatusBadge status={i.payment_status} />{i.payment_method && <span className="text-[10px] text-brand-muted">{i.payment_method}</span>}</span>
                  ) : (
                    <span className="text-[11px] text-brand-muted">No payment</span>
                  )}
                  {i.payment_reference && <span className="mt-0.5 block font-mono text-[9px] text-brand-muted">{i.payment_reference}</span>}
                </td>
                <td className="whitespace-nowrap text-[11px] text-brand-muted">{formatDate(i.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">An illustrative 18% tax is applied. Payments are simulated; the platform records the transaction and the customer receives a PDF receipt.</p>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Generate a service invoice"
        subtitle="For jobs at quality-check or completed without an invoice."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="invoice-form" type="submit" loading={busy} disabled={!form.service_request_id}>Generate</Button></>}
      >
        <form id="invoice-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Service request" required>
            <Select value={form.service_request_id} onChange={(e) => setForm({ ...form, service_request_id: e.target.value })} required>
              <option value="">{loadingEligible ? 'Loading…' : eligible.length === 0 ? 'No eligible requests' : 'Select a request'}</option>
              {eligible.map((r) => <option key={r.id} value={r.id}>{r.reference} · {r.customer_name} · {r.service_type} · {r.status}</option>)}
            </Select>
          </Field>
          {eligible.length === 0 && !loadingEligible && <p className="text-xs text-brand-muted">Jobs need to reach quality check or completion, and must not already have an invoice.</p>}
          <Field label="Amount before tax (₹)" hint="Leave blank to use final cost or base price + repairs."><TextInput type="number" min={0} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="Notes"><TextArea rows={2} maxLength={600} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <Badge tone="amber">Illustrative 18% tax is added to the total</Badge>
        </form>
      </Modal>
    </div>
  );
}
