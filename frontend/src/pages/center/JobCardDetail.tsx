import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ClipboardList, IndianRupee, Package, ReceiptText, Wrench } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch, post } from '../../lib/api';
import { formatDate, formatDateTime, inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Button, Card, CardTitle, EmptyState, Field, KeyValue, PageHeader, PageLoader, StatusBadge, TextArea, TextInput, WorkflowStepper } from '../../components/ui';
import { AiDisclaimer } from '../../components/common';
import type { ServiceRequestDetail } from '../../types';

interface PageData {
  job: any;
  detail: ServiceRequestDetail;
}

export default function CenterJobCardDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<PageData>(async () => {
    const jobs = await get<{ jobs: any[] }>('/center/job-cards?filter=all');
    const job = jobs.jobs.find((j) => j.id === id);
    if (!job) throw new Error('Job card not found in your service center.');
    const detail = await get<ServiceRequestDetail>(`/service-requests/${job.request_id}`);
    return { job, detail };
  }, [id]);

  const [repair, setRepair] = useState({ repair_type: '', description: '', parts_used: '', cost: '' });
  const [repairBusy, setRepairBusy] = useState(false);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  if (loading) return <PageLoader label="Loading job card…" />;
  if (error || !data) {
    return (
      <div>
        <PageHeader title="Job card" actions={<Link to="/center/job-cards" className="btn btn-outline btn-sm no-underline"><ArrowLeft size={14} /> All job cards</Link>} />
        <Alert tone="danger" title="Could not open this job card">{error ?? 'It may belong to another business.'}</Alert>
      </div>
    );
  }

  const { job, detail } = data;
  const jobCard = detail.job as any;
  const request = detail.request;
  const closed = ['COMPLETED', 'CANCELLED', 'REJECTED'].includes(request.status);

  const addRepair = async (e: FormEvent) => {
    e.preventDefault();
    setRepairBusy(true);
    try {
      await post(`/center/job-cards/${job.id}/repairs`, {
        repair_type: repair.repair_type.trim(),
        description: repair.description.trim() || undefined,
        parts_used: repair.parts_used ? repair.parts_used.split(',').map((s) => s.trim()).filter(Boolean) : [],
        cost: Number(repair.cost || 0),
      });
      toast.success('Repair record added.');
      setRepair({ repair_type: '', description: '', parts_used: '', cost: '' });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not add the repair.');
    } finally {
      setRepairBusy(false);
    }
  };

  const issuePart = async (partId: string, status: 'FULFILLED' | 'REJECTED') => {
    try {
      await patch(`/center/spare-part-requests/${partId}`, { status });
      toast.success(status === 'FULFILLED' ? 'Spare part issued from inventory.' : 'Spare part request rejected.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the request.');
    }
  };

  const generateInvoice = async () => {
    setInvoiceBusy(true);
    try {
      await post('/center/invoices', { service_request_id: request.id });
      toast.success('Invoice generated for the customer.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not generate the invoice.');
    } finally {
      setInvoiceBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={`Job card · ${request.service_type}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{request.reference}</span> · updated {formatDateTime(job.updated_at)}</span>}
        actions={<><Link to="/center/job-cards" className="btn btn-ghost btn-sm no-underline"><ArrowLeft size={14} /> Job cards</Link><Link to={`/center/requests/${request.id}`} className="btn btn-outline btn-sm no-underline">Service request</Link><StatusBadge status={request.status} /></>}
      />

      <WorkflowStepper status={request.status} className="mb-5" />

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Job & customer" icon={<ClipboardList size={18} />} action={<StatusBadge status={job.job_status} />} />
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
              <KeyValue label="Customer">{job.customer_name}</KeyValue>
              <KeyValue label="Email">{job.customer_email}</KeyValue>
              <KeyValue label="Phone">{job.customer_phone ?? '—'}</KeyValue>
              <KeyValue label="Vehicle">{job.brand} {job.model}</KeyValue>
              <KeyValue label="Registration">{job.registration_number}</KeyValue>
              <KeyValue label="Technician">{job.technician_name ?? 'Unassigned'}</KeyValue>
              <KeyValue label="Appointment">{job.preferred_date ? `${formatDate(job.preferred_date)} · ${job.time_slot}` : '—'}</KeyValue>
              <KeyValue label="Estimated">{job.estimated_cost != null ? inr(job.estimated_cost) : '—'}</KeyValue>
              <KeyValue label="Final cost">{job.final_cost != null ? inr(job.final_cost) : 'Not finalised'}</KeyValue>
            </dl>
            {job.description && <p className="mt-3 rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3 text-sm leading-relaxed text-[#3a4c46]">{job.description}</p>}
          </Card>

          {jobCard && (
            <Card>
              <CardTitle title="Inspection & repair notes" subtitle="Written by the technician" icon={<Wrench size={18} />} />
              <div className="grid gap-3">
                {[
                  { label: 'Inspection notes', value: jobCard.inspection_notes },
                  { label: 'Diagnosis', value: jobCard.diagnosis },
                  { label: 'Repair notes', value: jobCard.repair_notes },
                  { label: 'Final report', value: jobCard.final_report },
                ].map((b) => (
                  <div key={b.label} className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{b.label}</p>
                    <p className="mt-1 text-sm leading-relaxed text-[#3a4c46]">{b.value || <span className="text-brand-muted">Not recorded.</span>}</p>
                  </div>
                ))}
                {Array.isArray(jobCard.checklist) && jobCard.checklist.length > 0 && (
                  <div className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Inspection checklist</p>
                    <ul className="mt-1.5 grid gap-1">
                      {jobCard.checklist.map((c: any) => (
                        <li key={c.id} className="flex items-start gap-2 text-xs">
                          <CheckCircle2 size={13} className={c.checked ? 'mt-0.5 text-brand-primary' : 'mt-0.5 text-[#c8d4d0]'} />
                          <span className={c.checked ? 'text-brand-deep' : 'text-brand-muted'}>{c.label}{c.note ? ` · ${c.note}` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {Array.isArray(jobCard.photos) && jobCard.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {jobCard.photos.map((url: string) => <a key={url} href={url} target="_blank" rel="noreferrer" className="h-20 w-20 overflow-hidden rounded-xl border border-brand-line"><img src={url} alt="Job documentation" className="h-full w-full object-cover" /></a>)}
                  </div>
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardTitle title="Repair records" subtitle="Parts and labour recorded on this job" icon={<Wrench size={18} />} />
            {Array.isArray(jobCard?.repairs) && jobCard.repairs.length > 0 ? (
              <ul className="grid gap-2">
                {jobCard.repairs.map((r: any) => (
                  <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-brand-line px-3.5 py-2.5">
                    <div>
                      <p className="text-sm font-bold text-brand-deep">{r.repair_type}</p>
                      {r.description && <p className="text-xs text-brand-muted">{r.description}</p>}
                      {Array.isArray(r.parts_used) && r.parts_used.length > 0 && <p className="mt-0.5 text-[10px] text-brand-muted">Parts: {r.parts_used.join(', ')}</p>}
                      <p className="text-[10px] text-brand-muted">{formatDateTime(r.created_at)}</p>
                    </div>
                    <span className="text-sm font-extrabold text-brand-deep">{inr(r.cost)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-brand-muted">No repair records yet.</p>
            )}

            {!closed && (
              <form className="mt-4 grid gap-3 rounded-xl border border-brand-line bg-[#fafcfb] p-4" onSubmit={addRepair}>
                <p className="text-sm font-bold text-brand-deep">Add a repair record</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Repair type" required><TextInput value={repair.repair_type} onChange={(e) => setRepair({ ...repair, repair_type: e.target.value })} required minLength={2} placeholder="e.g. Cell balancing" /></Field>
                  <Field label="Cost (₹)" required><TextInput type="number" min={0} step="0.01" value={repair.cost} onChange={(e) => setRepair({ ...repair, cost: e.target.value })} required /></Field>
                </div>
                <Field label="Description"><TextArea rows={2} value={repair.description} onChange={(e) => setRepair({ ...repair, description: e.target.value })} /></Field>
                <Field label="Parts used" hint="Comma-separated">
                  <TextInput value={repair.parts_used} onChange={(e) => setRepair({ ...repair, parts_used: e.target.value })} placeholder="BMS module, cooling hose" />
                </Field>
                <div className="flex justify-end"><Button type="submit" loading={repairBusy} icon={<Wrench size={14} />}>Add repair</Button></div>
              </form>
            )}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Spare part requests" icon={<Package size={18} />} />
            {Array.isArray(jobCard?.part_requests) && jobCard.part_requests.length > 0 ? (
              <ul className="grid gap-2">
                {jobCard.part_requests.map((p: any) => (
                  <li key={p.id} className="rounded-xl border border-brand-line px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-brand-deep">{p.quantity} × {p.part_name}</p>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="text-[10px] text-brand-muted">Requested by {p.requested_by_name ?? 'technician'} · {formatDate(p.created_at)}</p>
                    {p.notes && <p className="mt-1 text-xs text-brand-muted">{p.notes}</p>}
                    {p.status === 'REQUESTED' && (
                      <div className="mt-2 flex gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => void issuePart(p.id, 'FULFILLED')}>Issue from stock</Button>
                        <Button size="sm" variant="ghost" onClick={() => void issuePart(p.id, 'REJECTED')}>Reject</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-brand-muted">No spare part requests for this job.</p>
            )}
            <p className="mt-2 text-[11px] text-brand-muted">Issuing a part deducts it from your inventory (by matching part name). Add stock first if needed.</p>
          </Card>

          <Card>
            <CardTitle title="Invoice" icon={<ReceiptText size={18} />} />
            {detail.invoice ? (
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold">{detail.invoice.invoice_number}</span>
                  <StatusBadge status={detail.invoice.status} />
                </div>
                <div className="mt-1.5 grid gap-1 text-xs">
                  <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{inr(detail.invoice.subtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-brand-muted">Tax</span><span>{inr(detail.invoice.tax)}</span></div>
                  <div className="flex justify-between font-extrabold text-brand-deep"><span>Total</span><span>{inr(detail.invoice.total)}</span></div>
                </div>
                <p className="mt-1 text-[10px] text-brand-muted">Payment: {detail.payment ? `${detail.payment.status} · ${detail.payment.method ?? 'pending'}` : 'not created'}</p>
              </div>
            ) : ['QUALITY_CHECK', 'COMPLETED'].includes(request.status) ? (
              <div className="grid gap-2">
                <p className="text-sm text-brand-muted">No invoice yet. You can generate one now using the final cost or base price + repairs.</p>
                <Button loading={invoiceBusy} onClick={() => void generateInvoice()} icon={<IndianRupee size={14} />}>Generate invoice</Button>
              </div>
            ) : (
              <p className="text-sm text-brand-muted">The invoice can be generated once the job reaches quality check or is completed.</p>
            )}
          </Card>

          <Card>
            <CardTitle title="Timeline" icon={<CheckCircle2 size={18} />} />
            <div className="timeline">
              {detail.history.map((h, i) => (
                <div key={h.id} className="timeline-item">
                  <span className={`timeline-dot ${i === detail.history.length - 1 ? '' : 'muted'}`} />
                  <p className="text-xs font-bold text-brand-deep">{h.status.replace(/_/g, ' ')}</p>
                  {h.note && <p className="text-[11px] leading-relaxed text-brand-muted">{h.note}</p>}
                  <p className="text-[10px] text-brand-muted">{formatDateTime(h.created_at)} · {h.changed_by_name ?? 'system'}</p>
                </div>
              ))}
            </div>
          </Card>

          <AiDisclaimer />
        </div>
      </div>
    </div>
  );
}
