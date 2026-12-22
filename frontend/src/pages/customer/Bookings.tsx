import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, ChevronRight, Plus, ReceiptText } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import { Badge, Button, EmptyState, PageHeader, PageLoader, SearchInput, StatusBadge, Tabs } from '../../components/ui';
import { AiDisclaimer } from '../../components/common';

interface RequestRow {
  id: string;
  reference: string;
  status: string;
  service_type: string;
  preferred_date: string | null;
  time_slot: string | null;
  created_at: string;
  center_name: string;
  center_city: string | null;
  brand: string;
  model: string;
  registration_number: string;
  technician_name: string | null;
  invoice_count: number;
}

const ACTIVE = ['PENDING', 'CONFIRMED', 'VEHICLE_RECEIVED', 'INSPECTION', 'DIAGNOSIS_COMPLETED', 'REPAIR_APPROVED', 'REPAIR_IN_PROGRESS', 'QUALITY_CHECK'];

export default function Bookings() {
  const { data, loading, error } = useApi(() => get<{ requests: RequestRow[]; active_statuses: string[] }>('/service-requests'), []);
  const [tab, setTab] = useState('active');
  const [q, setQ] = useState('');

  const requests = data?.requests ?? [];
  const counts = useMemo(
    () => ({
      all: requests.length,
      active: requests.filter((r) => ACTIVE.includes(r.status)).length,
      completed: requests.filter((r) => r.status === 'COMPLETED').length,
      closed: requests.filter((r) => ['CANCELLED', 'REJECTED'].includes(r.status)).length,
    }),
    [requests],
  );

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return requests.filter((r) => {
      if (tab === 'active' && !ACTIVE.includes(r.status)) return false;
      if (tab === 'completed' && r.status !== 'COMPLETED') return false;
      if (tab === 'closed' && !['CANCELLED', 'REJECTED'].includes(r.status)) return false;
      if (ql && !`${r.reference} ${r.service_type} ${r.center_name} ${r.brand} ${r.model} ${r.registration_number}`.toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [requests, tab, q]);

  return (
    <div>
      <PageHeader
        title="Service bookings"
        subtitle="Every request, status change and invoice in one timeline."
        actions={<Link to="/customer/book" className="btn btn-primary btn-sm no-underline"><Plus size={14} /> New booking</Link>}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'active', label: 'Active', count: counts.active },
            { value: 'completed', label: 'Completed', count: counts.completed },
            { value: 'closed', label: 'Cancelled / rejected', count: counts.closed },
            { value: 'all', label: 'All', count: counts.all },
          ]}
        />
        <SearchInput value={q} onChange={setQ} placeholder="Search reference, center, vehicle…" className="sm:w-64" />
      </div>

      {loading ? (
        <PageLoader label="Loading bookings…" />
      ) : error ? (
        <EmptyState title="Could not load bookings" text={error} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck size={22} />}
          title={requests.length === 0 ? 'No service bookings yet' : 'Nothing in this tab'}
          text={requests.length === 0 ? 'Book a battery inspection or repair at a verified center.' : 'Try another tab or clear the search.'}
          action={requests.length === 0 ? <Link to="/customer/book" className="btn btn-primary no-underline">Book a service</Link> : undefined}
        />
      ) : (
        <ul className="grid gap-3">
          {filtered.map((r) => (
            <li key={r.id}>
              <Link to={`/customer/bookings/${r.id}`} className="card flex flex-wrap items-center gap-3 p-4 no-underline transition hover:border-[#b7d2c6] hover:shadow-md">
                <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><CalendarCheck size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-brand-deep">{r.service_type}</span>
                    <Badge tone="gray"><span className="font-mono">{r.reference}</span></Badge>
                    {r.invoice_count > 0 && <Badge tone="blue"><ReceiptText size={10} /> Invoice</Badge>}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-brand-muted">
                    {r.center_name}{r.center_city ? ` · ${r.center_city}` : ''} · {r.brand} {r.model} ({r.registration_number})
                  </span>
                  <span className="mt-0.5 block text-[11px] text-brand-muted">
                    {r.preferred_date ? formatDate(r.preferred_date) : 'No date'} {r.time_slot ? `· ${r.time_slot}` : ''} {r.technician_name ? `· technician ${r.technician_name}` : ''}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  <ChevronRight size={16} className="text-brand-muted" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="card p-4 text-center"><p className="text-2xl font-extrabold text-brand-deep">{counts.active}</p><p className="text-xs text-brand-muted">Active bookings</p></div>
        <div className="card p-4 text-center"><p className="text-2xl font-extrabold text-brand-deep">{counts.completed}</p><p className="text-xs text-brand-muted">Completed services</p></div>
        <div className="card p-4 text-center"><p className="text-2xl font-extrabold text-brand-deep">{requests.reduce((s, r) => s + Number(r.invoice_count ?? 0), 0)}</p><p className="text-xs text-brand-muted">Invoices generated</p></div>
      </div>
      <AiDisclaimer className="mt-5" />
    </div>
  );
}
