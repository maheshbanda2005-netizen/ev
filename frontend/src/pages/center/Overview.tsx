import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  IndianRupee,
  Package,
  ShieldCheck,
  Star,
  Users,
  Wrench,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate, inr, num } from '../../lib/format';
import { AreaTrend } from '../../components/charts';
import { Badge, Card, CardTitle, EmptyState, InlineRating, PageHeader, PageLoader, StarRating, StatCard, StatusBadge, TableWrap } from '../../components/ui';

interface CenterOverviewData {
  pending_approval: boolean;
  organization: any;
  center: any;
  review_note?: string | null;
  overview: {
    total_requests: number;
    active_requests: number;
    pending_requests: number;
    completed_requests: number;
    revenue_paid: number;
    revenue_pending: number;
    average_rating: number | null;
    review_count: number;
    technicians: number;
    low_stock_count: number;
    monthly_revenue: Array<{ month: string; revenue: number; invoices: number }>;
    recent_requests: any[];
    low_stock: any[];
    recent_reviews: any[];
  };
}

export default function CenterOverview() {
  const { data, loading, error } = useApi(() => get<CenterOverviewData>('/center/overview'), []);

  if (loading) return <PageLoader label="Loading service center overview…" />;
  if (error || !data) return <EmptyState title="Could not load the service center" text={error ?? 'Try again.'} />;

  const o = data.overview;
  return (
    <div>
      <PageHeader
        title={data.center?.name ?? data.organization?.name ?? 'Service center'}
        subtitle={`${data.organization?.city ?? ''}${data.organization?.state ? `, ${data.organization.state}` : ''} · ${data.center?.operating_hours ?? 'Operating hours not set'}`}
        actions={
          <>
            <Link to="/center/requests" className="btn btn-primary btn-sm no-underline"><CalendarClock size={14} /> Service requests</Link>
            <Link to="/center/settings" className="btn btn-outline btn-sm no-underline">Business settings</Link>
          </>
        }
      />

      {data.pending_approval && (
        <Card className="mb-5 border-amber-200 bg-amber-50/60">
          <div className="flex items-start gap-3">
            <ShieldCheck size={20} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-bold text-amber-900">Verification {data.organization?.status === 'REJECTED' ? 'was not approved' : 'is pending'}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-amber-800/90">
                {data.review_note ? `Admin note: ${data.review_note}` : 'A platform admin reviews your business details before it is publicly listed and can accept bookings. You can explore the workspace meanwhile.'}
              </p>
              <Link to="/center/settings" className="btn btn-outline btn-sm mt-2 no-underline">Review my business details</Link>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total requests" value={o.total_requests} sub={`${o.active_requests} active now`} icon={<Wrench size={18} />} />
        <StatCard label="New requests" value={o.pending_requests} sub="Awaiting confirmation" icon={<CalendarClock size={18} />} tone="amber" />
        <StatCard label="Revenue collected" value={inr(o.revenue_paid)} sub={`${inr(o.revenue_pending)} pending`} icon={<IndianRupee size={18} />} />
        <StatCard label="Rating" value={o.average_rating ? <InlineRating value={o.average_rating} size={18} /> : 'New'} sub={`${o.review_count} review${o.review_count === 1 ? '' : 's'}`} icon={<Star size={18} />} tone="blue" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Revenue trend" subtitle="Paid service invoices · last six months" icon={<BarChart3 size={18} />} action={<Badge tone="green">{inr(o.revenue_paid)} collected</Badge>} />
            <AreaTrend
              data={o.monthly_revenue.map((m) => ({ ...m, label: new Date(`${m.month}-01`).toLocaleDateString('en-IN', { month: 'short' }) }))}
              xKey="label"
              height={230}
              series={[{ key: 'revenue', name: 'Revenue (₹)' }]}
              valueFormatter={(v) => inr(v)}
            />
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-center"><p className="text-lg font-extrabold text-brand-deep">{o.completed_requests}</p><p className="text-[10px] font-semibold text-brand-muted uppercase">Completed jobs</p></div>
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-center"><p className="text-lg font-extrabold text-brand-deep">{o.technicians}</p><p className="text-[10px] font-semibold text-brand-muted uppercase">Active technicians</p></div>
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-center"><p className="text-lg font-extrabold text-brand-deep">{o.low_stock_count}</p><p className="text-[10px] font-semibold text-brand-muted uppercase">Low-stock parts</p></div>
            </div>
          </Card>

          <Card>
            <CardTitle title="Recent service requests" subtitle="Newest bookings first" icon={<Wrench size={18} />} action={<Link to="/center/requests" className="text-xs font-bold text-brand-primary-600 no-underline">Manage all →</Link>} />
            {o.recent_requests.length === 0 ? (
              <EmptyState title="No service requests yet" text="Once customers book your center, requests appear here." />
            ) : (
              <TableWrap>
                <thead><tr><th>Reference</th><th>Customer / vehicle</th><th>Service</th><th>Slot</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {o.recent_requests.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono text-[11px] font-bold">{r.reference}<span className="block text-[10px] font-normal text-brand-muted">{formatDate(r.created_at)}</span></td>
                      <td><p className="text-xs font-semibold">{r.customer_name}</p><p className="text-[10px] text-brand-muted">{r.brand} {r.model} · {r.registration_number}</p></td>
                      <td className="text-xs">{r.service_type}</td>
                      <td className="text-[11px]">{r.preferred_date ? formatDate(r.preferred_date) : '—'}<span className="block text-[10px] text-brand-muted">{r.time_slot}</span></td>
                      <td><StatusBadge status={r.status} /></td>
                      <td><Link to={`/center/requests/${r.id}`} className="btn btn-ghost btn-sm no-underline"><ArrowRight size={13} /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Low stock" subtitle="Reorder before jobs stall" icon={<Package size={18} />} action={<Link to="/center/inventory" className="text-xs font-bold text-brand-primary-600 no-underline">Inventory →</Link>} />
            {o.low_stock.length === 0 ? (
              <p className="text-sm text-brand-muted">All spare parts are above their reorder level.</p>
            ) : (
              <ul className="grid gap-2">
                {o.low_stock.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-brand-deep">{p.name}</p>
                      <p className="text-[10px] text-brand-muted">{p.sku ?? 'No SKU'} · reorder at {p.reorder_level}</p>
                    </div>
                    <Badge tone="amber">{p.quantity} left</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardTitle title="Recent reviews" icon={<Star size={18} />} />
            {o.recent_reviews.length === 0 ? (
              <p className="text-sm text-brand-muted">No reviews yet. Completed services can be rated by customers.</p>
            ) : (
              <ul className="grid gap-2.5">
                {o.recent_reviews.map((r) => (
                  <li key={r.id} className="rounded-xl border border-brand-line px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-brand-deep">{r.customer_name}</p>
                      <StarRating value={r.rating} size={13} />
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-brand-muted">“{r.comment}”</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="bg-brand-deep text-white">
            <p className="text-[11px] font-bold tracking-wide text-emerald-200/70 uppercase">Quick actions</p>
            <div className="mt-2 grid gap-1.5">
              {[
                { to: '/center/requests', label: 'Accept & assign service requests', icon: CalendarClock },
                { to: '/center/job-cards', label: 'Open job cards & spare requests', icon: Wrench },
                { to: '/center/technicians', label: 'Manage technicians', icon: Users },
                { to: '/center/invoices', label: 'Generate an invoice', icon: IndianRupee },
              ].map((a) => (
                <Link key={a.to} to={a.to} className="flex items-center gap-2 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-semibold text-emerald-50/85 no-underline hover:bg-white/10">
                  <a.icon size={13} /> {a.label}
                </Link>
              ))}
            </div>
          </Card>
          <p className="text-[11px] leading-relaxed text-brand-muted">Revenue figures are from seeded demonstration invoices. AI outputs are decision support, not certified safety inspections.</p>
        </div>
      </div>
    </div>
  );
}
