import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, List, Map as MapIcon, MapPin, Zap } from 'lucide-react';
import { PublicLayout } from '../../components/Layouts';
import LeafletMap from '../../components/LeafletMap';
import { Badge, Button, EmptyState, PageLoader, SearchInput, Select, StatusBadge, cx } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { get } from '../../lib/api';
import { inr } from '../../lib/format';

export default function FindCharging() {
  const { me } = useAuth();
  const [stations, setStations] = useState<any[]>([]);
  const [connectorTypes, setConnectorTypes] = useState<string[]>(['CCS2', 'CHAdeMO', 'Type 2', 'GB/T']);
  const [allCities, setAllCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [connector, setConnector] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  useEffect(() => {
    get<{ connector_types: string[] }>('/catalog')
      .then((c) => setConnectorTypes(c.connector_types))
      .catch(() => undefined);
    get<{ stations: any[] }>('/charging-stations')
      .then((d) => setAllCities(Array.from(new Set((d.stations ?? []).map((s: any) => s.city).filter(Boolean))).sort() as string[]))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (city) params.set('city', city);
    if (connector) params.set('connector', connector);
    if (availableOnly) params.set('available', 'true');
    const t = window.setTimeout(() => {
      get<{ stations: any[] }>(`/charging-stations?${params.toString()}`)
        .then((d) => alive && setStations(d.stations ?? []))
        .catch(() => undefined)
        .finally(() => alive && setLoading(false));
    }, 180);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [q, city, connector, availableOnly]);

  const markers = useMemo(
    () =>
      stations
        .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
        .map((s) => ({
          id: s.id as string,
          lat: Number(s.lat),
          lng: Number(s.lng),
          label: s.name as string,
          sublabel: `${s.city ?? ''} · ${s.available_connectors}/${s.total_connectors} free`,
          pin: 'EV',
          tone: Number(s.available_connectors) > 0 ? ('green' as const) : ('gray' as const),
        })),
    [stations],
  );

  const startHref = (chargerId: string, connectorId: string) => {
    const dest = `/customer/charging?charger=${chargerId}&connector=${connectorId}`;
    return me?.user.role === 'customer' ? dest : `/login?next=${encodeURIComponent(dest)}`;
  };

  return (
    <PublicLayout>
      <section className="border-b border-brand-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">Find a charging station</h1>
              <p className="mt-1.5 text-sm text-brand-muted">Approved charging stations with simulated availability and tariffs.</p>
            </div>
            <div className="card-3d hidden h-24 w-44 overflow-hidden sm:block">
              <img src="/images/ev-fast-charging.jpg" alt="EV fast charger" className="card-3d-img h-full w-full object-cover" />
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput value={q} onChange={setQ} placeholder="Search station or city…" className="flex-1" />
            <Select value={city} onChange={(e) => setCity(e.target.value)} className="sm:w-40">
              <option value="">All cities</option>
              {allCities.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select value={connector} onChange={(e) => setConnector(e.target.value)} className="sm:w-40">
              <option value="">All connectors</option>
              {connectorTypes.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <label className="flex h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-deep">
              <input type="checkbox" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} className="h-4 w-4 accent-[#2563EB]" />
              Available
            </label>
            <div className="flex rounded-xl border border-brand-line bg-[#f7faf8] p-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold', viewMode === 'list' ? 'bg-white text-brand-deep shadow-sm' : 'text-brand-muted')}
              >
                <List size={14} /> List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={cx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold', viewMode === 'map' ? 'bg-white text-brand-deep shadow-sm' : 'text-brand-muted')}
              >
                <MapIcon size={14} /> Map
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {loading ? (
          <PageLoader label="Finding charging stations…" />
        ) : viewMode === 'map' ? (
          <div className="card p-3">
            <LeafletMap markers={markers} selectedId={selected} onSelect={setSelected} height={500} />
          </div>
        ) : stations.length === 0 ? (
          <EmptyState
            title="No charging stations match"
            text="Try clearing a filter."
            action={
              <Button variant="outline" size="sm" onClick={() => { setQ(''); setCity(''); setConnector(''); setAvailableOnly(false); }}>
                Reset filters
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {stations.map((s) => {
              const free = Number(s.available_connectors ?? 0);
              return (
                <article key={s.id} className="card p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-brand-deep">{s.name}</h2>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-muted">
                        <MapPin size={13} className="text-brand-primary" /> {[s.address, s.city].filter(Boolean).join(', ')}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-brand-muted">
                        <Clock size={13} className="text-brand-primary" /> {s.operating_hours ?? '24 hours'}
                      </p>
                    </div>
                    <Badge tone={free > 0 ? 'green' : 'gray'}>{free}/{s.total_connectors} free</Badge>
                  </div>

                  <div className="mt-4 grid gap-2">
                    {(s.chargers ?? []).map((ch: any) => (
                      <div key={ch.id} className="rounded-xl border border-brand-line bg-[#fafcfb] p-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1.5 font-bold text-brand-deep">
                            <Zap size={13} className="text-brand-primary" /> {ch.name} · {ch.power_kw} kW ({ch.charger_type})
                          </span>
                          <span className="tabular-nums font-bold text-brand-deep">{inr(ch.price_per_kwh, 2)}/kWh</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {(ch.connectors ?? []).map((c: any) => (
                            <div key={c.id} className="flex items-center gap-2 rounded-lg border border-brand-line bg-white px-2.5 py-1 text-xs">
                              <span className="font-semibold text-brand-deep">{c.connector_type}</span>
                              <StatusBadge status={c.status} />
                              {c.status === 'AVAILABLE' && ch.status === 'AVAILABLE' && (
                                <Link to={startHref(ch.id, c.id)} className="font-bold text-brand-primary-600 no-underline">
                                  Charge <ArrowRight size={11} className="inline" />
                                </Link>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
