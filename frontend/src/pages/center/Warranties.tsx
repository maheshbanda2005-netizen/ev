import { useMemo, useState, type FormEvent } from 'react';
import { Plus, ShieldCheck, ShieldOff } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, Select, TextArea, TextInput, TableWrap } from '../../components/ui';
import type { Vehicle } from '../../types';

export default function CenterWarranties() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ warranties: any[] }>('/center/warranties'), []);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [form, setForm] = useState({ battery_id: '', provider: '', start_date: '', end_date: '', terms: '' });

  const warranties = data?.warranties ?? [];
  const active = useMemo(() => warranties.filter((w) => w.is_active).length, [warranties]);

  const openAdd = async () => {
    setOpen(true);
    try {
      const res = await get<{ vehicles: Vehicle[] }>('/vehicles');
      setVehicles(res.vehicles.filter((v) => v.battery));
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not load customer vehicles.');
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post('/center/warranties', form);
      toast.success('Warranty recorded.');
      setOpen(false);
      setForm({ battery_id: '', provider: '', start_date: '', end_date: '', terms: '' });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not record the warranty.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Warranties" subtitle="Battery warranty records for customers of your center." actions={<Button icon={<Plus size={15} />} onClick={() => void openAdd()}>Record warranty</Button>} />

      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone="green"><ShieldCheck size={12} /> {active} active</Badge>
        <Badge tone="gray">{warranties.length - active} expired / not started</Badge>
      </div>

      {loading ? (
        <PageLoader label="Loading warranties…" />
      ) : error ? (
        <EmptyState title="Could not load warranties" text={error} />
      ) : warranties.length === 0 ? (
        <EmptyState icon={<ShieldCheck size={22} />} title="No warranty records" text="Warranties added by your center for linked customer batteries appear here." />
      ) : (
        <TableWrap>
          <thead><tr><th>Customer / vehicle</th><th>Battery</th><th>Provider</th><th>Period</th><th>Terms</th><th>Status</th></tr></thead>
          <tbody>
            {warranties.map((w) => (
              <tr key={w.id}>
                <td><p className="text-xs font-bold">{w.customer_name}</p><p className="text-[10px] text-brand-muted">{w.brand} {w.model} · {w.registration_number}</p></td>
                <td className="text-[11px]">{w.serial_number ?? 'No serial'}<span className="block text-[10px] text-brand-muted">{w.chemistry ?? 'chemistry unknown'}</span></td>
                <td className="text-xs">{w.provider ?? '—'}</td>
                <td className="text-[11px]">{formatDate(w.start_date)}<span className="block text-brand-muted">→ {formatDate(w.end_date)}</span></td>
                <td className="max-w-[220px] text-[11px] text-brand-muted">{w.terms ?? '—'}</td>
                <td>{w.is_active ? <Badge tone="green"><ShieldCheck size={11} /> Active</Badge> : <Badge tone="gray"><ShieldOff size={11} /> Inactive</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record a battery warranty"
        subtitle="Only batteries linked to a customer of your center can be selected."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="warranty-form" type="submit" loading={busy}>Save warranty</Button></>}
      >
        <form id="warranty-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Battery / vehicle" required>
            <Select value={form.battery_id} onChange={(e) => setForm({ ...form, battery_id: e.target.value })} required>
              <option value="">Select a battery</option>
              {vehicles.map((v) => (
                <option key={v.battery!.id} value={v.battery!.id}>{v.brand} {v.model} · {v.registration_number} · {v.battery!.serial_number ?? v.battery!.id.slice(0, 8)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Warranty provider" required><TextInput value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} required minLength={2} placeholder="e.g. Tata Motors" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start date" required><TextInput type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required /></Field>
            <Field label="End date" required><TextInput type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} required /></Field>
          </div>
          <Field label="Terms summary"><TextArea rows={3} maxLength={1500} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} placeholder="Coverage, exclusions, claim process…" /></Field>
          {vehicles.length === 0 && <p className="text-xs text-amber-700">No customer vehicles with battery records are linked to your center yet.</p>}
        </form>
      </Modal>
    </div>
  );
}
