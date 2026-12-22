import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BatteryCharging,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  MapPin,
  Phone,
  ReceiptText,
  Star,
  UserRound,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { downloadFile, get, patch, post } from '../../lib/api';
import { formatDate, formatDateTime, inr, num, sourceLabel, todayInput } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Card, CardTitle, Field, KeyValue, Modal, PageHeader, PageLoader, Select, StatusBadge, TextArea, TextInput, WorkflowStepper } from '../../components/ui';
import { AiDisclaimer, InlineConfirm, SafetyInstructions } from '../../components/common';
import type { ServiceRequestDetail } from '../../types';

type Detail = ServiceRequestDetail & { organization?: any };

export default function BookingDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<Detail>(`/service-requests/${id}`), [id]);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState({ rating: 5, comment: '' });
  const [payMethod, setPayMethod] = useState('UPI');
  const [note, setNote] = useState('');
  const [quoteNote, setQuoteNote] = useState('');
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [reschedForm, setReschedForm] = useState({ preferred_date: todayInput(1), time_slot: '09:00 – 11:00', note: '' });
  const [slots, setSlots] = useState<string[]>(['09:00 – 11:00', '11:00 – 13:00', '14:00 – 16:00', '16:00 – 18:00']);

  if (loading) return <PageLoader label="Loading booking…" />;
  if (error || !data) {
    return (
      <div>
        <PageHeader title="Booking not found" actions={<Link to="/customer/bookings" className="btn btn-outline btn-sm no-underline"><ArrowLeft size={14} /> All bookings</Link>} />
        <Alert tone="danger" title="Could not open this booking">{error ?? 'It may belong to another account.'}</Alert>
      </div>
    );
  }

  const { request, center, vehicle, battery, history, job, invoice, payment, review: existingReview, latest_reading, latest_prediction, allowed_transitions, quotations } = data;
  const canCancel = allowed_transitions.includes('CANCELLED');
  const canApprove = allowed_transitions.includes('REPAIR_APPROVED');
  const canReschedule = ['PENDING', 'CONFIRMED'].includes(request.status);

  const openReschedule = async () => {
    setReschedForm({
      preferred_date: request.preferred_date || todayInput(1),
      time_slot: request.time_slot || slots[0],
      note: '',
    });
    setRescheduleOpen(true);
    get<{ time_slots: string[] }>('/catalog')
      .then((c) => {
        if (c.time_slots?.length) setSlots(c.time_slots);
      })
      .catch(() => undefined);
  };

  const submitReschedule = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await patch(`/service-requests/${request.id}/reschedule`, reschedForm);
      toast.success('Appointment rescheduled. The service center has been notified.');
      setRescheduleOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not reschedule.');
    } finally {
      setBusy(false);
    }
  };

  const transition = async (status: string, extra?: Record<string, unknown>) => {
    setBusy(true);
    try {
      await patch(`/service-requests/${request.id}/status`, { status, note: note.trim() || undefined, ...extra });
      setNote('');
      toast.success('Booking updated.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the booking.');
    } finally {
      setBusy(false);
    }
  };

  const respondQuote = async (quoteId: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    try {
      await post(`/quotations/${quoteId}/respond`, { decision, note: quoteNote.trim() || undefined });
      toast.success(decision === 'APPROVED' ? 'Quotation approved.' : 'Quotation rejected. The center can send a revised one.');
      setQuoteNote('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not respond to the quotation.');
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {    if (!invoice) return;
    setBusy(true);
    try {
      await post('/payments/create', { invoice_id: invoice.id, method: payMethod });
      toast.success('Payment recorded on the simulated gateway.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not complete the payment.');
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post(`/service-requests/${request.id}/review`, review);
      toast.success('Thanks for your review!');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not submit your review.');
    } finally {
      setBusy(false);
    }
  };

  const downloadReceipt = async () => {
    if (!payment) return;
    try {
      await downloadFile(`/payments/${payment.id}/receipt`, `receipt-${invoice?.invoice_number ?? payment.id}.pdf`);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not download the receipt.');
    }
  };

  return (
    <div>
      <PageHeader
        title={request.service_type}
        subtitle={<span className="inline-flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{request.reference}</span> · booked {formatDateTime(request.created_at)}</span>}
        actions={
          <>
            <Link to="/customer/bookings" className="btn btn-ghost btn-sm no-underline"><ArrowLeft size={14} /> All bookings</Link>
            <StatusBadge status={request.status} />
          </>
        }
      />

      <WorkflowStepper status={request.status} className="mb-5" />

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Appointment & vehicle" icon={<CalendarCheck size={18} />} />
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
              <KeyValue label="Service center">{center?.name}</KeyValue>
              <KeyValue label="Location">{[center?.city, center?.state].filter(Boolean).join(', ') || '—'}</KeyValue>
              <KeyValue label="Center phone">{center?.phone ?? '—'}</KeyValue>
              <KeyValue label="Preferred date">{request.preferred_date ? formatDate(request.preferred_date) : '—'}</KeyValue>
              <KeyValue label="Time slot">{request.time_slot ?? '—'}</KeyValue>
              <KeyValue label="Vehicle">{vehicle?.brand} {vehicle?.model}</KeyValue>
              <KeyValue label="Registration">{vehicle?.registration_number}</KeyValue>
              <KeyValue label="Category">{String(vehicle?.category ?? '').replace('_', ' ')}</KeyValue>
              <KeyValue label="Estimated cost">{request.estimated_cost != null ? inr(request.estimated_cost) : 'To be confirmed'}</KeyValue>
              <KeyValue label="Final cost">{request.final_cost != null ? inr(request.final_cost) : 'Not finalised'}</KeyValue>
              <KeyValue label="Technician">{job?.technician_name ?? 'Not assigned yet'}</KeyValue>
            </dl>
            {request.description && (
              <div className="mt-4 rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3">
                <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Your reported issue</p>
                <p className="mt-1 text-sm leading-relaxed text-[#3a4c46]">{request.description}</p>
              </div>
            )}
          </Card>

          {request.service_mode && request.service_mode !== 'center' && (
            <Card>
              <CardTitle
                title={request.service_mode === 'roadside' ? 'Roadside assistance' : request.service_mode === 'pickup_drop' ? 'Pickup & drop' : request.service_mode === 'home' ? 'Home service' : 'Walk-in service'}
                subtitle="Arranged with your service center"
                icon={<MapPin size={18} />}
                action={<StatusBadge status={request.service_mode === 'roadside' ? request.roadside_status ?? 'REQUESTED' : request.service_mode === 'pickup_drop' ? request.pickup_status ?? 'REQUESTED' : 'CONFIRMED'} />}
              />
              <dl className="grid grid-cols-2 gap-3">
                <KeyValue label="Service mode">{request.service_mode.replace('_', ' ')}</KeyValue>
                <KeyValue label="Contact">{request.emergency_contact ?? 'Not provided'}</KeyValue>
                <KeyValue label="Address / location" className="col-span-2">{request.pickup_address ?? 'Not provided'}</KeyValue>
                {request.pickup_person && <KeyValue label="Pickup person">{request.pickup_person}</KeyValue>}
                {request.assigned_mobile_tech && <KeyValue label="Mobile technician">{request.assigned_mobile_tech}</KeyValue>}
              </dl>
              {request.service_mode === 'roadside' && (
                <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[11px] leading-relaxed text-red-900">
                  For smoke, fire or a swollen battery, stop charging, keep people away and call 112. Roadside assistance cannot authorise continued use of an unsafe pack.
                </p>
              )}
            </Card>
          )}

          {quotations && quotations.length > 0 && (
            <Card>
              <CardTitle title="Quotations" subtitle="Written estimates from the service center" icon={<ReceiptText size={18} />} />
              <div className="grid gap-3">
                {quotations.map((q) => (
                  <div key={q.id} className={`rounded-xl border p-3.5 ${q.status === 'SENT' ? 'border-brand-primary/40 bg-brand-primary-50/25' : 'border-brand-line'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="gray">v{q.version}</Badge>
                        <StatusBadge status={q.status} />
                        <span className="text-[10px] text-brand-muted">{formatDate(q.created_at)}</span>
                      </div>
                      <span className="text-base font-extrabold text-brand-deep">{inr(q.total, 2)}</span>
                    </div>
                    <ul className="mt-2 grid gap-1 text-xs">
                      {(q.items ?? []).map((item: any, i: number) => (
                        <li key={i} className="flex justify-between gap-2">
                          <span className="text-brand-muted">{item.description} <span className="text-[10px]">×{item.quantity}</span></span>
                          <span className="font-semibold">{inr(Number(item.quantity) * Number(item.unit_price), 2)}</span>
                        </li>
                      ))}
                      {Number(q.labour_charge) > 0 && <li className="flex justify-between gap-2"><span className="text-brand-muted">Labour charge</span><span className="font-semibold">{inr(q.labour_charge, 2)}</span></li>}
                      {Number(q.parts_charge) > 0 && <li className="flex justify-between gap-2"><span className="text-brand-muted">Parts charge</span><span className="font-semibold">{inr(q.parts_charge, 2)}</span></li>}
                      <li className="flex justify-between gap-2"><span className="text-brand-muted">Tax (18%, illustrative)</span><span className="font-semibold">{inr(q.tax, 2)}</span></li>
                    </ul>
                    {q.notes && <p className="mt-2 text-[11px] leading-relaxed text-brand-muted">{q.notes}</p>}
                    {q.response_note && <p className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-brand-muted">Your note: {q.response_note}</p>}
                    {q.status === 'SENT' && (
                      <div className="mt-2.5 grid gap-2 border-t border-brand-line pt-2.5">
                        <TextArea rows={2} maxLength={1000} value={quoteNote} onChange={(e) => setQuoteNote(e.target.value)} placeholder="Optional note for the service center (e.g. please explain the cell-group replacement)…" />
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button size="sm" variant="ghost" loading={busy} onClick={() => void respondQuote(q.id, 'REJECTED')} icon={<XCircle size={13} />}>Reject</Button>
                          <Button size="sm" loading={busy} onClick={() => void respondQuote(q.id, 'APPROVED')} icon={<CheckCircle2 size={13} />}>Approve quotation</Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-brand-muted">Approving authorises the work in this demo. If the workshop finds more faults, it must send a revised quotation for your approval before doing the extra work.</p>
            </Card>
          )}

          {job && (
            <Card>
              <CardTitle title="Job card & diagnosis" subtitle={`Technician: ${job.technician_name ?? 'unassigned'}`} icon={<Wrench size={18} />} action={<StatusBadge status={job.status} />} />
              <div className="grid gap-3">
                {[
                  { label: 'Inspection notes', value: job.inspection_notes },
                  { label: 'Diagnosis', value: job.diagnosis },
                  { label: 'Repair notes', value: job.repair_notes },
                  { label: 'Final report', value: job.final_report },
                ].map((b) => (
                  <div key={b.label} className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{b.label}</p>
                    <p className="mt-1 text-sm leading-relaxed text-[#3a4c46]">{b.value || <span className="text-brand-muted">Not recorded yet.</span>}</p>
                  </div>
                ))}
                {Array.isArray(job.repairs) && job.repairs.length > 0 && (
                  <div className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Repairs recorded</p>
                    <ul className="mt-1.5 grid gap-1.5">
                      {job.repairs.map((r: any) => (
                        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="text-brand-deep"><strong>{r.repair_type}</strong>{r.description ? ` · ${r.description}` : ''}</span>
                          <span className="font-bold text-brand-deep">{inr(r.cost)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {Array.isArray(job.part_requests) && job.part_requests.length > 0 && (
                  <div className="rounded-xl border border-brand-line px-4 py-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Spare part requests</p>
                    <ul className="mt-1.5 grid gap-1.5 text-sm">
                      {job.part_requests.map((p: any) => (
                        <li key={p.id} className="flex items-center justify-between gap-2">
                          <span>{p.quantity} × {p.part_name}</span>
                          <StatusBadge status={p.status} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {Array.isArray(job.photos) && job.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {job.photos.map((url: string) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="block h-20 w-20 overflow-hidden rounded-xl border border-brand-line">
                        <img src={url} alt="Job documentation" className="h-full w-full object-cover" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}

          {(latest_reading || latest_prediction) && (
            <Card>
              <CardTitle title="Latest battery diagnostic" subtitle="Raw reading and AI estimate are stored separately" icon={<BatteryCharging size={18} />} action={latest_prediction ? <StatusBadge status={latest_prediction.risk_level} /> : undefined} />
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Latest reading {latest_reading ? `· ${sourceLabel(latest_reading.source)}` : ''}</p>
                  {latest_reading ? (
                    <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                      <KeyValue label="SOH">{num(latest_reading.soh, 1)}%</KeyValue>
                      <KeyValue label="SOC">{num(latest_reading.soc, 0)}%</KeyValue>
                      <KeyValue label="Voltage">{num(latest_reading.voltage, 1)} V</KeyValue>
                      <KeyValue label="Temp">{num(latest_reading.temperature, 1)} °C</KeyValue>
                      <KeyValue label="Cycles">{num(latest_reading.cycle_count, 0)}</KeyValue>
                      <KeyValue label="Recorded">{formatDate(latest_reading.recorded_at)}</KeyValue>
                    </dl>
                  ) : (
                    <p className="mt-1 text-sm text-brand-muted">No reading yet.</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">AI estimate</p>
                  {latest_prediction ? (
                    <div className="mt-1.5 grid gap-1.5 text-xs">
                      <p className="text-2xl font-extrabold text-brand-deep">{num(latest_prediction.soh_estimate, 1)}% <span className="text-[10px] font-medium text-brand-muted">SOH</span></p>
                      <p className="text-brand-muted">Degradation {num(latest_prediction.degradation_rate_per_100_cycles, 2)}% / 100 cycles · remaining ~{num(latest_prediction.remaining_useful_life_cycles, 0)} cycles</p>
                      <p className="leading-relaxed text-[#3a4c46]">{latest_prediction.maintenance_recommendation}</p>
                      <p className="text-[10px] text-brand-muted">Model {latest_prediction.model_version}</p>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-brand-muted">No AI analysis yet.</p>
                  )}
                </div>
              </div>
              {(latest_prediction?.is_anomaly || ['high', 'critical'].includes(latest_prediction?.risk_level ?? '')) && <div className="mt-3"><SafetyInstructions compact /></div>}
              <AiDisclaimer className="mt-3" />
            </Card>
          )}

          <Card>
            <CardTitle title="Timeline" subtitle="Every status change and who made it" icon={<CheckCircle2 size={18} />} />
            <div className="timeline">
              {history.map((h, i) => (
                <div key={h.id} className="timeline-item">
                  <span className={`timeline-dot ${i === history.length - 1 ? '' : 'muted'}`} />
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="text-sm font-bold text-brand-deep">{h.status.replace(/_/g, ' ')}</p>
                    <span className="text-[10px] text-brand-muted">{formatDateTime(h.created_at)}</span>
                  </div>
                  {h.note && <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">{h.note}</p>}
                  <p className="mt-0.5 text-[10px] text-brand-muted">by {h.changed_by_name ?? 'system'} {h.changed_by_role ? `· ${h.changed_by_role.replace('_', ' ')}` : ''}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="grid content-start gap-5">
          {(canApprove || canCancel || canReschedule) && (
            <Card className={canApprove ? 'border-brand-primary/40 bg-brand-primary-50/25' : ''}>
              <CardTitle title={canApprove ? 'Your approval is needed' : 'Manage this booking'} icon={<Wrench size={18} />} />
              {canApprove && (
                <Alert tone="warning" title="Review the diagnosis before approving">
                  The center has finished the diagnosis. Approving authorises the repair work. The final invoice may include parts and labour.
                </Alert>
              )}
              <Field label="Note (optional)" className="mt-3">
                <TextArea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={canApprove ? 'e.g. Please go ahead, thanks for explaining.' : 'Reason for cancelling…'} />
              </Field>
              <div className="mt-3 flex flex-wrap gap-2">
                {canApprove && <Button loading={busy} onClick={() => void transition('REPAIR_APPROVED')} icon={<CheckCircle2 size={15} />}>Approve repair</Button>}
                {canReschedule && <Button variant="outline" size="sm" onClick={() => void openReschedule()} icon={<CalendarCheck size={14} />}>Reschedule</Button>}
                {canCancel && <InlineConfirm label="Cancel booking" danger busy={busy} onConfirm={() => void transition('CANCELLED')} />}
              </div>
            </Card>
          )}

          <Card>
            <CardTitle title="Invoice & payment" subtitle="Simulated gateway · no real money moves" icon={<ReceiptText size={18} />} />
            {!invoice ? (
              <p className="text-sm text-brand-muted">An invoice is generated when the service is completed.</p>
            ) : (
              <div className="grid gap-3">
                <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-brand-deep">{invoice.invoice_number}</span>
                    <StatusBadge status={invoice.status} />
                  </div>
                  <dl className="mt-3 grid gap-1 text-sm">
                    <div className="flex justify-between"><dt className="text-brand-muted">Subtotal</dt><dd>{inr(invoice.subtotal)}</dd></div>
                    <div className="flex justify-between"><dt className="text-brand-muted">Tax (18%, illustrative)</dt><dd>{inr(invoice.tax)}</dd></div>
                    <div className="mt-1 flex justify-between border-t border-brand-line pt-1.5 text-base font-extrabold text-brand-deep"><dt>Total</dt><dd>{inr(invoice.total)}</dd></div>
                  </dl>
                  {invoice.description && <p className="mt-2 text-[11px] leading-relaxed text-brand-muted">{invoice.description}</p>}
                </div>
                {invoice.status === 'PENDING' ? (
                  <div className="grid gap-2">
                    <Field label="Payment method">
                      <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                        {['UPI', 'Card', 'Net Banking', 'Wallet'].map((m) => <option key={m} value={m}>{m}</option>)}
                      </Select>
                    </Field>
                    <Button loading={busy} onClick={() => void pay()} icon={<CreditCard size={15} />}>Pay {inr(invoice.total)} (simulated)</Button>
                    <p className="text-[10px] text-brand-muted">This is a simulated payment gateway for demonstration. No card data is collected and no money is charged.</p>
                  </div>
                ) : payment ? (
                  <Button variant="outline" onClick={() => void downloadReceipt()} icon={<Download size={14} />}>Download receipt PDF</Button>
                ) : null}
              </div>
            )}
          </Card>

          {request.status === 'COMPLETED' && (
            <Card>
              <CardTitle title={existingReview ? 'Your review' : 'Rate this service'} icon={<Star size={18} />} />
              {existingReview ? (
                <div>
                  <div className="flex items-center gap-0.5 text-amber-400">
                    {Array.from({ length: 5 }).map((_, i) => <Star key={i} size={16} fill={i < existingReview.rating ? 'currentColor' : 'none'} className={i < existingReview.rating ? '' : 'text-[#d7e1dd]'} />)}
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#3a4c46]">“{existingReview.comment}”</p>
                </div>
              ) : (
                <form className="grid gap-3" onSubmit={submitReview}>
                  <Field label="Rating">
                    <Select value={review.rating} onChange={(e) => setReview({ ...review, rating: Number(e.target.value) })}>
                      {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} star{r === 1 ? '' : 's'}</option>)}
                    </Select>
                  </Field>
                  <Field label="Comment" required hint="At least 3 characters">
                    <TextArea rows={3} minLength={3} maxLength={1000} required value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} placeholder="How was the diagnosis, communication and repair?" />
                  </Field>
                  <Button type="submit" loading={busy} icon={<Star size={14} />}>Submit review</Button>
                </form>
              )}
            </Card>
          )}

          <Card>
            <CardTitle title="Service center" icon={<MapPin size={18} />} />
            <p className="text-sm font-bold text-brand-deep">{center?.name}</p>
            <p className="text-xs text-brand-muted">{[center?.address, center?.city, center?.state, center?.pincode].filter(Boolean).join(', ')}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-muted"><Phone size={12} /> {center?.phone ?? 'Phone on request'}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-muted"><UserRound size={12} /> Owner: {center?.organization_name ?? data.organization?.name ?? '—'}</p>
          </Card>

          {battery && (
            <Card>
              <CardTitle title="Battery on file" icon={<BatteryCharging size={18} />} />
              <dl className="grid grid-cols-2 gap-3">
                <KeyValue label="Serial">{battery.serial_number ?? 'Not recorded'}</KeyValue>
                <KeyValue label="Chemistry">{battery.chemistry ?? 'Unknown'}</KeyValue>
                <KeyValue label="Capacity">{battery.capacity_kwh != null ? `${num(battery.capacity_kwh)} kWh` : 'Unknown'}</KeyValue>
                <KeyValue label="Voltage">{battery.nominal_voltage != null ? `${num(battery.nominal_voltage)} V` : 'Unknown'}</KeyValue>
              </dl>
              <Link to={`/customer/vehicles/${vehicle?.id}`} className="btn btn-outline btn-sm mt-3 w-full no-underline"><FileText size={13} /> Open battery health</Link>
            </Card>
          )}

          {['CANCELLED', 'REJECTED'].includes(request.status) && (
            <Alert tone="warning" title="This booking is closed">
              <span className="flex items-center gap-1.5"><XCircle size={13} /> No further work will be carried out. You can book a new service any time.</span>
            </Alert>
          )}
        </div>
      </div>

      <Modal
        open={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
        title="Reschedule appointment"
        subtitle={`Reference ${request.reference} · ${center?.name ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRescheduleOpen(false)}>Cancel</Button>
            <Button form="resched-form" type="submit" loading={busy} icon={<CalendarCheck size={14} />}>Confirm new slot</Button>
          </>
        }
      >
        <form id="resched-form" className="grid gap-4" onSubmit={submitReschedule}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New preferred date" required>
              <input className="input" type="date" min={todayInput(0)} value={reschedForm.preferred_date} onChange={(e) => setReschedForm({ ...reschedForm, preferred_date: e.target.value })} required />
            </Field>
            <Field label="Time slot" required>
              <Select value={reschedForm.time_slot} onChange={(e) => setReschedForm({ ...reschedForm, time_slot: e.target.value })}>
                {slots.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Reason / note (optional)">
            <TextArea rows={2} maxLength={500} value={reschedForm.note} onChange={(e) => setReschedForm({ ...reschedForm, note: e.target.value })} placeholder="Optional note for the service center…" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
