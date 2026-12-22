import { useState } from 'react';
import { MessageSquareWarning, Mail, CheckCircle2, Clock } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, Tabs, TextArea } from '../../components/ui';

export default function AdminComplaints() {
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const { data, loading, error, reload } = useApi(() => get<{ complaints: any[] }>(`/admin/complaints?status=${tab}`), [tab]);
  const [target, setTarget] = useState<any | null>(null);
  const [form, setForm] = useState({ status: 'IN_REVIEW', resolution: '' });
  const [busy, setBusy] = useState(false);

  const complaints = data?.complaints ?? [];

  const openUpdate = (c: any) => {
    setTarget(c);
    setForm({ status: c.status === 'RESOLVED' ? 'RESOLVED' : c.status === 'OPEN' ? 'IN_REVIEW' : 'RESOLVED', resolution: c.resolution ?? '' });
  };

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await patch(`/admin/complaints/${target.id}`, { status: form.status, resolution: form.resolution.trim() || null });
      toast.success('Complaint updated.');
      setTarget(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the complaint.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Complaints & support" subtitle="Messages submitted from the public contact form or linked to accounts." />

      <Tabs
        className="mb-4 max-w-lg"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'OPEN', label: 'Open' },
          { value: 'IN_REVIEW', label: 'In review' },
          { value: 'RESOLVED', label: 'Resolved' },
        ]}
      />

      {loading ? (
        <PageLoader label="Loading complaints…" />
      ) : error ? (
        <EmptyState title="Could not load complaints" text={error} />
      ) : complaints.length === 0 ? (
        <EmptyState icon={<MessageSquareWarning size={22} />} title="No complaints in this tab" text="New contact-form messages appear here." />
      ) : (
        <div className="grid gap-3.5 xl:grid-cols-2">
          {complaints.map((c) => (
            <Card key={c.id} className="flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-brand-deep">{c.subject}</h3>
                  <p className="text-[11px] text-brand-muted">{c.name} · {c.email}{c.account_name ? ` · account ${c.account_name}` : ''}</p>
                </div>
                <StatusBadge status={c.status} />
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-[#3a4c46]">{c.message}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-brand-muted">
                <span className="flex items-center gap-1"><Clock size={10} /> {formatDateTime(c.created_at)}</span>
                <span className="rounded-full bg-[#eef4f1] px-1.5 py-0.5">{c.category ?? 'GENERAL'}</span>
                {c.organization_name && <span>{c.organization_name}</span>}
              </div>
              {c.resolution && (
                <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
                  <span className="flex items-center gap-1 font-bold"><CheckCircle2 size={11} /> Resolution</span>
                  <p className="mt-0.5">{c.resolution}</p>
                </div>
              )}
              <div className="mt-auto flex justify-end pt-3">
                <Button size="sm" variant={c.status === 'RESOLVED' ? 'outline' : 'primary'} onClick={() => openUpdate(c)}>{c.status === 'RESOLVED' ? 'Update note' : c.status === 'OPEN' ? 'Start review' : 'Resolve'}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Update complaint"
        subtitle={target?.subject}
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button loading={busy} disabled={form.status === 'RESOLVED' && form.resolution.trim().length < 3} onClick={() => void submit()}>Save</Button></>}
      >
        <div className="grid gap-3">
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="OPEN">Open</option>
              <option value="IN_REVIEW">In review</option>
              <option value="RESOLVED">Resolved</option>
            </Select>
          </Field>
          <Field label="Resolution / internal note" hint={form.status === 'RESOLVED' ? 'Required to resolve. Shared with the customer.' : 'Optional while reviewing.'}>
            <TextArea rows={4} maxLength={2000} value={form.resolution} onChange={(e) => setForm({ ...form, resolution: e.target.value })} placeholder="What was done to address this complaint?" />
          </Field>
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-brand-muted"><Mail size={12} className="mt-0.5 shrink-0" /> The customer receives an in-app notification with the resolution.</p>
        </div>
      </Modal>
    </div>
  );
}
