import { useMemo, useState } from 'react';
import { Mail, Phone, Search, Users } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import { Badge, EmptyState, PageHeader, PageLoader, TextInput, TableWrap } from '../../components/ui';

export default function CenterCustomers() {
  const { data, loading, error } = useApi(() => get<{ customers: any[] }>('/center/customers'), []);
  const [q, setQ] = useState('');
  const customers = data?.customers ?? [];
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (!ql) return customers;
    return customers.filter((c) => `${c.name} ${c.email} ${c.phone ?? ''}`.toLowerCase().includes(ql));
  }, [customers, q]);

  return (
    <div>
      <PageHeader title="Customers" subtitle="EV owners who have booked your service center." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone…" />
        </div>
        <p className="text-xs text-brand-muted">{filtered.length} customer{filtered.length === 1 ? '' : 's'}</p>
      </div>

      {loading ? (
        <PageLoader label="Loading customers…" />
      ) : error ? (
        <EmptyState title="Could not load customers" text={error} />
      ) : customers.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title="No customers yet" text="Customers appear here after they book a service at your center." />
      ) : (
        <TableWrap>
          <thead><tr><th>Customer</th><th>Contact</th><th>Vehicles</th><th>Requests</th><th>Completed</th><th>Total paid</th><th>Last booking</th></tr></thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id}>
                <td><p className="text-xs font-bold text-brand-deep">{c.name}</p><p className="text-[10px] text-brand-muted">Joined {formatDate(c.created_at)}</p></td>
                <td><span className="flex items-center gap-1 text-[11px] text-brand-muted"><Mail size={11} /> {c.email}</span><span className="flex items-center gap-1 text-[11px] text-brand-muted"><Phone size={11} /> {c.phone ?? '—'}</span></td>
                <td>
                  {c.vehicles?.length ? (
                    <div className="flex flex-col gap-0.5">
                      {c.vehicles.map((v: any) => <span key={v.id} className="text-[11px]">{v.brand} {v.model}<span className="block text-[10px] text-brand-muted">{v.registration_number}</span></span>)}
                    </div>
                  ) : <span className="text-[11px] text-brand-muted">—</span>}
                </td>
                <td><Badge tone="blue">{c.total_requests ?? 0}</Badge></td>
                <td><Badge tone="green">{c.completed_requests ?? 0}</Badge></td>
                <td className="text-xs font-bold">{inr(c.total_paid ?? 0)}</td>
                <td className="text-[11px] text-brand-muted">{c.last_request_at ? formatDate(c.last_request_at) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
