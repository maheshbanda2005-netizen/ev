import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BatteryCharging, Clock, CreditCard, MapPin, PlugZap, Square, Zap } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDateTime, inr, num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Alert, Badge, Button, Card, CardTitle, EmptyState, Field, PageHeader, PageLoader, ProgressBar, Select, StatusBadge, TextInput } from '../../components/ui';
import { DemoBanner, InlineConfirm } from '../../components/common';
import type { ChargingSession, Station, Vehicle } from '../../types';

interface ActiveDetail extends ChargingSession {
  station_address?: string;
  org_owner_id?: string;
}

export default function CustomerCharging() {
  const toast = useToast();
  const [params] = useSearchParams();
  const { data, loading, error, reload } = useApi(async () => {
    const [stations, vehicles, sessions] = await Promise.all([
      get<{ stations: Station[] }>('/charging-stations'),
      get<{ vehicles: Vehicle[] }>('/vehicles'),
      get<{ sessions: ChargingSession[] }>('/charging-sessions?status=active'),
    ]);
    const active = sessions.sessions[0] ?? null;
    const detail = active ? await get<ActiveDetail>(`/charging-sessions/${active.id}`) : null;
    return { stations: stations.stations, vehicles: vehicles.vehicles, active: detail };
  }, []);

  const [stationId, setStationId] = useState('');
  const [chargerId, setChargerId] = useState('');
  const [connectorId, setConnectorId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [startSoc, setStartSoc] = useState('30');
  const [busy, setBusy] = useState(false);
  const [simMinutes, setSimMinutes] = useState('30');
  const [lastStop, setLastStop] = useState<any | null>(null);
  const [payMethod, setPayMethod] = useState('UPI');

  const stations = data?.stations ?? [];
  const vehicles = data?.vehicles ?? [];
  const active = data?.active ?? null;

  const station = useMemo(() => stations.find((s) => s.id === stationId) ?? null, [stations, stationId]);
  const chargers = station?.chargers ?? [];
  const charger = useMemo(() => chargers.find((c) => c.id === chargerId) ?? null, [chargers, chargerId]);
  const connectors = charger?.connectors ?? [];
  const connector = useMemo(() => connectors.find((c) => c.id === connectorId) ?? null, [connectors, connectorId]);

  useEffect(() => {
    if (!data) return;
    const wantedCharger = params.get('charger');
    const wantedConnector = params.get('connector');
    if (wantedCharger) {
      const found = stations.find((s) => s.chargers.some((c) => c.id === wantedCharger));
      if (found) {
        setStationId(found.id);
        setChargerId(wantedCharger);
        if (wantedConnector) setConnectorId(wantedConnector);
        return;
      }
    }
    setStationId((prev) => prev || stations[0]?.id || '');
    setVehicleId((prev) => prev || vehicles[0]?.id || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    if (!chargerId) return;
    setConnectorId((prev) => (connectors.some((c) => c.id === prev) ? prev : connectors.find((c) => c.status === 'AVAILABLE')?.id ?? connectors[0]?.id ?? ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargerId, stationId]);

  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => void reload(true), 20_000);
    return () => window.clearInterval(t);
  }, [active, reload]);

  const start = async () => {
    if (!charger || !connector || !vehicleId) return toast.error('Choose a station charger, connector and vehicle.');
    setBusy(true);
    try {
      await post('/charging-sessions', { charger_id: charger.id, connector_id: connector.id, vehicle_id: vehicleId, start_soc: Number(startSoc) });
      toast.success('Simulated charging session started.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not start the session.');
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await post<any>(`/charging-sessions/${active.id}/stop`, { simulate_minutes: Number(simMinutes) || 30 });
      setLastStop(res);
      toast.success('Session stopped. Invoice generated.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not stop the session.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!active) return;
    setBusy(true);
    try {
      await post(`/charging-sessions/${active.id}/cancel`);
      toast.info('Session cancelled. No charge was created.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not cancel the session.');
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {
    const invoiceId = lastStop?.invoice?.id;
    if (!invoiceId) return toast.error('No pending invoice found for this session.');
    setBusy(true);
    try {
      await post('/payments/create', { invoice_id: invoiceId, method: payMethod });
      toast.success('Payment recorded on the simulated gateway.');
      setLastStop((s: any) => ({ ...s, invoice: { ...s.invoice, status: 'PAID' } }));
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not complete the payment.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader label="Loading charging stations…" />;
  if (error || !data) {
    return <EmptyState title="Could not load charging" text={error ?? 'Try again.'} action={<Button variant="outline" onClick={() => reload()}>Retry</Button>} />;
  }

  return (
    <div>
      <PageHeader
        title="Find charging & start a session"
        subtitle="Charging is simulated end to end: availability, energy delivered, invoice and payment."
        actions={<Link to="/customer/charging-history" className="btn btn-outline btn-sm no-underline"><Clock size={14} /> Charging history</Link>}
      />

      <DemoBanner className="mb-5">
        <strong>Simulated charging:</strong> no OCPP/live charger is controlled and no real electricity is delivered. Energy is calculated from charger power, simulated duration and your battery headroom, then invoiced.
      </DemoBanner>

      {active ? (
        <Card className="mb-5 border-blue-200 bg-blue-50/30">
          <CardTitle
            title="Charging session in progress"
            subtitle={`${active.station_name} · ${active.charger_name} · ${active.connector_type}`}
            icon={<PlugZap size={18} />}
            action={<Badge tone="blue"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-600" /> Live (simulated)</Badge>}
          />
          <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="grid gap-3">
              <div className="rounded-xl border border-brand-line bg-white p-3.5">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-brand-deep">Estimated charge progress</span>
                  <span className="tabular-nums font-semibold text-blue-700">
                    {num(active.start_soc, 0)}% → {num(active.live?.estimated_end_soc, 1)}% <span className="text-brand-muted">(target cap 90%)</span>
                  </span>
                </div>
                <ProgressBar value={Number(active.live?.estimated_end_soc ?? active.start_soc ?? 0)} tone="blue" />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Elapsed', value: `${num(active.live?.elapsed_minutes, 1)} min` },
                  { label: 'Energy', value: `${num(active.live?.energy_kwh, 2)} kWh` },
                  { label: 'End SOC est.', value: `${num(active.live?.estimated_end_soc, 1)}%` },
                  { label: 'Est. total', value: inr(active.live?.estimated_total ?? 0, 2) },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border border-brand-line bg-white p-3">
                    <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{m.label}</p>
                    <p className="tabular-nums text-base font-extrabold text-brand-deep">{m.value}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-brand-line bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-brand-deep">Stop &amp; bill this session</p>
                <Badge tone="amber">Simulated</Badge>
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Field label="Simulated minutes" className="w-36">
                  <TextInput type="number" min={1} max={720} value={simMinutes} onChange={(e) => setSimMinutes(e.target.value)} />
                </Field>
                <Button loading={busy} icon={<Square size={14} />} onClick={() => void stop()}>Stop &amp; generate invoice</Button>
                <InlineConfirm label="Cancel session" busy={busy} onConfirm={() => void cancel()} />
              </div>
              <p className="mt-2 text-[11px] text-brand-muted">Started {formatDateTime(active.start_time)} at {num(active.start_soc, 0)}% SOC · unit price {inr(active.unit_price, 2)}/kWh. A longer simulated duration bills more energy, capped by battery headroom.</p>
            </div>
          </div>
        </Card>
      ) : lastStop ? (
        <Card className="mb-5 border-brand-primary/40 bg-brand-primary-50/30">
          <CardTitle title="Session completed" subtitle={`${lastStop.station_name ?? ''} · ${lastStop.charger_name ?? ''}`} icon={<Zap size={18} />} action={<Badge tone="green">Invoice generated</Badge>} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Simulated time', value: `${num(lastStop.summary?.simulated_minutes, 1)} min` },
                { label: 'Energy delivered', value: `${num(lastStop.summary?.energy_kwh, 2)} kWh` },
                { label: 'End SOC', value: `${num(lastStop.summary?.end_soc, 1)}%` },
                { label: 'Subtotal', value: inr(lastStop.summary?.subtotal, 2) },
                { label: 'Tax (18%)', value: inr(lastStop.summary?.tax, 2) },
                { label: 'Total', value: inr(lastStop.summary?.total, 2) },
              ].map((m) => (
                <div key={m.label} className="rounded-xl border border-brand-line bg-white px-3 py-2">
                  <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{m.label}</p>
                  <p className="text-sm font-bold text-brand-deep">{m.value}</p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-brand-line bg-white p-3.5">
              <p className="text-sm font-bold text-brand-deep">Pay your charging invoice</p>
              {lastStop.invoice ? (
                <>
                  <p className="mt-0.5 text-xs text-brand-muted">{lastStop.invoice.invoice_number} · <StatusBadge status={lastStop.invoice.status} /></p>
                  {lastStop.invoice.status === 'PENDING' ? (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <Field label="Method" className="w-36">
                        <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                          {['UPI', 'Card', 'Net Banking', 'Wallet'].map((m) => <option key={m} value={m}>{m}</option>)}
                        </Select>
                      </Field>
                      <Button loading={busy} icon={<CreditCard size={14} />} onClick={() => void pay()}>Pay {inr(lastStop.invoice.total, 2)}</Button>
                    </div>
                  ) : (
                    <p className="mt-2 text-[13px] font-semibold text-brand-primary-600">Paid. Download the receipt from charging history.</p>
                  )}
                </>
              ) : (
                <p className="mt-1 text-xs text-brand-muted">The invoice will appear in your payments page.</p>
              )}
              <Link to="/customer/charging-history" className="btn btn-outline btn-sm mt-2 w-full no-underline">Open charging history <ArrowRight size={13} /></Link>
            </div>
          </div>
        </Card>
      ) : null}

      {!active && (
        <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          <Card>
            <CardTitle title="Start a simulated charging session" subtitle="Pick an approved station, a free connector and your EV." icon={<Zap size={18} />} />
            {vehicles.length === 0 ? (
              <EmptyState title="Add a vehicle first" text="Charging sessions are linked to one of your EVs." action={<Link to="/customer/vehicles" className="btn btn-primary no-underline">Add an EV</Link>} />
            ) : stations.length === 0 ? (
              <EmptyState title="No approved charging stations yet" text="Approved stations appear here once operators are verified." />
            ) : (
              <div className="grid gap-4">
                <Field label="Charging station" required>
                  <Select value={stationId} onChange={(e) => { setStationId(e.target.value); setChargerId(''); setConnectorId(''); }}>
                    <option value="">Select a station</option>
                    {stations.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.city ?? 'India'} ({s.available_connectors ?? 0}/{s.total_connectors ?? 0} free)</option>)}
                  </Select>
                </Field>
                {station && (
                  <div className="rounded-xl border border-brand-line bg-[#fafcfb] px-3.5 py-2.5 text-xs text-brand-muted">
                    <p className="flex items-center gap-1.5"><MapPin size={13} className="text-brand-primary" /> {[station.address, station.city, station.state].filter(Boolean).join(', ')}</p>
                    <p className="mt-1 flex items-center gap-1.5"><Clock size={13} className="text-brand-primary" /> {station.operating_hours ?? '24 hours'}</p>
                  </div>
                )}
                <Field label="Charger" required>
                  <Select value={chargerId} onChange={(e) => { setChargerId(e.target.value); setConnectorId(''); }} disabled={!stationId}>
                    <option value="">Select a charger</option>
                    {chargers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.charger_type} · {c.power_kw} kW · {inr(c.price_per_kwh, 2)}/kWh ({c.status})</option>)}
                  </Select>
                </Field>
                <Field label="Connector" required hint={charger ? `Charger status: ${charger.status}` : 'Choose a charger first'}>
                  <div className="flex flex-wrap gap-2">
                    {connectors.length === 0 && <span className="text-xs text-brand-muted">No connectors available.</span>}
                    {connectors.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setConnectorId(c.id)}
                        disabled={c.status !== 'AVAILABLE' || charger?.status !== 'AVAILABLE'}
                        className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${connectorId === c.id ? 'border-brand-primary bg-brand-primary-50 text-brand-primary-600' : 'border-brand-line bg-white text-brand-deep hover:border-[#b9d6cb]'}`}
                      >
                        {c.connector_type}
                        <span className="block text-[10px] font-medium text-brand-muted">{c.power_kw} kW · {c.status}</span>
                      </button>
                    ))}
                  </div>
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Your EV" required>
                    <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                      {vehicles.map((v) => <option key={v.id} value={v.id}>{v.brand} {v.model} · {v.registration_number}</option>)}
                    </Select>
                  </Field>
                  <Field label={`Start SOC: ${startSoc}%`} required hint="Simulated starting charge level">
                    <input type="range" min={5} max={95} value={startSoc} onChange={(e) => setStartSoc(e.target.value)} className="w-full accent-[#16a36a]" />
                  </Field>
                </div>
                <Button loading={busy} disabled={!charger || !connector || connector.status !== 'AVAILABLE'} onClick={() => void start()} icon={<PlugZap size={15} />}>
                  Start simulated session
                </Button>
                <p className="text-[11px] leading-relaxed text-brand-muted">You can have one active session at a time. A session moves the connector to “in use”; stopping it restores availability and creates your invoice.</p>
              </div>
            )}
          </Card>

          <div className="grid content-start gap-5">
            {charger && (
              <Card>
                <CardTitle title={charger.name} subtitle={`${station?.name}`} icon={<Zap size={18} />} action={<StatusBadge status={charger.status} />} />
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-[10px] font-bold text-brand-muted uppercase">Type</dt><dd className="font-semibold text-brand-deep">{charger.charger_type}</dd></div>
                  <div><dt className="text-[10px] font-bold text-brand-muted uppercase">Power</dt><dd className="font-semibold text-brand-deep">{charger.power_kw} kW</dd></div>
                  <div><dt className="text-[10px] font-bold text-brand-muted uppercase">Protocol</dt><dd className="font-semibold text-brand-deep">{charger.protocol}</dd></div>
                  <div><dt className="text-[10px] font-bold text-brand-muted uppercase">Price</dt><dd className="font-semibold text-brand-deep">{inr(charger.price_per_kwh, 2)}/kWh</dd></div>
                </dl>
                {charger.model && <p className="mt-2 text-xs text-brand-muted">Model: {charger.model}</p>}
              </Card>
            )}
            <Card>
              <CardTitle title="Charging in this demo" icon={<BatteryCharging size={18} />} />
              <ul className="grid gap-2 text-[13px] leading-relaxed text-brand-muted">
                {[
                  'Energy = charger power × simulated duration × efficiency, capped by battery headroom (max ~90% SOC).',
                  'The invoice uses the charger’s per-kWh price plus an illustrative 18% tax.',
                  'Payments go through a simulated gateway and produce a downloadable PDF receipt.',
                  'Connector availability is real database state; a busy connector cannot start another session.',
                ].map((t) => <li key={t} className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-primary" />{t}</li>)}
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
