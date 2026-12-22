import { useMemo, useState, type FormEvent } from 'react';
import { BatteryCharging, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post } from '../../lib/api';
import { num } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, Select, TextArea, TextInput, TableWrap } from '../../components/ui';
import { InlineConfirm } from '../../components/common';

interface ModelRow {
  id: string;
  brand: string;
  model: string;
  chemistry: string | null;
  capacity_kwh: number | null;
  nominal_voltage: number | null;
  notes: string | null;
  is_active: number;
}

const EMPTY = { brand: '', model: '', chemistry: '', capacity_kwh: '', nominal_voltage: '', notes: '', is_active: true };

export default function AdminBatteryModels() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ models: ModelRow[] }>('/admin/battery-models'), []);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ModelRow | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const models = data?.models ?? [];
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (!ql) return models;
    return models.filter((m) => `${m.brand} ${m.model} ${m.chemistry ?? ''}`.toLowerCase().includes(ql));
  }, [models, q]);

  const openAdd = () => { setEditing(null); setForm(EMPTY); setOpen(true); };
  const openEdit = (m: ModelRow) => {
    setEditing(m);
    setForm({ brand: m.brand, model: m.model, chemistry: m.chemistry ?? '', capacity_kwh: m.capacity_kwh != null ? String(m.capacity_kwh) : '', nominal_voltage: m.nominal_voltage != null ? String(m.nominal_voltage) : '', notes: m.notes ?? '', is_active: Boolean(m.is_active) });
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        brand: form.brand.trim(),
        model: form.model.trim(),
        chemistry: form.chemistry.trim() || null,
        capacity_kwh: form.capacity_kwh ? Number(form.capacity_kwh) : null,
        nominal_voltage: form.nominal_voltage ? Number(form.nominal_voltage) : null,
        notes: form.notes.trim() || null,
        is_active: form.is_active,
      };
      if (editing) {
        await patch(`/admin/battery-models/${editing.id}`, payload);
        toast.success('Battery model updated.');
      } else {
        await post('/admin/battery-models', payload);
        toast.success('Battery model added.');
      }
      setOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save the battery model.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (m: ModelRow) => {
    try {
      await patch(`/admin/battery-models/${m.id}`, { is_active: !m.is_active });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update.');
    }
  };

  const remove = async (id: string) => {
    try {
      await del(`/admin/battery-models/${id}`);
      toast.success('Battery model removed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not remove the model.');
    }
  };

  return (
    <div>
      <PageHeader title="Battery catalogue" subtitle="Reference battery models shown to customers when adding an EV. Unknown specs are never invented." actions={<Button icon={<Plus size={15} />} onClick={openAdd}>Add battery model</Button>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search brand, model, chemistry…" />
        </div>
        <p className="text-xs text-brand-muted">{filtered.length} model(s) · {models.filter((m) => m.is_active).length} active</p>
      </div>

      {loading ? (
        <PageLoader label="Loading battery catalogue…" />
      ) : error ? (
        <EmptyState title="Could not load the catalogue" text={error} />
      ) : models.length === 0 ? (
        <EmptyState icon={<BatteryCharging size={22} />} title="No battery models yet" text="Add reference models to help customers fill in known specs." action={<Button onClick={openAdd} icon={<Plus size={14} />}>Add model</Button>} />
      ) : (
        <TableWrap>
          <thead><tr><th>Brand / model</th><th>Chemistry</th><th>Capacity</th><th>Nominal voltage</th><th>Notes</th><th>Status</th><th /></tr></thead>
          <tbody>
            {filtered.map((m) => (
              <tr key={m.id}>
                <td><p className="text-xs font-bold text-brand-deep">{m.brand} {m.model}</p></td>
                <td className="text-xs">{m.chemistry ?? '—'}</td>
                <td className="text-xs">{m.capacity_kwh != null ? `${num(m.capacity_kwh)} kWh` : <span className="text-brand-muted">Unknown</span>}</td>
                <td className="text-xs">{m.nominal_voltage != null ? `${num(m.nominal_voltage)} V` : <span className="text-brand-muted">Unknown</span>}</td>
                <td className="max-w-[240px] truncate text-[11px] text-brand-muted">{m.notes ?? '—'}</td>
                <td><button onClick={() => void toggle(m)}>{m.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Inactive</Badge>}</button></td>
                <td>
                  <div className="flex items-center gap-1">
                    <button className="btn btn-ghost btn-sm" onClick={() => openEdit(m)} aria-label="Edit model"><Pencil size={13} /></button>
                    <InlineConfirm label="" danger onConfirm={() => void remove(m.id)} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.brand} ${editing.model}` : 'Add a battery model'}
        subtitle="These are reference specifications, not customer battery records."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="battery-model-form" type="submit" loading={busy}>{editing ? 'Save changes' : 'Add model'}</Button></>}
      >
        <form id="battery-model-form" className="grid gap-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Brand" required><TextInput value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} required /></Field>
            <Field label="Model" required><TextInput value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required /></Field>
            <Field label="Chemistry">
              <Select value={form.chemistry} onChange={(e) => setForm({ ...form, chemistry: e.target.value })}>
                <option value="">Unknown / not specified</option>
                {['LFP', 'NMC', 'NCA', 'LTO', 'Lead-acid', 'Other / Unknown'].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Capacity (kWh)"><TextInput type="number" min={0.1} step="0.1" value={form.capacity_kwh} onChange={(e) => setForm({ ...form, capacity_kwh: e.target.value })} /></Field>
            <Field label="Nominal voltage (V)"><TextInput type="number" min={0.1} step="0.1" value={form.nominal_voltage} onChange={(e) => setForm({ ...form, nominal_voltage: e.target.value })} /></Field>
            <Field label="Active">
              <Select value={form.is_active ? 'yes' : 'no'} onChange={(e) => setForm({ ...form, is_active: e.target.value === 'yes' })}>
                <option value="yes">Yes · visible to customers</option>
                <option value="no">No · hidden</option>
              </Select>
            </Field>
          </div>
          <Field label="Notes"><TextArea rows={2} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <p className="flex items-center gap-1.5 text-[11px] text-brand-muted"><Trash2 size={11} className="opacity-0" /> Deleting a catalogue model does not affect customer vehicles already saved.</p>
        </form>
      </Modal>
    </div>
  );
}
