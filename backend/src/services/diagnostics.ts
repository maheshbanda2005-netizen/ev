import { all, get, parseJson, run, tx } from '../db/database.js';
import type { ReadingSource } from '../types.js';
import { newId, notifyUser, nowIso } from '../utils/helpers.js';
import { analyzeBattery, type AiResult } from './ai-client.js';

export interface ReadingRow {
  id: string;
  battery_id: string;
  recorded_at: string;
  soh: number | null;
  soc: number | null;
  voltage: number | null;
  current: number | null;
  temperature: number | null;
  cycle_count: number | null;
  cell_voltage_min: number | null;
  cell_voltage_max: number | null;
  internal_resistance_mohm: number | null;
  source: ReadingSource;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface PredictionRow {
  id: string;
  battery_id: string;
  reading_id: string | null;
  model_version: string;
  anomaly_model_version: string | null;
  soh_estimate: number | null;
  soh_measured: number | null;
  soh_confidence: number | null;
  degradation_rate_per_100_cycles: number | null;
  predicted_soh_next_100_cycles: number | null;
  remaining_cycles_to_80: number | null;
  anomaly_score: number | null;
  is_anomaly: number;
  risk_level: string | null;
  maintenance_recommendation: string | null;
  recommendation_priority: string | null;
  explanation: string | null;
  raw_response: string | null;
  data_source: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ReportRow {
  id: string;
  battery_id: string;
  reading_id: string | null;
  prediction_id: string | null;
  title: string | null;
  soh: number | null;
  soc: number | null;
  diagnosis: string | null;
  recommendations: string | null;
  source: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_by: string | null;
  created_at: string;
}

interface BatteryMetaRow {
  id: string;
  vehicle_id: string;
  serial_number: string | null;
  manufacturer: string | null;
  chemistry: string | null;
  capacity_kwh: number | null;
  nominal_voltage: number | null;
  bms_type: string | null;
  manufactured_date: string | null;
  owner_id: string;
  category: string;
  brand: string;
  model: string;
  registration_number: string;
}

function monthsSince(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const months = (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24 * 30.4375);
  return months > 0 ? Math.round(months * 10) / 10 : null;
}

export function parsePrediction(row: PredictionRow | undefined) {
  if (!row) return null;
  return {
    ...row,
    is_anomaly: Boolean(row.is_anomaly),
    explanation: parseJson(row.explanation, null),
    raw_response: undefined,
  };
}

export async function analyzeReading(params: {
  batteryId: string;
  reading: ReadingRow;
  actorId: string | null;
  notify?: boolean;
}): Promise<{ prediction: PredictionRow; report: ReportRow; ai: AiResult }> {
  const battery = get<BatteryMetaRow>(
    `SELECT b.id, b.vehicle_id, b.serial_number, b.manufacturer, b.chemistry, b.capacity_kwh, b.nominal_voltage,
            b.bms_type, b.manufactured_date, v.owner_id, v.category, v.brand, v.model, v.registration_number
     FROM batteries b JOIN vehicles v ON v.id = b.vehicle_id WHERE b.id = ?`,
    params.batteryId,
  );
  if (!battery) throw new Error('Battery not found for analysis');

  const historyRows = all<ReadingRow>(
    `SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 60`,
    params.batteryId,
  ).reverse();

  const reading = params.reading;
  const ai = await analyzeBattery({
    battery_id: battery.id,
    chemistry: battery.chemistry,
    capacity_kwh: battery.capacity_kwh,
    nominal_voltage: battery.nominal_voltage,
    cycle_count: reading.cycle_count,
    soh_measured: reading.soh,
    soc: reading.soc,
    voltage: reading.voltage,
    current: reading.current,
    temperature: reading.temperature,
    cell_voltage_min: reading.cell_voltage_min,
    cell_voltage_max: reading.cell_voltage_max,
    internal_resistance_mohm: reading.internal_resistance_mohm,
    age_months: monthsSince(battery.manufactured_date),
    history: historyRows.map((r) => ({
      soh: r.soh,
      cycle_count: r.cycle_count,
      temperature: r.temperature,
      voltage: r.voltage,
      soc: r.soc,
      recorded_at: r.recorded_at,
    })),
  });

  const predictionId = newId();
  const reportId = newId();
  const createdAt = nowIso();

  const measuredText = reading.soh != null ? `BMS-reported SOH is ${reading.soh}%. ` : '';
  const diagnosis =
    `${measuredText}AI-estimated SOH is ${ai.soh_estimate}% (confidence ${Math.round(ai.soh_confidence * 100)}%). ` +
    `Modelled degradation: ${ai.degradation_rate_per_100_cycles}% SOH per 100 cycles; projected SOH after 100 more cycles: ` +
    `${ai.predicted_soh_next_100_cycles}%. Anomaly score ${ai.anomaly_score} (${ai.is_anomaly ? 'anomaly detected' : 'no anomaly'}). ` +
    `Risk level: ${ai.risk_level.toUpperCase()}. ${ai.data_disclosure}`;
  const recs = [
    ai.maintenance_recommendation,
    ai.anomaly_flags.length ? `Observations: ${ai.anomaly_flags.join('; ')}.` : '',
    'This is an AI-assisted estimate, not a certified safety inspection. For unusual heat, swelling, smoke or odour, stop use and consult a qualified technician.',
  ]
    .filter(Boolean)
    .join('\n');

  tx(() => {
    run(
      `INSERT INTO ai_predictions (
         id, battery_id, reading_id, model_version, anomaly_model_version, soh_estimate, soh_measured, soh_confidence,
         degradation_rate_per_100_cycles, predicted_soh_next_100_cycles, remaining_cycles_to_80, anomaly_score, is_anomaly,
         risk_level, maintenance_recommendation, recommendation_priority, explanation, raw_response, data_source, created_by, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      predictionId,
      battery.id,
      reading.id,
      ai.model_version,
      ai.anomaly_model_version,
      ai.soh_estimate,
      ai.soh_measured,
      ai.soh_confidence,
      ai.degradation_rate_per_100_cycles,
      ai.predicted_soh_next_100_cycles,
      ai.remaining_cycles_to_80,
      ai.anomaly_score,
      ai.is_anomaly,
      ai.risk_level,
      ai.maintenance_recommendation,
      ai.recommendation_priority,
      JSON.stringify({ summary: ai.explanation.summary, factors: ai.explanation.factors, flags: ai.anomaly_flags }),
      JSON.stringify(ai),
      reading.source,
      params.actorId,
      createdAt,
    );
    run(
      `INSERT INTO battery_reports (id, battery_id, reading_id, prediction_id, title, soh, soc, diagnosis, recommendations, source, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      reportId,
      battery.id,
      reading.id,
      predictionId,
      `${battery.brand} ${battery.model} – Battery Health Report`,
      reading.soh ?? ai.soh_estimate,
      reading.soc,
      diagnosis,
      recs,
      reading.source,
      params.actorId,
      createdAt,
    );
  });

  if (params.notify !== false && !['low'].includes(ai.risk_level)) {
    const isCritical = ai.risk_level === 'critical';
    const isHigh = ai.risk_level === 'high';
    if (isCritical || isHigh) {
      notifyUser(battery.owner_id, {
        title: isCritical ? 'Critical battery alert – stop use and seek inspection' : 'Battery inspection recommended',
        message: isCritical
          ? `${battery.brand} ${battery.model} (${battery.registration_number}): ${ai.maintenance_recommendation}`
          : `${battery.brand} ${battery.model}: ${ai.maintenance_recommendation}`,
        type: isCritical ? 'DANGER' : 'WARNING',
        link: '/customer/battery-health',
      });
    }
  }

  const prediction = get<PredictionRow>('SELECT * FROM ai_predictions WHERE id = ?', predictionId)!;
  const report = get<ReportRow>('SELECT * FROM battery_reports WHERE id = ?', reportId)!;
  return { prediction, report, ai };
}

export async function runAnalysisForBattery(batteryId: string, actorId: string | null, readingId?: string, notify = true) {
  let reading: ReadingRow | undefined;
  if (readingId) {
    reading = get<ReadingRow>('SELECT * FROM battery_readings WHERE id = ? AND battery_id = ?', readingId, batteryId);
  } else {
    reading = get<ReadingRow>(
      'SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 1',
      batteryId,
    );
  }
  if (!reading) return null;
  return analyzeReading({ batteryId, reading, actorId, notify });
}
