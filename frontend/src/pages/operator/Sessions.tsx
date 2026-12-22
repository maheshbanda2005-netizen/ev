import { useMemo, useState } from 'react';
import { PlugZap, Search, Square, Zap } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDateTime, inr, num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Button, EmptyState, Field, Modal, PageHeader, PageLoader, StatCard, StatusBadge, Tabs, TextInput, TableWrap } from '../../components/ui';
import { InlineConfirm } from '../../components/common';

export default function OperatorSessions() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ sessions: any[] }>('/operator/sessions'), []);
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [stopFor, setStopFor] = useState<any | null>(null);
  const [minutes, setMinutes] = useState('45');
  const [busy, setBusy] = useState(false);

  const sessions = data?.sessions ?? [];
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return sessions.filter((s) => {
      if (tab === 'active' && s.status !== 'CHARGING') return false;
      if (tab === 'completed' && s.status !== 'COMPLETED') return false;
      if (tab === 'cancelled' && s.status !== 'CANCELLED') return false;
      if (ql && !`${s.station_name} ${s.charger_name} ${s.customer_name} ${s.customer_email} ${s.registration_number ?? ''} ${s.invoice_number ?? ''}`.toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [sessions, tab, q]);

  const totals = useMemo(
    () => ({
      active: sessions.filter((s) => s.status === 'CHARGING').length,
      energy: sessions.filter((s) => s.status === 'COMPLETED').reduce((sum, s) => sum + Number(s.energy_kwh ?? 0), 0),
      billed: sessions.filter((s) => s.status === 'COMPLETED').reduce((sum, s) => sum + Number(s.amount ?? 0), 0),
    }),
    [sessions],
  );

  const stop = async () => {
    if (!stopFor) return;
    setBusy(true);
    try {
      const res = await post<any>(`/charging-sessions/${stopFor.id}/stop`, { simulate_minutes: Number(minutes) || 30 });
      toast.success(`Session stopped · ${num(res.summary?.energy_kwh, 2)} kWh · invoice ${inr(res.summary?.total, 2)}.`);
      setStopFor(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not stop the session.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (s: any) => {
    try {
      await post(`/charging-sessions/${s.id}/cancel`);
      toast.info('Session cancelled without billing.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not cancel the session.');
    }
  };

  return (
    <div>
      <PageHeader title="Charging sessions" subtitle="Every simulated session across your stations, with operator controls." />
      <div className="mb-5 grid grid-cols-3 gap-3">
        <StatCard label="Active now" value={totals.active} icon={<PlugZap size={18} />} tone="blue" />
        <StatCard label="Energy delivered" value={`${num(totals.energy)} kWh`} icon={<Zap size={18} />} />
        <StatCard label="Billed" value={inr(totals.billed)} icon={<Zap size={18} />} tone="amber" />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'all', label: 'All', count: sessions.length },
            { value: 'active', label: 'Active', count: sessions.filter((s) => s.status === 'CHARGING').length },
            { value: 'completed', label: 'Completed', count: sessions.filter((s) => s.status === 'COMPLETED').length },
            { value: 'cancelled', label: 'Cancelled', count: sessions.filter((s) => s.status === 'CANCELLED').length },
          ]}
        />
        <div className="relative sm:w-64">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer, charger, invoice…" />
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading sessions…" />
      ) : error ? (
        <EmptyState title="Could not load sessions" text={error} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<PlugZap size={22} />} title="No sessions in this tab" text="Sessions start when an EV owner charges at one of your approved stations." />
      ) : (
        <TableWrap>
          <thead><tr><th>Started</th><th>Station / charger</th><th>Customer</th><th>Vehicle</th><th>Energy</th><th>Amount</th><th>Invoice</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap text-[11px]">{formatDateTime(s.start_time)}{s.end_time && <span className="block text-[10px] text-brand-muted">→ {formatDateTime(s.end_time)}</span>}</td>
                <td><p className="text-xs font-bold">{s.station_name}</p><p className="text-[10px] text-brand-muted">{s.charger_name} · {s.connector_type} · {num(s.power_kw)} kW</p></td>
                <td><p className="text-xs">{s.customer_name}</p><p className="text-[10px] text-brand-muted">{s.customer_email}</p></td>
                <td className="text-[11px]">{s.brand ? `${s.brand} ${s.model}` : '—'}<span className="block text-[10px] text-brand-muted">{s.registration_number}</span></td>
                <td className="text-xs">{num(s.energy_kwh, 2)} kWh<span className="block text-[10px] text-brand-muted">{s.start_soc != null ? `${num(s.start_soc, 0)}% → ${num(s.end_soc, 0)}%` : ''}</span></td>
                <td className="text-xs font-semibold">{inr(s.amount, 2)}</td>
                <td>{s.invoice_number ? <span className="font-mono text-[10px]">{s.invoice_number}<span className="mt-0.5 block"><StatusBadge status={s.invoice_status} /></span></span> : <span className="text-[11px] text-brand-muted">—</span>}</td>
                <td><StatusBadge status={s.status} /></td>
                <td>
                  {s.status === 'CHARGING' ? (
                    <div className="flex flex-col items-start gap-1">
                      <Button size="sm" icon={<Square size={11} />} onClick={() => { setStopFor(s); setMinutes('45'); }}>Stop</Button>
                      <InlineConfirm label="Cancel" busy={busy} onConfirm={() => void cancel(s)} />
                    </div>
                  ) : (
                    <span className="text-[10px] text-brand-muted">{s.status === 'COMPLETED' ? `${num(s.simulated_minutes, 0)} sim. min` : 'No charge'}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">Sessions are simulated: energy is derived from charger power, simulated duration and battery headroom. Stopping a session creates a charging invoice with an illustrative 18% tax; payments are handled by the customer through the simulated gateway.</p>

      <Modal
        open={Boolean(stopFor)}
        onClose={() => setStopFor(null)}
        title="Stop charging session"
        subtitle={stopFor ? `${stopFor.station_name} · ${stopFor.charger_name} · ${stopFor.customer_name}` : undefined}
        footer={<><Button variant="ghost" onClick={() => setStopFor(null)}>Keep charging</Button><Button loading={busy} icon={<Square size={13} />} onClick={() => void stop()}>Stop &amp; invoice</Button></>}
      >
        <div className="grid gap-3">
          <Field label="Simulated charging minutes" hint="1–720. Longer duration bills more energy, capped by battery headroom.">
            <TextInput type="number" min={1} max={720} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </Field>
          <p className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2 text-xs leading-relaxed text-brand-muted">
            Unit price {stopFor ? inr(stopFor.unit_price, 2) : '—'}/kWh · start SOC {stopFor ? num(stopFor.start_soc, 0) : '—'}%. The customer is notified and can pay the invoice from their dashboard.
          </p>
        </div>
      </Modal>
    </div>
  );
}
