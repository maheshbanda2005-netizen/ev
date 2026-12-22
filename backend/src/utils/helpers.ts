import { randomBytes, randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { get, run } from '../db/database.js';

export function newId(): string {
  return randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function round2(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function round1(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 10) / 10;
}

export function toNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function addMinutesIso(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

export function shortCode(prefix: string, length = 4): string {
  return `${prefix}-${randomBytes(Math.ceil(length / 2)).toString('hex').toUpperCase().slice(0, length)}`;
}

export function makeInvoiceNumber(category: 'SERVICE' | 'CHARGING'): string {
  const d = new Date();
  const stamp = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`;
  for (let i = 0; i < 10; i += 1) {
    const candidate = `INV-${category === 'SERVICE' ? 'S' : 'C'}-${stamp}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const existing = get('SELECT id FROM invoices WHERE invoice_number = ?', candidate);
    if (!existing) return candidate;
  }
  return `INV-${category === 'SERVICE' ? 'S' : 'C'}-${Date.now()}`;
}

export function makeServiceReference(): string {
  const d = new Date();
  const stamp = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`;
  for (let i = 0; i < 10; i += 1) {
    const candidate = `SVC-${stamp}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const existing = get('SELECT id FROM service_requests WHERE reference = ?', candidate);
    if (!existing) return candidate;
  }
  return `SVC-${Date.now()}`;
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const TAX_RATE = 0.18;

/** Standard service booking time slots (must match what the customer UI offers). */
export const TIME_SLOTS = ['09:00 – 11:00', '11:00 – 13:00', '14:00 – 16:00', '16:00 – 18:00'];

export interface ServiceCatalogItem {
  name: string;
  base_price: number;
  duration: string;
  description: string;
}

export const DEFAULT_SERVICE_CATALOG: ServiceCatalogItem[] = [
  {
    name: 'Battery Health Inspection',
    base_price: 499,
    duration: '45 min',
    description: 'Multi-point battery inspection with diagnostic report and health certificate.',
  },
  {
    name: 'Battery Diagnostic Scan',
    base_price: 799,
    duration: '60 min',
    description: 'Deep BMS scan, cell balance analysis and AI-assisted health assessment.',
  },
  {
    name: 'Battery Repair',
    base_price: 1499,
    duration: '2–4 hours',
    description: 'Module-level repair by qualified high-voltage technicians.',
  },
  {
    name: 'Battery Replacement',
    base_price: 2999,
    duration: '1–2 days',
    description: 'Battery pack replacement assistance, fitment and calibration.',
  },
  {
    name: 'Periodic Maintenance',
    base_price: 899,
    duration: '60 min',
    description: 'Preventive checks for cooling, connectors, firmware and charging performance.',
  },
  {
    name: 'Emergency Battery Diagnosis',
    base_price: 999,
    duration: 'Priority',
    description: 'Priority diagnosis for overheating, sudden range drop or charging failure.',
  },
  {
    name: 'EV General Servicing',
    base_price: 699,
    duration: '90 min',
    description: 'Brakes, tyres, suspension, wiring and drivetrain checks for your electric vehicle.',
  },
  {
    name: 'Motor & Controller Repair',
    base_price: 1899,
    duration: '1–3 days',
    description: 'Motor, controller and power-electronics diagnosis and repair by EV specialists.',
  },
  {
    name: 'Software Diagnostics & Updates',
    base_price: 599,
    duration: '45 min',
    description: 'Firmware version check, fault-code scan and supported software updates.',
  },
  {
    name: 'Roadside Assistance',
    base_price: 499,
    duration: 'On demand',
    description: 'Mobile EV assistance for breakdowns, flat batteries, charging issues and minor repairs.',
  },
  {
    name: 'Pickup & Drop Service',
    base_price: 399,
    duration: 'Same day',
    description: 'Convenient vehicle collection and delivery to and from your chosen service center.',
  },
  {
    name: 'Warranty & Insurance Support',
    base_price: 299,
    duration: '30 min',
    description: 'Warranty claim paperwork, inspection evidence and insurance coordination support.',
  },
  {
    name: 'Spare Parts & Accessories',
    base_price: 0,
    duration: 'Varies',
    description: 'Genuine and compatible EV spare parts, consumables and accessories fitted by the center.',
  },
];

export interface PlatformConfig {
  platform_name: string;
  support_email: string;
  support_phone: string;
  demo_mode: boolean;
  safety_notice: string;
  default_city: string;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  platform_name: 'EV Care & Charge',
  support_email: 'support@evcarecharge.in',
  support_phone: '+91 40 5550 0199',
  demo_mode: true,
  safety_notice:
    'AI outputs are advisory estimates, not a certified battery safety inspection. Never open, dismantle or repair a high-voltage battery unless you are a qualified technician. For smoke, fire, swelling or overheating, stop charging, keep people away and seek emergency help.',
  default_city: 'Hyderabad',
};

export function getPlatformConfig(): PlatformConfig {
  const row = get<{ value: string }>("SELECT value FROM platform_settings WHERE key = 'platform_config'");
  if (!row) return DEFAULT_PLATFORM_CONFIG;
  try {
    return { ...DEFAULT_PLATFORM_CONFIG, ...(JSON.parse(row.value) as Partial<PlatformConfig>) };
  } catch {
    return DEFAULT_PLATFORM_CONFIG;
  }
}

export function getServiceCatalog(): ServiceCatalogItem[] {
  const row = get<{ value: string }>("SELECT value FROM platform_settings WHERE key = 'service_catalog'");
  if (!row) return DEFAULT_SERVICE_CATALOG;
  try {
    const parsed = JSON.parse(row.value) as ServiceCatalogItem[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SERVICE_CATALOG;
  } catch {
    return DEFAULT_SERVICE_CATALOG;
  }
}

export function getServiceBasePrice(serviceType: string): number {
  const item = getServiceCatalog().find((s) => s.name === serviceType);
  return item ? Number(item.base_price) : 499;
}

export function recordAudit(
  req: Request | null,
  action: string,
  entity: string,
  entityId: string | null,
  details?: unknown,
): void {
  const user = req?.user;
  run(
    `INSERT INTO audit_logs (id, user_id, actor_name, actor_role, action, entity, entity_id, details, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    user?.id ?? null,
    user?.name ?? 'System',
    user?.role ?? 'system',
    action,
    entity,
    entityId,
    details === undefined ? null : typeof details === 'string' ? details : JSON.stringify(details),
    req?.ip ?? null,
    nowIso(),
  );
}

export interface NotificationInput {
  title: string;
  message: string;
  type?: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER' | 'BOOKING' | 'PAYMENT' | 'CHARGING' | 'DIAGNOSIS';
  link?: string | null;
}

export function notifyUser(userId: string, input: NotificationInput): void {
  const notifId = newId();
  const now = nowIso();
  run(
    `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    notifId,
    userId,
    input.title,
    input.message,
    input.type ?? 'INFO',
    input.link ?? null,
    now,
  );
  try {
    const prefs = get<Record<string, number>>('SELECT * FROM notification_preferences WHERE user_id = ?', userId);
    run(
      `INSERT INTO notification_delivery_logs (id, notification_id, user_id, channel, status, provider_response, created_at)
       VALUES (?, ?, ?, 'IN_APP', 'DELIVERED', 'Stored in-app notification', ?)`,
      newId(),
      notifId,
      userId,
      now,
    );
    if (prefs) {
      for (const [col, ch] of [['email', 'EMAIL'], ['sms', 'SMS'], ['whatsapp', 'WHATSAPP'], ['push', 'PUSH']] as const) {
        if (prefs[col]) {
          run(
            `INSERT INTO notification_delivery_logs (id, notification_id, user_id, channel, status, provider_response, created_at)
             VALUES (?, ?, ?, ?, 'SIMULATED_LOGGED', 'External adapter not configured in prototype', ?)`,
            newId(),
            notifId,
            userId,
            ch,
            now,
          );
        }
      }
    }
  } catch {
    // non-fatal delivery logging
  }
}

export function escapeCsv(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
