import { useState } from 'react';
import { BarChart3, GitBranch, IndianRupee, Star, Users, Wrench } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate, inr, monthLabel, num } from '../../lib/format';
import { AreaTrend, BarSeries, Donut } from '../../components/charts';
import { Alert, Badge, Card, CardTitle, EmptyState, InlineRating, PageHeader, PageLoader, Select, StarRating, StatCard, TableWrap } from '../../components/ui';

export default function CenterReports() {
  const [branchId, setBranchId] = useState('');
  const { data, loading, error } = useApi(async () => {
    const [rep, br] = await Promise.all([
      get<any>(`/center/reports${branchId ? `?branch_id=${branchId}` : ''}`),
      get<{ branches: any[] }>('/provider/branches').catch(() => ({ branches: [] })),
    ]);
    return { ...rep, branches: br.branches };
  }, [branchId]);

  if (loading) return <PageLoader label="Building your reports…" />;
  if (error || !data) return <EmptyState title="Could not load reports" text={error ?? 'Try again.'} />;

  if (!data.report) {
    return (
      <div>
        <PageHeader title="Reports" subtitle="Revenue, job mix and technician performance." />
        <Alert tone="warning" title="Reports unlock after verification">Your business is still {String(data.organization?.status ?? 'PENDING').toLowerCase()}. Once a platform admin approves it, your analytics appear here.</Alert>
      </div>
    );
  }

  const r = data.report;
  const totals = r.totals;
  const revenueData = r.revenue_trend.map((m: any) => ({ ...m, label: monthLabel(m.month) }));
  const statusData = r.jobs_by_status.map((s: any) => ({ name: s.status.replace(/_/g, ' '), value: s.count }));
  const serviceData = r.service_mix.map((s: any) => ({ ...s, short: s.service_type.length > 26 ? `${s.service_type.slice(0, 26)}…` : s.service_type }));
  const branches: any[] = data.branches ?? [];
  const branchComparison: any[] = r.branch_comparison ?? [];

  return (
    <div>
      <PageHeader
        title="Reports & analytics"
        subtitle={`${data.center?.name ?? data.organization?.name} · generated from live demonstration data`}
        actions={
          branches.length > 0 ? (
            <div className="w-52">
              <Select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total jobs" value={totals.jobs} sub={`${totals.completed} completed`} icon={<Wrench size={18} />} />
        <StatCard label="Revenue collected" value={inr(totals.revenue_paid)} sub={`${inr(totals.revenue_pending)} pending`} icon={<IndianRupee size={18} />} />
        <StatCard label="Average rating" value={totals.average_rating ? <InlineRating value={num(totals.average_rating, 1)} size={18} /> : 'New'} sub={`${totals.review_count} review(s)`} icon={<Star size={18} />} tone="amber" />
        <StatCard label="Team size" value={r.technician_performance.length} sub="Technicians on record" icon={<Users size={18} />} tone="blue" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <Card>
          <CardTitle title="Revenue trend" subtitle="Paid invoices · last six months" icon={<BarChart3 size={18} />} />
          <AreaTrend data={revenueData} xKey="label" height={250} series={[{ key: 'revenue', name: 'Revenue (₹)' }]} valueFormatter={(v) => inr(v)} />
        </Card>
        <Card>
          <CardTitle title="Jobs by status" subtitle="All service requests" icon={<Wrench size={18} />} />
          {statusData.length === 0 ? <EmptyState title="No jobs yet" /> : <Donut data={statusData} centerLabel="service requests" centerValue={String(statusData.reduce((s: number, d: any) => s + d.value, 0))} />}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Service mix" subtitle="Jobs and average estimate by service type" icon={<BarChart3 size={18} />} />
          {serviceData.length === 0 ? (
            <EmptyState title="No service data yet" />
          ) : (
            <BarSeries data={serviceData} xKey="short" horizontal height={Math.max(200, serviceData.length * 42)} series={[{ key: 'jobs', name: 'Jobs' }]} />
          )}
        </Card>
        <Card>
          <CardTitle title="Technician performance" subtitle="Completed jobs and repair value" icon={<Users size={18} />} />
          {r.technician_performance.length === 0 ? (
            <EmptyState title="No technicians yet" />
          ) : (
            <TableWrap>
              <thead><tr><th>Technician</th><th>Jobs</th><th>Completed</th><th>Repair value</th><th>Status</th></tr></thead>
              <tbody>
                {r.technician_performance.map((t: any) => (
                  <tr key={t.id}>
                    <td><p className="text-xs font-bold">{t.name}</p><p className="text-[10px] text-brand-muted">{t.specialization ?? 'general'}</p></td>
                    <td className="text-xs">{t.total_jobs}</td>
                    <td className="text-xs">{t.completed_jobs ?? 0}</td>
                    <td className="text-xs font-semibold">{inr(t.repair_value ?? 0)}</td>
                    <td className="text-[11px]">{t.status}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Service mix detail" icon={<Wrench size={18} />} />
          <TableWrap>
            <thead><tr><th>Service</th><th>Jobs</th><th>Completed</th><th>Avg estimate</th></tr></thead>
            <tbody>
              {serviceData.map((s: any) => (
                <tr key={s.service_type}><td className="text-xs">{s.service_type}</td><td className="text-xs">{s.jobs}</td><td className="text-xs">{s.completed}</td><td className="text-xs">{inr(s.avg_estimate)}</td></tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
        <Card>
          <CardTitle title="Recent reviews" icon={<Star size={18} />} />
          {r.recent_reviews.length === 0 ? (
            <p className="text-sm text-brand-muted">No reviews yet.</p>
          ) : (
            <ul className="grid gap-2.5">
              {r.recent_reviews.map((rev: any) => (
                <li key={rev.id} className="rounded-xl border border-brand-line px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-brand-deep">{rev.customer_name ?? 'EV owner'}</p>
                    <StarRating value={rev.rating} size={13} />
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-brand-muted">“{rev.comment}”</p>
                  <p className="mt-0.5 text-[10px] text-brand-muted">{formatDate(rev.created_at)}{rev.reference ? ` · ${rev.reference}` : ''}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {branchComparison.length > 0 && (
        <Card className="mt-5">
          <CardTitle title="Branch performance" subtitle="Bookings, completed jobs and collected revenue by branch" icon={<GitBranch size={18} />} />
          <TableWrap>
            <thead><tr><th>Branch</th><th>City</th><th>Jobs</th><th>Completed</th><th>Revenue collected</th><th>Technicians</th><th>Status</th></tr></thead>
            <tbody>
              {branchComparison.map((b) => (
                <tr key={b.id}>
                  <td className="text-xs font-bold">{b.name}</td>
                  <td className="text-xs text-brand-muted">{b.city ?? '—'}</td>
                  <td className="tabular-nums text-xs">{b.total_jobs}</td>
                  <td className="tabular-nums text-xs">{b.completed_jobs ?? 0}</td>
                  <td className="tabular-nums text-xs font-semibold">{inr(b.revenue_paid ?? 0)}</td>
                  <td className="tabular-nums text-xs">{b.technicians ?? 0}</td>
                  <td><Badge tone={b.status === 'ACTIVE' ? 'green' : 'gray'}>{b.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-brand-muted">Figures reflect the demo database. AI assessments referenced in jobs are decision-support estimates from synthetic-data models, not certified safety diagnoses.</p>
    </div>
  );
}
