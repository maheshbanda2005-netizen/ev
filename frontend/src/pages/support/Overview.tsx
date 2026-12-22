import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, LifeBuoy, MessageSquareWarning, UserX } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { Badge, Card, CardTitle, EmptyState, PageHeader, PageLoader, StatCard, StatusBadge, TableWrap } from '../../components/ui';

export default function SupportOverview() {
  const { data, loading, error } = useApi(() => get<any>('/support/overview'), []);

  if (loading) return <PageLoader label="Loading support desk…" />;
  if (error || !data) return <EmptyState title="Could not load the support desk" text={error ?? 'Try again.'} />;

  const c = data.counts;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${data.me.name.split(' ')[0]}`}
        subtitle="Customer complaints and support tickets across the platform."
        actions={<Link to="/support/tickets" className="btn btn-primary btn-sm no-underline"><MessageSquareWarning size={14} /> Open ticket queue</Link>}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Open" value={c.open} sub="Waiting for first response" icon={<MessageSquareWarning size={18} />} tone="amber" />
        <StatCard label="In review" value={c.in_review} sub="Being handled" icon={<Clock size={18} />} tone="blue" />
        <StatCard label="Urgent / high" value={c.urgent} sub="Open high-priority tickets" icon={<AlertTriangle size={18} />} tone="red" />
        <StatCard label="Resolved" value={c.resolved} sub={`${c.total} tickets total`} icon={<CheckCircle2 size={18} />} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <Card>
          <CardTitle title="Latest tickets" subtitle="Prioritised: open first, then in review" icon={<LifeBuoy size={18} />} action={<Link to="/support/tickets" className="text-xs font-bold text-brand-primary-600 no-underline">All tickets →</Link>} />
          {data.recent.length === 0 ? (
            <EmptyState title="No tickets yet" text="Messages from the public contact form or customer accounts appear here." />
          ) : (
            <TableWrap>
              <thead><tr><th>Ticket</th><th>Subject</th><th>Requester</th><th>Priority</th><th>Status</th><th>Messages</th><th>Updated</th></tr></thead>
              <tbody>
                {data.recent.map((t: any) => (
                  <tr key={t.id}>
                    <td className="font-mono text-[10px] font-bold">{t.ticket_number}</td>
                    <td className="max-w-[220px] truncate text-xs">{t.subject}</td>
                    <td className="text-[11px]">{t.account_name ?? t.name ?? 'Guest'}<span className="block text-[10px] text-brand-muted">{t.account_email ?? t.email ?? ''}</span></td>
                    <td><Badge tone={['HIGH', 'URGENT'].includes(t.priority) ? 'red' : t.priority === 'LOW' ? 'gray' : 'amber'}>{t.priority}</Badge></td>
                    <td><StatusBadge status={t.status} /></td>
                    <td className="text-xs">{t.message_count}</td>
                    <td className="whitespace-nowrap text-[10px] text-brand-muted">{formatDateTime(t.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Queue health" icon={<Clock size={18} />} />
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Unassigned', value: c.unassigned },
                { label: 'Urgent open', value: c.urgent },
                { label: 'In review', value: c.in_review },
                { label: 'Resolved', value: c.resolved },
              ].map((m) => (
                <div key={m.label} className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2">
                  <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">{m.label}</p>
                  <p className="text-lg font-extrabold text-brand-deep">{m.value}</p>
                </div>
              ))}
            </div>
            {c.unassigned > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                <UserX size={13} className="mt-0.5 shrink-0" /> {c.unassigned} ticket(s) have no owner. Assign them to yourself from the ticket detail.
              </div>
            )}
          </Card>

          <Card className="bg-brand-deep text-white">
            <p className="text-[11px] font-bold tracking-wide text-emerald-200/70 uppercase">Support workflow</p>
            <ol className="mt-2 grid gap-1.5 text-[12px] leading-relaxed text-emerald-50/80">
              <li>1. Triage the ticket and set a priority.</li>
              <li>2. Assign it to yourself and set it in review.</li>
              <li>3. Reply to the customer (or add an internal note).</li>
              <li>4. Resolve with a clear resolution summary.</li>
            </ol>
            <Link to="/support/tickets" className="btn btn-primary btn-sm mt-3 w-full no-underline">Go to ticket queue</Link>
          </Card>
          <p className="text-[11px] leading-relaxed text-brand-muted">In-app notifications are delivered in this demo. Email/SMS/WhatsApp/push channels are represented by saved preferences only.</p>
        </div>
      </div>
    </div>
  );
}
