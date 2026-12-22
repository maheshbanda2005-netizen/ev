import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Search, Wrench } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import { Badge, EmptyState, PageHeader, PageLoader, StatusBadge, Tabs, TextInput, TableWrap } from '../../components/ui';

export default function CenterJobCards() {
  const [tab, setTab] = useState('active');
  const [q, setQ] = useState('');
  const { data, loading, error } = useApi(() => get<{ jobs: any[] }>(`/center/job-cards?filter=${tab}`), [tab]);
  const jobs = data?.jobs ?? [];

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (!ql) return jobs;
    return jobs.filter((j) => `${j.reference} ${j.customer_name} ${j.brand} ${j.model} ${j.registration_number} ${j.technician_name ?? ''} ${j.service_type}`.toLowerCase().includes(ql));
  }, [jobs, q]);

  return (
    <div>
      <PageHeader title="Job cards" subtitle="Work orders created when a technician is assigned. Track repairs, spare parts and invoices." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'active', label: 'Active' },
            { value: 'closed', label: 'Closed' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="relative sm:w-64">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search job, customer, vehicle…" />
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading job cards…" />
      ) : error ? (
        <EmptyState title="Could not load job cards" text={error} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<ClipboardList size={22} />} title="No job cards here" text="Assign a technician to a service request and its job card will appear here." />
      ) : (
        <TableWrap>
          <thead><tr><th>Job / request</th><th>Customer & vehicle</th><th>Technician</th><th>Repairs</th><th>Parts</th><th>Invoice</th><th>Status</th><th /></tr></thead>
          <tbody>
            {filtered.map((j) => (
              <tr key={j.id}>
                <td>
                  <p className="font-mono text-[11px] font-bold text-brand-deep">{j.reference}</p>
                  <p className="text-[10px] text-brand-muted">{j.service_type} · {formatDate(j.created_at)}</p>
                </td>
                <td>
                  <p className="text-xs font-semibold">{j.customer_name}</p>
                  <p className="text-[10px] text-brand-muted">{j.brand} {j.model} · {j.registration_number}</p>
                </td>
                <td className="text-xs">{j.technician_name ?? <span className="text-brand-muted">Unassigned</span>}</td>
                <td className="text-xs">{j.repair_count} <span className="block text-[10px] text-brand-muted">{inr(j.repair_cost)}</span></td>
                <td>{Number(j.pending_part_requests) > 0 ? <Badge tone="amber">{j.pending_part_requests} pending</Badge> : <span className="text-[11px] text-brand-muted">None</span>}</td>
                <td>{Number(j.invoice_count) > 0 ? <Badge tone="blue">Generated</Badge> : <span className="text-[11px] text-brand-muted">—</span>}</td>
                <td>
                  <div className="flex flex-col gap-1">
                    <StatusBadge status={j.request_status} />
                    <span className="text-[10px] text-brand-muted">{String(j.job_status).replace(/_/g, ' ').toLowerCase()}</span>
                  </div>
                </td>
                <td><Link to={`/center/job-cards/${j.id}`} className="btn btn-outline btn-sm no-underline"><Wrench size={12} /> Open</Link></td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
