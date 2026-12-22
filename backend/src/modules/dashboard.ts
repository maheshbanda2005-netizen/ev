import { Router } from 'express';
import { all, get } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { listVehiclesForUser } from './vehicles.js';

const router = Router();

router.get('/dashboard/customer', requireAuth, requireRole('customer'), (req, res) => {
  const user = req.user!;
  const vehicles = listVehiclesForUser(user) as Array<Record<string, any>>;
  const today = new Date().toISOString().slice(0, 10);

  const activeStatuses = ['PENDING', 'CONFIRMED', 'VEHICLE_RECEIVED', 'INSPECTION', 'DIAGNOSIS_COMPLETED', 'REPAIR_APPROVED', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK'];
  const activeBookings = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM service_requests WHERE customer_id = ? AND status IN (${activeStatuses.map(() => '?').join(',')})`,
    user.id,
    ...activeStatuses,
  )?.n ?? 0;
  const completedBookings = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM service_requests WHERE customer_id = ? AND status = 'COMPLETED'`,
    user.id,
  )?.n ?? 0;

  const spend = get<{ service: number; charging: number }>(
    `SELECT
       COALESCE(SUM(CASE WHEN category = 'SERVICE' THEN total ELSE 0 END), 0) AS service,
       COALESCE(SUM(CASE WHEN category = 'CHARGING' THEN total ELSE 0 END), 0) AS charging
     FROM invoices WHERE customer_id = ? AND status = 'PAID'`,
    user.id,
  );
  const unread = get<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', user.id)?.n ?? 0;
  const charging = get<{ sessions: number; energy: number }>(
    `SELECT COUNT(*) AS sessions, COALESCE(SUM(energy_kwh), 0) AS energy FROM charging_sessions WHERE customer_id = ? AND status = 'COMPLETED'`,
    user.id,
  );

  const readings: Array<Record<string, any>> = [];
  for (const v of vehicles) {
    if (v.latest_reading) {
      readings.push({
        vehicle_id: v.id,
        vehicle_name: `${v.brand} ${v.model}`,
        registration_number: v.registration_number,
        category: v.category,
        reading: v.latest_reading,
        prediction: v.latest_prediction,
      });
    }
  }
  readings.sort((a, b) => String(b.reading.recorded_at).localeCompare(String(a.reading.recorded_at)));
  const latestHealth = readings[0] ?? null;

  const upcomingMaintenance = vehicles
    .map((v) => {
      const p = v.latest_prediction;
      if (!p) return null;
      if (p.recommendation_priority === 'routine' && p.risk_level === 'low') return null;
      return {
        vehicle_id: v.id,
        vehicle_name: `${v.brand} ${v.model}`,
        registration_number: v.registration_number,
        priority: p.recommendation_priority,
        risk_level: p.risk_level,
        recommendation: p.maintenance_recommendation,
        created_at: p.created_at,
      };
    })
    .filter(Boolean);

  const activeBooking = get(
    `SELECT sr.id, sr.reference, sr.status, sr.service_type, sr.preferred_date, sr.time_slot, sr.created_at,
            sc.name AS center_name, sc.city AS center_city
     FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
     WHERE sr.customer_id = ? AND sr.status IN (${activeStatuses.map(() => '?').join(',')})
     ORDER BY sr.created_at DESC LIMIT 1`,
    user.id,
    ...activeStatuses,
  ) ?? null;

  const recentBookings = all(
    `SELECT sr.id, sr.reference, sr.status, sr.service_type, sr.preferred_date, sr.created_at,
            sc.name AS center_name, v.brand, v.model, v.registration_number
     FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id JOIN vehicles v ON v.id = sr.vehicle_id
     WHERE sr.customer_id = ? ORDER BY sr.created_at DESC LIMIT 4`,
    user.id,
  );

  const recentNotifications = all(
    `SELECT id, title, message, type, link, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`,
    user.id,
  );

  const warrantyCount = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM warranties w JOIN batteries b ON b.id = w.battery_id JOIN vehicles v ON v.id = b.vehicle_id
     WHERE v.owner_id = ? AND (w.end_date IS NULL OR w.end_date >= ?)`,
    user.id,
    today,
  )?.n ?? 0;

  res.json({
    vehicles,
    counts: {
      vehicles: vehicles.length,
      active_bookings: activeBookings,
      completed_bookings: completedBookings,
      unread_notifications: unread,
      active_warranties: warrantyCount,
      charging_sessions: charging?.sessions ?? 0,
      charging_energy_kwh: Math.round((charging?.energy ?? 0) * 10) / 10,
      total_spent_service: Math.round((spend?.service ?? 0) * 100) / 100,
      total_spent_charging: Math.round((spend?.charging ?? 0) * 100) / 100,
    },
    latest_health: latestHealth,
    upcoming_maintenance: upcomingMaintenance,
    active_booking: activeBooking,
    recent_bookings: recentBookings,
    recent_notifications: recentNotifications,
  });
});

export default router;
