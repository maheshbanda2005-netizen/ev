import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, MapPin, Search, Star } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { inr, num } from '../../lib/format';
import { Badge, EmptyState, PageHeader, PageLoader, StatusBadge, TextInput, TableWrap } from '../../components/ui';

export default function AdminCenters() {
  const { data, loading, error } = useApi(() => get<{ centers: any[] }>('/admin/service-centers'), []);
  const [q, setQ] = useState('');
  const centers = data?.centers ?? [];
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (!ql) return centers;
    return centers.filter((c) => `${c.name} ${c.organization_name} ${c.owner_name ?? ''} ${c.owner_email ?? ''} ${c.city ?? ''}`.toLowerCase().includes(ql));
  }, [centers, q]);

  return (
    <div>
      <PageHeader title="Service centers" subtitle="Every service-center business on the platform, with its verification state and activity." actions={<Link to="/admin/organizations" className="btn btn-outline btn-sm no-underline">Verify businesses</Link>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search center, owner, city…" />
        </div>
        <p className="text-xs text-brand-muted">{filtered.length} center(s)</p>
      </div>

      {loading ? (
        <PageLoader label="Loading service centers…" />
      ) : error ? (
        <EmptyState title="Could not load service centers" text={error} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Building2 size={22} />} title="No service centers found" />
      ) : (
        <TableWrap>
          <thead><tr><th>Center</th><th>Owner</th><th>Location</th><th>Org status</th><th>Requests</th><th>Revenue</th><th>Rating</th><th>Services</th></tr></thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id}>
                <td><p className="text-xs font-bold text-brand-deep">{c.name}</p><p className="text-[10px] text-brand-muted">{c.organization_name}</p></td>
                <td><p className="text-xs">{c.owner_name ?? '—'}</p><p className="text-[10px] text-brand-muted">{c.owner_email ?? ''}</p></td>
                <td className="text-[11px]"><span className="flex items-center gap-1"><MapPin size={10} /> {[c.city, c.state].filter(Boolean).join(', ') || '—'}</span></td>
                <td><StatusBadge status={c.organization_status} />{c.gstin && <span className="mt-2 block font-mono text-[9px] text-brand-muted">{c.gstin}</span>}</td>
                <td className="text-xs">{c.total_requests}<span className="block text-[10px] text-brand-muted">{c.completed_requests} completed</span></td>
                <td className="text-xs font-semibold">{inr(c.revenue_paid)}</td>
                <td className="text-xs">{c.review_count > 0 ? <span className="flex items-center gap-1 font-semibold text-amber-600"><Star size={11} fill="currentColor" /> {num(c.avg_rating, 1)} <span className="font-normal text-brand-muted">({c.review_count})</span></span> : <span className="text-brand-muted">No reviews</span>}</td>
                <td><Badge tone="gray">{c.services.length} listed</Badge></td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
