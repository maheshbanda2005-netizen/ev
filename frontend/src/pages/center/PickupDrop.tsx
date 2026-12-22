import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Phone, Truck, UserRound } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatCard, StatusBadge, TextArea, TextInput } from '../../components/ui';

export default function CenterPickups() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ pickups: any[] }>('/provider/pickups'), []);
  const [target, setTarget] = useState<any | null>(null);
  const [form, setForm] = useState({ pickup_status: 'ASSIGNED', pickup_person: '', note: '' });
  const [busy, setBusy] = useState(false);

  const pickups = data?.pickups ?? [];
  const active = pickups.filter((p) => !['DELIVERED', 'CANCELLED'].includes(p.pickup_status)).length;

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await patch(`/provider/pickups/${target.id}`, {
        pickup_status: form.pickup_status,
        pickup_person: form.pickup_person.trim() || null,
        note: form.note.trim() || null,
      });
      toast.success('Pickup status updated.');
      setTarget(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the pickup.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Pickup & drop" subtitle="Vehicles customers asked to be collected from and returned to their location." />
      <div className="mb-5 grid grid-cols-3 gap-3">
        <StatCard label="Total requests" value={pickups.length} icon={<Truck size={18} />} />
        <StatCard label="Active" value={active} icon={<Truck size={18} />} tone="amber" />
        <StatCard label="Delivered" value={pickups.filter((p) => p.pickup_status === 'DELIVERED').length} icon={<Truck size={18} />} tone="blue" />
      </div>

      {loading ? (
        <PageLoader label="Loading pickup requests…" />
      ) : error ? (
        <EmptyState title="Could not load pickups" text={error} />
      ) : pickups.length === 0 ? (
        <EmptyState icon={<Truck size={22} />} title="No pickup requests" text="Customers choosing pickup & drop when booking will appear here." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {pickups.map((p) => (
            <Card key={p.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] font-bold text-brand-deep">{p.reference}</p>
                  <h3 className="text-sm font-bold text-brand-deep">{p.customer_name} · {p.brand} {p.model}</h3>
                  <p className="text-[11px] text-brand-muted">{p.registration_number} · {p.service_type} · {p.preferred_date ? formatDate(p.preferred_date) : 'No date'}</p>
                </div>
                <StatusBadge status={p.pickup_status ?? 'REQUESTED'} />
              </div>
              <div className="mt-2.5 grid gap-1 text-[11px] text-brand-muted">
                <span className="flex items-start gap-1.5"><MapPin size={12} className="mt-0.5 text-brand-primary" /> {p.pickup_address ?? 'No pickup address'}</span>
                <span className="flex items-center gap-1.5"><Phone size={12} /> {p.customer_phone ?? 'No phone'} · {p.customer_email}</span>
                <span className="flex items-center gap-1.5"><UserRound size={12} /> Assigned: {p.pickup_person ?? 'Not assigned'}</span>
              </div>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Link to={`/center/requests/${p.id}`} className="btn btn-outline btn-sm no-underline">Open request</Link>
                <Button size="sm" icon={<Truck size={13} />} onClick={() => { setTarget(p); setForm({ pickup_status: p.pickup_status ?? 'ASSIGNED', pickup_person: p.pickup_person ?? '', note: '' }); }}>Update pickup</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Update pickup & drop"
        subtitle={target ? `${target.reference} · ${target.customer_name}` : undefined}
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button loading={busy} onClick={() => void submit()}>Save update</Button></>}
      >
        <div className="grid gap-3">
          <Field label="Pickup status" required>
            <Select value={form.pickup_status} onChange={(e) => setForm({ ...form, pickup_status: e.target.value })}>
              {['REQUESTED', 'ASSIGNED', 'PICKED_UP', 'DELIVERED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
            </Select>
          </Field>
          <Field label="Pickup person / driver"><TextInput value={form.pickup_person} onChange={(e) => setForm({ ...form, pickup_person: e.target.value })} placeholder="Name and phone" /></Field>
          <Field label="Note to customer"><TextArea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Driver arriving in 20 minutes…" /></Field>
          <Badge tone="amber">The customer is notified in-app on every update.</Badge>
        </div>
      </Modal>
    </div>
  );
}
