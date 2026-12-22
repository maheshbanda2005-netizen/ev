import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { IndianRupee, Plus, Send, Trash2, Wrench } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, TableWrap, TextArea, TextInput, Tabs } from '../../components/ui';

interface Quote {
  id: string;
  service_request_id: string;
  version: number;
  items: Array<{ description: string; type: string; quantity: number; unit_price: number }>;
  labour_charge: number;
  parts_charge: number;
  tax: number;
  total: number;
  notes: string | null;
  status: string;
  created_at: string;
  sent_at: string | null;
  responded_at: string | null;
  response_note: string | null;
  reference?: string;
  request_status?: string;
  service_type?: string;
  customer_name?: string;
  customer_email?: string;
  brand?: string;
  model?: string;
  registration_number?: string;
}

interface ItemDraft {
  description: string;
  type: string;
  quantity: string;
  unit_price: string;
}

const emptyItem = (): ItemDraft => ({ description: '', type: 'service', quantity: '1', unit_price: '' });

export default function CenterQuotations() {
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const { data, loading, error, reload } = useApi(() => get<{ quotations: Quote[] }>(`/provider/quotations?status=${tab}`), [tab]);
  const [open, setOpen] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<Quote | null>(null);
  const [form, setForm] = useState({
    service_request_id: '',
    labour_charge: '0',
    parts_charge: '0',
    notes: '',
    send: true,
    items: [emptyItem()] as ItemDraft[],
  });

  const quotes = data?.quotations ?? [];
  const itemsTotal = form.items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);
  const subtotal = itemsTotal + Number(form.labour_charge || 0) + Number(form.parts_charge || 0);
  const tax = Math.round(subtotal * 0.18 * 100) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;

  const openCreate = async () => {
    setOpen(true);
    setLoadingRequests(true);
    try {
      const res = await get<{ requests: any[] }>('/service-requests?status=ACTIVE');
      setRequests(res.requests);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not load active requests.');
    } finally {
      setLoadingRequests(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post('/provider/quotations', {
        service_request_id: form.service_request_id,
        items: form.items
          .filter((i) => i.description.trim())
          .map((i) => ({ description: i.description.trim(), type: i.type, quantity: Number(i.quantity || 1), unit_price: Number(i.unit_price || 0) })),
        labour_charge: Number(form.labour_charge || 0),
        parts_charge: Number(form.parts_charge || 0),
        notes: form.notes.trim() || null,
        send: form.send,
      });
      toast.success(form.send ? 'Quotation sent to the customer.' : 'Draft quotation saved.');
      setOpen(false);
      setForm({ service_request_id: '', labour_charge: '0', parts_charge: '0', notes: '', send: true, items: [emptyItem()] });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not create the quotation.');
    } finally {
      setBusy(false);
    }
  };

  const sendDraft = async (q: Quote) => {
    try {
      await post(`/provider/quotations/${q.id}/send`);
      toast.success('Quotation sent.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not send the quotation.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Quotations"
        subtitle="Written estimates for repairs: line items, labour, parts, tax and customer approval."
        actions={<Button icon={<Plus size={15} />} onClick={() => void openCreate()}>New quotation</Button>}
      />

      <Tabs
        className="mb-4 max-w-xl"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'DRAFT', label: 'Drafts' },
          { value: 'SENT', label: 'Awaiting customer' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
        ]}
      />

      {loading ? (
        <PageLoader label="Loading quotations…" />
      ) : error ? (
        <EmptyState title="Could not load quotations" text={error} />
      ) : quotes.length === 0 ? (
        <EmptyState icon={<IndianRupee size={22} />} title="No quotations in this tab" text="Create an estimate after diagnosing a customer's vehicle." action={<Button onClick={() => void openCreate()} icon={<Plus size={14} />}>New quotation</Button>} />
      ) : (
        <TableWrap>
          <thead><tr><th>Request</th><th>Customer / vehicle</th><th>Version</th><th>Total</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead>
          <tbody>
            {quotes.map((q) => (
              <tr key={q.id}>
                <td><p className="font-mono text-[11px] font-bold">{q.reference ?? q.service_request_id.slice(0, 8)}</p><p className="text-[10px] text-brand-muted">{q.service_type}</p></td>
                <td><p className="text-xs font-semibold">{q.customer_name}</p><p className="text-[10px] text-brand-muted">{q.brand} {q.model} · {q.registration_number}</p></td>
                <td><Badge tone="gray">v{q.version}</Badge></td>
                <td className="text-xs font-bold">{inr(q.total, 2)}<span className="block text-[10px] font-medium text-brand-muted">{q.items.length} line item(s) + tax</span></td>
                <td><StatusBadge status={q.status} />{q.response_note && <span className="mt-1 block max-w-[180px] truncate text-[10px] text-brand-muted" title={q.response_note}>{q.response_note}</span>}</td>
                <td className="whitespace-nowrap text-[11px] text-brand-muted">{formatDate(q.created_at)}</td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setView(q)}>View</Button>
                    {q.status === 'DRAFT' && <Button size="sm" icon={<Send size={11} />} onClick={() => void sendDraft(q)}>Send</Button>}
                    <Link to={`/center/requests/${q.service_request_id}`} className="btn btn-outline btn-sm no-underline">Request</Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">A sent quotation is superseded when you create a revised version. The customer approves or rejects it from their booking page; approval moves the request to repair-approved when it is awaiting a decision. Tax is illustrative at 18%.</p>

      {/* ---------------------------------------------------------------- create */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create a quotation"
        subtitle="The customer receives it in their booking timeline."
        wide
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="quote-form" type="submit" loading={busy} icon={<IndianRupee size={14} />}>{form.send ? 'Create & send' : 'Save draft'}</Button></>}
      >
        <form id="quote-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Service request" required>
            <Select value={form.service_request_id} onChange={(e) => setForm({ ...form, service_request_id: e.target.value })} required>
              <option value="">{loadingRequests ? 'Loading…' : 'Select an active request'}</option>
              {requests.map((r) => <option key={r.id} value={r.id}>{r.reference} · {r.customer_name} · {r.brand} {r.model} · {r.status}</option>)}
            </Select>
          </Field>
          {requests.length === 0 && !loadingRequests && <Alert tone="warning" title="No active requests">Accept a booking first, then create its quotation.</Alert>}

          <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-brand-deep">Line items</p>
              <Button size="sm" variant="outline" icon={<Plus size={12} />} onClick={() => setForm({ ...form, items: [...form.items, emptyItem()] })}>Add item</Button>
            </div>
            <div className="mt-2 grid gap-2">
              {form.items.map((item, i) => (
                <div key={i} className="grid gap-2 rounded-lg border border-brand-line bg-white p-2.5 sm:grid-cols-[1.5fr_0.7fr_0.5fr_0.7fr_auto]">
                  <TextInput value={item.description} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} placeholder="Description" />
                  <Select value={item.type} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)) })}>
                    <option value="service">Service</option><option value="labour">Labour</option><option value="part">Part</option><option value="other">Other</option>
                  </Select>
                  <TextInput type="number" min={0.01} step="0.01" value={item.quantity} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)) })} placeholder="Qty" />
                  <TextInput type="number" min={0} step="0.01" value={item.unit_price} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, unit_price: e.target.value } : x)) })} placeholder="Unit ₹" />
                  <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, items: form.items.length > 1 ? form.items.filter((_, j) => j !== i) : [emptyItem()] })}><Trash2 size={13} /></Button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Additional labour charge (₹)"><TextInput type="number" min={0} step="0.01" value={form.labour_charge} onChange={(e) => setForm({ ...form, labour_charge: e.target.value })} /></Field>
            <Field label="Additional parts charge (₹)"><TextInput type="number" min={0} step="0.01" value={form.parts_charge} onChange={(e) => setForm({ ...form, parts_charge: e.target.value })} /></Field>
          </div>
          <Field label="Notes for the customer"><TextArea rows={2} maxLength={1500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Validity, assumptions, what happens if more faults are found…" /></Field>

          <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5 text-sm">
            <div className="flex justify-between"><span className="text-brand-muted">Line items</span><span>{inr(itemsTotal, 2)}</span></div>
            <div className="flex justify-between"><span className="text-brand-muted">Labour + parts</span><span>{inr(Number(form.labour_charge || 0) + Number(form.parts_charge || 0), 2)}</span></div>
            <div className="flex justify-between"><span className="text-brand-muted">Tax (18%, illustrative)</span><span>{inr(tax, 2)}</span></div>
            <div className="mt-1 flex justify-between border-t border-brand-line pt-1.5 font-extrabold text-brand-deep"><span>Total</span><span>{inr(total, 2)}</span></div>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-brand-deep">
            <input type="checkbox" className="h-4 w-4 accent-[#2563EB]" checked={form.send} onChange={(e) => setForm({ ...form, send: e.target.checked })} />
            Send to the customer immediately (otherwise it stays a draft)
          </label>
        </form>
      </Modal>

      {/* ---------------------------------------------------------------- view */}
      <Modal open={Boolean(view)} onClose={() => setView(null)} title={view ? `Quotation v${view.version}` : ''} subtitle={view ? `${view.reference} · ${view.customer_name} · ${view.brand} ${view.model}` : undefined} wide footer={<Button variant="ghost" onClick={() => setView(null)}>Close</Button>}>
        {view && (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={view.status} /><Badge tone="gray">{view.service_type}</Badge><span className="text-[11px] text-brand-muted">created {formatDate(view.created_at)}</span></div>
            <TableWrap>
              <thead><tr><th>Description</th><th>Type</th><th>Qty</th><th>Unit</th><th>Amount</th></tr></thead>
              <tbody>
                {view.items.map((i, n) => (
                  <tr key={n}><td className="text-xs">{i.description}</td><td className="text-[11px]">{i.type}</td><td className="text-xs">{i.quantity}</td><td className="text-xs">{inr(i.unit_price, 2)}</td><td className="text-xs font-semibold">{inr(Number(i.quantity) * Number(i.unit_price), 2)}</td></tr>
                ))}
              </tbody>
            </TableWrap>
            <div className="ml-auto grid w-full max-w-xs gap-1 text-sm">
              <div className="flex justify-between"><span className="text-brand-muted">Labour charge</span><span>{inr(view.labour_charge, 2)}</span></div>
              <div className="flex justify-between"><span className="text-brand-muted">Parts charge</span><span>{inr(view.parts_charge, 2)}</span></div>
              <div className="flex justify-between"><span className="text-brand-muted">Tax</span><span>{inr(view.tax, 2)}</span></div>
              <div className="flex justify-between border-t border-brand-line pt-1 font-extrabold text-brand-deep"><span>Total</span><span>{inr(view.total, 2)}</span></div>
            </div>
            {view.notes && <p className="rounded-xl border border-brand-line bg-[#fafcfb] px-3.5 py-2.5 text-[13px] leading-relaxed text-brand-muted">{view.notes}</p>}
            {view.response_note && <Alert tone={view.status === 'APPROVED' ? 'success' : 'warning'} title={`Customer ${view.status === 'APPROVED' ? 'approved' : 'rejected'} this quotation`}>{view.response_note}</Alert>}
          </div>
        )}
      </Modal>
    </div>
  );
}
