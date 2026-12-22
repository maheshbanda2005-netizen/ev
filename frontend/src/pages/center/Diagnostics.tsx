import { useMemo, useState, type FormEvent } from 'react';
import { Activity, BatteryCharging, Download, FileText, FlaskConical, Search, Sparkles, Thermometer } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { downloadFile, get, post } from '../../lib/api';
import { formatDate, formatDateTime, num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, TextArea, TextInput } from '../../components/ui';
import { AiDisclaimer, SafetyInstructions } from '../../components/common';

interface DiagnosticRow {
  battery_id: string;
  serial_number: string | null;
  manufacturer: string | null;
  chemistry: string | null;
  capacity_kwh: number | null;
  nominal_voltage: number | null;
  bms_type: string | null;
  vehicle_id: string;
  brand: string;
  model: string;
  registration_number: string;
  category: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  latest_reading: any | null;
  latest_prediction: any | null;
  reports: any[];
  reading_count: number;
}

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

export default function CenterDiagnostics() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ diagnostics: DiagnosticRow[]; pending_approval?: boolean }>('/center/diagnostics'), []);
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<DiagnosticRow | null>(null);
  const [reading, setReading] = useState(EMPTY_READING);
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState<string | null>(null);

  const rows = useMemo(() => {
    const list = data?.diagnostics ?? [];
    const ql = q.trim().toLowerCase();
    if (!ql) return list;
    return list.filter((r) => `${r.brand} ${r.model} ${r.registration_number} ${r.customer_name} ${r.customer_email} ${r.serial_number ?? ''}`.toLowerCase().includes(ql));
  }, [data, q]);

  const submitReading = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { source: reading.source };
      for (const key of ['soh', 'soc', 'voltage', 'current', 'temperature', 'cycle_count', 'cell_voltage_min', 'cell_voltage_max', 'internal_resistance_mohm'] as const) {
        if (reading[key] !== '') payload[key] = Number(reading[key]);
      }
      if (reading.recorded_at) payload.recorded_at = reading.recorded_at;
      if (reading.notes.trim()) payload.notes = reading.notes.trim();
      const res = await post<any>(`/batteries/${target.battery_id}/readings`, payload);
      toast.success(`Reading stored and analysed · risk ${res.prediction?.risk_level ?? 'unknown'}.`);
      setTarget(null);
      setReading(EMPTY_READING);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not store the reading.');
    } finally {
      setBusy(false);
    }
  };

  const analyze = async (row: DiagnosticRow) => {
    setAnalyzing(row.battery_id);
    try {
      const res = await post<any>('/ai/analyze', { battery_id: row.battery_id });
      toast.success(`AI analysis complete · risk ${res.prediction?.risk_level ?? 'unknown'} (${res.engine}).`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not run AI analysis.');
    } finally {
      setAnalyzing(null);
    }
  };

  const pdf = async (reportId: string) => {
    try {
      await downloadFile(`/reports/${reportId}/pdf`, `battery-report-${reportId.slice(0, 8)}.pdf`);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not download the report.');
    }
  };

  return (
    <div>
      <PageHeader title="Battery diagnostics" subtitle="Batteries belonging to customers of your center. Record test readings and review AI results." />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vehicle, customer, serial…" />
        </div>
        <p className="text-xs text-brand-muted">{rows.length} batter{rows.length === 1 ? 'y' : 'ies'} linked to your center</p>
      </div>

      {loading ? (
        <PageLoader label="Loading diagnostics…" />
      ) : error ? (
        <EmptyState title="Could not load diagnostics" text={error} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<BatteryCharging size={22} />} title="No customer batteries yet" text="Once a customer books your center, their EV battery appears here for inspection." />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {rows.map((row) => {
            const pred = row.latest_prediction;
            const read = row.latest_reading;
            const risky = pred?.is_anomaly || ['high', 'critical'].includes(pred?.risk_level ?? '') || (read?.temperature ?? 0) >= 55;
            return (
              <Card key={row.battery_id} className="flex flex-col">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-bold text-brand-deep">{row.brand} {row.model}</h3>
                    <p className="text-xs text-brand-muted">{row.registration_number} · {row.customer_name} ({row.customer_email})</p>
                  </div>
                  {pred ? <StatusBadge status={pred.risk_level} /> : <Badge tone="gray">No AI run</Badge>}
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {row.chemistry && <Badge tone="green">{row.chemistry}</Badge>}
                  {row.capacity_kwh != null && <Badge tone="gray">{num(row.capacity_kwh)} kWh</Badge>}
                  {row.nominal_voltage != null && <Badge tone="gray">{num(row.nominal_voltage)} V</Badge>}
                  <Badge tone="blue">{row.reading_count} reading{row.reading_count === 1 ? '' : 's'}</Badge>
                </div>

                <div className="mt-3 grid gap-2 rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-xs sm:grid-cols-2">
                  {read ? (
                    <>
                      <span className="flex items-center gap-1"><Activity size={12} className="text-brand-primary" /> SOH {num(read.soh, 1)}% · SOC {num(read.soc, 0)}%</span>
                      <span className="flex items-center gap-1"><Thermometer size={12} className={read.temperature >= 55 ? 'text-red-600' : 'text-brand-primary'} /> {num(read.temperature, 1)} °C · {num(read.voltage, 1)} V</span>
                      <span className="text-brand-muted">Cycles {num(read.cycle_count, 0)} · {read.source.replace('_', ' ').toLowerCase()}</span>
                      <span className="text-brand-muted">Recorded {formatDateTime(read.recorded_at)}</span>
                    </>
                  ) : (
                    <span className="text-brand-muted sm:col-span-2">No reading recorded yet. Add a test-device or technician reading.</span>
                  )}
                </div>

                {pred && (
                  <div className="mt-2 rounded-xl border border-brand-line px-3 py-2 text-xs">
                    <p className="font-bold text-brand-deep">AI SOH {num(pred.soh_estimate, 1)}% <span className="font-medium text-brand-muted">· degradation {num(pred.degradation_rate_per_100_cycles, 2)}%/100 cyc · ~{num(pred.remaining_useful_life_cycles, 0)} cycles left</span></p>
                    <p className="mt-0.5 leading-relaxed text-brand-muted">{pred.maintenance_recommendation}</p>
                    <p className="mt-0.5 text-[10px] text-brand-muted">Model {pred.model_version} · source {pred.data_source}</p>
                  </div>
                )}

                {risky && <div className="mt-2"><SafetyInstructions compact /></div>}

                {row.reports.length > 0 && (
                  <ul className="mt-2 grid gap-1.5">
                    {row.reports.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-line px-2.5 py-1.5">
                        <FileText size={12} className="text-brand-primary" />
                        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-brand-deep">{r.title}</span>
                        <span className="text-[10px] text-brand-muted">{formatDate(r.created_at)}</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => void pdf(r.id)}><Download size={12} /> PDF</button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  <Button size="sm" variant="outline" icon={<FlaskConical size={13} />} onClick={() => setTarget(row)}>Add reading</Button>
                  <Button size="sm" variant="dark" icon={<Sparkles size={13} />} loading={analyzing === row.battery_id} disabled={row.reading_count === 0} onClick={() => void analyze(row)}>Run AI analysis</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <AiDisclaimer className="mt-5" />
      <p className="mt-2 text-[11px] leading-relaxed text-brand-muted">
        Only readings for EVs linked to your center are accessible. AI outputs are decision support estimates, not a certified battery safety diagnosis. If a pack is overheating, swollen or smoking, follow the safety instructions and contact emergency services.
      </p>

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Record a diagnostic reading"
        subtitle={target ? `${target.brand} ${target.model} · ${target.registration_number} · battery ${target.battery_id.slice(0, 8)}` : undefined}
        wide
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button form="reading-form" type="submit" loading={busy}>Store &amp; analyse</Button></>}
      >
        <form id="reading-form" className="grid gap-4" onSubmit={submitReading}>
          <Alert tone="info" title="Required for a diagnostic reading">
            SOC, voltage and temperature are required. Readings are stored with their source and never overwritten by AI results.
          </Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Source" required>
              <Select value={reading.source} onChange={(e) => setReading({ ...reading, source: e.target.value })}>
                <option value="TEST_DEVICE">Test device</option>
                <option value="TECHNICIAN">Technician entry</option>
                <option value="REAL_BMS">Real BMS export</option>
              </Select>
            </Field>
            <Field label="Recorded at" hint="Leave blank for now">
              <input className="input" type="datetime-local" value={reading.recorded_at} onChange={(e) => setReading({ ...reading, recorded_at: e.target.value })} />
            </Field>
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
          <Field label="Notes"><TextArea rows={2} maxLength={1000} value={reading.notes} onChange={(e) => setReading({ ...reading, notes: e.target.value })} placeholder="Test conditions, equipment used, observations…" /></Field>
        </form>
      </Modal>
    </div>
  );
}
