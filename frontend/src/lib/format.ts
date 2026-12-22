export function inr(value: number | string | null | undefined, fractions = 0): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '—';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: fractions, maximumFractionDigits: fractions })}`;
}

export function num(value: number | string | null | undefined, digits = 1): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-IN', { maximumFractionDigits: digits });
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(value?: string | null): string {
  if (!value) return '';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Math.max(0, Date.now() - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export function todayInput(daysAhead = 0): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export const STATUS_META: Record<string, { label: string; tone: string }> = {
  PENDING: { label: 'New request', tone: 'amber' },
  CONFIRMED: { label: 'Confirmed', tone: 'blue' },
  VEHICLE_RECEIVED: { label: 'Vehicle received', tone: 'blue' },
  INSPECTION: { label: 'Inspection', tone: 'blue' },
  DIAGNOSIS_COMPLETED: { label: 'Diagnosis ready', tone: 'amber' },
  REPAIR_APPROVED: { label: 'Repair approved', tone: 'green' },
  REPAIR_IN_PROGRESS: { label: 'Repair in progress', tone: 'blue' },
  QUALITY_CHECK: { label: 'Quality check', tone: 'blue' },
  COMPLETED: { label: 'Completed', tone: 'green' },
  CANCELLED: { label: 'Cancelled', tone: 'gray' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  APPROVED: { label: 'Approved', tone: 'green' },
  ACTIVE: { label: 'Active', tone: 'green' },
  SUSPENDED: { label: 'Suspended', tone: 'red' },
  PAID: { label: 'Paid', tone: 'green' },
  REFUNDED: { label: 'Refunded', tone: 'blue' },
  FAILED: { label: 'Failed', tone: 'red' },
  CHARGING: { label: 'Charging', tone: 'blue' },
  AVAILABLE: { label: 'Available', tone: 'green' },
  IN_USE: { label: 'In use', tone: 'blue' },
  MAINTENANCE: { label: 'Maintenance', tone: 'amber' },
  OFFLINE: { label: 'Offline', tone: 'gray' },
  INACTIVE: { label: 'Inactive', tone: 'gray' },
  OPEN: { label: 'Open', tone: 'amber' },
  IN_REVIEW: { label: 'In review', tone: 'blue' },
  RESOLVED: { label: 'Resolved', tone: 'green' },
  REQUESTED: { label: 'Requested', tone: 'amber' },
  FULFILLED: { label: 'Fulfilled', tone: 'green' },
  low: { label: 'Low risk', tone: 'green' },
  moderate: { label: 'Moderate risk', tone: 'amber' },
  high: { label: 'High risk', tone: 'red' },
  critical: { label: 'Critical risk', tone: 'red' },
};

export function statusMeta(status?: string | null): { label: string; tone: string } {
  if (!status) return { label: '—', tone: 'gray' };
  return STATUS_META[status] ?? { label: status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), tone: 'gray' };
}

export const CATEGORY_LABELS: Record<string, string> = {
  two_wheeler: 'Two-wheeler',
  three_wheeler: 'Three-wheeler',
  car: 'Car',
  bus: 'Bus',
  commercial: 'Commercial EV',
  fleet: 'Fleet vehicle',
};

export function categoryLabel(category?: string | null): string {
  if (!category) return '—';
  return CATEGORY_LABELS[category] ?? category;
}

export const SOURCE_LABELS: Record<string, string> = {
  SIMULATED: 'Simulated demo reading',
  REAL_BMS: 'Real BMS export',
  TEST_DEVICE: 'Test device',
  TECHNICIAN: 'Technician entry',
};

export function sourceLabel(source?: string | null): string {
  if (!source) return '—';
  return SOURCE_LABELS[source] ?? source;
}

export function initials(name?: string | null): string {
  if (!name) return 'EV';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'short' });
}

export function roleLabel(role?: string | null): string {
  switch (role) {
    case 'customer':
      return 'EV Owner';
    case 'center_owner':
      return 'Service Center Owner';
    case 'technician':
      return 'Technician';
    case 'station_operator':
      return 'Charging Operator';
    case 'super_admin':
      return 'Super Admin';
    case 'spare_parts_supplier':
      return 'Spare Parts Supplier';
    case 'support_agent':
      return 'Support Agent';
    default:
      return role ?? '';
  }
}

/** Convert a UTC timestamp into a value usable by <input type="datetime-local">. */
export function toDateTimeLocal(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
