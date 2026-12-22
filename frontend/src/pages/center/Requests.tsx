import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  GitBranch,
  IndianRupee,
  MapPin,
  Phone,
  ReceiptText,
  UserRound,
  Wrench,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch, post } from '../../lib/api';
import { formatDate, formatDateTime, inr, num, sourceLabel, todayInput } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  Field,
  KeyValue,
  Modal,
  PageHeader,
  PageLoader,
  SearchInput,
  Select,
  StatusBadge,
  Tabs,
  TextArea,
  TextInput,
  TableWrap,
  WorkflowStepper,
} from '../../components/ui';
import { AiDisclaimer, InlineConfirm, SafetyInstructions } from '../../components/common';
import type { ServiceRequestDetail } from '../../types';

const ACTIVE = ['PENDING', 'CONFIRMED', 'VEHICLE_RECEIVED', 'INSPECTION', 'DIAGNOSIS_COMPLETED', 'REPAIR_APPROVED', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK'];
const HIDDEN_FOR_CENTER = ['REPAIR_APPROVED'];

export default function CenterRequests() {
  const { id } = useParams();
  return id ? <RequestDetail id={id} /> : <RequestList />;
}

function RequestList() {
  const [branchId, setBranchId] = useState('');
  const { data, loading, error } = useApi(async () => {
    const [req, br] = await Promise.all([
      get<{ requests: any[] }>(`/service-requests${branchId ? `?branch_id=${branchId}` : ''}`),
      get<{ branches: any[] }>('/provider/branches').catch(() => ({ branches: [] })),
    ]);
    return { requests: req.requests, branches: br.branches };
  }, [branchId]);
  const [tab, setTab] = useState('pending');
  const [q, setQ] = useState('');
  const requests = data?.requests ?? [];
  const branches = data?.branches ?? [];

  const counts = useMemo(
    () => ({
      pending: requests.filter((r) => r.status === 'PENDING').length,
      active: requests.filter((r) => ACTIVE.includes(r.status)).length,
      completed: requests.filter((r) => r.status === 'COMPLETED').length,
      all: requests.length,
    }),
    [requests],
  );
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return requests.filter((r) => {
      if (tab === 'pending' && r.status !== 'PENDING') return false;
      if (tab === 'active' && !ACTIVE.includes(r.status)) return false;
      if (tab === 'completed' && r.status !== 'COMPLETED') return false;
      if (ql && !`${r.reference} ${r.customer_name} ${r.brand} ${r.model} ${r.registration_number} ${r.service_type}`.toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [requests, tab, q]);

  return (
    <div>
      <PageHeader title="Service requests" subtitle="Accept bookings, assign technicians and move jobs through the service workflow." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'pending', label: 'New', count: counts.pending },
            { value: 'active', label: 'Active', count: counts.active },
            { value: 'completed', label: 'Completed', count: counts.completed },
            { value: 'all', label: 'All', count: counts.all },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          {branches.length > 0 && (
            <Select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="w-44">
              <option value="">All branches</option>
              {branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          )}
          <SearchInput value={q} onChange={setQ} placeholder="Search reference, customer, vehicle…" className="sm:w-64" />
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading requests…" />
      ) : error ? (
        <EmptyState title="Could not load service requests" text={error} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<CalendarClock size={22} />} title="No requests in this tab" text="New customer bookings will appear here with a notification." />
      ) : (
        <TableWrap>
          <thead><tr><th>Reference</th><th>Customer</th><th>Vehicle</th><th>Service</th><th>Appointment</th><th>Technician</th><th>Status</th><th /></tr></thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id}>
                <td className="font-mono text-[11px] font-bold">{r.reference}<span className="block text-[10px] font-normal text-brand-muted">{formatDate(r.created_at)}</span></td>
                <td><p className="text-xs font-semibold">{r.customer_name}</p><p className="text-[10px] text-brand-muted">{r.customer_phone ?? r.customer_email}</p></td>
                <td><p className="text-xs">{r.brand} {r.model}</p><p className="text-[10px] text-brand-muted">{r.registration_number}</p></td>
                <td className="text-xs">{r.service_type}</td>
                <td className="text-[11px]">{r.preferred_date ? formatDate(r.preferred_date) : '—'}<span className="block text-[10px] text-brand-muted">{r.time_slot}</span></td>
                <td className="text-xs">{r.technician_name ?? <span className="text-brand-muted">Unassigned</span>}</td>
                <td><StatusBadge status={r.status} /></td>
                <td><Link to={`/center/requests/${r.id}`} className="btn btn-outline btn-sm no-underline">Open</Link></td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}

function RequestDetail({ id }: { id: string }) {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<ServiceRequestDetail>(`/service-requests/${id}`), [id]);
  const { data: techData } = useApi(() => get<{ technicians: any[] }>('/center/technicians'), []);
  const { data: branchData } = useApi(() => get<{ branches: any[] }>('/provider/branches').catch(() => ({ branches: [] })), []);
  const [toStatus, setToStatus] = useState('');
  const [note, setNote] = useState('');
  const [finalCost, setFinalCost] = useState('');
  const [busy, setBusy] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTech, setAssignTech] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [reschedForm, setReschedForm] = useState({ preferred_date: todayInput(1), time_slot: '09:00 – 11:00', note: '' });
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferBranch, setTransferBranch] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [slots, setSlots] = useState<string[]>(['09:00 – 11:00', '11:00 – 13:00', '14:00 – 16:00', '16:00 – 18:00']);

  const allowed = useMemo(() => (data?.allowed_transitions ?? []).filter((s) => !HIDDEN_FOR_CENTER.includes(s)), [data]);

  useEffect(() => {
    if (allowed.length && !allowed.includes(toStatus)) setToStatus(allowed[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (loading) return <PageLoader label="Loading request…" />;
  if (error || !data) {
    return (
      <div>
        <PageHeader title="Service request" actions={<Link to="/center/requests" className="btn btn-outline btn-sm no-underline"><ArrowLeft size={14} /> Back</Link>} />
        <Alert tone="danger" title="Could not open this request">{error ?? 'It may belong to another business.'}</Alert>
      </div>
    );
  }

  const { request, center, customer, vehicle, battery, job, invoice, payment, latest_reading, latest_prediction, history } = data;
  const technicians = (techData?.technicians ?? []).filter((t) => t.status === 'ACTIVE');
  const branches = (branchData?.branches ?? []).filter((b: any) => b.status === 'ACTIVE');
  const terminal = ['COMPLETED', 'CANCELLED', 'REJECTED'].includes(request.status);
  const selectedTechObj = technicians.find((t) => t.id === assignTech);

  const openReschedule = () => {
    setReschedForm({
      preferred_date: request.preferred_date || todayInput(1),
      time_slot: request.time_slot || slots[0],
      note: '',
    });
    setRescheduleOpen(true);
    get<{ time_slots: string[] }>('/catalog')
      .then((c) => { if (c.time_slots?.length) setSlots(c.time_slots); })
      .catch(() => undefined);
  };

  const submitReschedule = async () => {
    setBusy(true);
    try {
      await patch(`/service-requests/${request.id}/reschedule`, reschedForm);
      toast.success('Appointment rescheduled.');
      setRescheduleOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not reschedule.');
    } finally {
      setBusy(false);
    }
  };

  const submitTransfer = async () => {
    if (!transferBranch) return;
    setBusy(true);
    try {
      await post(`/center/requests/${request.id}/transfer`, { branch_id: transferBranch, note: transferNote.trim() || undefined });
      toast.success('Service request transferred to branch.');
      setTransferOpen(false);
      setTransferNote('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not transfer request.');
    } finally {
      setBusy(false);
    }
  };

  const transition = async () => {
    if (!toStatus) return;
    setBusy(true);
    try {
      await patch(`/service-requests/${request.id}/status`, {
        status: toStatus,
        note: note.trim() || undefined,
        final_cost: toStatus === 'COMPLETED' && finalCost ? Number(finalCost) : undefined,
      });
      setNote('');
      setFinalCost('');
      toast.success(`Request moved to ${toStatus.replace(/_/g, ' ').toLowerCase()}.`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the request.');
    } finally {
      setBusy(false);
    }
  };

  const assign = async () => {
    if (!assignTech) return toast.error('Select a technician.');
    setBusy(true);
    try {
      await post(`/service-requests/${request.id}/assign`, { technician_id: assignTech, note: assignNote.trim() || undefined });
      toast.success('Technician assigned.');
      setAssignOpen(false);
      setAssignTech('');
      setAssignNote('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not assign the technician.');
    } finally {
      setBusy(false);
    }
  };

  const createInvoice = async () => {
    setBusy(true);
    try {
      await post('/center/invoices', { service_request_id: request.id, amount: invoiceAmount ? Number(invoiceAmount) : undefined, notes: invoiceNotes.trim() || undefined });
      toast.success('Invoice generated.');
      setInvoiceOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not generate the invoice.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={request.service_type}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{request.reference}</span> · {formatDateTime(request.created_at)}</span>}
        actions={<><Link to="/center/requests" className="btn btn-ghost btn-sm no-underline"><ArrowLeft size={14} /> All requests</Link><StatusBadge status={request.status} /></>}
      />

      <WorkflowStepper status={request.status} className="mb-5" />

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Request details" icon={<ClipboardList size={18} />} />
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
              <KeyValue label="Customer">{customer?.name}</KeyValue>
              <KeyValue label="Phone">{customer?.phone ?? '—'}</KeyValue>
              <KeyValue label="Email">{customer?.email ?? '—'}</KeyValue>
              <KeyValue label="Vehicle">{vehicle?.brand} {vehicle?.model}</KeyValue>
              <KeyValue label="Registration">{vehicle?.registration_number}</KeyValue>
              <KeyValue label="Category">{String(vehicle?.category ?? '').replace('_', ' ')}</KeyValue>
              <KeyValue label="Preferred date">{request.preferred_date ? formatDate(request.preferred_date) : '—'}</KeyValue>
              <KeyValue label="Time slot">{request.time_slot ?? '—'}</KeyValue>
              <KeyValue label="Estimated cost">{request.estimated_cost != null ? inr(request.estimated_cost) : '—'}</KeyValue>
              <KeyValue label="Final cost">{request.final_cost != null ? inr(request.final_cost) : 'Not finalised'}</KeyValue>
              <KeyValue label="Technician">{job?.technician_name ?? 'Not assigned'}</KeyValue>
              <KeyValue label="Job status">{job?.status ?? 'No job card'}</KeyValue>
            </dl>
            {request.description && (
              <div className="mt-4 rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3">
                <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Reported issue</p>
                <p className="mt-1 text-sm leading-relaxed text-[#3a4c46]">{request.description}</p>
              </div>
            )}
            <div className="mt-4 grid gap-2 rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3 text-xs text-brand-muted sm:grid-cols-2">
              <span className="flex items-center gap-1.5"><MapPin size={12} /> {[center?.address, center?.city, center?.state].filter(Boolean).join(', ')}</span>
              <span className="flex items-center gap-1.5"><Phone size={12} /> {center?.phone ?? 'Center phone not set'}</span>
              <span className="flex items-center gap-1.5"><UserRound size={12} /> Owner: {center?.organization_name}</span>
              <span className="flex items-center gap-1.5"><CalendarClock size={12} /> Slot: {request.time_slot ?? '—'}</span>
            </div>
          </Card>

          {job && (
            <Card>
              <CardTitle title="Job card" subtitle={`${job.technician_name ?? 'Unassigned'} · ${job.status}`} icon={<Wrench size={18} />} />
              <div className="grid gap-3">
                {[
                  { label: 'Inspection notes', value: job.inspection_notes },
                  { label: 'Diagnosis', value: job.diagnosis },
                  { label: 'Repair notes', value: job.repair_notes },
                  { label: 'Final report', value: job.final_report },
                ].map((b) => (
                  <div key={b.label} className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{b.label}</p>
                    <p className="mt-1 text-sm leading-relaxed text-[#3a4c46]">{b.value || <span className="text-brand-muted">Not recorded.</span>}</p>
                  </div>
                ))}
                {Array.isArray(job.repairs) && job.repairs.length > 0 && (
                  <div className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Repair records</p>
                    <ul className="mt-1.5 grid gap-1.5">
                      {job.repairs.map((r: any) => (
                        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span><strong>{r.repair_type}</strong>{r.description ? ` · ${r.description}` : ''}</span>
                          <span className="font-bold">{inr(r.cost)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {Array.isArray(job.part_requests) && job.part_requests.length > 0 && (
                  <div className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Spare part requests</p>
                    <ul className="mt-1.5 grid gap-1.5">
                      {job.part_requests.map((p: any) => (
                        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>{p.quantity} × {p.part_name} <span className="text-[10px] text-brand-muted">by {p.requested_by_name ?? 'technician'}</span></span>
                          {p.status === 'REQUESTED' ? (
                            <span className="flex gap-1">
                              <Button size="sm" variant="outline" onClick={async () => { try { await patch(`/center/spare-part-requests/${p.id}`, { status: 'FULFILLED' }); toast.success('Spare part issued.'); await reload(true); } catch (e: any) { toast.error(e?.message); } }}>Issue</Button>
                              <Button size="sm" variant="ghost" onClick={async () => { try { await patch(`/center/spare-part-requests/${p.id}`, { status: 'REJECTED' }); toast.info('Spare part request rejected.'); await reload(true); } catch (e: any) { toast.error(e?.message); } }}>Reject</Button>
                            </span>
                          ) : (
                            <StatusBadge status={p.status} />
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {Array.isArray(job.photos) && job.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {job.photos.map((url: string) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="h-20 w-20 overflow-hidden rounded-xl border border-brand-line"><img src={url} alt="Job photo" className="h-full w-full object-cover" /></a>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardTitle title="Timeline" subtitle="Full audit of status changes" icon={<CheckCircle2 size={18} />} />
            <div className="timeline">
              {history.map((h, i) => (
                <div key={h.id} className="timeline-item">
                  <span className={`timeline-dot ${i === history.length - 1 ? '' : 'muted'}`} />
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="text-sm font-bold text-brand-deep">{h.status.replace(/_/g, ' ')}</p>
                    <span className="text-[10px] text-brand-muted">{formatDateTime(h.created_at)}</span>
                  </div>
                  {h.note && <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">{h.note}</p>}
                  <p className="mt-0.5 text-[10px] text-brand-muted">by {h.changed_by_name ?? 'system'} · {h.changed_by_role ?? 'system'}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Actions" subtitle="Every change is logged and notifies the customer" icon={<Wrench size={18} />} />
            <div className="grid gap-3">
              {!terminal && (
                <>
                  <Field label="Next status">
                    <Select value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
                      {allowed.length === 0 && <option value="">No transitions available</option>}
                      {allowed.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                    </Select>
                  </Field>
                  {toStatus === 'COMPLETED' && (
                    <Field label="Final service cost (₹)" hint="Leave blank to auto-calculate from the base price + repairs.">
                      <TextInput type="number" min={0} step="0.01" value={finalCost} onChange={(e) => setFinalCost(e.target.value)} placeholder={request.final_cost != null ? String(request.final_cost) : undefined} />
                    </Field>
                  )}
                  <Field label="Note to customer (optional)">
                    <TextArea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Confirmed for tomorrow 10:00. Bring the charging cable." />
                  </Field>
                  <Button loading={busy} disabled={!toStatus} onClick={() => void transition()} icon={<CheckCircle2 size={15} />}>Update status</Button>
                </>
              )}
              {terminal && <p className="text-sm text-brand-muted">This request is closed. No further transitions are possible.</p>}

              {!terminal && (
                <Button variant="outline" onClick={() => { setAssignOpen(true); setAssignTech(job?.technician_id ?? ''); }} icon={<UserRound size={15} />}>
                  {job?.technician_id ? 'Reassign technician' : 'Assign technician'}
                </Button>
              )}

              {['PENDING', 'CONFIRMED'].includes(request.status) && (
                <Button variant="outline" onClick={openReschedule} icon={<CalendarClock size={15} />}>
                  Reschedule slot
                </Button>
              )}

              {!terminal && branches.length > 0 && (
                <Button variant="outline" onClick={() => { setTransferOpen(true); setTransferBranch((request as any).branch_id ?? branches[0].id); }} icon={<GitBranch size={15} />}>
                  Transfer branch
                </Button>
              )}

              {!invoice && ['QUALITY_CHECK', 'COMPLETED'].includes(request.status) && (
                <Button variant="outline" onClick={() => { setInvoiceOpen(true); setInvoiceAmount(request.final_cost != null ? String(request.final_cost) : ''); }} icon={<ReceiptText size={15} />}>Generate invoice</Button>
              )}
              {invoice && (
                <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-brand-deep">{invoice.invoice_number}</span>
                    <StatusBadge status={invoice.status} />
                  </div>
                  <div className="mt-1.5 grid gap-1 text-xs">
                    <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{inr(invoice.subtotal)}</span></div>
                    <div className="flex justify-between"><span className="text-brand-muted">Tax</span><span>{inr(invoice.tax)}</span></div>
                    <div className="flex justify-between font-extrabold text-brand-deep"><span>Total</span><span>{inr(invoice.total)}</span></div>
                  </div>
                  <p className="mt-1 text-[10px] text-brand-muted">{payment ? `Payment: ${payment.status} via ${payment.method ?? 'pending'}` : 'Awaiting payment'}</p>
                </div>
              )}
            </div>
          </Card>

          {(latest_reading || latest_prediction) && (
            <Card>
              <CardTitle title="Latest battery diagnostics" icon={<FileText size={18} />} action={latest_prediction ? <StatusBadge status={latest_prediction.risk_level} /> : undefined} />
              {latest_reading && (
                <dl className="grid grid-cols-2 gap-3">
                  <KeyValue label="SOH measured">{num(latest_reading.soh, 1)}%</KeyValue>
                  <KeyValue label="SOC">{num(latest_reading.soc, 0)}%</KeyValue>
                  <KeyValue label="Voltage">{num(latest_reading.voltage, 1)} V</KeyValue>
                  <KeyValue label="Temperature">{num(latest_reading.temperature, 1)} °C</KeyValue>
                  <KeyValue label="Cycles">{num(latest_reading.cycle_count, 0)}</KeyValue>
                  <KeyValue label="Source">{sourceLabel(latest_reading.source)}</KeyValue>
                </dl>
              )}
              {latest_prediction && (
                <div className="mt-3 rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-xs">
                  <p className="text-lg font-extrabold text-brand-deep">{num(latest_prediction.soh_estimate, 1)}% <span className="text-[10px] font-medium text-brand-muted">AI SOH</span></p>
                  <p className="mt-0.5 text-brand-muted">Degradation {num(latest_prediction.degradation_rate_per_100_cycles, 2)}%/100 cycles · ~{num(latest_prediction.remaining_useful_life_cycles, 0)} cycles left</p>
                  <p className="mt-1 leading-relaxed text-[#3a4c46]">{latest_prediction.maintenance_recommendation}</p>
                  <p className="mt-1 text-[10px] text-brand-muted">Model {latest_prediction.model_version} · source {latest_prediction.data_source}</p>
                </div>
              )}
              {(latest_prediction?.is_anomaly || ['high', 'critical'].includes(latest_prediction?.risk_level ?? '')) && <div className="mt-3"><SafetyInstructions compact /></div>}
              <AiDisclaimer className="mt-3" />
            </Card>
          )}

          {battery && (
            <Card>
              <CardTitle title="Battery record" icon={<Badge tone="green">On file</Badge>} />
              <dl className="grid grid-cols-2 gap-3">
                <KeyValue label="Serial">{battery.serial_number ?? 'Not recorded'}</KeyValue>
                <KeyValue label="Chemistry">{battery.chemistry ?? 'Unknown'}</KeyValue>
                <KeyValue label="Capacity">{battery.capacity_kwh != null ? `${num(battery.capacity_kwh)} kWh` : 'Unknown'}</KeyValue>
                <KeyValue label="Voltage">{battery.nominal_voltage != null ? `${num(battery.nominal_voltage)} V` : 'Unknown'}</KeyValue>
              </dl>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign a technician"
        subtitle="Assigning moves the request to inspection if it was pending or confirmed."
        footer={<><Button variant="ghost" onClick={() => setAssignOpen(false)}>Cancel</Button><Button loading={busy} disabled={!assignTech} onClick={() => void assign()} icon={<UserRound size={14} />}>Assign</Button></>}
      >
        <div className="grid gap-3">
          {technicians.length === 0 ? (
            <Alert tone="warning" title="No active technicians">Add a technician first from the Technicians page.</Alert>
          ) : (
            <Field label="Technician" required>
              <Select value={assignTech} onChange={(e) => setAssignTech(e.target.value)}>
                <option value="">Select technician</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.availability ?? 'AVAILABLE'} · {t.specialization ?? 'general'} · {t.active_jobs ?? 0} active job(s)
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {selectedTechObj?.availability === 'ON_LEAVE' && (
            <Alert tone="warning" title="Technician is marked On Leave">
              {selectedTechObj.name} is currently set to ON LEAVE. Choose another available technician or proceed only if confirmed.
            </Alert>
          )}
          <Field label="Note (optional)">
            <TextArea rows={2} value={assignNote} onChange={(e) => setAssignNote(e.target.value)} placeholder="Instructions for the technician…" />
          </Field>
        </div>
      </Modal>

      <Modal
        open={invoiceOpen}
        onClose={() => setInvoiceOpen(false)}
        title="Generate service invoice"
        subtitle={`For ${request.reference} · ${vehicle?.brand} ${vehicle?.model}`}
        footer={<><Button variant="ghost" onClick={() => setInvoiceOpen(false)}>Cancel</Button><Button loading={busy} onClick={() => void createInvoice()} icon={<IndianRupee size={14} />}>Generate invoice</Button></>}
      >
        <div className="grid gap-3">
          <Field label="Amount (₹) before tax" hint="Leave blank to use the final cost or the base price + recorded repairs.">
            <TextInput type="number" min={0} step="0.01" value={invoiceAmount} onChange={(e) => setInvoiceAmount(e.target.value)} />
          </Field>
          <Field label="Notes for the customer">
            <TextArea rows={2} maxLength={600} value={invoiceNotes} onChange={(e) => setInvoiceNotes(e.target.value)} />
          </Field>
          <p className="text-[11px] text-brand-muted">An illustrative 18% tax is added to the invoice total. A pending payment record is created for the customer.</p>
        </div>
      </Modal>

      <Modal
        open={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
        title="Reschedule appointment"
        subtitle={`For ${request.reference} · notifies the customer`}
        footer={<><Button variant="ghost" onClick={() => setRescheduleOpen(false)}>Cancel</Button><Button loading={busy} onClick={() => void submitReschedule()} icon={<CalendarClock size={14} />}>Save new slot</Button></>}
      >
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Preferred date" required>
              <input className="input" type="date" min={todayInput(0)} value={reschedForm.preferred_date} onChange={(e) => setReschedForm({ ...reschedForm, preferred_date: e.target.value })} />
            </Field>
            <Field label="Time slot" required>
              <Select value={reschedForm.time_slot} onChange={(e) => setReschedForm({ ...reschedForm, time_slot: e.target.value })}>
                {slots.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Note to customer"><TextArea rows={2} value={reschedForm.note} onChange={(e) => setReschedForm({ ...reschedForm, note: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer to branch"
        subtitle={`Assign ${request.reference} to a branch of your business`}
        footer={<><Button variant="ghost" onClick={() => setTransferOpen(false)}>Cancel</Button><Button loading={busy} disabled={!transferBranch} onClick={() => void submitTransfer()} icon={<GitBranch size={14} />}>Transfer</Button></>}
      >
        <div className="grid gap-3">
          <Field label="Destination branch" required>
            <Select value={transferBranch} onChange={(e) => setTransferBranch(e.target.value)}>
              {branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}{b.city ? ` · ${b.city}` : ''}</option>)}
            </Select>
          </Field>
          <Field label="Transfer note"><TextArea rows={2} value={transferNote} onChange={(e) => setTransferNote(e.target.value)} placeholder="Optional handover notes…" /></Field>
        </div>
      </Modal>
    </div>
  );
}
