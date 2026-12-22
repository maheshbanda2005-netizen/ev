import { BarChart3, Building2, PlugZap, TrendingUp, Users } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { inr, monthLabel, num } from '../../lib/format';
import { AreaTrend, BarSeries, Donut, LineTrend } from '../../components/charts';
import { Card, CardTitle, EmptyState, InlineRating, PageHeader, PageLoader, TableWrap } from '../../components/ui';

export default function AdminReports() {
  const { data, loading, error } = useApi(() => get<any>('/admin/reports'), []);

  if (loading) return <PageLoader label="Building platform reports…" />;
  if (error || !data) return <EmptyState title="Could not load platform reports" text={error ?? 'Try again.'} />;

  const gmv = data.monthly_gmv.map((m: any) => ({ ...m, label: monthLabel(m.month) }));
  const growth = data.user_growth.map((m: any) => ({ ...m, label: monthLabel(m.month) }));
  const category = data.category_split.map((c: any) => ({ name: c.category, value: c.total, invoices: c.invoices }));
  const risk = data.ai_risk.map((r: any) => ({ name: r.risk_level, value: r.count }));
  const vehicles = data.vehicles_by_category.map((v: any) => ({ name: v.category.replace('_', ' '), value: v.count }));
  const jobs = data.jobs_by_status.map((j: any) => ({ name: j.status.replace(/_/g, ' '), value: j.count }));

  return (
    <div>
      <PageHeader title="Platform reports" subtitle="Revenue, growth, AI risk distribution and marketplace performance." />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Monthly GMV" subtitle="Paid invoices by category" icon={<BarChart3 size={18} />} />
          <AreaTrend data={gmv} xKey="label" height={250} series={[{ key: 'service', name: 'Service (₹)' }, { key: 'charging', name: 'Charging (₹)', color: '#2563eb' }]} stacked valueFormatter={(v) => inr(v)} />
        </Card>
        <Card>
          <CardTitle title="Revenue split" subtitle="Paid invoices by category" icon={<TrendingUp size={18} />} />
          {category.length === 0 ? <EmptyState title="No paid invoices yet" /> : <Donut data={category} valueKey="value" centerLabel="paid revenue" centerValue={inr(category.reduce((s: number, c: any) => s + Number(c.value), 0))} valueFormatter={(v) => inr(v)} />}
        </Card>
        <Card>
          <CardTitle title="User growth" subtitle="New accounts per month" icon={<Users size={18} />} />
          <LineTrend data={growth} xKey="label" height={230} series={[{ key: 'users', name: 'All users' }, { key: 'customers', name: 'EV owners', color: '#2563eb' }]} />
        </Card>
        <Card>
          <CardTitle title="AI risk distribution" subtitle="All stored predictions" icon={<BarChart3 size={18} />} />
          {risk.length === 0 ? <EmptyState title="No AI predictions yet" /> : <Donut data={risk} centerLabel="predictions" centerValue={String(risk.reduce((s: number, r: any) => s + Number(r.value), 0))} />}
        </Card>
        <Card>
          <CardTitle title="Vehicles by category" icon={<BarChart3 size={18} />} />
          {vehicles.length === 0 ? <EmptyState title="No vehicles yet" /> : <BarSeries data={vehicles} xKey="name" horizontal height={Math.max(200, vehicles.length * 42)} series={[{ key: 'value', name: 'Vehicles' }]} />}
        </Card>
        <Card>
          <CardTitle title="Service jobs by status" icon={<BarChart3 size={18} />} />
          {jobs.length === 0 ? <EmptyState title="No service requests yet" /> : <BarSeries data={jobs} xKey="name" horizontal height={Math.max(220, jobs.length * 40)} series={[{ key: 'value', name: 'Requests' }]} />}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Top service centers" subtitle="By collected revenue" icon={<Building2 size={18} />} />
          <TableWrap>
            <thead><tr><th>Center</th><th>City</th><th>Jobs</th><th>Paid invoices</th><th>Revenue</th><th>Rating</th></tr></thead>
            <tbody>
              {data.top_centers.map((c: any) => (
                <tr key={c.id}>
                  <td className="text-xs font-bold">{c.name}</td>
                  <td className="text-[11px]">{c.city ?? '—'}</td>
                  <td className="text-xs">{c.total_jobs}</td>
                  <td className="text-xs">{c.paid_invoices}</td>
                  <td className="text-xs font-semibold">{inr(c.revenue)}</td>
                  <td className="text-xs">{c.avg_rating ? <InlineRating value={num(c.avg_rating, 1)} size={13} /> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
        <Card>
          <CardTitle title="Top charging stations" subtitle="By simulated energy delivered" icon={<PlugZap size={18} />} />
          <TableWrap>
            <thead><tr><th>Station</th><th>Operator</th><th>Sessions</th><th>Energy</th><th>Billed</th></tr></thead>
            <tbody>
              {data.top_stations.map((s: any) => (
                <tr key={s.id}>
                  <td className="text-xs font-bold">{s.name}<span className="block text-[10px] font-normal text-brand-muted">{s.city ?? '—'}</span></td>
                  <td className="text-[11px]">{s.organization_name}</td>
                  <td className="text-xs">{s.sessions}</td>
                  <td className="text-xs">{num(s.energy_kwh)} kWh</td>
                  <td className="text-xs font-semibold">{inr(s.billed_amount)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      <Card className="mt-5">
        <CardTitle title="Connector usage" subtitle="Sessions and energy by connector type" icon={<PlugZap size={18} />} />
        <TableWrap>
          <thead><tr><th>Connector type</th><th>Sessions</th><th>Energy delivered</th></tr></thead>
          <tbody>
            {data.connector_usage.map((c: any) => (
              <tr key={c.connector_type}><td className="text-xs font-bold">{c.connector_type}</td><td className="text-xs">{c.sessions}</td><td className="text-xs">{num(c.energy_kwh)} kWh</td></tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">All figures come from demonstration data. Charging sessions and payments are simulated; AI risk levels come from synthetic-data models and are not safety certifications.</p>
    </div>
  );
}
