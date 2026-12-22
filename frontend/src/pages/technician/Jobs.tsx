import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Search, Wrench } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Badge, EmptyState, PageHeader, PageLoader, StatusBadge, Tabs, TextInput } from '../../components/ui';

const CLOSED = ['COMPLETED', 'CANCELLED', 'REJECTED'];

export default function TechJobs() {
  const { data, loading, error } = useApi(() => get<{ jobs: any[] }>('/technician/jobs'), []);
  const [tab, setTab] = useState('active');
  const [q, setQ] = useState('');
  const jobs = data?.jobs ?? [];

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return jobs.filter((j) => {
      if (tab === 'active' && CLOSED.includes(j.request_status)) return false;
      if (tab === 'completed' && j.request_status !== 'COMPLETED') return false;
      if (tab === 'closed' && !['CANCELLED', 'REJECTED'].includes(j.request_status)) return false;
      if (ql && !`${j.reference} ${j.customer_name} ${j.brand} ${j.model} ${j.registration_number} ${j.service_type}`.toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [jobs, tab, q]);

  return (
    <div>
      <PageHeader title="My assigned jobs" subtitle="Every job your service center assigned to you, with its current stage." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'active', label: 'Active', count: jobs.filter((j) => !CLOSED.includes(j.request_status)).length },
            { value: 'completed', label: 'Completed', count: jobs.filter((j) => j.request_status === 'COMPLETED').length },
            { value: 'closed', label: 'Closed', count: jobs.filter((j) => ['CANCELLED', 'REJECTED'].includes(j.request_status)).length },
            { value: 'all', label: 'All', count: jobs.length },
          ]}
        />
        <div className="relative sm:w-64">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search job, vehicle, customer…" />
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading jobs…" />
      ) : error ? (
        <EmptyState title="Could not load jobs" text={error} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<ClipboardList size={22} />} title="Nothing in this tab" text="Check back after your service center assigns you work." />
      ) : (
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((j) => (
            <Link key={j.id} to={`/technician/jobs/${j.id}`} className="card flex flex-col p-4 no-underline transition hover:border-[#b7d2c6] hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-brand-deep">{j.service_type}</h3>
                  <p className="font-mono text-[10px] text-brand-muted">{j.reference}</p>
                </div>
                <StatusBadge status={j.request_status} />
              </div>
              <div className="mt-2.5 grid gap-0.5 text-[11px] text-brand-muted">
                <span className="font-semibold text-brand-deep">{j.customer_name}</span>
                <span>{j.brand} {j.model} · {j.registration_number}</span>
                <span>{j.preferred_date ? formatDate(j.preferred_date) : 'No appointment date'} {j.time_slot ? `· ${j.time_slot}` : ''}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-brand-line pt-2.5">
                <Badge tone="gray"><Wrench size={10} /> {j.job_status.replace(/_/g, ' ')}</Badge>
                {Number(j.repair_count) > 0 && <Badge tone="blue">{j.repair_count} repairs</Badge>}
                {Number(j.pending_part_requests) > 0 && <Badge tone="amber">{j.pending_part_requests} part request(s)</Badge>}
                {Number(j.diagnostic_readings) > 0 && <Badge tone="green">{j.diagnostic_readings} readings</Badge>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
