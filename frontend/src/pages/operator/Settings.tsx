import { Link } from 'react-router-dom';
import { Building2, Mail, MapPin, Phone, Settings2, ShieldCheck } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { Badge, Card, CardTitle, EmptyState, PageHeader, PageLoader } from '../../components/ui';

export default function OperatorSettings() {
  const { data, loading, error } = useApi(() => get<{ organization: any; stations: any[]; pending_approval: boolean }>('/operator/stations'), []);

  if (loading) return <PageLoader label="Loading business settings…" />;
  if (error || !data) return <EmptyState title="Could not load settings" text={error ?? 'Try again.'} />;
  const org = data.organization;

  return (
    <div>
      <PageHeader title="Business settings" subtitle="Your charging business details and verification status." actions={<Badge tone={org?.status === 'APPROVED' ? 'green' : org?.status === 'PENDING' ? 'amber' : 'red'}><ShieldCheck size={12} /> {org?.status}</Badge>} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle title="Organization profile" icon={<Building2 size={18} />} action={<Badge tone="gray">{org?.business_type?.replace('_', ' ')}</Badge>} />
          <p className="text-lg font-extrabold text-brand-deep">{org?.name}</p>
          <dl className="mt-3 grid gap-2.5 text-sm">
            <div className="flex items-start gap-2"><Mail size={14} className="mt-0.5 text-brand-primary" /><span>{org?.contact_email ?? 'No email'}</span></div>
            <div className="flex items-start gap-2"><Phone size={14} className="mt-0.5 text-brand-primary" /><span>{org?.contact_phone ?? 'No phone'}</span></div>
            <div className="flex items-start gap-2"><MapPin size={14} className="mt-0.5 text-brand-primary" /><span>{[org?.address, org?.city, org?.state, org?.pincode].filter(Boolean).join(', ') || 'Address not set'}</span></div>
          </dl>
          {org?.description && <p className="mt-3 rounded-xl border border-brand-line bg-[#fafcfb] px-3.5 py-2.5 text-[13px] leading-relaxed text-brand-muted">{org.description}</p>}
          {org?.review_note && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">Admin note: {org.review_note}</p>}
          <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">
            Business details are reviewed by the platform team. To change registered business information, contact support from the public contact page.
          </p>
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="What you can manage" icon={<Settings2 size={18} />} />
            <ul className="grid gap-2 text-[13px] leading-relaxed text-brand-muted">
              <li>• Station address, amenities, operating hours and map coordinates on the Stations page.</li>
              <li>• Chargers, connectors, power ratings, pricing and availability.</li>
              <li>• Active simulated sessions (stop with a billing summary, or cancel).</li>
              <li>• Your personal login details and password on the profile page.</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/operator/stations" className="btn btn-primary btn-sm no-underline">Manage stations</Link>
              <Link to="/operator/profile" className="btn btn-outline btn-sm no-underline">Profile &amp; security</Link>
            </div>
          </Card>

          <Card>
            <CardTitle title="Verification & listing" icon={<ShieldCheck size={18} />} />
            <div className="grid gap-2 text-[13px] leading-relaxed text-brand-muted">
              <p>1. Platform admin approves your business.</p>
              <p>2. Each station is submitted and approved separately before it appears on the public map.</p>
              <p>3. Chargers and connectors become bookable once their station is live and their status is available.</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2"><p className="text-lg font-extrabold text-brand-deep">{data.stations.length}</p><p className="text-[10px] font-semibold text-brand-muted uppercase">Stations</p></div>
              <div className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2"><p className="text-lg font-extrabold text-brand-deep">{data.stations.filter((s) => s.status === 'APPROVED').length}</p><p className="text-[10px] font-semibold text-brand-muted uppercase">Approved</p></div>
            </div>
          </Card>

          <p className="text-[11px] leading-relaxed text-brand-muted">Charging sessions, invoices and payments in this demo are simulated. OCPP/CSMS integration and a real payment gateway are planned future integrations.</p>
        </div>
      </div>
    </div>
  );
}
