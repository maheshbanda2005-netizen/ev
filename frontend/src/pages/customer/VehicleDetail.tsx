import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BatteryCharging,
  Download,
  FileText,
  FlaskConical,
  Gauge,
  ShieldCheck,
  Sparkles,
  Thermometer,
  TrendingDown,
  Wrench,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { downloadFile, get, post } from '../../lib/api';
import { formatDate, formatDateTime, num, sourceLabel } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  KeyValue,
  Modal,
  PageHeader,
  PageLoader,
  SohGauge,
  StatusBadge,
  TableWrap,
  cx,
} from '../../components/ui';
import { AiDisclaimer, DemoBanner, SAFETY_SCENARIOS, SafetyInstructions, type SimScenario } from '../../components/common';
import { LineTrend } from '../../components/charts';
import type { BatteryReport, Prediction, Reading, Vehicle } from '../../types';

interface ReportDetail {
  report: BatteryReport;
  battery: any;
  vehicle: any;
  reading: Reading | null;
  prediction: Prediction | null;
  verifier_name: string | null;
  readings: Reading[];
}

interface PageData {
  vehicle: Vehicle;
  health: any | null;
  insights: any | null;
  predictions: Prediction[];
  reports: BatteryReport[];
}

export default function VehicleDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<PageData>(async () => {
    const vehicle = await get<Vehicle>(`/vehicles/${id}`);
    if (!vehicle.battery) return { vehicle, health: null, insights: null, predictions: [], reports: [] };
    const batteryId = vehicle.battery.id;
    const [health, insights, preds, reports] = await Promise.all([
      get<any>(`/batteries/${batteryId}/health`),
      get<any>(`/batteries/${batteryId}/ai-insights`),
      get<{ predictions: Prediction[] }>(`/batteries/${batteryId}/predictions`),
      get<{ reports: BatteryReport[] }>(`/batteries/${batteryId}/reports`),
    ]);
    return { vehicle, health, insights, predictions: preds.predictions, reports: reports.reports };
  }, [id]);

  const [simOpen, setSimOpen] = useState(false);
  const [scenario, setScenario] = useState<SimScenario>('normal');
  const [simBusy, setSimBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState<ReportDetail | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);

  const latestPrediction: Prediction | null = data?.health?.latest_prediction ?? data?.predictions?.[0] ?? null;
  const latestReading: Reading | null = data?.health?.latest_reading ?? data?.vehicle?.latest_reading ?? null;
  const battery = data?.vehicle?.battery;
  const readings: Reading[] = data?.health?.readings ?? [];

  const chartData = useMemo(
    () =>
      readings.map((r) => ({
        label: new Date(r.recorded_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        soh: r.soh != null ? Number(r.soh) : null,
        temperature: r.temperature != null ? Number(r.temperature) : null,
        voltage: r.voltage != null ? Number(r.voltage) : null,
      })),
    [readings],
  );

  const needsSafety = Boolean(
    latestPrediction &&
      (latestPrediction.is_anomaly ||
        ['high', 'critical'].includes(latestPrediction.risk_level) ||
        (latestReading?.temperature ?? 0) >= 55),
  );

  const cellSpreadMv =
    latestReading?.cell_voltage_max != null && latestReading?.cell_voltage_min != null
      ? Math.round((Number(latestReading.cell_voltage_max) - Number(latestReading.cell_voltage_min)) * 1000)
      : null;

  const runSimulation = async (targetScenario: SimScenario = scenario) => {
    if (!battery) return;
    setSimBusy(true);
    try {
      const res = await post<any>(`/batteries/${battery.id}/simulate`, { scenario: targetScenario });
      toast.success(`Health check complete · risk ${res.prediction?.risk_level ?? 'unknown'} (${res.engine}).`);
      setSimOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not run the simulation.');
    } finally {
      setSimBusy(false);
    }
  };

  const openReport = async (reportId: string) => {
    setReportLoading(true);
    try {
      const detail = await get<ReportDetail>(`/reports/${reportId}`);
      setReportOpen(detail);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not load the report.');
    } finally {
      setReportLoading(false);
    }
  };

  const downloadPdf = async (reportId: string) => {
    setPdfBusy(reportId);
    try {
      await downloadFile(`/reports/${reportId}/pdf`, `battery-report-${reportId.slice(0, 8)}.pdf`);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not download the PDF.');
    } finally {
      setPdfBusy(null);
    }
  };

  if (loading) return <PageLoader label="Loading vehicle and battery health…" />;
  if (error || !data) {
    return (
      <EmptyState
        title="Could not load this vehicle"
        text={error ?? 'It may have been removed.'}
        action={
          <Link to="/customer/vehicles" className="btn btn-outline no-underline">
            Back to my vehicles
          </Link>
        }
      />
    );
  }

  const { vehicle } = data;
  const sohValue = latestPrediction?.soh_estimate ?? latestReading?.soh ?? null;

  return (
    <div className="fade-in">
      <PageHeader
        title={`${vehicle.brand} ${vehicle.model}`}
        subtitle={`${vehicle.registration_number} · ${vehicle.category.replace('_', ' ')}${vehicle.year ? ` · ${vehicle.year}` : ''}`}
        actions={
          <>
            <Link to="/customer/vehicles" className="btn btn-ghost btn-sm no-underline">
              <ArrowLeft size={14} /> All vehicles
            </Link>
            {battery && (
              <>
                <Button size="sm" loading={simBusy} icon={<Sparkles size={14} />} onClick={() => void runSimulation('normal')}>
                  Quick health check
                </Button>
                <Button size="sm" variant="outline" icon={<FlaskConical size={14} />} onClick={() => setSimOpen(true)}>
                  Test scenario
                </Button>
              </>
            )}
          </>
        }
      />

      {!battery ? (
        <EmptyState
          title="No battery record on this vehicle"
          text="Battery details can be added by editing the vehicle."
          action={
            <Link to="/customer/vehicles" className="btn btn-primary no-underline">
              Edit vehicle
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5">
          <div className="grid gap-5 lg:grid-cols-[1.08fr_0.92fr]">
            <Card>
              <CardTitle
                title="Battery health snapshot"
                subtitle={
                  latestReading ? `Latest reading ${formatDateTime(latestReading.recorded_at)} · ${sourceLabel(latestReading.source)}` : 'No readings recorded yet'
                }
                icon={<BatteryCharging size={18} />}
                action={<StatusBadge status={latestPrediction?.risk_level} />}
              />
              <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-center">
                <SohGauge
                  value={sohValue != null ? Number(sohValue) : null}
                  riskLevel={latestPrediction?.risk_level}
                  size={146}
                  footer={
                    <span className="text-[10px] font-semibold text-brand-muted">
                      {latestPrediction ? 'AI estimate' : latestReading ? 'measured' : 'no data'}
                    </span>
                  }
                />
                <div className="grid gap-2.5">
                  {latestPrediction ? (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-2.5">
                          <p className="text-[10px] font-semibold tracking-wide text-brand-muted uppercase">Degradation</p>
                          <p className="tabular-nums text-sm font-bold text-brand-deep">
                            {num(latestPrediction.degradation_rate_per_100_cycles, 2)}%{' '}
                            <span className="text-[10px] font-medium text-brand-muted">/100 cycles</span>
                          </p>
                        </div>
                        <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-2.5">
                          <p className="text-[10px] font-semibold tracking-wide text-brand-muted uppercase">Remaining life</p>
                          <p className="tabular-nums text-sm font-bold text-brand-deep">
                            {num(latestPrediction.remaining_useful_life_cycles, 0)}{' '}
                            <span className="text-[10px] font-medium text-brand-muted">cycles</span>
                          </p>
                        </div>
                        <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-2.5">
                          <p className="text-[10px] font-semibold tracking-wide text-brand-muted uppercase">Confidence</p>
                          <p className="tabular-nums text-sm font-bold text-brand-deep">
                            {latestPrediction.soh_confidence != null ? `${Math.round(Number(latestPrediction.soh_confidence) * 100)}%` : '—'}
                          </p>
                        </div>
                        <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-2.5">
                          <p className="text-[10px] font-semibold tracking-wide text-brand-muted uppercase">Anomaly</p>
                          <p className={cx('text-sm font-bold', latestPrediction.is_anomaly ? 'text-red-600' : 'text-brand-deep')}>
                            {latestPrediction.is_anomaly ? 'Detected' : 'None'}{' '}
                            {latestPrediction.anomaly_score != null && (
                              <span className="tabular-nums text-[10px] font-medium text-brand-muted">({num(latestPrediction.anomaly_score, 2)})</span>
                            )}
                          </p>
                        </div>
                      </div>

                      {latestReading && (
                        <div className="grid grid-cols-3 gap-2 rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2 text-xs">
                          <div>
                            <span className="text-[10px] font-semibold text-brand-muted uppercase">Cell spread</span>
                            <p className={cx('tabular-nums font-bold', cellSpreadMv != null && cellSpreadMv >= 100 ? 'text-red-600' : 'text-brand-deep')}>
                              {cellSpreadMv != null ? `${cellSpreadMv} mV` : '—'}
                            </p>
                          </div>
                          <div>
                            <span className="text-[10px] font-semibold text-brand-muted uppercase">Resistance</span>
                            <p className="tabular-nums font-bold text-brand-deep">
                              {latestReading.internal_resistance_mohm != null ? `${num(latestReading.internal_resistance_mohm, 1)} mΩ` : '—'}
                            </p>
                          </div>
                          <div>
                            <span className="text-[10px] font-semibold text-brand-muted uppercase">Pack temp</span>
                            <p className={cx('tabular-nums font-bold', (latestReading.temperature ?? 0) >= 55 ? 'text-red-600' : 'text-brand-deep')}>
                              {num(latestReading.temperature, 1)} °C
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="rounded-xl border border-brand-line bg-brand-primary-50/40 px-3.5 py-2.5">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold text-brand-primary-600">
                          <Sparkles size={12} /> Maintenance recommendation
                        </p>
                        <p className="mt-1 text-[13px] leading-relaxed text-[#3a4c46]">
                          {latestPrediction.maintenance_recommendation ?? 'Keep monitoring the battery with regular readings.'}
                        </p>
                      </div>
                      <p className="font-mono text-[10px] text-brand-muted">
                        Model {latestPrediction.model_version} · source {latestPrediction.data_source}
                      </p>
                    </>
                  ) : (
                    <EmptyState
                      icon={<Gauge size={20} />}
                      title="No AI analysis yet"
                      text="Simulate a reading and the AI service will estimate SOH, degradation, anomalies and a maintenance recommendation."
                      action={
                        <Button size="sm" icon={<FlaskConical size={14} />} onClick={() => setSimOpen(true)}>
                          Run a simulated reading
                        </Button>
                      }
                    />
                  )}
                </div>
              </div>
              {needsSafety && (
                <div className="mt-4">
                  <SafetyInstructions compact />
                </div>
              )}
              <AiDisclaimer className="mt-4" />
            </Card>

            <div className="grid gap-5">
              <Card>
                <CardTitle title="Battery & warranty details" icon={<ShieldCheck size={18} />} />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <KeyValue label="Serial number">{battery.serial_number ?? 'Not recorded'}</KeyValue>
                  <KeyValue label="Manufacturer">{battery.manufacturer ?? 'Not recorded'}</KeyValue>
                  <KeyValue label="Chemistry">{battery.chemistry ?? 'Unknown'}</KeyValue>
                  <KeyValue label="BMS">{battery.bms_type ?? 'Unknown'}</KeyValue>
                  <KeyValue label="Capacity">{battery.capacity_kwh != null ? `${num(battery.capacity_kwh)} kWh` : 'Unknown'}</KeyValue>
                  <KeyValue label="Nominal voltage">{battery.nominal_voltage != null ? `${num(battery.nominal_voltage)} V` : 'Unknown'}</KeyValue>
                  <KeyValue label="Manufactured">{battery.manufactured_date ? formatDate(battery.manufactured_date) : 'Unknown'}</KeyValue>
                  <KeyValue label="Charger compatibility">{vehicle.charger_compatibility ?? 'Not recorded'}</KeyValue>
                </dl>
                <div className="mt-4 rounded-xl border border-brand-line bg-[#fafcfb] p-3.5">
                  <p className="text-[11px] font-bold tracking-wide text-brand-muted uppercase">Warranty</p>
                  {vehicle.warranty ? (
                    <p className="mt-1 text-sm text-brand-deep">
                      <strong>{vehicle.warranty.provider ?? 'Provider not recorded'}</strong>
                      <span className="block text-xs text-brand-muted">
                        {formatDate(vehicle.warranty.start_date)} → {formatDate(vehicle.warranty.end_date)} ·{' '}
                        {vehicle.warranty.terms ?? 'Terms not recorded'}
                      </span>
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-brand-muted">No warranty recorded. Add it by editing the vehicle.</p>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to="/customer/book" className="btn btn-primary btn-sm no-underline">
                    <Wrench size={13} /> Book service
                  </Link>
                  <Link to="/customer/vehicles" className="btn btn-outline btn-sm no-underline">
                    Edit vehicle details
                  </Link>
                </div>
              </Card>

              <Card>
                <CardTitle title="AI model & data source" subtitle="Every estimate is traceable" icon={<Sparkles size={18} />} />
                <dl className="grid grid-cols-2 gap-3">
                  <KeyValue label="SOH model">{data.insights?.model_info?.model_version ?? latestPrediction?.model_version ?? '—'}</KeyValue>
                  <KeyValue label="Anomaly model">{data.insights?.model_info?.anomaly_model_version ?? '—'}</KeyValue>
                  <KeyValue label="Engine">{data.insights?.model_info?.online ? 'Python FastAPI (online)' : 'Node fallback'}</KeyValue>
                  <KeyValue label="Training data">{data.insights?.model_info?.dataset?.is_synthetic ? 'Synthetic (demo)' : 'See model card'}</KeyValue>
                </dl>
                <div className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                  <Thermometer size={13} className="mt-0.5 shrink-0" />
                  The AI is decision support only. It cannot see physical damage and is not a certified safety inspection.
                </div>
              </Card>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardTitle title="State of health trend" subtitle="Measured SOH from each stored reading" icon={<TrendingDown size={18} />} />
              {chartData.length === 0 ? (
                <EmptyState title="No readings yet" text="Run a simulated reading to begin the trend." />
              ) : (
                <LineTrend
                  data={chartData}
                  xKey="label"
                  height={220}
                  series={[{ key: 'soh', name: 'SOH (%)', color: '#16a36a' }]}
                  domain={[0, 100]}
                  valueFormatter={(v) => `${v}%`}
                />
              )}
            </Card>
            <Card>
              <CardTitle title="Temperature per reading" subtitle="High pack temperature is a safety signal, not just a number" icon={<Thermometer size={18} />} />
              {chartData.length === 0 ? (
                <EmptyState title="No readings yet" />
              ) : (
                <LineTrend
                  data={chartData}
                  xKey="label"
                  height={220}
                  series={[{ key: 'temperature', name: 'Pack temp (°C)', color: '#d97706' }]}
                  valueFormatter={(v) => `${v} °C`}
                />
              )}
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
            <Card>
              <CardTitle
                title="Reading history"
                subtitle={`${readings.length} stored reading${readings.length === 1 ? '' : 's'} (raw data, never overwritten by AI results)`}
                icon={<Activity size={18} />}
              />
              {readings.length === 0 ? (
                <EmptyState title="No readings stored" text="Readings can come from a BMS export, a test device, a technician or a clearly-labelled simulation." />
              ) : (
                <TableWrap>
                  <thead>
                    <tr>
                      <th>Recorded</th>
                      <th>Source</th>
                      <th>SOH</th>
                      <th>SOC</th>
                      <th>Volt</th>
                      <th>Temp</th>
                      <th>Cycles</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...readings]
                      .reverse()
                      .slice(0, 12)
                      .map((r) => (
                        <tr key={r.id}>
                          <td className="whitespace-nowrap">{formatDate(r.recorded_at)}</td>
                          <td>
                            <Badge tone={r.source === 'SIMULATED' ? 'amber' : 'green'}>{r.source.replace('_', ' ')}</Badge>
                          </td>
                          <td className="tabular-nums">{num(r.soh, 1)}</td>
                          <td className="tabular-nums">{num(r.soc, 0)}%</td>
                          <td className="tabular-nums">{num(r.voltage, 1)}</td>
                          <td className={cx('tabular-nums', (r.temperature ?? 0) >= 55 && 'font-bold text-red-600')}>{num(r.temperature, 1)} °C</td>
                          <td className="tabular-nums">{num(r.cycle_count, 0)}</td>
                        </tr>
                      ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>

            <div className="grid content-start gap-5">
              <Card>
                <CardTitle title="Prediction history" subtitle="Latest AI runs for this battery" icon={<Sparkles size={18} />} />
                {data.predictions.length === 0 ? (
                  <p className="text-sm text-brand-muted">No AI predictions yet.</p>
                ) : (
                  <ul className="grid gap-2">
                    {data.predictions.slice(0, 6).map((p) => (
                      <li key={p.id} className="rounded-xl border border-brand-line px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="tabular-nums text-sm font-bold text-brand-deep">{num(p.soh_estimate, 1)}% SOH</span>
                          <StatusBadge status={p.risk_level} />
                        </div>
                        <p className="mt-0.5 text-[11px] text-brand-muted">
                          {formatDateTime(p.created_at)} · {p.is_anomaly ? 'anomaly flagged' : 'no anomaly'} · {p.model_version}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card>
                <CardTitle title="Battery reports" subtitle="Snapshots you can download as PDF" icon={<FileText size={18} />} />
                {data.reports.length === 0 ? (
                  <p className="text-sm text-brand-muted">Reports are created automatically after each analysed reading.</p>
                ) : (
                  <ul className="grid gap-2">
                    {data.reports.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-line px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-brand-deep">{r.title}</p>
                          <p className="text-[10px] text-brand-muted">
                            {formatDate(r.created_at)} · SOH {num(r.soh, 1)}% · {r.source.replace('_', ' ').toLowerCase()}
                            {r.verified_at ? ' · verified' : ''}
                          </p>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => void openReport(r.id)}>
                          View
                        </Button>
                        <Button size="sm" variant="outline" icon={<Download size={12} />} loading={pdfBusy === r.id} onClick={() => void downloadPdf(r.id)}>
                          PDF
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>

          <DemoBanner>
            <strong>Demo data notice:</strong> simulated readings are generated from this vehicle's stored specs and are clearly labelled. They do not describe a real battery. AI estimates on this page are decision support, not a certified safety diagnosis.
          </DemoBanner>
        </div>
      )}

      <Modal
        open={simOpen}
        onClose={() => setSimOpen(false)}
        title="Run a simulated battery reading"
        subtitle="The reading is stored with source SIMULATED, then analysed by the AI service."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSimOpen(false)}>
              Cancel
            </Button>
            <Button loading={simBusy} icon={<FlaskConical size={15} />} onClick={() => void runSimulation()}>
              Simulate &amp; analyse
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {SAFETY_SCENARIOS.map((s) => {
              const active = scenario === s.value;
              const isDanger = s.value === 'hot' || s.value === 'imbalance';
              return (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setScenario(s.value)}
                  className={cx(
                    'rounded-xl border p-3 text-left transition',
                    active
                      ? isDanger
                        ? 'border-red-400 bg-red-50/70 ring-2 ring-red-200'
                        : 'border-brand-primary bg-brand-primary-50/60 ring-2 ring-brand-primary/20'
                      : 'border-brand-line bg-white hover:border-[#b7d2c6]',
                  )}
                >
                  <p className="text-sm font-bold text-brand-deep">{s.label}</p>
                  <p className="mt-0.5 text-xs text-brand-muted">{s.desc}</p>
                </button>
              );
            })}
          </div>
          {scenario === 'hot' || scenario === 'imbalance' ? <SafetyInstructions compact /> : null}
          <Alert tone="info" title="What happens next">
            A reading is generated from your stored pack specs (illustrative defaults are used only when specs are unknown), stored with its source, and analysed. The resulting SOH, degradation, anomaly score, risk level and recommendation are shown on this page. This is synthetic demo data.
          </Alert>
        </div>
      </Modal>

      <Modal
        open={Boolean(reportOpen) || reportLoading}
        onClose={() => setReportOpen(null)}
        title={reportOpen?.report.title ?? 'Loading report…'}
        subtitle={reportOpen ? `Generated ${formatDateTime(reportOpen.report.created_at)} · ${reportOpen.report.source}` : undefined}
        wide
      >
        {reportLoading && !reportOpen ? (
          <PageLoader label="Loading report…" />
        ) : reportOpen ? (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-brand-line p-3">
                <p className="text-[10px] font-bold text-brand-muted uppercase">SOH</p>
                <p className="tabular-nums text-lg font-extrabold text-brand-deep">{num(reportOpen.report.soh, 1)}%</p>
              </div>
              <div className="rounded-xl border border-brand-line p-3">
                <p className="text-[10px] font-bold text-brand-muted uppercase">SOC</p>
                <p className="tabular-nums text-lg font-extrabold text-brand-deep">{num(reportOpen.report.soc, 0)}%</p>
              </div>
              <div className="rounded-xl border border-brand-line p-3">
                <p className="text-[10px] font-bold text-brand-muted uppercase">Risk</p>
                <p className="mt-1">
                  <StatusBadge status={reportOpen.prediction?.risk_level} />
                </p>
              </div>
              <div className="rounded-xl border border-brand-line p-3">
                <p className="text-[10px] font-bold text-brand-muted uppercase">Verified</p>
                <p className="text-xs font-bold text-brand-deep">{reportOpen.verifier_name ?? 'Not verified'}</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold tracking-wide text-brand-muted uppercase">Diagnosis</p>
              <p className="mt-1 text-sm leading-relaxed text-[#3a4c46]">{reportOpen.report.diagnosis ?? 'No diagnosis text.'}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold tracking-wide text-brand-muted uppercase">Recommendations</p>
              <p className="mt-1 text-sm leading-relaxed text-[#3a4c46]">{reportOpen.report.recommendations ?? 'No recommendations recorded.'}</p>
            </div>
            {reportOpen.reading && (
              <div>
                <p className="text-[11px] font-bold tracking-wide text-brand-muted uppercase">Reading snapshot</p>
                <div className="mt-1 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <span>
                    Voltage: <strong>{num(reportOpen.reading.voltage, 1)} V</strong>
                  </span>
                  <span>
                    Temp: <strong>{num(reportOpen.reading.temperature, 1)} °C</strong>
                  </span>
                  <span>
                    Cycles: <strong>{num(reportOpen.reading.cycle_count, 0)}</strong>
                  </span>
                  <span>
                    Cell Δ:{' '}
                    <strong>
                      {reportOpen.reading.cell_voltage_max != null && reportOpen.reading.cell_voltage_min != null
                        ? `${Math.round((reportOpen.reading.cell_voltage_max - reportOpen.reading.cell_voltage_min) * 1000)} mV`
                        : '—'}
                    </strong>
                  </span>
                </div>
              </div>
            )}
            {reportOpen.prediction?.maintenance_recommendation && (
              <Alert tone="info" title="Maintenance recommendation">
                {reportOpen.prediction.maintenance_recommendation}
              </Alert>
            )}
            {(reportOpen.prediction?.is_anomaly || ['high', 'critical'].includes(reportOpen.prediction?.risk_level ?? '')) && <SafetyInstructions />}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" icon={<Download size={14} />} onClick={() => void downloadPdf(reportOpen.report.id)}>
                Download PDF
              </Button>
              <Button variant="ghost" onClick={() => setReportOpen(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
