import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { get, run } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { conflict, forbidden, notFound, unauthorized } from '../utils/errors.js';
import { newId, normaliseEmail, nowIso, recordAudit } from '../utils/helpers.js';

const router = Router();

router.patch('/profile', requireAuth, (req, res) => {
  const user = req.user!;
  const body = z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().min(7).max(20).optional(),
      email: z.string().trim().email().optional(),
      avatar_url: z.string().trim().max(500).nullable().optional(),
    })
    .parse(req.body);
  let email: string | undefined;
  if (body.email) {
    email = normaliseEmail(body.email);
    const existing = get<{ id: string }>('SELECT id FROM users WHERE email = ? AND id != ?', email, user.id);
    if (existing) throw conflict('That email address is already in use by another account');
  }
  const now = nowIso();
  const current = get<{ avatar_url?: string | null }>('SELECT avatar_url FROM users WHERE id = ?', user.id);
  run(
    'UPDATE users SET name = ?, phone = ?, email = ?, avatar_url = ?, updated_at = ? WHERE id = ?',
    body.name ?? user.name,
    body.phone ?? user.phone,
    email ?? user.email,
    body.avatar_url !== undefined ? body.avatar_url || null : current?.avatar_url ?? null,
    now,
    user.id,
  );
  recordAudit(req, 'PROFILE_UPDATED', 'user', user.id, { fields: Object.keys(body) });
  res.json(get('SELECT id, name, email, phone, role, status, avatar_url, created_at, updated_at FROM users WHERE id = ?', user.id));
});

router.post('/profile/change-password', requireAuth, async (req, res) => {
  const user = req.user!;
  const body = z
    .object({
      current_password: z.string().min(1),
      new_password: z.string().min(8, 'New password must be at least 8 characters').max(128),
    })
    .parse(req.body);
  const row = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', user.id);
  if (!row) throw notFound('Account not found');
  const ok = await bcrypt.compare(body.current_password, row.password_hash);
  if (!ok) throw unauthorized('Current password is incorrect');
  const hash = await bcrypt.hash(body.new_password, 10);
  run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hash, nowIso(), user.id);
  recordAudit(req, 'PASSWORD_CHANGED', 'user', user.id, {});
  res.json({ success: true, message: 'Password updated successfully.' });
});

router.delete('/profile', requireAuth, async (req, res) => {
  const user = req.user!;
  if (user.role !== 'customer') {
    throw forbidden('Business, technician and admin accounts cannot be self-deleted. Contact platform support to close your account.');
  }
  const body = z.object({ password: z.string().min(1), confirmation: z.literal('DELETE') }).parse(req.body ?? {});
  const row = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', user.id);
  if (!row) throw notFound('Account not found');
  const ok = await bcrypt.compare(body.password, row.password_hash);
  if (!ok) throw unauthorized('Password is incorrect');
  const hasActive = get(
    `SELECT id FROM service_requests WHERE customer_id = ? AND status NOT IN ('COMPLETED','CANCELLED','REJECTED') LIMIT 1`,
    user.id,
  );
  if (hasActive) throw conflict('You have an active service booking. Please cancel or complete it before deleting your account.');
  const hasCharging = get("SELECT id FROM charging_sessions WHERE customer_id = ? AND status = 'CHARGING' LIMIT 1", user.id);
  if (hasCharging) throw conflict('You have a charging session in progress. Stop it before deleting your account.');
  recordAudit(req, 'ACCOUNT_DELETED', 'user', user.id, { role: user.role, email: user.email });
  run('DELETE FROM users WHERE id = ?', user.id);
  res.json({ success: true, message: 'Your account and associated personal data have been deleted.' });
});

export default router;
