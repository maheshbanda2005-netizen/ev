import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LifeBuoy, MessageSquare, Send } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, StatusBadge, TextArea, cx } from '../../components/ui';

export default function CustomerSupport() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ tickets: any[] }>('/my-support-tickets'), []);
  const [detail, setDetail] = useState<{ ticket: any; messages: any[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const tickets = data?.tickets ?? [];

  const open = async (id: string) => {
    setDetailLoading(true);
    try {
      setDetail(await get(`/my-support-tickets/${id}`));
      setReply('');
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not open the ticket.');
    } finally {
      setDetailLoading(false);
    }
  };

  const send = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      await post(`/my-support-tickets/${detail.ticket.id}/messages`, { message: reply.trim() });
      const fresh = await get<{ ticket: any; messages: any[] }>(`/my-support-tickets/${detail.ticket.id}`);
      setDetail(fresh);
      setReply('');
      toast.success('Message sent to support.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not send the message.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Help & support"
        subtitle="Your support tickets and conversations with the platform team."
        actions={<Link to="/contact" className="btn btn-primary btn-sm no-underline"><MessageSquare size={14} /> New complaint / query</Link>}
      />

      {loading ? (
        <PageLoader label="Loading your tickets…" />
      ) : error ? (
        <EmptyState title="Could not load your tickets" text={error} />
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy size={22} />}
          title="No support tickets yet"
          text="If you have a question, complaint or issue with a booking, payment or charging session, submit it from the contact page. Replies appear here."
          action={<Link to="/contact" className="btn btn-primary no-underline">Contact support</Link>}
        />
      ) : (
        <div className="grid gap-3">
          {tickets.map((t) => (
            <button key={t.id} onClick={() => void open(t.id)} className="card flex w-full flex-wrap items-center gap-3 p-4 text-left transition hover:border-[#b7d2c6] hover:shadow-md">
              <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><LifeBuoy size={17} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-brand-muted">{t.ticket_number}</span>
                  <span className="text-sm font-bold text-brand-deep">{t.subject}</span>
                  <Badge tone="gray">{t.category}</Badge>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-brand-muted">{t.message}</span>
                <span className="mt-0.5 block text-[10px] text-brand-muted">Updated {formatDateTime(t.updated_at)}</span>
              </span>
              <StatusBadge status={t.status} />
            </button>
          ))}
        </div>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-brand-muted">Emergency battery safety issues should not wait for a ticket reply. If a pack is overheating, swollen, smoking or smells unusual, stop charging, keep people away and call 112.</p>

      <Modal open={Boolean(detail) || detailLoading} onClose={() => setDetail(null)} title={detail ? `${detail.ticket.ticket_number} · ${detail.ticket.subject}` : 'Loading ticket…'} subtitle={detail ? `Opened ${formatDateTime(detail.ticket.created_at)}` : undefined} wide footer={<Button variant="ghost" onClick={() => setDetail(null)}>Close</Button>}>
        {detailLoading && !detail ? (
          <PageLoader label="Loading conversation…" />
        ) : detail ? (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.ticket.status} />
              <Badge tone="gray">{detail.ticket.priority}</Badge>
              {detail.ticket.resolution && <Badge tone="green">Resolution provided</Badge>}
            </div>
            <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3.5 text-sm leading-relaxed text-[#3a4c46]">{detail.ticket.message}</div>
            {detail.ticket.resolution && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-900">
                <p className="font-bold">Resolution</p>
                <p className="mt-0.5">{detail.ticket.resolution}</p>
              </div>
            )}
            <div>
              <p className="text-[10px] font-bold tracking-wide text-brand-muted uppercase">Conversation</p>
              <div className="mt-1.5 grid max-h-72 gap-2 overflow-y-auto pr-1">
                {detail.messages.length === 0 && <p className="text-xs text-brand-muted">No replies yet.</p>}
                {detail.messages.map((m) => (
                  <div key={m.id} className={cx('rounded-xl border px-3 py-2 text-[13px]', m.sender_role === 'customer' ? 'border-brand-line bg-white' : 'border-brand-primary/20 bg-brand-primary-50/40')}>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-brand-deep">{m.sender_name ?? 'Support'} <span className="font-medium text-brand-muted">· {String(m.sender_role ?? '').replace('_', ' ')}</span></span>
                      <span className="text-[10px] text-brand-muted">{formatDateTime(m.created_at)}</span>
                    </div>
                    <p className="mt-0.5 leading-relaxed text-[#3a4c46]">{m.message}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-2">
              <Field label="Add a reply"><TextArea rows={3} maxLength={3000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Share more details or answer the support team…" /></Field>
              <div className="flex justify-end"><Button size="sm" loading={busy} disabled={reply.trim().length < 2} icon={<Send size={13} />} onClick={() => void send()}>Send reply</Button></div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
