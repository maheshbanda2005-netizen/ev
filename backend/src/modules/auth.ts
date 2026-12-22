import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { get, run, tx } from '../db/database.js';
import { env } from '../config/env.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import type { AuthUser, OrganizationRow, Role } from '../types.js';
import { badRequest, conflict, forbidden, unauthorized } from '../utils/errors.js';
import {
  DEFAULT_SERVICE_CATALOG,
  getServiceCatalog,
  newId,
  normaliseEmail,
  notifyUser,
  nowIso,
  recordAudit,
} from '../utils/helpers.js';
import type { CenterRow, MembershipRow, TechnicianRow } from '../services/access.js';

const router = Router();

const chargerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  model: z.string().trim().max(80).optional().nullable(),
  power_kw: z.coerce.number().min(1).max(1000),
  charger_type: z.enum(['AC', 'DC']),
  connector_type: z.string().trim().min(1).max(60),
  price_per_kwh: z.coerce.number().min(0).max(1000),
  protocol: z.string().trim().max(60).optional(),
});

const registerSchema = z.object({
  accountType: z.enum(['customer', 'business']).default('customer'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().min(7, 'Enter a valid phone number').max(20),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  businessType: z.enum(['service_center', 'charging_operator']).optional(),
  organizationName: z.string().trim().max(160).optional(),
  gstin: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  pincode: z.string().trim().max(12).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  description: z.string().trim().max(1000).optional(),
  operatingHours: z.string().trim().max(120).optional(),
  services: z.array(z.string()).optional(),
  amenities: z.array(z.string()).optional(),
  chargers: z.array(chargerSchema).max(10).optional(),
});

export const PUBLIC_USER_COLUMNS = 'id, name, email, phone, role, status, avatar_url, created_at, updated_at';

export function buildMe(user: AuthUser) {
  let organization: OrganizationRow | null = null;
  let center: CenterRow | null = null;
  let technician: TechnicianRow | null = null;

  if (user.role === 'center_owner' || user.role === 'station_operator') {
    const membership = get<MembershipRow>(
      'SELECT * FROM memberships WHERE user_id = ? ORDER BY created_at ASC LIMIT 1',
      user.id,
    );
    if (membership) {
      organization =
        get<OrganizationRow>('SELECT * FROM organizations WHERE id = ?', membership.organization_id) ?? null;
      if (organization?.business_type === 'service_center') {
        center =
          get<CenterRow>(
            'SELECT * FROM service_centers WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1',
            organization.id,
          ) ?? null;
      }
    }
  } else if (user.role === 'technician') {
    technician = get<TechnicianRow>('SELECT * FROM technicians WHERE user_id = ?', user.id) ?? null;
    if (technician) {
      organization = get<OrganizationRow>('SELECT * FROM organizations WHERE id = ?', technician.organization_id) ?? null;
    }
  }

  return { user, organization, center, technician };
}

router.post('/register', async (req, res) => {
  const body = registerSchema.parse(req.body);
  const email = normaliseEmail(body.email);
  if (get('SELECT id FROM users WHERE email = ?', email)) {
    throw conflict('An account with this email already exists. Try signing in instead.');
  }

  const isBusiness = body.accountType === 'business';
  if (isBusiness) {
    if (!body.businessType) throw conflict('Choose a business type');
    if (!body.organizationName || body.organizationName.length < 2) throw conflict('Enter your business name');
    if (!body.address || !body.city || !body.state || !body.pincode) {
      throw conflict('Business address, city, state and pincode are required');
    }
  }

  const passwordHash = await bcrypt.hash(body.password, 10);
  const now = nowIso();
  const userId = newId();
  const role: Role = !isBusiness ? 'customer' : body.businessType === 'service_center' ? 'center_owner' : 'station_operator';

  const result = tx(() => {
    run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      userId,
      body.name,
      email,
      body.phone,
      passwordHash,
      role,
      now,
      now,
    );

    let organizationId: string | null = null;
    let centerId: string | null = null;
    let stationId: string | null = null;

    if (isBusiness && body.businessType) {
      organizationId = newId();
      const orgName = body.organizationName!.trim();
      run(
        `INSERT INTO organizations (id, name, business_type, status, gstin, contact_email, contact_phone, address, city, state, pincode, description, created_by, created_at)
         VALUES (?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        organizationId,
        orgName,
        body.businessType,
        body.gstin || null,
        email,
        body.phone,
        body.address ?? null,
        body.city ?? null,
        body.state ?? null,
        body.pincode ?? null,
        body.description ?? null,
        userId,
        now,
      );
      run(
        `INSERT INTO memberships (id, user_id, organization_id, role, created_at) VALUES (?, ?, ?, ?, ?)`,
        newId(),
        userId,
        organizationId,
        role,
        now,
      );

      if (body.businessType === 'service_center') {
        centerId = newId();
        const selectedServices =
          body.services && body.services.length > 0
            ? body.services
            : getServiceCatalog().map((s) => s.name);
        run(
          `INSERT INTO service_centers (id, organization_id, name, address, city, state, pincode, lat, lng, phone, email, services, operating_hours, description, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          centerId,
          organizationId,
          orgName,
          body.address ?? null,
          body.city ?? null,
          body.state ?? null,
          body.pincode ?? null,
          body.lat ?? null,
          body.lng ?? null,
          body.phone,
          email,
          JSON.stringify(selectedServices),
          body.operatingHours || 'Mon–Sat, 9:00 AM – 7:00 PM',
          body.description ?? null,
          now,
        );
      } else {
        stationId = newId();
        run(
          `INSERT INTO charging_stations (id, organization_id, name, address, city, state, pincode, lat, lng, status, operating_hours, amenities, description, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
          stationId,
          organizationId,
          orgName,
          body.address ?? null,
          body.city ?? null,
          body.state ?? null,
          body.pincode ?? null,
          body.lat ?? null,
          body.lng ?? null,
          body.operatingHours || '24 hours',
          JSON.stringify(body.amenities ?? ['Parking', 'Restroom']),
          body.description ?? null,
          now,
        );
        for (const charger of body.chargers ?? []) {
          const chargerId = newId();
          run(
            `INSERT INTO chargers (id, station_id, name, model, power_kw, charger_type, protocol, status, price_per_kwh, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?, ?)`,
            chargerId,
            stationId,
            charger.name,
            charger.model ?? null,
            charger.power_kw,
            charger.charger_type,
            charger.protocol || 'OCPP 1.6J',
            charger.price_per_kwh,
            now,
            now,
          );
          run(
            `INSERT INTO connectors (id, charger_id, connector_type, power_kw, status, created_at)
             VALUES (?, ?, ?, ?, 'AVAILABLE', ?)`,
            newId(),
            chargerId,
            charger.connector_type,
            charger.power_kw,
            now,
          );
        }
      }
    }

    return { organizationId, centerId, stationId };
  });

  const user = get<AuthUser>(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, userId)!;
  req.user = user;
  const token = signToken(user);
  const me = buildMe(user);

  recordAudit(req, isBusiness ? 'BUSINESS_REGISTERED' : 'CUSTOMER_REGISTERED', 'user', userId, {
    role,
    organizationId: result.organizationId,
    businessType: body.businessType ?? null,
  });

  notifyUser(userId, {
    title: isBusiness ? 'Welcome to EV Care & Charge – verification pending' : 'Welcome to EV Care & Charge',
    message: isBusiness
      ? 'Your business account has been created. Our platform team will review your verification details shortly. You can explore your dashboard in the meantime.'
      : 'Your account is ready. Add your first electric vehicle to start tracking battery health and booking services.',
    type: 'SUCCESS',
    link: isBusiness ? me.user.role === 'center_owner' ? '/center' : '/operator' : '/customer/vehicles',
  });

  res.status(201).json({
    token,
    ...me,
    pendingApproval: isBusiness,
    message: isBusiness
      ? 'Business registered. Verification is pending admin approval.'
      : 'Account created successfully.',
  });
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

router.post('/login', async (req, res) => {
  const body = loginSchema.parse(req.body);
  const email = normaliseEmail(body.email);
  const userRow = get<AuthUser & { password_hash: string }>('SELECT * FROM users WHERE email = ?', email);
  if (!userRow) throw unauthorized('Invalid email or password');
  const valid = await bcrypt.compare(body.password, userRow.password_hash);
  if (!valid) throw unauthorized('Invalid email or password');
  if (userRow.status !== 'ACTIVE') throw forbidden('This account has been suspended. Please contact platform support.');

  const user: AuthUser = {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    phone: userRow.phone,
    role: userRow.role,
    status: userRow.status,
  };
  req.user = user;
  recordAudit(req, 'LOGIN', 'user', user.id, { role: user.role });
  res.json({ token: signToken(user), ...buildMe(user) });
});

router.get('/me', requireAuth, (req, res) => {
  res.json(buildMe(req.user!));
});

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

router.post('/forgot-password', (req, res) => {
  const body = z.object({ email: z.string().trim().email('Enter a valid email address') }).parse(req.body);
  const email = normaliseEmail(body.email);
  const user = get<{ id: string; status: string }>('SELECT id, status FROM users WHERE email = ?', email);
  const genericMessage =
    'If an account exists for that email address, a password reset link has been generated.';

  if (!user || user.status !== 'ACTIVE') {
    return res.json({
      success: true,
      message: genericMessage,
      demo_mode: !env.isProduction,
    });
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashResetToken(rawToken);
  const now = nowIso();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  run(
    `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
    newId(),
    user.id,
    tokenHash,
    expiresAt,
    now,
  );
  recordAudit(req, 'PASSWORD_RESET_REQUESTED', 'user', user.id, { email });

  const demoResetPath = `/reset-password?token=${rawToken}`;
  res.json({
    success: true,
    message: genericMessage,
    demo_mode: !env.isProduction,
    ...(env.isProduction
      ? {}
      : {
          demo_reset_url: demoResetPath,
          demo_notice: 'Demo link only (expires in 30 minutes). External email delivery is not configured in this prototype.',
        }),
  });
});

router.post('/reset-password', async (req, res) => {
  const body = z
    .object({
      token: z.string().trim().min(10, 'Reset token is missing or invalid'),
      new_password: z.string().min(8, 'New password must be at least 8 characters').max(128),
    })
    .parse(req.body);

  const tokenHash = hashResetToken(body.token);
  const record = get<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
    'SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?',
    tokenHash,
  );

  if (!record || record.used_at) {
    throw badRequest('This password reset link is invalid or has already been used.');
  }
  if (record.expires_at <= nowIso()) {
    throw badRequest('This password reset link has expired. Request a new one.');
  }

  const hash = await bcrypt.hash(body.new_password, 10);
  const now = nowIso();
  tx(() => {
    run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hash, now, record.user_id);
    run('UPDATE password_resets SET used_at = ? WHERE id = ?', now, record.id);
  });
  recordAudit(req, 'PASSWORD_RESET_COMPLETED', 'user', record.user_id, {});
  res.json({ success: true, message: 'Password updated. You can now sign in with your new password.' });
});

export default router;
