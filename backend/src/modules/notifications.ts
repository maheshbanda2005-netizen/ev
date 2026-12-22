import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { notFound } from '../utils/errors.js';

const router = Router();

router.use('/notifications', requireAuth);

router.get('/notifications', (req, res) => {
  const user = req.user!;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 80)));
  const unreadOnly = String(req.query.unread ?? '') === 'true';
  const notifications = all(
    `SELECT id, title, message, type, link, is_read, created_at FROM notifications
     WHERE user_id = ? ${unreadOnly ? 'AND is_read = 0' : ''} ORDER BY created_at DESC LIMIT ?`,
    user.id,
    limit,
  );
  const unread = get<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', user.id)?.n ?? 0;
  res.json({ notifications, unread_count: unread });
});

router.patch('/notifications/:id/read', requireAuth, (req, res) => {
  const row = get<{ id: string; user_id: string }>('SELECT id, user_id FROM notifications WHERE id = ?', String(req.params.id));
  if (!row || row.user_id !== req.user!.id) throw notFound('Notification not found');
  run('UPDATE notifications SET is_read = 1 WHERE id = ?', row.id);
  res.json({ success: true });
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', req.user!.id);
  res.json({ success: true });
});

// ---------------------------------------------------------------- preferences
const PREFERENCE_FIELDS = [
  'in_app',
  'email',
  'sms',
  'whatsapp',
  'push',
  'booking_updates',
  'payment_updates',
  'battery_alerts',
  'warranty_reminders',
  'marketing',
] as const;

const DEFAULT_PREFERENCES: Record<(typeof PREFERENCE_FIELDS)[number], number> = {
  in_app: 1,
  email: 1,
  sms: 0,
  whatsapp: 0,
  push: 1,
  booking_updates: 1,
  payment_updates: 1,
  battery_alerts: 1,
  warranty_reminders: 1,
  marketing: 0,
};

router.get('/notification-preferences', requireAuth, (req, res) => {
  const row = get<Record<string, any>>('SELECT * FROM notification_preferences WHERE user_id = ?', req.user!.id);
  res.json({
    preferences: row ?? { user_id: req.user!.id, ...DEFAULT_PREFERENCES, updated_at: null },
    defaults: DEFAULT_PREFERENCES,
    delivery_note:
      'In-app notifications are delivered in this demo. Email, SMS, WhatsApp and push preferences are stored for future channel integrations and do not send external messages yet.',
  });
});

router.patch('/notification-preferences', requireAuth, (req, res) => {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of PREFERENCE_FIELDS) shape[field] = z.coerce.boolean().optional();
  const body = z.object(shape).parse(req.body);
  const existing = get<Record<string, any>>('SELECT * FROM notification_preferences WHERE user_id = ?', req.user!.id);
  const merged = { ...DEFAULT_PREFERENCES, ...(existing ?? {}), ...body };
  const now = new Date().toISOString();
  run(
    `INSERT INTO notification_preferences (user_id, in_app, email, sms, whatsapp, push, booking_updates, payment_updates, battery_alerts, warranty_reminders, marketing, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       in_app = excluded.in_app, email = excluded.email, sms = excluded.sms, whatsapp = excluded.whatsapp, push = excluded.push,
       booking_updates = excluded.booking_updates, payment_updates = excluded.payment_updates, battery_alerts = excluded.battery_alerts,
       warranty_reminders = excluded.warranty_reminders, marketing = excluded.marketing, updated_at = excluded.updated_at`,
    req.user!.id,
    merged.in_app ? 1 : 0,
    merged.email ? 1 : 0,
    merged.sms ? 1 : 0,
    merged.whatsapp ? 1 : 0,
    merged.push ? 1 : 0,
    merged.booking_updates ? 1 : 0,
    merged.payment_updates ? 1 : 0,
    merged.battery_alerts ? 1 : 0,
    merged.warranty_reminders ? 1 : 0,
    merged.marketing ? 1 : 0,
    now,
  );
  res.json({
    success: true,
    preferences: get('SELECT * FROM notification_preferences WHERE user_id = ?', req.user!.id),
    delivery_note:
      'In-app notifications are delivered in this demo. Email, SMS, WhatsApp and push preferences are stored for future channel integrations and do not send external messages yet.',
  });
});

export default router;
