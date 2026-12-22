import { Router } from 'express';
import { z } from 'zod';
import { all, get, parseJson, run } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { assertBatteryAccess } from '../services/access.js';
import { analyzeReading, parsePrediction, runAnalysisForBattery, type PredictionRow, type ReadingRow, type ReportRow } from '../services/diagnostics.js';
import { getAiModelInfo } from '../services/ai-client.js';
import type { ReadingSource } from '../types.js';
import { badRequest, notFound } from '../utils/errors.js';
import { newId, notifyUser, nowIso, recordAudit, round1 } from '../utils/helpers.js';
import { streamBatteryReportPdf } from '../utils/pdf.js';

const router = Router();

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().finite().optional(),
);

const readingSchema = z.object({
  recorded_at: z.string().optional().nullable(),
  soh: optionalNumber,
  soc: optionalNumber,
  voltage: optionalNumber,
  current: optionalNumber,
  temperature: optionalNumber,
  cycle_count: optionalNumber,
  cell_voltage_min: optionalNumber,
  cell_voltage_max: optionalNumber,
  internal_resistance_mohm: optionalNumber,
  source: z.enum(['REAL_BMS', 'TEST_DEVICE', 'TECHNICIAN', 'SIMULATED']),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const simulateSchema = z.object({
  scenario: z.enum(['normal', 'hot', 'imbalance', 'degraded']).default('normal'),
});

function assertRange(name: string, value: number | undefined, min: number, max: number): void {
  if (value === undefined) return;
  if (value < min || value > max) throw badRequest(`${name} must be between ${min} and ${max}`);
}

function parseRecordedAt(value: string | null | undefined): string {
  if (!value) return nowIso();
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw badRequest('recorded_at must be a valid date/time');
  if (d.getTime() > Date.now() + 5 * 60_000) throw badRequest('recorded_at cannot be in the future');
  return d.toISOString();
}

function defaultPackSpecs(battery: { nominal_voltage: number | null; capacity_kwh: number | null; category: string; chemistry: string | null }) {
  const nominal =
    battery.nominal_voltage ??
    (battery.category === 'bus' ? 540 : battery.category === 'car' || battery.category === 'fleet' ? 320 : battery.category === 'commercial' ? 96 : battery.category === 'three_wheeler' ? 60 : 51.2);
  const capacity = battery.capacity_kwh ?? (battery.category === 'bus' ? 200 : battery.category === 'car' || battery.category === 'fleet' ? 35 : battery.category === 'commercial' ? 15 : battery.category === 'three_wheeler' ? 8 : 3.5);
  const cellNominal = /nmc|nca/i.test(battery.chemistry ?? '') ? 3.7 : 3.2;
  return { nominal, capacity, cellNominal };
}

function buildSimulatedReading(
  battery: { id: string; category: string; chemistry: string | null; nominal_voltage: number | null; capacity_kwh: number | null },
  latest: ReadingRow | undefined,
  latestPrediction: PredictionRow | undefined,
  scenario: 'normal' | 'hot' | 'imbalance' | 'degraded',
) {
  const specs = defaultPackSpecs(battery);
  const prevSoh = latest?.soh ?? latestPrediction?.soh_estimate ?? 96;
  const prevCycles = latest?.cycle_count ?? 120;
  const prevResistance = latest?.internal_resistance_mohm ?? 42;
  const socByScenario = { normal: [48, 82], hot: [50, 56], imbalance: [55, 62], degraded: [32, 40] } as const;
  const [socLo, socHi] = socByScenario[scenario];
  const soc = round1(socLo + Math.random() * (socHi - socLo));
  const cycles = prevCycles + (scenario === 'degraded' ? 35 : scenario === 'normal' ? 3 + Math.floor(Math.random() * 5) : 5);
  const sohDrop = scenario === 'degraded' ? 2.6 : scenario === 'normal' ? 0.08 + Math.random() * 0.14 : 0.12;
  const soh = round1(Math.max(55, prevSoh - sohDrop));
  const tempRanges = { normal: [29, 36.5], hot: [63, 69], imbalance: [38, 42], degraded: [56, 59.5] } as const;
  const [tLo, tHi] = tempRanges[scenario];
  const temperature = round1(tLo + Math.random() * (tHi - tLo));

  let voltageFactor = scenario === 'degraded' ? 0.955 : scenario === 'hot' ? 0.97 : 1;
  let voltage = specs.nominal * (0.9 + 0.12 * soc / 100) * voltageFactor;
  voltage = round1(voltage);

  const cellBase = specs.cellNominal * (voltage / specs.nominal);
  const imbalanceMv =
    scenario === 'hot' ? 62 + Math.random() * 14 : scenario === 'imbalance' ? 128 + Math.random() * 38 : scenario === 'degraded' ? 104 + Math.random() * 14 : 14 + Math.random() * 18;
  const cellMin = Math.round((cellBase - imbalanceMv / 2000) * 1000) / 1000;
  const cellMax = Math.round((cellMin + imbalanceMv / 1000) * 1000) / 1000;

  const cRate = scenario === 'hot' || scenario === 'degraded' ? 0.55 : 0.28;
  const packAmps = (specs.capacity * 1000) / specs.nominal;
  const direction = cycles % 2 === 0 ? -1 : 1;
  let current = round1(direction * packAmps * cRate * (scenario === 'degraded' ? 0.8 : 1));
  // Cap at a realistic connector/charger current for small packs so simulated values stay readable.
  current = Math.sign(current) * Math.min(Math.abs(current), 125);

  const resistance =
    scenario === 'degraded'
      ? round1(Math.max(79, prevResistance * 1.32))
      : round1(prevResistance + (scenario === 'normal' ? 0.2 + Math.random() * 0.5 : 1.2));

  const notesByScenario = {
    normal: 'Simulated normal operating reading with gradual wear.',
    hot: 'Simulated thermal stress: high pack temperature. Demonstrates a safety alert; not a real battery.',
    imbalance: 'Simulated cell voltage imbalance event. Demonstrates a cell-balance alert; not a real battery.',
    degraded: 'Simulated accelerated degradation / stress reading. Demonstrates high-risk AI output; not a real battery.',
  } as const;
  const notes =
    notesByScenario[scenario] +
    (battery.nominal_voltage == null || battery.capacity_kwh == null
      ? ' Pack specs were unknown, so illustrative defaults were used for this simulation only.'
      : '');

  return {
    recorded_at: nowIso(),
    soh,
    soc,
    voltage,
    current,
    temperature,
    cycle_count: cycles,
    cell_voltage_min: cellMin,
    cell_voltage_max: cellMax,
    internal_resistance_mohm: resistance,
    source: 'SIMULATED' as ReadingSource,
    notes,
  };
}

function getBatteryBasics(batteryId: string) {
  const row = get<{
    id: string;
    vehicle_id: string;
    owner_id: string;
    category: string;
    chemistry: string | null;
    nominal_voltage: number | null;
    capacity_kwh: number | null;
    brand: string;
    model: string;
  }>(
    `SELECT b.id, b.vehicle_id, b.chemistry, b.nominal_voltage, b.capacity_kwh, v.owner_id, v.category, v.brand, v.model
     FROM batteries b JOIN vehicles v ON v.id = b.vehicle_id WHERE b.id = ?`,
    batteryId,
  );
  if (!row) throw notFound('Battery not found');
  return row;
}

function listReports(batteryId: string) {
  return all<ReportRow & { verifier_name?: string | null }>(
    `SELECT r.*, u.name AS verifier_name FROM battery_reports r LEFT JOIN users u ON u.id = r.verified_by
     WHERE r.battery_id = ? ORDER BY r.created_at DESC LIMIT 30`,
    batteryId,
  );
}

router.get('/ai/model-info', async (_req, res) => {
  res.json(await getAiModelInfo());
});
router.get('/ai/models', async (_req, res) => {
  res.json(await getAiModelInfo());
});

router.get('/batteries/:id/health', requireAuth, (req, res) => {
  const battery = assertBatteryAccess(req.user!, String(req.params.id));
  const warranty = get('SELECT * FROM warranties WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1', battery.id) ?? null;
  const readings = all<ReadingRow>(
    'SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 120',
    battery.id,
  ).reverse();
  const latestReading = readings.length ? readings[readings.length - 1] : null;
  const predictionRow = get<PredictionRow>('SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1', battery.id);
  const reports = listReports(battery.id);
  res.json({
    battery,
    warranty,
    latest_reading: latestReading,
    latest_prediction: parsePrediction(predictionRow),
    readings,
    reports,
    summary: {
      reading_count: readings.length,
      latest_measured_soh: latestReading?.soh ?? null,
      latest_ai_soh: predictionRow?.soh_estimate ?? null,
      risk_level: predictionRow?.risk_level ?? null,
    },
  });
});

router.get('/batteries/:id/readings', requireAuth, (req, res) => {
  const battery = assertBatteryAccess(req.user!, String(req.params.id));
  const limit = Math.min(500, Math.max(1, Number(req.query.limit ?? 120)));
  const readings = all<ReadingRow>(
    'SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT ?',
    battery.id,
    limit,
  ).reverse();
  res.json({ battery_id: battery.id, readings });
});

router.post('/batteries/:id/readings', requireAuth, requireRole('technician', 'center_owner', 'super_admin'), async (req, res) => {
  const battery = assertBatteryAccess(req.user!, String(req.params.id));
  const body = readingSchema.parse(req.body);
  assertRange('soh', body.soh, 0, 100);
  assertRange('soc', body.soc, 0, 100);
  assertRange('voltage', body.voltage, 0, 1500);
  assertRange('current', body.current, -2000, 2000);
  assertRange('temperature', body.temperature, -40, 150);
  assertRange('cycle_count', body.cycle_count, 0, 20000);
  assertRange('cell_voltage_min', body.cell_voltage_min, 0, 10);
  assertRange('cell_voltage_max', body.cell_voltage_max, 0, 10);
  assertRange('internal_resistance_mohm', body.internal_resistance_mohm, 0, 2000);
  if (body.cell_voltage_min != null && body.cell_voltage_max != null && body.cell_voltage_min > body.cell_voltage_max) {
    throw badRequest('cell_voltage_min cannot be greater than cell_voltage_max');
  }
  if (body.soc == null || body.voltage == null || body.temperature == null) {
    throw badRequest('SOC, voltage and temperature are required for a diagnostic reading');
  }
  const recordedAt = parseRecordedAt(body.recorded_at);
  const readingId = newId();
  const now = nowIso();
  run(
    `INSERT INTO battery_readings (id, battery_id, recorded_at, soh, soc, voltage, current, temperature, cycle_count,
       cell_voltage_min, cell_voltage_max, internal_resistance_mohm, source, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    readingId,
    battery.id,
    recordedAt,
    body.soh ?? null,
    body.soc,
    body.voltage,
    body.current ?? null,
    body.temperature,
    body.cycle_count != null ? Math.round(body.cycle_count) : null,
    body.cell_voltage_min ?? null,
    body.cell_voltage_max ?? null,
    body.internal_resistance_mohm ?? null,
    body.source,
    body.notes || null,
    req.user!.id,
    now,
  );
  const reading = get<ReadingRow>('SELECT * FROM battery_readings WHERE id = ?', readingId)!;
  const analysis = await analyzeReading({ batteryId: battery.id, reading, actorId: req.user!.id, notify: true });
  recordAudit(req, 'DIAGNOSTIC_READING_ADDED', 'battery', battery.id, {
    reading_id: readingId,
    source: body.source,
    soh: body.soh ?? null,
    risk_level: analysis.ai.risk_level,
    anomaly: analysis.ai.is_anomaly,
  });
  res.status(201).json({
    reading,
    prediction: parsePrediction(analysis.prediction),
    report: analysis.report,
    engine: analysis.ai.engine ?? 'unknown',
  });
});

router.post('/batteries/:id/simulate', requireAuth, async (req, res) => {
  const battery = assertBatteryAccess(req.user!, String(req.params.id));
  const { scenario } = simulateSchema.parse(req.body ?? {});
  const basics = getBatteryBasics(battery.id);
  const latest = get<ReadingRow>(
    'SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 1',
    battery.id,
  );
  const latestPrediction = get<PredictionRow>(
    'SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1',
    battery.id,
  );
  const simulated = buildSimulatedReading(
    { id: basics.id, category: basics.category, chemistry: basics.chemistry, nominal_voltage: basics.nominal_voltage, capacity_kwh: basics.capacity_kwh },
    latest,
    latestPrediction,
    scenario,
  );
  const readingId = newId();
  run(
    `INSERT INTO battery_readings (id, battery_id, recorded_at, soh, soc, voltage, current, temperature, cycle_count,
       cell_voltage_min, cell_voltage_max, internal_resistance_mohm, source, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    readingId,
    battery.id,
    simulated.recorded_at,
    simulated.soh,
    simulated.soc,
    simulated.voltage,
    simulated.current,
    simulated.temperature,
    simulated.cycle_count,
    simulated.cell_voltage_min,
    simulated.cell_voltage_max,
    simulated.internal_resistance_mohm,
    'SIMULATED',
    simulated.notes,
    req.user!.id,
    simulated.recorded_at,
  );
  const reading = get<ReadingRow>('SELECT * FROM battery_readings WHERE id = ?', readingId)!;
  const analysis = await analyzeReading({ batteryId: battery.id, reading, actorId: req.user!.id, notify: true });
  recordAudit(req, 'SIMULATED_READING_ADDED', 'battery', battery.id, { reading_id: readingId, scenario, risk_level: analysis.ai.risk_level });
  res.status(201).json({
    reading,
    prediction: parsePrediction(analysis.prediction),
    report: analysis.report,
    engine: analysis.ai.engine ?? 'unknown',
    scenario,
    disclaimer: analysis.ai.data_disclosure,
  });
});

router.post('/ai/analyze', requireAuth, async (req, res) => {
  const body = z.object({ battery_id: z.string().min(1), reading_id: z.string().optional().nullable() }).parse(req.body);
  const battery = assertBatteryAccess(req.user!, body.battery_id);
  if (body.reading_id) {
    const reading = get('SELECT id FROM battery_readings WHERE id = ? AND battery_id = ?', body.reading_id, battery.id);
    if (!reading) throw notFound('Reading not found for this battery');
  }
  const result = await runAnalysisForBattery(battery.id, req.user!.id, body.reading_id ?? undefined, true);
  if (!result) throw badRequest('No battery readings exist yet. Add or simulate a reading before running AI analysis.');
  recordAudit(req, 'AI_ANALYSIS_RUN', 'battery', battery.id, {
    prediction_id: result.prediction.id,
    model_version: result.ai.model_version,
    risk_level: result.ai.risk_level,
  });
  res.status(201).json({
    prediction: parsePrediction(result.prediction),
    report: result.report,
    engine: result.ai.engine ?? 'unknown',
  });
});

router.get('/batteries/:id/predictions', requireAuth, (req, res) => {
  const battery = assertBatteryAccess(req.user!, String(req.params.id));
  const rows = all<PredictionRow>('SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 20', battery.id);
  res.json({ battery_id: battery.id, predictions: rows.map(parsePrediction) });
});

router.get('/batteries/:id/ai-insights', requireAuth, async (req, res) => {
  const battery = assertBatteryAccess(req.user!, String(req.params.id));
  const predictionRow = get<PredictionRow>('SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1', battery.id);
  const history = all<PredictionRow>('SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 12', battery.id).map(parsePrediction);
  const readings = all<ReadingRow>('SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at ASC, created_at ASC', battery.id);
  const modelInfo = await getAiModelInfo();
  res.json({
    battery,
    latest_prediction: parsePrediction(predictionRow),
    prediction_history: history,
    readings: readings.map((r) => ({ id: r.id, recorded_at: r.recorded_at, soh: r.soh, cycle_count: r.cycle_count })),
    model_info: modelInfo,
  });
});

router.get('/batteries/:id/reports', requireAuth, (req, res) => {
  const battery = assertBatteryAccess(req.user!, String(req.params.id));
  res.json({ battery_id: battery.id, reports: listReports(battery.id) });
});

function getReportOr404(reportId: string, user: Parameters<typeof assertBatteryAccess>[0]) {
  const report = get<ReportRow>('SELECT * FROM battery_reports WHERE id = ?', reportId);
  if (!report) throw notFound('Report not found');
  const battery = assertBatteryAccess(user, report.battery_id);
  return { report, battery };
}

router.get('/reports/:id', requireAuth, (req, res) => {
  const { report, battery } = getReportOr404(String(req.params.id), req.user!);
  const vehicle = get('SELECT * FROM vehicles WHERE id = ?', battery.vehicle_id);
  const reading = report.reading_id ? get('SELECT * FROM battery_readings WHERE id = ?', report.reading_id) : null;
  const predictionRow = report.prediction_id ? get<PredictionRow>('SELECT * FROM ai_predictions WHERE id = ?', report.prediction_id) : null;
  const verifier = report.verified_by ? get<{ name: string }>('SELECT name FROM users WHERE id = ?', report.verified_by) : null;
  const readings = all<ReadingRow>('SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at ASC, created_at ASC LIMIT 60', battery.id);
  res.json({
    report,
    battery,
    vehicle,
    reading,
    prediction: parsePrediction(predictionRow ?? undefined),
    verifier_name: verifier?.name ?? null,
    readings,
  });
});

router.get('/reports/:id/pdf', requireAuth, (req, res) => {
  const { report, battery } = getReportOr404(String(req.params.id), req.user!);
  const vehicleRow = get<Record<string, any>>(
    `SELECT v.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone
     FROM vehicles v JOIN users u ON u.id = v.owner_id WHERE v.id = ?`,
    battery.vehicle_id,
  );
  const reading = (report.reading_id ? get<Record<string, any>>('SELECT * FROM battery_readings WHERE id = ?', report.reading_id) : null) ?? null;
  const predictionRow = report.prediction_id ? get<PredictionRow>('SELECT * FROM ai_predictions WHERE id = ?', report.prediction_id) : null;
  const verifier = report.verified_by ? get<{ name: string }>('SELECT name FROM users WHERE id = ?', report.verified_by) : null;
  const readings = all<Record<string, any>>('SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at ASC, created_at ASC LIMIT 60', battery.id);
  const prediction = parsePrediction(predictionRow ?? undefined);
  const explanation = prediction ? (prediction.explanation as Record<string, any> | null) : null;
  const predForPdf = (prediction ? { ...prediction, flags: parseJson<string[]>(explanation?.flags, []) } : null) as Record<string, any> | null;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="battery-report-${report.id.slice(0, 8)}.pdf"`);
  streamBatteryReportPdf(res, {
    report,
    vehicle: vehicleRow ?? {},
    battery,
    reading,
    prediction: predForPdf,
    readings,
    verifierName: verifier?.name ?? null,
  });
});

router.post('/reports/:id/verify', requireAuth, requireRole('technician', 'center_owner', 'super_admin'), (req, res) => {
  const { report, battery } = getReportOr404(String(req.params.id), req.user!);
  const now = nowIso();
  run('UPDATE battery_reports SET verified_by = ?, verified_at = ? WHERE id = ?', req.user!.id, now, report.id);
  const ownerId = get<{ owner_id: string }>('SELECT owner_id FROM vehicles WHERE id = ?', battery.vehicle_id)?.owner_id;
  if (ownerId) {
    notifyUser(ownerId, {
      title: 'Battery report verified by a technician',
      message: `${req.user!.name} verified the battery health report for ${battery.brand} ${battery.model} (${battery.registration_number}).`,
      type: 'DIAGNOSIS',
      link: '/customer/battery-health',
    });
  }
  recordAudit(req, 'REPORT_VERIFIED', 'battery_report', report.id, { battery_id: battery.id });
  res.json({ success: true, verified_by: req.user!.id, verified_by_name: req.user!.name, verified_at: now });
});

export default router;
