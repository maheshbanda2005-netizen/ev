import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BatteryCharging,
  CheckCircle2,
  ClipboardList,
  Clock,
  FlaskConical,
  Package,
  Pause,
  Play,
  Plus,
  Save,
  Sparkles,
  UserRound,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch, post } from '../../lib/api';
import { formatDate, formatDateTime, num, sourceLabel } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Card, CardTitle, EmptyState, Field, Modal, PageHeader, PageLoader, ProgressBar, Select, StatusBadge, TextArea, TextInput, WorkflowStepper } from '../../components/ui';
import { AiDisclaimer, PhotoUploader, SafetyInstructions } from '../../components/common';
import type { ServiceRequestDetail } from '../../types';

interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
  note?: string | null;
}

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 'visual', label: 'Visual inspection of pack, casing and connectors', checked: false },
  { id: 'isolation', label: 'High-voltage isolation / insulation check', checked: false },
  { id: 'cells', label: 'Cell balance and voltage spread measured', checked: false },
  { id: 'thermal', label: 'Thermal system and coolant check', checked: false },
  { id: 'bms', label: 'BMS fault codes reviewed', checked: false },
  { id: 'charging', label: 'Charging port and cable test', checked: false },
];

const EMPTY_READING = {
  source: 'TEST_DEVICE',
  recorded_at: '',
  soh: '',
  soc: '',
  voltage: '',
  current: '',
  temperature: '',
  cycle_count: '',
  cell_voltage_min: '',
  cell_voltage_max: '',
  internal_resistance_mohm: '',
  notes: '',
};

export default function TechJobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<ServiceRequestDetail & { organization: any }>(`/technician/jobs/${id}`), [id]);
  const job = data?.job as any;
  const request = data?.request;
  const battery = data?.battery;

  const [checklist, setChecklist] = useState<ChecklistItem[]>(DEFAULT_CHECKLIST);
  const [notes, setNotes] = useState({ inspection_notes: '', diagnosis: '', repair_notes: '' });
  const [photos, setPhotos] = useState<string[]>([]);
  const [customItem, setCustomItem] = useState('');
  const [saveBusy, setSaveBusy] = useState(false);

  const [finalReport, setFinalReport] = useState('');
  const [signedBy, setSignedBy] = useState('');
  const [finalBusy, setFinalBusy] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [partForm, setPartForm] = useState({ part_name: '', quantity: '1', notes: '' });
  const [partBusy, setPartBusy] = useState(false);
  const [toStatus, setToStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [readingOpen, setReadingOpen] = useState(false);
  const [reading, setReading] = useState(EMPTY_READING);
  const [readingBusy, setReadingBusy] = useState(false);

  useEffect(() => {
    if (!job) return;
    const saved = Array.isArray(job.checklist) ? job.checklist : [];
    setChecklist(saved.length ? saved.map((c: any) => ({ id: String(c.id), label: String(c.label), checked: Boolean(c.checked), note: c.note ?? '' })) : DEFAULT_CHECKLIST);
    setNotes({ inspection_notes: job.inspection_notes ?? '', diagnosis: job.diagnosis ?? '', repair_notes: job.repair_notes ?? '' });
    setPhotos(Array.isArray(job.photos) ? job.photos : []);
    setFinalReport(job.final_report ?? '');
    setSignedBy(job.signed_by_name ?? job.technician_name ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id, job?.updated_at]);

  const techTargets = (data?.allowed_transitions ?? []).filter((s) => ['DIAGNOSIS_COMPLETED', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK'].includes(s));
  useEffect(() => {
    if (techTargets.length && !techTargets.includes(toStatus)) setToStatus(techTargets[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (loading) return <PageLoader label="Loading job card…" />;
  if (error || !data || !request) {
    return (
      <div>
        <PageHeader title="Job" actions={<Link to="/technician/jobs" className="btn btn-outline btn-sm no-underline"><ArrowLeft size={14} /> My jobs</Link>} />
        <Alert tone="danger" title="Could not open this job">{error ?? 'It may not be assigned to you.'}</Alert>
      </div>
    );
  }

  const closed = ['COMPLETED', 'CANCELLED', 'REJECTED'].includes(request.status);

  const saveJob = async () => {
    if (!job) return;
    setSaveBusy(true);
    try {
      await patch(`/technician/jobs/${job.id}`, {
        checklist,
        inspection_notes: notes.inspection_notes || null,
        diagnosis: notes.diagnosis || null,
        repair_notes: notes.repair_notes || null,
        photos,
      });
      toast.success('Job card saved.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save the job card.');
    } finally {
      setSaveBusy(false);
    }
  };

  const submitFinal = async (e: FormEvent) => {
    e.preventDefault();
    if (!job) return;
    setFinalBusy(true);
    try {
      await post(`/technician/jobs/${job.id}/final-report`, { final_report: finalReport.trim(), signed_by_name: signedBy.trim() || undefined });
      toast.success('Final report submitted and signed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not submit the final report.');
    } finally {
      setFinalBusy(false);
    }
  };

  const respondJob = async (decision: 'ACCEPT' | 'DECLINE') => {
    if (!job) return;
    setStatusBusy(true);
    try {
      await post(`/technician/jobs/${job.id}/respond`, { decision, reason: decision === 'DECLINE' ? declineReason.trim() || undefined : undefined });
      if (decision === 'ACCEPT') {
        toast.success('Assignment accepted.');
        await reload(true);
      } else {
        toast.info('Assignment declined and returned to the center.');
        navigate('/technician/jobs');
      }
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not respond to job.');
    } finally {
      setStatusBusy(false);
      setDeclineOpen(false);
    }
  };

  const toggleTimer = async (action: 'START' | 'PAUSE') => {
    if (!job) return;
    try {
      await post(`/technician/jobs/${job.id}/timer`, { action });
      toast.success(action === 'START' ? 'Work timer started.' : 'Work timer paused.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update timer.');
    }
  };

  const requestPart = async (e: FormEvent) => {
    e.preventDefault();
    if (!job) return;
    setPartBusy(true);
    try {
      await post(`/technician/jobs/${job.id}/spare-requests`, { part_name: partForm.part_name.trim(), quantity: Number(partForm.quantity), notes: partForm.notes.trim() || undefined });
      toast.success('Spare part requested from your center.');
      setPartForm({ part_name: '', quantity: '1', notes: '' });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not request the spare part.');
    } finally {
      setPartBusy(false);
    }
  };

  const moveStatus = async () => {
    if (!toStatus) return;
    setStatusBusy(true);
    try {
      await patch(`/service-requests/${request.id}/status`, { status: toStatus, note: statusNote.trim() || undefined });
      toast.success(`Job moved to ${toStatus.replace(/_/g, ' ').toLowerCase()}.`);
      setStatusNote('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const submitReading = async (e: FormEvent) => {
    e.preventDefault();
    if (!battery) return;
    setReadingBusy(true);
    try {
      const payload: Record<string, unknown> = { source: reading.source };
      for (const key of ['soh', 'soc', 'voltage', 'current', 'temperature', 'cycle_count', 'cell_voltage_min', 'cell_voltage_max', 'internal_resistance_mohm'] as const) {
        if (reading[key] !== '') payload[key] = Number(reading[key]);
      }
      if (reading.recorded_at) payload.recorded_at = reading.recorded_at;
      if (reading.notes.trim()) payload.notes = reading.notes.trim();
      const res = await post<any>(`/batteries/${battery.id}/readings`, payload);
      toast.success(`Reading stored and analysed · risk ${res.prediction?.risk_level ?? 'unknown'}.`);
      setReadingOpen(false);
      setReading(EMPTY_READING);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not store the reading.');
    } finally {
      setReadingBusy(false);
    }
  };

  const latestReading = data.latest_reading;
  const latestPrediction = data.latest_prediction;
  const risky = latestPrediction?.is_anomaly || ['high', 'critical'].includes(latestPrediction?.risk_level ?? '') || (latestReading?.temperature ?? 0) >= 55;

  return (
    <div>
      <PageHeader
        title={request.service_type}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{request.reference}</span> · {data.organization?.name} · assigned to you</span>}
        actions={<><Link to="/technician/jobs" className="btn btn-ghost btn-sm no-underline"><ArrowLeft size={14} /> My jobs</Link><StatusBadge status={request.status} /></>}
      />

      <WorkflowStepper status={request.status} className="mb-5" />

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Customer & vehicle" icon={<UserRound size={18} />} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3">
                <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Customer</p>
                <p className="text-sm font-bold text-brand-deep">{data.customer?.name}</p>
                <p className="text-xs text-brand-muted">{data.customer?.phone ?? 'No phone'} · {data.customer?.email}</p>
              </div>
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3">
                <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Vehicle</p>
                <p className="text-sm font-bold text-brand-deep">{data.vehicle?.brand} {data.vehicle?.model}</p>
                <p className="text-xs text-brand-muted">{data.vehicle?.registration_number} · {String(data.vehicle?.category ?? '').replace('_', ' ')}</p>
              </div>
            </div>
            <div className="mt-3 grid gap-2 text-xs text-brand-muted sm:grid-cols-2">
              <span>Appointment: <strong className="text-brand-deep">{request.preferred_date ? formatDate(request.preferred_date) : '—'} {request.time_slot ?? ''}</strong></span>
              <span>Center: <strong className="text-brand-deep">{data.center?.name}</strong></span>
              <span>Reported issue: <strong className="text-brand-deep">{request.description || 'No description'}</strong></span>
              <span>Estimated cost: <strong className="text-brand-deep">{request.estimated_cost != null ? `₹${request.estimated_cost.toLocaleString('en-IN')}` : '—'}</strong></span>
            </div>
          </Card>

          {battery && (
            <Card>
              <CardTitle title="Battery on file" subtitle={battery.serial_number ? `Serial ${battery.serial_number}` : 'Serial not recorded'} icon={<BatteryCharging size={18} />} action={latestPrediction ? <StatusBadge status={latestPrediction.risk_level} /> : undefined} />
              <div className="flex flex-wrap gap-1.5">
                {battery.chemistry && <Badge tone="green">{battery.chemistry}</Badge>}
                {battery.capacity_kwh != null && <Badge tone="gray">{num(battery.capacity_kwh)} kWh</Badge>}
                {battery.nominal_voltage != null && <Badge tone="gray">{num(battery.nominal_voltage)} V</Badge>}
                {battery.bms_type && <Badge tone="gray">{battery.bms_type}</Badge>}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                {latestReading ? (
                  <>
                    <div><p className="text-[10px] text-brand-muted uppercase">SOH measured</p><p className="font-bold text-brand-deep">{num(latestReading.soh, 1)}%</p></div>
                    <div><p className="text-[10px] text-brand-muted uppercase">SOC</p><p className="font-bold text-brand-deep">{num(latestReading.soc, 0)}%</p></div>
                    <div><p className="text-[10px] text-brand-muted uppercase">Temp</p><p className="font-bold text-brand-deep">{num(latestReading.temperature, 1)} °C</p></div>
                    <div><p className="text-[10px] text-brand-muted uppercase">Source</p><p className="font-bold text-brand-deep">{sourceLabel(latestReading.source)}</p></div>
                  </>
                ) : (
                  <p className="text-brand-muted sm:col-span-4">No reading recorded for this battery yet.</p>
                )}
              </div>
              {latestPrediction && (
                <div className="mt-3 rounded-xl border border-brand-line bg-[#fafcfb] px-3.5 py-2.5 text-xs">
                  <p className="font-bold text-brand-deep">AI SOH {num(latestPrediction.soh_estimate, 1)}% <span className="font-medium text-brand-muted">· {latestPrediction.risk_level} risk · {latestPrediction.is_anomaly ? 'anomaly flagged' : 'no anomaly'}</span></p>
                  <p className="mt-0.5 leading-relaxed text-brand-muted">{latestPrediction.maintenance_recommendation}</p>
                  <p className="mt-0.5 text-[10px] text-brand-muted">Model {latestPrediction.model_version} · source {latestPrediction.data_source}</p>
                </div>
              )}
              {risky && <div className="mt-3"><SafetyInstructions compact /></div>}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" icon={<FlaskConical size={13} />} onClick={() => setReadingOpen(true)} disabled={closed}>Record diagnostic reading</Button>
              </div>
              <AiDisclaimer className="mt-3" />
            </Card>
          )}

          <Card>
            <CardTitle
              title="Inspection checklist"
              subtitle="Tick what you checked and add a short note where useful."
              icon={<ClipboardList size={18} />}
              action={
                <span className="tabular-nums text-xs font-bold text-brand-deep">
                  {checklist.filter((c) => c.checked).length}/{checklist.length} checked
                </span>
              }
            />
            <div className="mb-3">
              <ProgressBar value={checklist.length ? (checklist.filter((c) => c.checked).length / checklist.length) * 100 : 0} />
            </div>
            <ul className="grid gap-2">
              {checklist.map((c, i) => (
                <li key={c.id} className="rounded-xl border border-brand-line px-3 py-2">
                  <label className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                      checked={c.checked}
                      disabled={closed}
                      onChange={(e) => setChecklist((prev) => prev.map((x, j) => (j === i ? { ...x, checked: e.target.checked } : x)))}
                    />
                    <span className={`text-sm ${c.checked ? 'font-semibold text-brand-deep' : 'text-brand-muted'}`}>{c.label}</span>
                  </label>
                  {c.checked && (
                    <TextInput
                      className="mt-1.5"
                      value={c.note ?? ''}
                      disabled={closed}
                      onChange={(e) => setChecklist((prev) => prev.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
                      placeholder="Observation / measurement (optional)"
                    />
                  )}
                </li>
              ))}
            </ul>
            {!closed && (
              <div className="mt-2 flex gap-2">
                <TextInput value={customItem} onChange={(e) => setCustomItem(e.target.value)} placeholder="Add a custom check…" />
                <Button
                  size="sm"
                  variant="outline"
                  icon={<Plus size={13} />}
                  onClick={() => {
                    if (!customItem.trim()) return;
                    setChecklist((prev) => [...prev, { id: `custom-${Date.now()}`, label: customItem.trim(), checked: false }]);
                    setCustomItem('');
                  }}
                >
                  Add
                </Button>
              </div>
            )}
          </Card>

          <Card>
            <CardTitle title="Findings & diagnosis" subtitle="These notes are shared with the customer and center." icon={<Wrench size={18} />} />
            <div className="grid gap-4">
              <Field label="Inspection notes"><TextArea rows={3} disabled={closed} maxLength={3000} value={notes.inspection_notes} onChange={(e) => setNotes({ ...notes, inspection_notes: e.target.value })} placeholder="What you observed, measurements, physical condition…" /></Field>
              <Field label="Diagnosis"><TextArea rows={3} disabled={closed} maxLength={3000} value={notes.diagnosis} onChange={(e) => setNotes({ ...notes, diagnosis: e.target.value })} placeholder="Root cause and recommended action…" /></Field>
              <Field label="Repair notes"><TextArea rows={2} disabled={closed} maxLength={3000} value={notes.repair_notes} onChange={(e) => setNotes({ ...notes, repair_notes: e.target.value })} placeholder="What was repaired / replaced…" /></Field>
              <div>
                <p className="label">Photos & documents</p>
                <PhotoUploader values={photos} onChange={setPhotos} max={8} />
              </div>
              {!closed && <div className="flex justify-end"><Button loading={saveBusy} onClick={() => void saveJob()} icon={<Save size={15} />}>Save job card</Button></div>}
            </div>
          </Card>

          <Card>
            <CardTitle title="Final inspection report" subtitle="Required before the center can complete the job." icon={<CheckCircle2 size={18} />} />
            <form className="grid gap-3" onSubmit={submitFinal}>
              <TextArea rows={4} maxLength={5000} disabled={closed} value={finalReport} onChange={(e) => setFinalReport(e.target.value)} placeholder="Summary of the inspection, tests performed, results, repairs and handover advice (at least 20 characters)…" />
              <Field label="Technician digital signature (typed full name)">
                <TextInput value={signedBy} disabled={closed} onChange={(e) => setSignedBy(e.target.value)} placeholder="Your full name" />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-brand-muted">{finalReport.trim().length} characters · minimum 20{job?.signed_at ? ` · signed ${formatDateTime(job.signed_at)}` : ''}</span>
                <Button type="submit" loading={finalBusy} disabled={closed || finalReport.trim().length < 20} icon={<CheckCircle2 size={14} />}>Sign &amp; submit report</Button>
              </div>
            </form>
            {job?.final_report && <p className="mt-2 rounded-lg bg-brand-primary-50 px-3 py-2 text-[11px] text-brand-primary-600">Current saved report: “{job.final_report.slice(0, 160)}{job.final_report.length > 160 ? '…' : ''}”</p>}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          {!closed && (
            <Card>
              <CardTitle title="Assignment & work timer" icon={<Clock size={18} />} action={<Badge tone="gray">{job?.total_minutes ?? 0} min logged</Badge>} />
              <div className="flex flex-wrap gap-2">
                {job?.status === 'ASSIGNED' && (
                  <>
                    <Button size="sm" loading={statusBusy} icon={<CheckCircle2 size={13} />} onClick={() => void respondJob('ACCEPT')}>Accept job</Button>
                    <Button size="sm" variant="outline" loading={statusBusy} icon={<XCircle size={13} />} onClick={() => setDeclineOpen(true)}>Decline</Button>
                  </>
                )}
                {job?.timer_started_at ? (
                  <Button size="sm" variant="dark" icon={<Pause size={13} />} onClick={() => void toggleTimer('PAUSE')}>Pause timer</Button>
                ) : (
                  <Button size="sm" variant="outline" icon={<Play size={13} />} onClick={() => void toggleTimer('START')}>Start timer</Button>
                )}
              </div>
              {job?.timer_started_at && (
                <p className="mt-2 text-[11px] font-medium text-blue-700">Timer running since {formatDateTime(job.timer_started_at)}</p>
              )}
            </Card>
          )}
          <Card>
            <CardTitle title="Advance the job" subtitle="Document your work before moving a stage." icon={<Sparkles size={18} />} />
            {closed ? (
              <p className="text-sm text-brand-muted">This job is closed.</p>
            ) : techTargets.length === 0 ? (
              <p className="text-sm text-brand-muted">No technician transitions are available at this stage. The center handles the next step.</p>
            ) : (
              <div className="grid gap-3">
                <Field label="Next stage">
                  <Select value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
                    {techTargets.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                  </Select>
                </Field>
                <Field label="Note (optional)"><TextArea rows={2} value={statusNote} onChange={(e) => setStatusNote(e.target.value)} /></Field>
                <Button loading={statusBusy} onClick={() => void moveStatus()} icon={<CheckCircle2 size={14} />}>Move to next stage</Button>
                {toStatus === 'DIAGNOSIS_COMPLETED' && <p className="text-[11px] text-brand-muted">The customer will be asked to approve the repair after diagnosis.</p>}
                {toStatus === 'QUALITY_CHECK' && <p className="text-[11px] text-brand-muted">Add repair details or a final report first.</p>}
              </div>
            )}
          </Card>

          <Card>
            <CardTitle title="Spare parts" subtitle="Requests go to your service center" icon={<Package size={18} />} />
            <form className="grid gap-3" onSubmit={requestPart}>
              <Field label="Part name" required><TextInput value={partForm.part_name} onChange={(e) => setPartForm({ ...partForm, part_name: e.target.value })} required minLength={2} placeholder="e.g. BMS controller" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Quantity" required><TextInput type="number" min={1} max={1000} value={partForm.quantity} onChange={(e) => setPartForm({ ...partForm, quantity: e.target.value })} /></Field>
                <Field label="Notes"><TextInput value={partForm.notes} onChange={(e) => setPartForm({ ...partForm, notes: e.target.value })} /></Field>
              </div>
              <Button type="submit" variant="outline" loading={partBusy} disabled={closed} icon={<Package size={14} />}>Request part</Button>
            </form>
            {Array.isArray(job?.part_requests) && job.part_requests.length > 0 && (
              <ul className="mt-3 grid gap-1.5">
                {job.part_requests.map((p: any) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-brand-line px-2.5 py-1.5 text-xs">
                    <span>{p.quantity} × {p.part_name}</span>
                    <StatusBadge status={p.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardTitle title="Timeline" icon={<CheckCircle2 size={18} />} />
            <div className="timeline">
              {data.history.map((h, i) => (
                <div key={h.id} className="timeline-item">
                  <span className={`timeline-dot ${i === data.history.length - 1 ? '' : 'muted'}`} />
                  <p className="text-xs font-bold text-brand-deep">{h.status.replace(/_/g, ' ')}</p>
                  {h.note && <p className="text-[11px] leading-relaxed text-brand-muted">{h.note}</p>}
                  <p className="text-[10px] text-brand-muted">{formatDateTime(h.created_at)} · {h.changed_by_name ?? 'system'}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={readingOpen}
        onClose={() => setReadingOpen(false)}
        title="Record a diagnostic reading"
        subtitle={battery ? `${data.vehicle?.brand} ${data.vehicle?.model} · ${data.vehicle?.registration_number}` : undefined}
        wide
        footer={<><Button variant="ghost" onClick={() => setReadingOpen(false)}>Cancel</Button><Button form="tech-reading-form" type="submit" loading={readingBusy}>Store &amp; analyse</Button></>}
      >
        <form id="tech-reading-form" className="grid gap-4" onSubmit={submitReading}>
          <Alert tone="info" title="Required">SOC, voltage and temperature are required. The reading is stored with its source and kept separate from AI results.</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Source" required>
              <Select value={reading.source} onChange={(e) => setReading({ ...reading, source: e.target.value })}>
                <option value="TEST_DEVICE">Test device</option>
                <option value="TECHNICIAN">Technician entry</option>
                <option value="REAL_BMS">Real BMS export</option>
              </Select>
            </Field>
            <Field label="Recorded at"><input className="input" type="datetime-local" value={reading.recorded_at} onChange={(e) => setReading({ ...reading, recorded_at: e.target.value })} /></Field>
            <Field label="SOC (%)" required><TextInput type="number" min={0} max={100} step="0.1" required value={reading.soc} onChange={(e) => setReading({ ...reading, soc: e.target.value })} /></Field>
            <Field label="Pack voltage (V)" required><TextInput type="number" min={0} max={1500} step="0.1" required value={reading.voltage} onChange={(e) => setReading({ ...reading, voltage: e.target.value })} /></Field>
            <Field label="Temperature (°C)" required><TextInput type="number" min={-40} max={150} step="0.1" required value={reading.temperature} onChange={(e) => setReading({ ...reading, temperature: e.target.value })} /></Field>
            <Field label="Measured SOH (%)"><TextInput type="number" min={0} max={100} step="0.1" value={reading.soh} onChange={(e) => setReading({ ...reading, soh: e.target.value })} /></Field>
            <Field label="Current (A)"><TextInput type="number" min={-2000} max={2000} step="0.1" value={reading.current} onChange={(e) => setReading({ ...reading, current: e.target.value })} /></Field>
            <Field label="Cycle count"><TextInput type="number" min={0} max={20000} value={reading.cycle_count} onChange={(e) => setReading({ ...reading, cycle_count: e.target.value })} /></Field>
            <Field label="Cell voltage min (V)"><TextInput type="number" min={0} max={10} step="0.001" value={reading.cell_voltage_min} onChange={(e) => setReading({ ...reading, cell_voltage_min: e.target.value })} /></Field>
            <Field label="Cell voltage max (V)"><TextInput type="number" min={0} max={10} step="0.001" value={reading.cell_voltage_max} onChange={(e) => setReading({ ...reading, cell_voltage_max: e.target.value })} /></Field>
            <Field label="Internal resistance (mΩ)"><TextInput type="number" min={0} max={2000} step="0.1" value={reading.internal_resistance_mohm} onChange={(e) => setReading({ ...reading, internal_resistance_mohm: e.target.value })} /></Field>
          </div>
          <Field label="Notes"><TextArea rows={2} maxLength={1000} value={reading.notes} onChange={(e) => setReading({ ...reading, notes: e.target.value })} /></Field>
        </form>
      </Modal>

      <Modal
        open={declineOpen}
        onClose={() => setDeclineOpen(false)}
        title="Decline job assignment"
        subtitle="The job will return to your service center for reassignment."
        footer={<><Button variant="ghost" onClick={() => setDeclineOpen(false)}>Cancel</Button><Button variant="danger" loading={statusBusy} onClick={() => void respondJob('DECLINE')}>Decline assignment</Button></>}
      >
        <Field label="Reason (optional)">
          <TextArea rows={3} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} placeholder="e.g. On leave / missing HV tool…" />
        </Field>
      </Modal>
    </div>
  );
}
