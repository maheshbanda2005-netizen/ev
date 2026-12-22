import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, Package, ShieldCheck, Wrench } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Card, CardTitle, EmptyState, PageHeader, PageLoader, Select, StatCard, StatusBadge, Badge } from '../../components/ui';

export default function TechOverview() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<any>('/technician/overview'), []);

  if (loading) return <PageLoader label="Loading your workspace…" />;
  if (error || !data) return <EmptyState title="Could not load your workspace" text={error ?? 'Try again.'} />;

  const active = data.jobs.filter((j: any) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(j.request_status));

  const setAvailability = async (availability: string) => {
    try {
      await patch('/technician/availability', { availability });
      toast.success(`Availability set to ${availability.replace('_', ' ').toLowerCase()}.`);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update availability.');
    }
  };

  return (
    <div>
      <PageHeader
        title={`Hi ${data.technician?.name?.split(' ')[0] ?? 'technician'}`}
        subtitle={`${data.organization?.name} · ${data.technician?.specialization ?? 'general EV technician'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={data.technician?.availability ?? 'AVAILABLE'}
              onChange={(e) => void setAvailability(e.target.value)}
              className="w-36"
              aria-label="Availability"
            >
              <option value="AVAILABLE">Available</option>
              <option value="BUSY">Busy</option>
              <option value="ON_LEAVE">On leave</option>
            </Select>
            <Link to="/technician/jobs" className="btn btn-primary btn-sm no-underline"><ClipboardList size={14} /> My assigned jobs</Link>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Active jobs" value={data.overview.active_jobs} sub="Assigned to you" icon={<Wrench size={18} />} />
        <StatCard label="Completed" value={data.overview.completed_jobs} sub="Lifetime" icon={<ShieldCheck size={18} />} tone="blue" />
        <StatCard label="Awaiting QC" value={data.overview.awaiting_quality_check} sub="Quality check stage" icon={<ClipboardList size={18} />} tone="amber" />
        <StatCard label="Part requests" value={data.overview.pending_part_requests} sub="Waiting on the center" icon={<Package size={18} />} tone="red" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
        <Card>
          <CardTitle title="Active jobs" subtitle="Open a job to inspect the battery, document findings and advance the workflow." icon={<Wrench size={18} />} action={<Link to="/technician/jobs" className="text-xs font-bold text-brand-primary-600 no-underline">All jobs →</Link>} />
          {active.length === 0 ? (
            <EmptyState title="No active jobs" text="When a service center assigns you a job, it appears here." />
          ) : (
            <ul className="grid gap-2.5">
              {active.map((j: any) => (
                <li key={j.id}>
                  <Link to={`/technician/jobs/${j.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-line bg-[#fafcfb] px-4 py-3 no-underline transition hover:border-brand-primary/40 hover:bg-brand-primary-50/30">
                    <span className="rounded-lg bg-brand-primary-50 p-2 text-brand-primary"><Wrench size={15} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-brand-deep">{j.service_type}</span>
                      <span className="block text-[11px] text-brand-muted">{j.reference} · {j.brand} {j.model} ({j.registration_number}) · {j.customer_name}</span>
                      <span className="block text-[10px] text-brand-muted">{j.preferred_date ? formatDate(j.preferred_date) : 'No date'} {j.time_slot ? `· ${j.time_slot}` : ''}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      {Number(j.pending_part_requests) > 0 && <Badge tone="amber">{j.pending_part_requests} part</Badge>}
                      <StatusBadge status={j.request_status} />
                      <ArrowRight size={14} className="text-brand-muted" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Your workspace" icon={<ShieldCheck size={18} />} />
            <ul className="grid gap-2 text-[13px] leading-relaxed text-brand-muted">
              <li>• You only see jobs assigned to you by your service center.</li>
              <li>• You can record readings, notes, photos and request spare parts.</li>
              <li>• You cannot change invoices, payments or platform settings.</li>
              <li>• Advance a job only after documenting your inspection.</li>
            </ul>
          </Card>
          <Card className="bg-brand-deep text-white">
            <p className="text-[11px] font-bold tracking-wide text-emerald-200/70 uppercase">Reminder</p>
            <p className="mt-1.5 text-sm font-bold">Battery safety first</p>
            <p className="mt-1 text-xs leading-relaxed text-emerald-50/75">
              AI results are decision support, never a certified diagnosis. If a pack is hot, swollen, smoking or smells unusual, stop work, isolate the area and follow emergency procedures.
            </p>
            <Link to="/safety" className="btn btn-primary btn-sm mt-3 w-full no-underline">Open safety guide</Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
