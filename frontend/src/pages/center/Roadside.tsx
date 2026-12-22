import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, MapPin, Phone, Siren, UserRound } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatCard, StatusBadge, TextArea, TextInput } from '../../components/ui';

export default function CenterRoadside() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ assistance: any[] }>('/provider/roadside'), []);
  const [target, setTarget] = useState<any | null>(null);
  const [form, setForm] = useState({ roadside_status: 'ASSIGNED', assigned_mobile_tech: '', note: '' });
  const [busy, setBusy] = useState(false);

  const rows = data?.assistance ?? [];
  const active = rows.filter((r) => !['COMPLETED', 'CANCELLED'].includes(r.roadside_status)).length;

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await patch(`/provider/roadside/${target.id}`, {
        roadside_status: form.roadside_status,
        assigned_mobile_tech: form.assigned_mobile_tech.trim() || null,
        note: form.note.trim() || null,
      });
      toast.success('Assistance updated.');
      setTarget(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update assistance.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Roadside assistance" subtitle="Emergency requests from customers stranded with their EV." />
      <div className="mb-5 grid grid-cols-3 gap-3">
        <StatCard label="Total requests" value={rows.length} icon={<Siren size={18} />} />
        <StatCard label="Active" value={active} icon={<Siren size={18} />} tone="red" />
        <StatCard label="Completed" value={rows.filter((r) => r.roadside_status === 'COMPLETED').length} icon={<Siren size={18} />} tone="blue" />
      </div>

      {loading ? (
        <PageLoader label="Loading assistance requests…" />
      ) : error ? (
        <EmptyState title="Could not load assistance requests" text={error} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Siren size={22} />} title="No roadside requests" text="Emergency requests from customers will appear here with their location." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <Card key={r.id} className={['REQUESTED', 'ASSIGNED', 'EN_ROUTE'].includes(r.roadside_status) ? 'border-red-200' : ''}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] font-bold text-brand-deep">{r.reference}</p>
                  <h3 className="text-sm font-bold text-brand-deep">{r.customer_name} · {r.brand} {r.model}</h3>
                  <p className="text-[11px] text-brand-muted">{r.registration_number} · {r.preferred_date ? formatDate(r.preferred_date) : 'No date'}</p>
                </div>
                <StatusBadge status={r.roadside_status ?? 'REQUESTED'} />
              </div>
              <div className="mt-2.5 grid gap-1 text-[11px] text-brand-muted">
                <span className="flex items-start gap-1.5"><MapPin size={12} className="mt-0.5 text-red-500" /> {r.pickup_address ?? 'Location not provided'}</span>
                <span className="flex items-center gap-1.5"><Phone size={12} /> {r.customer_phone ?? 'No phone'} · emergency {r.emergency_contact ?? 'not provided'}</span>
                <span className="flex items-center gap-1.5"><UserRound size={12} /> Mobile tech: {r.assigned_mobile_tech ?? 'Not assigned'}</span>
                {r.description && <span className="mt-1 rounded-lg bg-[#fafcfb] px-2 py-1.5 leading-relaxed">{r.description}</span>}
              </div>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Link to={`/center/requests/${r.id}`} className="btn btn-outline btn-sm no-underline">Open request</Link>
                <Button size="sm" variant="danger" icon={<Siren size={13} />} onClick={() => { setTarget(r); setForm({ roadside_status: r.roadside_status ?? 'ASSIGNED', assigned_mobile_tech: r.assigned_mobile_tech ?? '', note: '' }); }}>Update assistance</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Update roadside assistance"
        subtitle={target ? `${target.reference} · ${target.customer_name}` : undefined}
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button loading={busy} onClick={() => void submit()}>Save update</Button></>}
      >
        <div className="grid gap-3">
          <Field label="Assistance status" required>
            <Select value={form.roadside_status} onChange={(e) => setForm({ ...form, roadside_status: e.target.value })}>
              {['REQUESTED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
            </Select>
          </Field>
          <Field label="Mobile technician / van"><TextInput value={form.assigned_mobile_tech} onChange={(e) => setForm({ ...form, assigned_mobile_tech: e.target.value })} placeholder="Name and phone" /></Field>
          <Field label="Note to customer"><TextArea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Technician is 10 minutes away…" /></Field>
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-relaxed text-red-900">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            For smoke, fire or a swollen battery, the customer should stop charging, keep people away and call 112. Assistance must not authorise continued use of an unsafe pack.
          </div>
          <Badge tone="amber">The customer is notified in-app on every update.</Badge>
        </div>
      </Modal>
    </div>
  );
}
