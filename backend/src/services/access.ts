import { get } from '../db/database.js';
import type { AuthUser, BusinessType, OrganizationRow } from '../types.js';
import { forbidden, notFound } from '../utils/errors.js';

export interface MembershipRow {
  id: string;
  user_id: string;
  organization_id: string;
  role: string;
  created_at: string;
}

export interface CenterRow {
  id: string;
  organization_id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  email: string | null;
  services: string;
  operating_hours: string | null;
  description: string | null;
  created_at: string;
}

export interface TechnicianRow {
  id: string;
  organization_id: string;
  user_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  specialization: string | null;
  status: string;
  created_at: string;
}

export interface OrgContext {
  membership: MembershipRow;
  org: OrganizationRow;
}

export function getOrgContext(userId: string, businessType: BusinessType): OrgContext {
  const membership = get<MembershipRow>(
    'SELECT * FROM memberships WHERE user_id = ? ORDER BY created_at ASC LIMIT 1',
    userId,
  );
  if (!membership) throw forbidden('No business organization is linked to this account');
  const org = get<OrganizationRow>('SELECT * FROM organizations WHERE id = ?', membership.organization_id);
  if (!org) throw forbidden('Business organization not found');
  if (org.business_type !== businessType) {
    throw forbidden('This account is not linked to the required business type');
  }
  return { membership, org };
}

export function requireCenterOrg(userId: string): { membership: MembershipRow; org: OrganizationRow; center: CenterRow } {
  const ctx = getOrgContext(userId, 'service_center');
  if (ctx.org.status !== 'APPROVED') {
    throw forbidden('Your service center is awaiting platform verification. You can explore the dashboard, but actions unlock after approval.');
  }
  const center = get<CenterRow>('SELECT * FROM service_centers WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1', ctx.org.id);
  if (!center) throw notFound('Service center profile not found for this organization');
  return { ...ctx, center };
}

/** Returns center even if pending (for read-only dashboard pages). */
export function getCenterOrgLoose(userId: string): { membership: MembershipRow; org: OrganizationRow; center: CenterRow | undefined } {
  const ctx = getOrgContext(userId, 'service_center');
  const center = get<CenterRow>('SELECT * FROM service_centers WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1', ctx.org.id);
  return { ...ctx, center };
}

export function requireOperatorOrg(userId: string): { membership: MembershipRow; org: OrganizationRow } {
  const ctx = getOrgContext(userId, 'charging_operator');
  if (ctx.org.status !== 'APPROVED') {
    throw forbidden('Your charging business is awaiting platform verification. You can explore the dashboard, but actions unlock after approval.');
  }
  return ctx;
}

export function getTechnicianContext(userId: string): { technician: TechnicianRow; org: OrganizationRow } {
  const technician = get<TechnicianRow>('SELECT * FROM technicians WHERE user_id = ?', userId);
  if (!technician) throw forbidden('Technician profile not found for this account');
  if (technician.status !== 'ACTIVE') throw forbidden('This technician profile is inactive');
  const org = get<OrganizationRow>('SELECT * FROM organizations WHERE id = ?', technician.organization_id);
  if (!org) throw forbidden('Technician organization not found');
  if (org.status !== 'APPROVED') throw forbidden('Your organization is awaiting verification');
  return { technician, org };
}

export interface BatteryAccessRow {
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
  owner_id: string;
  category: string;
  brand: string;
  model: string;
  registration_number: string;
  year: number | null;
  charger_compatibility: string | null;
}

export function assertBatteryAccess(user: AuthUser, batteryId: string): BatteryAccessRow {
  const row = get<BatteryAccessRow>(
    `SELECT b.id, b.vehicle_id, b.serial_number, b.manufacturer, b.chemistry, b.capacity_kwh, b.nominal_voltage,
            b.bms_type, b.manufactured_date, b.created_at,
            v.owner_id, v.category, v.brand, v.model, v.registration_number, v.year, v.charger_compatibility
     FROM batteries b JOIN vehicles v ON v.id = b.vehicle_id WHERE b.id = ?`,
    batteryId,
  );
  if (!row) throw notFound('Battery not found');
  if (user.role === 'super_admin') return row;
  if (user.role === 'customer') {
    if (row.owner_id !== user.id) throw notFound('Battery not found');
    return row;
  }
  if (user.role === 'center_owner') {
    const ctx = getOrgContext(user.id, 'service_center');
    const linked = get(
      `SELECT sr.id FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
       WHERE sr.vehicle_id = ? AND sc.organization_id = ? LIMIT 1`,
      row.vehicle_id,
      ctx.org.id,
    );
    if (!linked) throw notFound('Battery not found');
    return row;
  }
  if (user.role === 'technician') {
    const { technician } = getTechnicianContext(user.id);
    const linked = get(
      `SELECT sr.id FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
       WHERE sr.vehicle_id = ? AND sc.organization_id = ? LIMIT 1`,
      row.vehicle_id,
      technician.organization_id,
    );
    if (!linked) throw notFound('Battery not found');
    return row;
  }
  throw forbidden();
}

export function assertVehicleAccess(user: AuthUser, vehicleId: string): void {
  const v = get<{ owner_id: string; id: string }>('SELECT id, owner_id FROM vehicles WHERE id = ?', vehicleId);
  if (!v) throw notFound('Vehicle not found');
  if (user.role === 'customer' && v.owner_id !== user.id) throw notFound('Vehicle not found');
  if (user.role === 'super_admin') return;
  if (user.role === 'customer') return;
  if (user.role === 'center_owner') {
    const ctx = getOrgContext(user.id, 'service_center');
    const linked = get(
      `SELECT sr.id FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
       WHERE sr.vehicle_id = ? AND sc.organization_id = ? LIMIT 1`,
      vehicleId,
      ctx.org.id,
    );
    if (!linked) throw notFound('Vehicle not found');
    return;
  }
  if (user.role === 'technician') {
    const { technician } = getTechnicianContext(user.id);
    const linked = get(
      `SELECT sr.id FROM service_requests sr JOIN service_centers sc ON sc.id = sr.center_id
       WHERE sr.vehicle_id = ? AND sc.organization_id = ? LIMIT 1`,
      vehicleId,
      technician.organization_id,
    );
    if (!linked) throw notFound('Vehicle not found');
    return;
  }
  throw forbidden();
}
