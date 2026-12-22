import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, CreditCard, Download, Eye, PlugZap, Zap } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { downloadFile, get, post } from '../../lib/api';
import { formatDate, formatDateTime, inr, num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, Tabs, TableWrap } from '../../components/ui';
import { DemoBanner } from '../../components/common';
import type { ChargingSession } from '../../types';

export default function ChargingHistory() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ sessions: ChargingSession[] }>('/charging-sessions'), []);
  const [tab, setTab] = useState('all');
  const [detail, setDetail] = useState<ChargingSession | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [payFor, setPayFor] = useState<ChargingSession | null>(null);
  const [payMethod, setPayMethod] = useState('UPI');
  const [busy, setBusy] = useState(false);

  const sessions = data?.sessions ?? [];
  const filtered = useMemo(() => {
    if (tab === 'active') return sessions.filter((s) => s.status === 'CHARGING');
    if (tab === 'completed') return sessions.filter((s) => s.status === 'COMPLETED');
    if (tab === 'cancelled') return sessions.filter((s) => s.status === 'CANCELLED');
    return sessions;
  }, [sessions, tab]);

  const totals = useMemo(
    () => ({
      energy: sessions.filter((s) => s.status === 'COMPLETED').reduce((sum, s) => sum + Number(s.energy_kwh ?? 0), 0),
      billed: sessions.filter((s) => s.status === 'COMPLETED').reduce((sum, s) => sum + Number(s.amount ?? 0), 0),
      paid: sessions.filter((s) => s.invoice_status === 'PAID').reduce((sum, s) => sum + Number(s.invoice_total ?? s.amount ?? 0), 0),
    }),
    [sessions],
  );

  const openDetail = async (s: ChargingSession) => {
    setDetailLoading(true);
    try {
      setDetail(await get<ChargingSession>(`/charging-sessions/${s.id}`));
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not load session details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const pay = async () => {
    if (!payFor?.invoice_id) return;
    setBusy(true);
    try {
      await post('/payments/create', { invoice_id: payFor.invoice_id, method: payMethod });
      toast.success('Payment recorded on the simulated gateway.');
      setPayFor(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not complete payment.');
    } finally {
      setBusy(false);
    }
  };

  const receipt = async (s: ChargingSession) => {
    if (!s.payment_id) return;
    try {
      await downloadFile(`/payments/${s.payment_id}/receipt`, `charging-receipt-${s.invoice_number ?? s.id}.pdf`);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not download the receipt.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Charging history"
        subtitle="Every simulated session, the energy it delivered and its invoice."
        actions={<Link to="/customer/charging" className="btn btn-primary btn-sm no-underline"><PlugZap size={14} /> Charge now</Link>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Sessions', value: sessions.length, icon: PlugZap },
          { label: 'Energy delivered', value: `${num(totals.energy)} kWh`, icon: Zap },
          { label: 'Billed (completed)', value: inr(totals.billed, 2), icon: CreditCard },
          { label: 'Paid', value: inr(totals.paid, 2), icon: CreditCard },
        ].map((s) => (
          <div key={s.label} className="card p-4">
            <span className="inline-flex rounded-lg bg-brand-primary-50 p-1.5 text-brand-primary"><s.icon size={14} /></span>
            <p className="mt-1.5 text-lg font-extrabold text-brand-deep">{s.value}</p>
            <p className="text-[11px] text-brand-muted">{s.label}</p>
          </div>
        ))}
      </div>

      <Tabs
        className="mb-4 max-w-md"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All', count: sessions.length },
          { value: 'active', label: 'Active', count: sessions.filter((s) => s.status === 'CHARGING').length },
          { value: 'completed', label: 'Completed', count: sessions.filter((s) => s.status === 'COMPLETED').length },
          { value: 'cancelled', label: 'Cancelled', count: sessions.filter((s) => s.status === 'CANCELLED').length },
        ]}
      />

      {loading ? (
        <PageLoader label="Loading charging history…" />
      ) : error ? (
        <EmptyState title="Could not load charging history" text={error} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Clock size={22} />} title="No charging sessions here" text="Start a simulated charging session from the charging page." action={<Link to="/customer/charging" className="btn btn-primary no-underline">Find charging</Link>} />
      ) : (
        <TableWrap>
          <thead>
            <tr><th>Started</th><th>Station / charger</th><th>Vehicle</th><th>Energy</th><th>Amount</th><th>Status</th><th>Invoice</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap text-xs">{formatDateTime(s.start_time)}</td>
                <td>
                  <p className="text-xs font-bold text-brand-deep">{s.station_name}</p>
                  <p className="text-[11px] text-brand-muted">{s.charger_name} · {s.connector_type}</p>
                </td>
                <td className="text-xs">{s.brand ? `${s.brand} ${s.model}` : '—'}<span className="block text-[10px] text-brand-muted">{s.registration_number}</span></td>
                <td className="text-xs font-semibold">{num(s.energy_kwh, 2)} kWh</td>
                <td className="text-xs font-semibold">{inr(s.amount, 2)}</td>
                <td><StatusBadge status={s.status} /></td>
                <td>
                  {s.invoice_number ? (
                    <span className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-brand-muted">{s.invoice_number}</span>
                      <StatusBadge status={s.invoice_status} />
                    </span>
                  ) : (
                    <span className="text-[11px] text-brand-muted">Not generated</span>
                  )}
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" icon={<Eye size={12} />} onClick={() => void openDetail(s)}>View</Button>
                    {s.invoice_status === 'PENDING' && s.invoice_id && <Button size="sm" icon={<CreditCard size={12} />} onClick={() => setPayFor(s)}>Pay</Button>}
                    {s.payment_status === 'PAID' && s.payment_id && <Button size="sm" variant="outline" icon={<Download size={12} />} onClick={() => void receipt(s)}>Receipt</Button>}
                    {s.status === 'CHARGING' && <Link to="/customer/charging" className="btn btn-outline btn-sm no-underline">Live</Link>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <DemoBanner className="mt-5">Charging sessions and invoice amounts are simulated for demonstration. OCPP/live charger integration and a real payment gateway are future integrations.</DemoBanner>

      <Modal open={Boolean(payFor)} onClose={() => setPayFor(null)} title="Pay charging invoice" subtitle={payFor ? `${payFor.invoice_number ?? ''} · ${payFor.station_name} · ${inr(payFor.invoice_total ?? payFor.amount, 2)}` : undefined} footer={<><Button variant="ghost" onClick={() => setPayFor(null)}>Cancel</Button><Button loading={busy} icon={<CreditCard size={14} />} onClick={() => void pay()}>Pay (simulated)</Button></>}>
        <div className="grid gap-3">
          <Field label="Payment method">
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              {['UPI', 'Card', 'Net Banking', 'Wallet'].map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Field>
          <p className="text-xs leading-relaxed text-brand-muted">This uses the demo simulated gateway. No card details are collected and no real money moves.</p>
        </div>
      </Modal>

      <Modal open={Boolean(detail) || detailLoading} onClose={() => setDetail(null)} title="Charging session details" wide>
        {detailLoading && !detail ? (
          <PageLoader label="Loading session…" />
        ) : detail ? (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Status', value: <StatusBadge status={detail.status} /> },
                { label: 'Energy', value: `${num(detail.energy_kwh, 2)} kWh` },
                { label: 'Amount', value: inr(detail.amount, 2) },
                { label: 'Unit price', value: `${inr(detail.unit_price, 2)}/kWh` },
                { label: 'Start SOC', value: `${num(detail.start_soc, 0)}%` },
                { label: 'End SOC', value: `${num(detail.end_soc, 0)}%` },
                { label: 'Started', value: formatDate(detail.start_time) },
                { label: 'Ended', value: detail.end_time ? formatDate(detail.end_time) : 'In progress' },
              ].map((m, i) => (
                <div key={i} className="rounded-xl border border-brand-line px-3 py-2">
                  <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{m.label}</p>
                  <div className="text-sm font-semibold text-brand-deep">{m.value}</div>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-4 text-sm">
              <p className="font-bold text-brand-deep">{detail.station_name} · {detail.charger_name}</p>
              <p className="text-xs text-brand-muted">{[detail.station_address, detail.station_city].filter(Boolean).join(', ')} · {detail.connector_type} connector · {detail.power_kw} kW {detail.charger_type}</p>
              {detail.simulated_minutes != null && <p className="mt-1 text-xs text-brand-muted">Simulated duration: {num(detail.simulated_minutes, 1)} minutes · Mode: {detail.mode}</p>}
              {detail.brand && <p className="mt-1 text-xs text-brand-muted">Vehicle: {detail.brand} {detail.model} ({detail.registration_number})</p>}
            </div>
            {detail.invoice && (
              <div className="rounded-xl border border-brand-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-xs font-bold text-brand-deep">{detail.invoice.invoice_number}</p>
                  <StatusBadge status={detail.invoice.status} />
                </div>
                <div className="mt-2 grid gap-1 text-sm">
                  <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{inr(detail.invoice.subtotal, 2)}</span></div>
                  <div className="flex justify-between"><span className="text-brand-muted">Tax (18%, illustrative)</span><span>{inr(detail.invoice.tax, 2)}</span></div>
                  <div className="flex justify-between border-t border-brand-line pt-1 font-extrabold text-brand-deep"><span>Total</span><span>{inr(detail.invoice.total, 2)}</span></div>
                </div>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {detail.status === 'CHARGING' && <Link to="/customer/charging" className="btn btn-primary btn-sm no-underline">Open live session</Link>}
              <Button variant="ghost" onClick={() => setDetail(null)}>Close</Button>
            </div>
            {detail.mode === 'SIMULATED' && <Badge tone="amber">Simulated session · not measured by real hardware</Badge>}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
