import { Activity, IndianRupee, PlugZap, Zap } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { inr, monthLabel, num } from '../../lib/format';
import { AreaTrend, BarSeries } from '../../components/charts';
import { Alert, Card, CardTitle, EmptyState, PageHeader, PageLoader, StatCard, TableWrap } from '../../components/ui';

export default function OperatorReports() {
  const { data, loading, error } = useApi(() => get<any>('/operator/reports'), []);

  if (loading) return <PageLoader label="Building charging reports…" />;
  if (error || !data) return <EmptyState title="Could not load reports" text={error ?? 'Try again.'} />;
  if (!data.report) {
    return (
      <div>
        <PageHeader title="Reports" subtitle="Energy, sessions and revenue for your charging business." />
        <Alert tone="warning" title="Reports unlock after verification">Your business is {String(data.organization?.status ?? 'PENDING').toLowerCase()}. Once a platform admin approves it, your charging analytics appear here.</Alert>
      </div>
    );
  }

  const r = data.report;
  const t = r.totals;
  const monthly = r.monthly.map((m: any) => ({ ...m, label: monthLabel(m.month) }));
  const byStation = r.by_station.map((s: any) => ({ ...s, short: s.name.length > 18 ? `${s.name.slice(0, 18)}…` : s.name }));

  return (
    <div>
      <PageHeader title="Charging reports" subtitle={`${data.organization?.name} · simulated session data`} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Sessions" value={t.sessions} sub={`${t.completed_sessions} completed`} icon={<PlugZap size={18} />} />
        <StatCard label="Energy delivered" value={`${num(t.energy_kwh)} kWh`} icon={<Zap size={18} />} tone="blue" />
        <StatCard label="Billed amount" value={inr(t.billed_amount)} icon={<IndianRupee size={18} />} tone="amber" />
        <StatCard label="Collected" value={inr(t.collected)} icon={<Activity size={18} />} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Monthly energy" subtitle="Last six months" icon={<Zap size={18} />} />
          <AreaTrend data={monthly} xKey="label" height={230} series={[{ key: 'energy_kwh', name: 'Energy (kWh)' }]} valueFormatter={(v) => `${v} kWh`} />
        </Card>
        <Card>
          <CardTitle title="Monthly billed amount" subtitle="Completed sessions" icon={<IndianRupee size={18} />} />
          <AreaTrend data={monthly} xKey="label" height={230} series={[{ key: 'billed_amount', name: 'Billed (₹)', color: '#2563eb' }]} valueFormatter={(v) => inr(v)} />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Energy by station" icon={<PlugZap size={18} />} />
          {byStation.length === 0 ? <EmptyState title="No stations yet" /> : <BarSeries data={byStation} xKey="short" horizontal height={Math.max(200, byStation.length * 44)} series={[{ key: 'energy_kwh', name: 'Energy (kWh)' }]} valueFormatter={(v) => `${v} kWh`} />}
        </Card>
        <Card>
          <CardTitle title="Station performance" icon={<Activity size={18} />} />
          <TableWrap>
            <thead><tr><th>Station</th><th>Sessions</th><th>Energy</th><th>Billed</th><th>Collected</th></tr></thead>
            <tbody>
              {r.by_station.map((s: any) => (
                <tr key={s.id}>
                  <td><p className="text-xs font-bold">{s.name}</p><p className="text-[10px] text-brand-muted">{s.city ?? '—'} · {s.status}</p></td>
                  <td className="text-xs">{s.sessions}</td>
                  <td className="text-xs">{num(s.energy_kwh)} kWh</td>
                  <td className="text-xs">{inr(s.billed_amount)}</td>
                  <td className="text-xs font-semibold">{inr(s.collected)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      <Card className="mt-5">
        <CardTitle title="Charger performance" icon={<Zap size={18} />} />
        <TableWrap>
          <thead><tr><th>Charger</th><th>Station</th><th>Type</th><th>Status</th><th>Sessions</th><th>Energy</th></tr></thead>
          <tbody>
            {r.by_charger.map((c: any) => (
              <tr key={c.id}>
                <td className="text-xs font-bold">{c.name}<span className="block text-[10px] font-normal text-brand-muted">{num(c.power_kw)} kW</span></td>
                <td className="text-xs">{c.station_name}</td>
                <td className="text-xs">{c.charger_type}</td>
                <td className="text-[11px]">{c.status}</td>
                <td className="text-xs">{c.sessions}</td>
                <td className="text-xs">{num(c.energy_kwh)} kWh</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">Figures are derived from simulated sessions in the demo database. Real OCPP meter values and a production payment gateway would replace them in a live deployment.</p>
    </div>
  );
}
