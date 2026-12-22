import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarCheck, CheckCircle2, Clock, MapPin, Phone, Star, Wrench } from 'lucide-react';
import { PublicLayout } from '../../components/Layouts';
import LeafletMap from '../../components/LeafletMap';
import { Badge, Card, CardTitle, EmptyState, PageLoader } from '../../components/ui';
import { get } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';

export default function CenterDetail() {
  const { id } = useParams();
  const [center, setCenter] = useState<any | null>(null);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setError(null);
    get<any>(`/service-centers/${id}`)
      .then(setCenter)
      .catch((e) => setError(e?.message ?? 'Service center not found'));
    get<{ service_catalog: any[] }>('/catalog')
      .then((c) => setCatalog(c.service_catalog))
      .catch(() => undefined);
  }, [id]);

  if (error) {
    return (
      <PublicLayout>
        <div className="mx-auto max-w-3xl px-4 py-20">
          <EmptyState
            title="Service center unavailable"
            text={error}
            action={<Link to="/service-centers" className="btn btn-primary no-underline"><ArrowLeft size={15} /> Back to all centers</Link>}
          />
        </div>
      </PublicLayout>
    );
  }
  if (!center) {
    return (
      <PublicLayout>
        <PageLoader label="Loading service center…" />
      </PublicLayout>
    );
  }

  const priceFor = (name: string) => catalog.find((s) => s.name === name)?.base_price;

  return (
    <PublicLayout>
      <section className="border-b border-brand-line bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <Link to="/service-centers" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-muted no-underline hover:text-brand-primary">
            <ArrowLeft size={15} /> All service centers
          </Link>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-3xl font-extrabold tracking-tight text-brand-deep">{center.name}</h1>
                <Badge tone="green"><CheckCircle2 size={12} /> Platform verified</Badge>
              </div>
              <p className="mt-1 text-sm font-medium text-brand-muted">{center.org_name}</p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-brand-muted">
                <span className="flex items-center gap-1.5"><MapPin size={15} className="text-brand-primary" /> {[center.address, center.city, center.state, center.pincode].filter(Boolean).join(', ')}</span>
                <span className="flex items-center gap-1.5"><Phone size={15} className="text-brand-primary" /> {center.phone ?? '—'}</span>
                <span className="flex items-center gap-1.5"><Clock size={15} className="text-brand-primary" /> {center.operating_hours ?? 'Hours on request'}</span>
              </div>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              {center.rating ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800">
                  <Star size={15} fill="currentColor" /> {center.rating} <span className="text-xs font-medium text-amber-700/70">· {center.review_count} review{center.review_count === 1 ? '' : 's'}</span>
                </span>
              ) : (
                <span className="rounded-full bg-[#f1f5f3] px-3 py-1.5 text-xs font-semibold text-brand-muted">No reviews yet</span>
              )}
              <Link to={`/customer/book?center=${center.id}`} className="btn btn-primary no-underline">
                <CalendarCheck size={16} /> Book a service here
              </Link>
            </div>
          </div>
          {center.description && <p className="mt-5 max-w-4xl text-[15px] leading-relaxed text-brand-muted">{center.description}</p>}
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:px-8">
        <div className="grid gap-6">
          <Card>
            <CardTitle title="Services offered" subtitle={`${(center.services ?? []).length} service${(center.services ?? []).length === 1 ? '' : 's'} available at this center`} icon={<Wrench size={18} />} />
            {(center.services ?? []).length === 0 ? (
              <EmptyState title="Services coming soon" text="This center has not listed its services yet." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {(center.services as string[]).map((s) => (
                  <div key={s} className="flex items-start justify-between gap-3 rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3">
                    <span className="flex items-start gap-2 text-sm font-semibold text-brand-deep">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand-primary" /> {s}
                    </span>
                    {priceFor(s) != null && <span className="shrink-0 text-sm font-bold text-brand-deep">{inr(priceFor(s)!)}<span className="block text-right text-[10px] font-medium text-brand-muted">base price</span></span>}
                  </div>
                ))}
              </div>
            )}
            <p className="mt-4 text-xs text-brand-muted">Base prices are indicative starting estimates. Final cost is confirmed after diagnosis and your approval.</p>
          </Card>

          <Card>
            <CardTitle title="Customer reviews" subtitle="From EV owners after completed service" icon={<Star size={18} />} />
            {(center.reviews ?? []).length === 0 ? (
              <EmptyState title="No reviews yet" text="Reviews appear here after customers complete a service booking at this center." />
            ) : (
              <div className="grid gap-3">
                {center.reviews.map((r: any) => (
                  <div key={r.id} className="rounded-xl border border-brand-line px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-brand-deep">{r.customer_name ?? 'EV owner'}</span>
                      <span className="flex items-center gap-0.5 text-amber-400">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star key={i} size={13} fill={i < r.rating ? 'currentColor' : 'none'} className={i < r.rating ? '' : 'text-[#d7e1dd]'} />
                        ))}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[#3a4c46]">“{r.comment}”</p>
                    <p className="mt-1.5 text-[11px] text-brand-muted">{formatDate(r.created_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="grid gap-6 lg:sticky lg:top-24 lg:self-start">
          <Card padding={false} className="overflow-hidden">
            {Number.isFinite(center.lat) && Number.isFinite(center.lng) ? (
              <LeafletMap
                markers={[{ id: center.id, lat: Number(center.lat), lng: Number(center.lng), label: center.name, sublabel: center.city ?? '', pin: 'W', tone: 'green' }]}
                selectedId={center.id}
                height={280}
              />
            ) : (
              <div className="flex h-[200px] items-center justify-center bg-[#f4f7f5] px-6 text-center text-sm text-brand-muted">
                Map coordinates are not published for this center yet.
              </div>
            )}
            <div className="p-5">
              <p className="text-xs leading-relaxed text-brand-muted">Map data © OpenStreetMap contributors.</p>
            </div>
          </Card>
          <Card className="bg-brand-deep text-white">
            <h3 className="text-base font-bold">How booking works</h3>
            <ol className="mt-3 space-y-3 text-sm text-emerald-50/80">
              {[
                'Pick your EV, service type, date and time slot.',
                'The center confirms your appointment and receives the vehicle.',
                'A technician inspects the battery and shares a diagnosis.',
                'You approve the repair, track progress and pay after completion.',
              ].map((t, i) => (
                <li key={t} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-primary/25 text-xs font-bold text-emerald-100">{i + 1}</span>
                  <span className="leading-relaxed">{t}</span>
                </li>
              ))}
            </ol>
            <Link to={`/customer/book?center=${center.id}`} className="btn btn-primary mt-5 w-full no-underline">
              Start a booking <ArrowRight size={15} />
            </Link>
            <p className="mt-2.5 text-center text-[11px] text-emerald-100/55">You will be asked to sign in as an EV owner.</p>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
}
