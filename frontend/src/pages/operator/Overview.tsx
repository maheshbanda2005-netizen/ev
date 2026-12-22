import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Building2, IndianRupee, PlugZap, ShieldCheck, Zap } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDateTime, inr, monthLabel, num } from '../../lib/format';
import { AreaTrend } from '../../components/charts';
import { Alert, Badge, Card, CardTitle, EmptyState, PageHeader, PageLoader, StatCard, StatusBadge, TableWrap } from '../../components/ui';

export default function OperatorOverview() {
  const { data, loading, error } = useApi(() => get<any>('/operator/overview'), []);

  if (loading) return <PageLoader label="Loading charging operations…" />;
  if (error || !data) return <EmptyState title="Could not load your charging workspace" text={error ?? 'Try again.'} />;

  if (!data.overview) {
    return (
      <div>
        <PageHeader title="Charging operator overview" subtitle={data.organization?.name} />
        <Alert tone="warning" title="Verification pending">
          Your charging business is still {String(data.organization?.status ?? 'PENDING').toLowerCase()}. You can manage station details, but public listing and live sessions unlock after a platform admin approves your business and each station.
          <div className="mt-2"><Link to="/operator/stations" className="btn btn-outline btn-sm no-underline">Open my stations</Link></div>
        </Alert>
      </div>
    );
  }

  const o = data.overview;
  const monthly = (o.monthly ?? []).map((m: any) => ({ ...m, label: monthLabel(m.month) }));

  return (
    <div>
      <PageHeader
        title={data.organization?.name ?? 'Charging operator'}
        subtitle="Stations, charger availability, simulated sessions and revenue."
        actions={
          <>
            <Link to="/operator/stations" className="btn btn-primary btn-sm no-underline"><Building2 size={14} /> Manage stations</Link>
            <Link to="/operator/sessions" className="btn btn-outline btn-sm no-underline"><PlugZap size={14} /> Sessions</Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Stations" value={o.station_count} sub={`${o.approved_station_count} approved`} icon={<Building2 size={18} />} />
        <StatCard label="Available connectors" value={o.available_connectors} sub={`${o.connector_count} connectors total`} icon={<Zap size={18} />} tone="blue" />
        <StatCard label="Active sessions" value={o.active_sessions} sub={`${o.completed_sessions} completed`} icon={<Activity size={18} />} tone="amber" />
        <StatCard label="Revenue collected" value={inr(o.revenue_paid)} sub={`${inr(o.revenue_pending)} pending`} icon={<IndianRupee size={18} />} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Energy & revenue" subtitle="Completed simulated sessions · last six months" icon={<Zap size={18} />} action={<Badge tone="green">{num(o.energy_delivered_kwh)} kWh delivered</Badge>} />
            <AreaTrend data={monthly} xKey="label" height={230} series={[{ key: 'energy_kwh', name: 'Energy (kWh)' }, { key: 'revenue', name: 'Billed (₹)', color: '#2563eb' }]} />
            <p className="mt-2 text-[11px] text-brand-muted">Energy and revenue are from simulated sessions. OCPP live metering is a future integration.</p>
          </Card>

          <Card>
            <CardTitle title="Active charging sessions" subtitle="Live (simulated) sessions at your stations" icon={<PlugZap size={18} />} action={<Link to="/operator/sessions" className="text-xs font-bold text-brand-primary-600 no-underline">Manage →</Link>} />
            {o.active_session_list.length === 0 ? (
              <EmptyState title="No active sessions" text="When an EV owner starts a simulated session at one of your chargers it appears here." />
            ) : (
              <TableWrap>
                <thead><tr><th>Station / charger</th><th>Customer</th><th>Connector</th><th>Started</th><th>Start SOC</th><th>Status</th></tr></thead>
                <tbody>
                  {o.active_session_list.map((s: any) => (
                    <tr key={s.id}>
                      <td><p className="text-xs font-bold">{s.station_name}</p><p className="text-[10px] text-brand-muted">{s.charger_name}</p></td>
                      <td className="text-xs">{s.customer_name}</td>
                      <td className="text-xs">{s.connector_type}</td>
                      <td className="text-[11px]">{formatDateTime(s.start_time)}</td>
                      <td className="text-xs">{num(s.start_soc, 0)}%</td>
                      <td><StatusBadge status={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Operations snapshot" icon={<ShieldCheck size={18} />} />
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Chargers', value: o.charger_count },
                { label: 'Available chargers', value: o.available_chargers },
                { label: 'Charging now', value: o.charging_chargers },
                { label: 'Maintenance / offline', value: o.maintenance_chargers },
                { label: 'Total sessions', value: o.total_sessions },
                { label: 'Completed', value: o.completed_sessions },
              ].map((m) => (
                <div key={m.label} className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2">
                  <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{m.label}</p>
                  <p className="text-lg font-extrabold text-brand-deep">{m.value}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardTitle title="My stations" icon={<Building2 size={18} />} action={<Link to="/operator/stations" className="text-xs font-bold text-brand-primary-600 no-underline">All →</Link>} />
            <ul className="grid gap-2">
              {data.stations.slice(0, 4).map((s: any) => (
                <li key={s.id} className="rounded-xl border border-brand-line px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="text-xs font-bold text-brand-deep">{s.name}</p>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-[10px] text-brand-muted">{s.city ?? 'City not set'} · {s.chargers?.length ?? 0} charger(s)</p>
                </li>
              ))}
              {data.stations.length === 0 && <p className="text-sm text-brand-muted">No stations yet.</p>}
            </ul>
          </Card>

          <Card className="bg-brand-deep text-white">
            <p className="text-[11px] font-bold tracking-wide text-emerald-200/70 uppercase">Next steps</p>
            <div className="mt-2 grid gap-1.5">
              {[
                { to: '/operator/stations', label: 'Add chargers and connectors', icon: Zap },
                { to: '/operator/sessions', label: 'Monitor and stop sessions', icon: PlugZap },
                { to: '/operator/reports', label: 'Review energy reports', icon: Activity },
              ].map((a) => (
                <Link key={a.to} to={a.to} className="flex items-center gap-2 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-semibold text-emerald-50/85 no-underline hover:bg-white/10">
                  <a.icon size={13} /> {a.label} <ArrowRight size={11} className="ml-auto" />
                </Link>
              ))}
            </div>
          </Card>
          <p className="text-[11px] leading-relaxed text-brand-muted">All sessions and payments shown are simulated demonstration records. Public availability reflects database state, not a physical charger.</p>
        </div>
      </div>
    </div>
  );
}
