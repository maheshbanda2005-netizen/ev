import { useState, type FormEvent } from 'react';
import { Building2, MapPin, Pencil, Phone, Plus, Trash2, UserCog } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, TextInput } from '../../components/ui';
import { InlineConfirm } from '../../components/common';

interface Branch {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string | null;
  manager_name: string | null;
  lat: number | null;
  lng: number | null;
  status: string;
}

const EMPTY = { name: '', address: '', city: '', state: '', pincode: '', lat: '', lng: '', phone: '', manager_name: '', status: 'ACTIVE' };

export default function CenterBranches() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ branches: Branch[] }>('/provider/branches'), []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const branches = data?.branches ?? [];
  const openAdd = () => { setEditing(null); setForm(EMPTY); setOpen(true); };
  const openEdit = (b: Branch) => {
    setEditing(b);
    setForm({
      name: b.name, address: b.address ?? '', city: b.city ?? '', state: b.state ?? '', pincode: b.pincode ?? '',
      lat: b.lat != null ? String(b.lat) : '', lng: b.lng != null ? String(b.lng) : '', phone: b.phone ?? '',
      manager_name: b.manager_name ?? '', status: b.status,
    });
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        pincode: form.pincode.trim() || null,
        lat: form.lat ? Number(form.lat) : null,
        lng: form.lng ? Number(form.lng) : null,
        phone: form.phone.trim() || null,
        manager_name: form.manager_name.trim() || null,
        status: form.status,
      };
      if (editing) {
        await patch(`/provider/branches/${editing.id}`, payload);
        toast.success('Branch updated.');
      } else {
        await post('/provider/branches', payload);
        toast.success('Branch added.');
      }
      setOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save the branch.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await del(`/provider/branches/${id}`);
      toast.success('Branch removed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not remove the branch.');
    }
  };

  return (
    <div>
      <PageHeader title="Branches" subtitle="Manage multiple workshop locations, their managers and contact details." actions={<Button icon={<Plus size={15} />} onClick={openAdd}>Add branch</Button>} />

      {loading ? (
        <PageLoader label="Loading branches…" />
      ) : error ? (
        <EmptyState title="Could not load branches" text={error} />
      ) : branches.length === 0 ? (
        <EmptyState icon={<Building2 size={22} />} title="No branches yet" text="Add your workshop locations. A single-center business can keep just one." action={<Button onClick={openAdd} icon={<Plus size={14} />}>Add branch</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {branches.map((b) => (
            <Card key={b.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="rounded-xl bg-brand-primary-50 p-2 text-brand-primary"><Building2 size={17} /></span>
                  <div>
                    <h3 className="text-sm font-bold text-brand-deep">{b.name}</h3>
                    <p className="text-[11px] text-brand-muted">{[b.city, b.state].filter(Boolean).join(', ') || 'Location not set'}</p>
                  </div>
                </div>
                <StatusBadge status={b.status} />
              </div>
              <div className="mt-3 grid gap-1 text-[11px] text-brand-muted">
                <span className="flex items-start gap-1.5"><MapPin size={11} className="mt-0.5" /> {[b.address, b.pincode].filter(Boolean).join(', ') || 'Address not set'}</span>
                <span className="flex items-center gap-1.5"><Phone size={11} /> {b.phone ?? 'No phone'}</span>
                <span className="flex items-center gap-1.5"><UserCog size={11} /> Manager: {b.manager_name ?? 'Unassigned'}</span>
                {b.lat != null && b.lng != null && <span className="flex items-center gap-1.5"><MapPin size={11} /> {b.lat}, {b.lng}</span>}
              </div>
              <div className="mt-auto flex items-center gap-1 pt-3">
                <Button size="sm" variant="outline" onClick={() => openEdit(b)}>Edit</Button>
                <InlineConfirm label="Remove" danger onConfirm={() => void remove(b.id)} />
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add a branch'}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="branch-form" type="submit" loading={busy}>{editing ? 'Save' : 'Add branch'}</Button></>}
      >
        <form id="branch-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Branch name" required><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} /></Field>
          <Field label="Address"><TextInput value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="City"><TextInput value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
            <Field label="State"><TextInput value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></Field>
            <Field label="Pincode"><TextInput value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone"><TextInput value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Manager name"><TextInput value={form.manager_name} onChange={(e) => setForm({ ...form, manager_name: e.target.value })} /></Field>
            <Field label="Latitude"><TextInput value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} inputMode="decimal" /></Field>
            <Field label="Longitude"><TextInput value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} inputMode="decimal" /></Field>
          </div>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </Field>
          <p className="flex items-center gap-1.5 text-[11px] text-brand-muted"><Trash2 size={11} className="opacity-0" /> Branches are organization-scoped and visible only to your team.</p>
        </form>
      </Modal>
    </div>
  );
}
