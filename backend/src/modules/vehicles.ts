import { Router } from 'express';
import { z } from 'zod';
import { all, get, parseJson, run, tx } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { assertVehicleAccess, getOrgContext } from '../services/access.js';
import type { PredictionRow } from '../services/diagnostics.js';
import { parsePrediction } from '../services/diagnostics.js';
import type { AuthUser } from '../types.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { newId, nowIso, recordAudit, toNumberOrNull } from '../utils/helpers.js';

const router = Router();

const dateString = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format').optional(),
);
const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().positive('Must be greater than zero').optional(),
);
const optionalInt = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().int().optional(),
);

const vehicleSchema = z.object({
  category: z.enum(['two_wheeler', 'three_wheeler', 'car', 'bus', 'commercial', 'fleet']),
  brand: z.string().trim().min(1, 'Brand is required').max(80),
  model: z.string().trim().min(1, 'Model is required').max(80),
  registration_number: z.string().trim().min(3, 'Registration number is required').max(24),
  year: optionalInt,
  charger_compatibility: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  battery_serial: z.string().trim().max(100).optional().nullable(),
  battery_manufacturer: z.string().trim().max(100).optional().nullable(),
  battery_chemistry: z.string().trim().max(60).optional().nullable(),
  battery_capacity_kwh: optionalNumber,
  battery_nominal_voltage: optionalNumber,
  bms_type: z.string().trim().max(60).optional().nullable(),
  battery_manufactured_date: dateString,
  warranty_provider: z.string().trim().max(120).optional().nullable(),
  warranty_start: dateString,
  warranty_end: dateString,
  warranty_terms: z.string().trim().max(1000).optional().nullable(),
});

type VehicleInput = z.infer<typeof vehicleSchema>;

interface VehicleRow {
  id: string;
  owner_id: string;
  category: string;
  brand: string;
  model: string;
  registration_number: string;
  year: number | null;
  charger_compatibility: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface BatteryRow {
  id: string;
  vehicle_id: string;
  serial_number: string | null;
  manufacturer: string | null;
  chemistry: string | null;
  capacity_kwh: number | null;
  nominal_voltage: number | null;
  bms_type: string | null;
  manufactured_date: string | null;
  created_at: string;
}

export interface WarrantyRow {
  id: string;
  battery_id: string;
  provider: string | null;
  start_date: string | null;
  end_date: string | null;
  terms: string | null;
  created_at: string;
}

export function getVehicleDetail(vehicleId: string) {
  const vehicle = get<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', vehicleId);
  if (!vehicle) return null;
  const battery = get<BatteryRow>('SELECT * FROM batteries WHERE vehicle_id = ? ORDER BY created_at ASC LIMIT 1', vehicleId) ?? null;
  if (!battery) return { ...vehicle, battery: null, warranty: null, latest_reading: null, latest_prediction: null, active_request: null };
  const warranty = get<WarrantyRow>('SELECT * FROM warranties WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1', battery.id) ?? null;
  const latestReading = get('SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 1', battery.id) ?? null;
  const latestPredictionRow = get<PredictionRow>('SELECT * FROM ai_predictions WHERE battery_id = ? ORDER BY created_at DESC LIMIT 1', battery.id);
  const activeRequest = get(
    `SELECT id, reference, status, service_type, preferred_date, time_slot, center_id
     FROM service_requests WHERE vehicle_id = ? AND status NOT IN ('COMPLETED','CANCELLED','REJECTED')
     ORDER BY created_at DESC LIMIT 1`,
    vehicleId,
  ) ?? null;
  return {
    ...vehicle,
    battery,
    warranty,
    latest_reading: latestReading,
    latest_prediction: parsePrediction(latestPredictionRow),
    active_request: activeRequest,
  };
}

export function listVehiclesForUser(user: AuthUser) {
  let rows: VehicleRow[] = [];
  if (user.role === 'customer') {
    rows = all<VehicleRow>('SELECT * FROM vehicles WHERE owner_id = ? ORDER BY created_at DESC', user.id);
  } else if (user.role === 'super_admin') {
    rows = all<VehicleRow>('SELECT * FROM vehicles ORDER BY created_at DESC LIMIT 200');
  } else if (user.role === 'center_owner') {
    const ctx = getOrgContext(user.id, 'service_center');
    rows = all<VehicleRow>(
      `SELECT DISTINCT v.* FROM vehicles v JOIN service_requests sr ON sr.vehicle_id = v.id
       JOIN service_centers sc ON sc.id = sr.center_id WHERE sc.organization_id = ? ORDER BY v.created_at DESC`,
      ctx.org.id,
    );
  } else {
    rows = all<VehicleRow>(
      `SELECT DISTINCT v.* FROM vehicles v
       JOIN service_requests sr ON sr.vehicle_id = v.id
       JOIN service_centers sc ON sc.id = sr.center_id
       JOIN technicians t ON t.organization_id = sc.organization_id
       WHERE t.user_id = ? ORDER BY v.created_at DESC`,
      user.id,
    );
  }
  return rows.map((v) => getVehicleDetail(v.id)).filter(Boolean);
}

router.get('/', requireAuth, (req, res) => {
  res.json({ vehicles: listVehiclesForUser(req.user!) });
});

router.get('/:id', requireAuth, (req, res) => {
  assertVehicleAccess(req.user!, String(req.params.id));
  res.json(getVehicleDetail(String(req.params.id)));
});

router.post('/', requireAuth, requireRole('customer'), (req, res) => {
  const body = vehicleSchema.parse(req.body) as VehicleInput;
  const user = req.user!;
  const registration = body.registration_number.toUpperCase().replace(/\s+/g, ' ');
  const duplicate = get(
    `SELECT id FROM vehicles WHERE owner_id = ? AND UPPER(registration_number) = ?`,
    user.id,
    registration,
  );
  if (duplicate) throw conflict('You have already registered a vehicle with this registration number');

  const now = nowIso();
  const vehicleId = newId();
  const batteryId = newId();
  const warrantyId = newId();
  const hasWarranty = Boolean(body.warranty_provider || body.warranty_start || body.warranty_end || body.warranty_terms);
  const hasBatteryInfo = Boolean(
    body.battery_serial ||
      body.battery_manufacturer ||
      body.battery_chemistry ||
      body.battery_capacity_kwh != null ||
      body.battery_nominal_voltage != null ||
      body.bms_type ||
      body.battery_manufactured_date,
  );

  tx(() => {
    run(
      `INSERT INTO vehicles (id, owner_id, category, brand, model, registration_number, year, charger_compatibility, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      vehicleId,
      user.id,
      body.category,
      body.brand,
      body.model,
      registration,
      body.year ?? null,
      body.charger_compatibility || null,
      body.notes || null,
      now,
      now,
    );
    // A battery record is always created so diagnostics can be attached. Unknown technical fields stay NULL.
    run(
      `INSERT INTO batteries (id, vehicle_id, serial_number, manufacturer, chemistry, capacity_kwh, nominal_voltage, bms_type, manufactured_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      batteryId,
      vehicleId,
      hasBatteryInfo ? body.battery_serial || null : null,
      hasBatteryInfo ? body.battery_manufacturer || null : null,
      hasBatteryInfo ? body.battery_chemistry || null : null,
      hasBatteryInfo ? body.battery_capacity_kwh ?? null : null,
      hasBatteryInfo ? body.battery_nominal_voltage ?? null : null,
      hasBatteryInfo ? body.bms_type || null : null,
      hasBatteryInfo ? body.battery_manufactured_date ?? null : null,
      now,
    );
    if (hasWarranty) {
      run(
        `INSERT INTO warranties (id, battery_id, provider, start_date, end_date, terms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        warrantyId,
        batteryId,
        body.warranty_provider || null,
        body.warranty_start ?? null,
        body.warranty_end ?? null,
        body.warranty_terms || null,
        now,
      );
    }
  });

  recordAudit(req, 'VEHICLE_ADDED', 'vehicle', vehicleId, {
    category: body.category,
    brand: body.brand,
    model: body.model,
    known_battery_fields: hasBatteryInfo,
  });
  res.status(201).json(getVehicleDetail(vehicleId));
});

const updateSchema = vehicleSchema.partial().extend({
  battery_serial: z.string().trim().max(100).nullable().optional(),
  battery_manufacturer: z.string().trim().max(100).nullable().optional(),
  battery_chemistry: z.string().trim().max(60).nullable().optional(),
  battery_capacity_kwh: optionalNumber.nullable(),
  battery_nominal_voltage: optionalNumber.nullable(),
  bms_type: z.string().trim().max(60).nullable().optional(),
  battery_manufactured_date: dateString.nullable(),
  warranty_provider: z.string().trim().max(120).nullable().optional(),
  warranty_start: dateString.nullable(),
  warranty_end: dateString.nullable(),
  warranty_terms: z.string().trim().max(1000).nullable().optional(),
  charger_compatibility: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

router.patch('/:id', requireAuth, (req, res) => {
  const user = req.user!;
  assertVehicleAccess(user, String(req.params.id));
  if (user.role !== 'customer' && user.role !== 'super_admin') {
    throw badRequest('Only the vehicle owner can edit vehicle details');
  }
  const body = updateSchema.parse(req.body);
  const existing = getVehicleDetail(String(req.params.id))!;
  if (!existing.battery) throw notFound('Battery record missing for vehicle');
  const now = nowIso();
  const v = {
    category: body.category ?? existing.category,
    brand: body.brand ?? existing.brand,
    model: body.model ?? existing.model,
    registration_number:
      body.registration_number !== undefined
        ? body.registration_number.toUpperCase().replace(/\s+/g, ' ')
        : existing.registration_number,
    year: body.year !== undefined ? body.year : existing.year,
    charger_compatibility:
      body.charger_compatibility !== undefined ? body.charger_compatibility : existing.charger_compatibility,
    notes: body.notes !== undefined ? body.notes : existing.notes,
  };
  const b = existing.battery;
  const bat = {
    serial_number: body.battery_serial !== undefined ? body.battery_serial || null : b.serial_number,
    manufacturer: body.battery_manufacturer !== undefined ? body.battery_manufacturer || null : b.manufacturer,
    chemistry: body.battery_chemistry !== undefined ? body.battery_chemistry || null : b.chemistry,
    capacity_kwh:
      body.battery_capacity_kwh !== undefined ? body.battery_capacity_kwh ?? null : b.capacity_kwh,
    nominal_voltage:
      body.battery_nominal_voltage !== undefined ? body.battery_nominal_voltage ?? null : b.nominal_voltage,
    bms_type: body.bms_type !== undefined ? body.bms_type || null : b.bms_type,
    manufactured_date:
      body.battery_manufactured_date !== undefined ? body.battery_manufactured_date ?? null : b.manufactured_date,
  };

  tx(() => {
    run(
      `UPDATE vehicles SET category = ?, brand = ?, model = ?, registration_number = ?, year = ?, charger_compatibility = ?, notes = ?, updated_at = ? WHERE id = ?`,
      v.category,
      v.brand,
      v.model,
      v.registration_number,
      v.year ?? null,
      v.charger_compatibility || null,
      v.notes || null,
      now,
      String(req.params.id),
    );
    run(
      `UPDATE batteries SET serial_number = ?, manufacturer = ?, chemistry = ?, capacity_kwh = ?, nominal_voltage = ?, bms_type = ?, manufactured_date = ? WHERE id = ?`,
      bat.serial_number,
      bat.manufacturer,
      bat.chemistry,
      bat.capacity_kwh,
      bat.nominal_voltage,
      bat.bms_type,
      bat.manufactured_date,
      b.id,
    );
    const touchesWarranty = ['warranty_provider', 'warranty_start', 'warranty_end', 'warranty_terms'].some(
      (k) => k in body,
    );
    if (touchesWarranty) {
      const w = existing.warranty;
      const next = {
        provider: body.warranty_provider !== undefined ? body.warranty_provider || null : w?.provider ?? null,
        start_date: body.warranty_start !== undefined ? body.warranty_start ?? null : w?.start_date ?? null,
        end_date: body.warranty_end !== undefined ? body.warranty_end ?? null : w?.end_date ?? null,
        terms: body.warranty_terms !== undefined ? body.warranty_terms || null : w?.terms ?? null,
      };
      if (w) {
        run(
          `UPDATE warranties SET provider = ?, start_date = ?, end_date = ?, terms = ? WHERE id = ?`,
          next.provider,
          next.start_date,
          next.end_date,
          next.terms,
          w.id,
        );
      } else if (next.provider || next.start_date || next.end_date || next.terms) {
        run(
          `INSERT INTO warranties (id, battery_id, provider, start_date, end_date, terms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          newId(),
          b.id,
          next.provider,
          next.start_date,
          next.end_date,
          next.terms,
          now,
        );
      }
    }
  });

  recordAudit(req, 'VEHICLE_UPDATED', 'vehicle', String(req.params.id), { fields: Object.keys(body) });
  res.json(getVehicleDetail(String(req.params.id)));
});

router.delete('/:id', requireAuth, (req, res) => {
  const user = req.user!;
  assertVehicleAccess(user, String(req.params.id));
  if (user.role !== 'customer' && user.role !== 'super_admin') {
    throw badRequest('Only the vehicle owner can remove a vehicle');
  }
  const active = get(
    `SELECT id FROM service_requests WHERE vehicle_id = ? AND status NOT IN ('COMPLETED','CANCELLED','REJECTED') LIMIT 1`,
    String(req.params.id),
  );
  if (active) throw conflict('This vehicle has an active service booking. Cancel or complete it before removing the vehicle.');
  const live = get(
    `SELECT id FROM charging_sessions WHERE vehicle_id = ? AND status = 'CHARGING' LIMIT 1`,
    String(req.params.id),
  );
  if (live) throw conflict('This vehicle has a charging session in progress.');
  run('DELETE FROM vehicles WHERE id = ?', String(req.params.id));
  recordAudit(req, 'VEHICLE_REMOVED', 'vehicle', String(req.params.id), {});
  res.json({ success: true });
});

export default router;
