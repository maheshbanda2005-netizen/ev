import { useState } from 'react';
import { LifeBuoy, Send } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch, post } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, SearchInput, Select, StatusBadge, Tabs, TextArea, cx } from '../../components/ui';

interface Ticket {
  id: string;
  ticket_number: string;
  subject: string;
  message: string;
  category: string;
  status: string;
  priority: string;
  name: string | null;
  email: string | null;
  account_name: string | null;
  account_email: string | null;
  assigned_name: string | null;
  assigned_to: string | null;
  organization_name: string | null;
  resolution: string | null;
  created_at: string;
  updated_at: string;
}

const SLA_HOURS: Record<string, number> = { URGENT: 2, HIGH: 8, MEDIUM: 24, LOW: 72 };

function slaBadge(ticket: Ticket) {
  if (ticket.status === 'RESOLVED') return null;
  const hrs = SLA_HOURS[ticket.priority] ?? 24;
  const ageHrs = (Date.now() - new Date(ticket.created_at).getTime()) / 3_600_000;
  const left = Math.round((hrs - ageHrs) * 10) / 10;
  if (left <= 0) return <Badge tone="red">SLA breached</Badge>;
  if (left <= hrs * 0.25) return <Badge tone="amber">SLA {left}h left</Badge>;
  return <Badge tone="green">SLA {left}h left</Badge>;
}

export default function SupportTickets() {
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useApi(() => get<{ tickets: Ticket[] }>(`/support/tickets?status=${tab}&q=${encodeURIComponent(q)}`), [tab, q]);
  const [detail, setDetail] = useState<{ ticket: Ticket; messages: any[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [form, setForm] = useState({ status: 'IN_REVIEW', priority: 'MEDIUM', resolution: '', assign: false });
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);

  const tickets = data?.tickets ?? [];

  const openTicket = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await get<{ ticket: Ticket; messages: any[] }>(`/support/tickets/${id}`);
      setDetail(res);
      setForm({ status: res.ticket.status, priority: res.ticket.priority ?? 'MEDIUM', resolution: res.ticket.resolution ?? '', assign: false });
      setReply('');
      setInternal(false);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not open the ticket.');
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!detail) return;
    const res = await get<{ ticket: Ticket; messages: any[] }>(`/support/tickets/${detail.ticket.id}`);
    setDetail(res);
    setForm({ status: res.ticket.status, priority: res.ticket.priority ?? 'MEDIUM', resolution: res.ticket.resolution ?? '', assign: false });
  };

  const save = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      await patch(`/support/tickets/${detail.ticket.id}`, { status: form.status, priority: form.priority, resolution: form.resolution.trim() || null, assign_to_me: form.assign });
      toast.success('Ticket updated.');
      await Promise.all([refreshDetail(), reload(true)]);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the ticket.');
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      await post(`/support/tickets/${detail.ticket.id}/messages`, { message: reply.trim(), is_internal: internal });
      setReply('');
      toast.success(internal ? 'Internal note added.' : 'Reply sent to the customer.');
      await Promise.all([refreshDetail(), reload(true)]);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not send the message.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Support tickets" subtitle="Complaints from the contact form and customer accounts, with conversation history." />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'all', label: 'All' },
            { value: 'OPEN', label: 'Open' },
            { value: 'IN_REVIEW', label: 'In review' },
            { value: 'RESOLVED', label: 'Resolved' },
          ]}
        />
        <SearchInput value={q} onChange={setQ} placeholder="Search ticket, subject, requester…" className="sm:w-72" />
      </div>

      {loading ? (
        <PageLoader label="Loading tickets…" />
      ) : error ? (
        <EmptyState title="Could not load tickets" text={error} />
      ) : tickets.length === 0 ? (
        <EmptyState icon={<LifeBuoy size={22} />} title="No tickets in this view" text="Try another status or clear the search." />
      ) : (
        <div className="grid gap-3">
          {tickets.map((t) => (
            <button key={t.id} onClick={() => void openTicket(t.id)} className="card flex w-full flex-wrap items-center gap-3 p-4 text-left transition hover:border-[#b7d2c6] hover:shadow-md">
              <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><LifeBuoy size={17} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-brand-muted">{t.ticket_number}</span>
                  <span className="text-sm font-bold text-brand-deep">{t.subject}</span>
                  <Badge tone={['HIGH', 'URGENT'].includes(t.priority) ? 'red' : 'gray'}>{t.priority}</Badge>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-brand-muted">{t.account_name ?? t.name ?? 'Guest'} · {t.account_email ?? t.email ?? 'no email'} · {t.category}</span>
              </span>
              <span className="flex items-center gap-2">
                {slaBadge(t)}
                {t.assigned_name ? <Badge tone="blue">{t.assigned_name}</Badge> : <Badge tone="amber">Unassigned</Badge>}
                <StatusBadge status={t.status} />
              </span>
            </button>
          ))}
        </div>
      )}

      <Modal open={Boolean(detail) || detailLoading} onClose={() => setDetail(null)} title={detail ? `${detail.ticket.ticket_number} · ${detail.ticket.subject}` : 'Loading ticket…'} subtitle={detail ? `${detail.ticket.name ?? detail.ticket.account_name ?? 'Guest'} · ${detail.ticket.email ?? detail.ticket.account_email ?? ''}· opened ${formatDateTime(detail.ticket.created_at)}` : undefined} wide>
        {detailLoading && !detail ? (
          <PageLoader label="Loading conversation…" />
        ) : detail ? (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.ticket.status} />
              <Badge tone="gray">{detail.ticket.priority}</Badge>
              <Badge tone={detail.ticket.assigned_name ? 'blue' : 'amber'}>{detail.ticket.assigned_name ? `Assigned: ${detail.ticket.assigned_name}` : 'Unassigned'}</Badge>
              {detail.ticket.organization_name && <Badge tone="gray">{detail.ticket.organization_name}</Badge>}
            </div>

            <div className="grid gap-2 rounded-xl border border-brand-line bg-[#fafcfb] p-3.5 text-sm">
              <p className="leading-relaxed text-[#3a4c46]">{detail.ticket.message}</p>
              <p className="text-[10px] text-brand-muted">Requester: {detail.ticket.name ?? detail.ticket.account_name ?? 'Guest'} · {detail.ticket.email ?? detail.ticket.account_email ?? 'no email'}</p>
            </div>

            <div>
              <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Conversation ({detail.messages.length})</p>
              <div className="mt-1.5 grid max-h-72 gap-2 overflow-y-auto pr-1">
                {detail.messages.length === 0 && <p className="text-xs text-brand-muted">No messages yet.</p>}
                {detail.messages.map((m) => (
                  <div key={m.id} className={cx('rounded-xl border px-3 py-2 text-[13px]', m.is_internal ? 'border-amber-200 bg-amber-50' : m.sender_role === 'customer' ? 'border-brand-line bg-white' : 'border-brand-primary/20 bg-brand-primary-50/40')}>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-brand-deep">{m.sender_name ?? 'System'} <span className="font-medium text-brand-muted">· {String(m.sender_role ?? '').replace('_', ' ')}</span></span>
                      <span className="text-[10px] text-brand-muted">{formatDateTime(m.created_at)} {m.is_internal ? '· internal' : ''}</span>
                    </div>
                    <p className="mt-0.5 leading-relaxed text-[#3a4c46]">{m.message}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-2 rounded-xl border border-brand-line p-3.5">
              <p className="text-sm font-bold text-brand-deep">Update ticket</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Status"><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="OPEN">Open</option><option value="IN_REVIEW">In review</option><option value="RESOLVED">Resolved</option></Select></Field>
                <Field label="Priority"><Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
              </div>
              <Field label="Resolution / note" hint="Required to resolve."><TextArea rows={2} maxLength={2000} value={form.resolution} onChange={(e) => setForm({ ...form, resolution: e.target.value })} /></Field>
              <label className="flex items-center gap-2 text-xs font-semibold text-brand-deep"><input type="checkbox" className="h-4 w-4 accent-[#16a36a]" checked={form.assign} onChange={(e) => setForm({ ...form, assign: e.target.checked })} /> Assign this ticket to me</label>
              <div className="flex justify-end"><Button size="sm" loading={busy} onClick={() => void save()}>Save ticket</Button></div>
            </div>

            <div className="grid gap-2 rounded-xl border border-brand-line p-3.5">
              <p className="text-sm font-bold text-brand-deep">Reply</p>
              <TextArea rows={3} maxLength={3000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a response to the customer…" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-brand-deep"><input type="checkbox" className="h-4 w-4 accent-[#16a36a]" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note (not shown to customer)</label>
                <Button size="sm" loading={busy} disabled={reply.trim().length < 2} icon={<Send size={13} />} onClick={() => void sendReply()}>Send</Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
