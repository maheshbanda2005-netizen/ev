import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Heart, List, Map as MapIcon, MapPin, Navigation, Phone, Star } from 'lucide-react';
import { PublicLayout } from '../../components/Layouts';
import LeafletMap from '../../components/LeafletMap';
import { Badge, Button, EmptyState, PageLoader, SearchInput, Select, cx } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { del, get, post } from '../../lib/api';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function FindCenters() {
  const { me } = useAuth();
  const toast = useToast();
  const [centers, setCenters] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    get<{ centers: any[] }>('/service-centers')
      .then((c) => setCenters(c.centers))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (me?.user.role !== 'customer') return;
    get<{ centers: Array<{ id: string }> }>('/customer/saved-centers')
      .then((d) => setSavedIds(new Set(d.centers.map((c) => c.id))))
      .catch(() => undefined);
  }, [me?.user.id, me?.user.role]);

  const useMyLocation = () => {
    if (!navigator.geolocation) return toast.error('Geolocation is not supported in this browser.');
    setLocBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocBusy(false);
        toast.success('Sorted nearest to your location.');
      },
      () => {
        setLocBusy(false);
        toast.error('Location permission unavailable.');
      },
      { timeout: 8000 },
    );
  };

  const toggleSave = async (centerId: string) => {
    if (me?.user.role !== 'customer') return toast.info('Sign in as an EV owner to save centers.');
    const isSaved = savedIds.has(centerId);
    try {
      if (isSaved) {
        await del(`/customer/saved-centers/${centerId}`);
        setSavedIds((prev) => {
          const next = new Set(prev);
          next.delete(centerId);
          return next;
        });
      } else {
        await post('/customer/saved-centers', { center_id: centerId });
        setSavedIds((prev) => new Set(prev).add(centerId));
      }
    } catch {
      toast.error('Could not update saved centers.');
    }
  };

  const cities = useMemo(() => Array.from(new Set(centers.map((c) => c.city).filter(Boolean))).sort() as string[], [centers]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const list = centers
      .map((c) => ({
        ...c,
        distanceKm:
          userLoc && Number.isFinite(c.lat) && Number.isFinite(c.lng)
            ? Math.round(haversineKm(userLoc.lat, userLoc.lng, Number(c.lat), Number(c.lng)) * 10) / 10
            : null,
      }))
      .filter((c) => {
        if (city && c.city !== city) return false;
        if (ql && !`${c.name} ${c.city ?? ''} ${c.pincode ?? ''} ${c.address ?? ''} ${(c.services ?? []).join(' ')}`.toLowerCase().includes(ql)) return false;
        return true;
      });
    if (userLoc) list.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
    return list;
  }, [centers, q, city, userLoc]);

  const markers = useMemo(
    () =>
      filtered
        .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng))
        .map((c) => ({
          id: c.id as string,
          lat: Number(c.lat),
          lng: Number(c.lng),
          label: c.name as string,
          sublabel: `${c.city ?? ''}${c.distanceKm != null ? ` · ${c.distanceKm} km` : ''}`,
          pin: 'W',
          tone: 'green' as const,
        })),
    [filtered],
  );

  return (
    <PublicLayout>
      <section className="border-b border-brand-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">Find a service center</h1>
              <p className="mt-1.5 text-sm text-brand-muted">Verified EV battery workshops ready for booking.</p>
            </div>
            <div className="card-3d hidden h-24 w-44 overflow-hidden sm:block">
              <img src="/images/ev-service-center.jpg" alt="EV service bay" className="card-3d-img h-full w-full object-cover" />
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput value={q} onChange={setQ} placeholder="Search center, city, or PIN code…" className="flex-1" />
            <Select value={city} onChange={(e) => setCity(e.target.value)} className="sm:w-44">
              <option value="">All cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
            <Button
              variant={userLoc ? 'primary' : 'outline'}
              size="sm"
              loading={locBusy}
              icon={<Navigation size={14} />}
              onClick={userLoc ? () => setUserLoc(null) : useMyLocation}
            >
              {userLoc ? 'Clear distance' : 'Near me'}
            </Button>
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
          <PageLoader label="Loading service centers…" />
        ) : viewMode === 'map' ? (
          <div className="card p-3">
            <LeafletMap markers={markers} selectedId={selected} onSelect={setSelected} height={500} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No centers found"
            text="Try clearing your search or city filter."
            action={
              <Button variant="outline" size="sm" onClick={() => { setQ(''); setCity(''); }}>
                Reset filters
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((c) => {
              const isSaved = savedIds.has(c.id);
              return (
                <article key={c.id} className="card flex flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-brand-deep">{c.name}</h2>
                        <Badge tone="green"><CheckCircle2 size={11} /> Verified</Badge>
                        {c.distanceKm != null && <Badge tone="blue">{c.distanceKm} km</Badge>}
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-muted">
                        <MapPin size={13} className="text-brand-primary" />
                        {[c.address, c.city, c.pincode].filter(Boolean).join(', ')}
                      </p>
                      {c.phone && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-muted">
                          <Phone size={13} className="text-brand-primary" /> {c.phone}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {c.rating && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">
                          <Star size={12} fill="currentColor" /> {c.rating}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void toggleSave(c.id)}
                        className={cx('rounded-lg border p-1.5', isSaved ? 'border-red-200 bg-red-50 text-red-600' : 'border-brand-line text-brand-muted')}
                        aria-label={isSaved ? 'Remove from saved' : 'Save center'}
                      >
                        <Heart size={14} fill={isSaved ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-brand-line pt-3">
                    <span className="text-xs text-brand-muted">{(c.services ?? []).length} services · {c.operating_hours ?? 'Standard hours'}</span>
                    <div className="flex items-center gap-2">
                      {Number.isFinite(c.lat) && Number.isFinite(c.lng) && (
                        <a
                          href={`https://www.openstreetmap.org/directions?to=${c.lat},${c.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-outline btn-sm no-underline"
                        >
                          Directions
                        </a>
                      )}
                      <Link to={`/service-centers/${c.id}`} className="btn btn-primary btn-sm no-underline">
                        Book <ArrowRight size={13} />
                      </Link>
                    </div>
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
