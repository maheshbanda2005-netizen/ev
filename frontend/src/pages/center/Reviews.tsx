import { useState } from 'react';
import { MessageSquareReply, Star } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, InlineRating, Modal, PageHeader, PageLoader, StarRating, StatCard, TextArea } from '../../components/ui';

export default function CenterReviews() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ reviews: any[] }>('/provider/reviews'), []);
  const [target, setTarget] = useState<any | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const reviews = data?.reviews ?? [];
  const average = reviews.length ? Math.round((reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length) * 10) / 10 : 0;

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await post(`/provider/reviews/${target.id}/respond`, { response: reply.trim() });
      toast.success('Reply published.');
      setTarget(null);
      setReply('');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not publish the reply.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Customer reviews" subtitle="Ratings left after completed service. Reply publicly to build trust." />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Average rating" value={reviews.length ? <InlineRating value={average} size={18} /> : 'New'} icon={<Star size={18} />} tone="amber" />
        <StatCard label="Total reviews" value={reviews.length} icon={<Star size={18} />} />
        <StatCard label="With replies" value={reviews.filter((r) => r.response).length} icon={<MessageSquareReply size={18} />} tone="blue" />
        <StatCard label="Awaiting reply" value={reviews.filter((r) => !r.response).length} icon={<MessageSquareReply size={18} />} tone="red" />
      </div>

      {loading ? (
        <PageLoader label="Loading reviews…" />
      ) : error ? (
        <EmptyState title="Could not load reviews" text={error} />
      ) : reviews.length === 0 ? (
        <EmptyState icon={<Star size={22} />} title="No reviews yet" text="Customers can rate your center after a service is completed." />
      ) : (
        <div className="grid gap-3.5 lg:grid-cols-2">
          {reviews.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-brand-deep">{r.customer_name ?? 'EV owner'}</p>
                  <p className="text-[10px] text-brand-muted">{formatDate(r.created_at)} {r.reference ? `· ${r.reference}` : ''} {r.service_type ? `· ${r.service_type}` : ''}</p>
                </div>
                <StarRating value={r.rating} size={14} />
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-[#3a4c46]">“{r.comment}”</p>
              {r.response ? (
                <div className="mt-2.5 rounded-xl border border-brand-primary/20 bg-brand-primary-50/50 px-3 py-2">
                  <p className="text-[10px] font-bold text-brand-primary-600 uppercase">Your reply</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">{r.response}</p>
                  <p className="mt-0.5 text-[10px] text-brand-muted">{formatDate(r.responded_at)}</p>
                </div>
              ) : (
                <div className="mt-2.5 flex justify-end">
                  <Button size="sm" variant="outline" icon={<MessageSquareReply size={13} />} onClick={() => { setTarget(r); setReply(''); }}>Reply</Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <p className="mt-4 text-[11px] text-brand-muted">Reviews are linked to completed service requests. Replies are visible to the customer and in the public center profile.</p>

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Reply to review"
        subtitle={target ? `${target.customer_name} · ${target.rating} / 5` : undefined}
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button loading={busy} disabled={reply.trim().length < 3} onClick={() => void submit()}>Publish reply</Button></>}
      >
        <div className="grid gap-3">
          {target && <p className="rounded-xl border border-brand-line bg-[#fafcfb] px-3 py-2 text-[13px] leading-relaxed text-brand-muted">“{target.comment}”</p>}
          <Field label="Public reply" required hint="Keep it professional and specific.">
            <TextArea rows={4} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Thank you for the feedback…" />
          </Field>
          <Badge tone="gray">Replies cannot be edited after publishing in this demo.</Badge>
        </div>
      </Modal>
    </div>
  );
}
