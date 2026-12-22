import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Settings2, Trash2, Wrench } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post } from '../../lib/api';
import { inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatusBadge, TextArea, TextInput, cx } from '../../components/ui';
import { InlineConfirm } from '../../components/common';
import type { Catalog } from '../../types';

interface ProviderService {
  id: string;
  name: string;
  description: string | null;
  brands: string[];
  categories: string[];
  duration: string | null;
  starting_price: number | null;
  quotation_based: number;
  required_skills: string[];
  status: string;
  created_at: string;
}

const EMPTY = {
  name: '',
  description: '',
  brands: '',
  categories: [] as string[],
  duration: '',
  starting_price: '',
  quotation_based: false,
  required_skills: '',
  status: 'ACTIVE',
};

export default function CenterServices() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ services: ProviderService[] }>('/provider/services'), []);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProviderService | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get<Catalog>('/catalog').then(setCatalog).catch(() => undefined);
  }, []);

  const services = data?.services ?? [];
  const set = (key: keyof typeof form, value: any) => setForm((f) => ({ ...f, [key]: value }));

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY);
    setOpen(true);
  };
  const openEdit = (s: ProviderService) => {
    setEditing(s);
    setForm({
      name: s.name,
      description: s.description ?? '',
      brands: s.brands.join(', '),
      categories: s.categories,
      duration: s.duration ?? '',
      starting_price: s.starting_price != null ? String(s.starting_price) : '',
      quotation_based: Boolean(s.quotation_based),
      required_skills: s.required_skills.join(', '),
      status: s.status,
    });
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        brands: form.brands.split(',').map((s) => s.trim()).filter(Boolean),
        categories: form.categories,
        duration: form.duration.trim() || null,
        starting_price: form.quotation_based ? null : form.starting_price ? Number(form.starting_price) : null,
        quotation_based: form.quotation_based,
        required_skills: form.required_skills.split(',').map((s) => s.trim()).filter(Boolean),
        status: form.status,
      };
      if (editing) {
        await patch(`/provider/services/${editing.id}`, payload);
        toast.success('Service updated.');
      } else {
        await post('/provider/services', payload);
        toast.success('Service added.');
      }
      setOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save the service.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await del(`/provider/services/${id}`);
      toast.success('Service removed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not remove the service.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Services & pricing"
        subtitle="What your workshop offers, which EVs it supports and how it is priced. Customers see the platform catalogue when booking; these services describe your capabilities."
        actions={<Button icon={<Plus size={15} />} onClick={openAdd}>Add service</Button>}
      />

      {loading ? (
        <PageLoader label="Loading services…" />
      ) : error ? (
        <EmptyState title="Could not load services" text={error} />
      ) : services.length === 0 ? (
        <EmptyState icon={<Wrench size={22} />} title="No services configured" text="Add the services your center offers, their starting prices and the EV brands you support." action={<Button onClick={openAdd} icon={<Plus size={14} />}>Add first service</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {services.map((s) => (
            <Card key={s.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-brand-deep">{s.name}</h3>
                <StatusBadge status={s.status} />
              </div>
              <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-brand-muted">{s.description ?? 'No description.'}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Badge tone="green">{s.quotation_based ? 'Quotation based' : s.starting_price != null ? `From ${inr(s.starting_price)}` : 'Price on request'}</Badge>
                {s.duration && <Badge tone="gray">{s.duration}</Badge>}
                {s.categories.map((c) => <Badge key={c} tone="blue">{c.replace('_', ' ')}</Badge>)}
              </div>
              {s.brands.length > 0 && <p className="mt-2 text-[11px] text-brand-muted"><strong className="text-brand-deep">Brands:</strong> {s.brands.join(', ')}</p>}
              {s.required_skills.length > 0 && <p className="text-[11px] text-brand-muted"><strong className="text-brand-deep">Skills:</strong> {s.required_skills.join(', ')}</p>}
              <div className="mt-auto flex items-center gap-1 pt-3">
                <Button size="sm" variant="outline" icon={<Pencil size={12} />} onClick={() => openEdit(s)}>Edit</Button>
                <InlineConfirm label="Remove" danger onConfirm={() => void remove(s.id)} />
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add a service'}
        subtitle="These are your provider capabilities, not platform-wide services."
        wide
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="provider-service-form" type="submit" loading={busy}>{editing ? 'Save changes' : 'Add service'}</Button></>}
      >
        <form id="provider-service-form" className="grid gap-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Service name" required><TextInput value={form.name} onChange={(e) => set('name', e.target.value)} required minLength={2} /></Field>
            <Field label="Duration"><TextInput value={form.duration} onChange={(e) => set('duration', e.target.value)} placeholder="e.g. 90 min" /></Field>
            <Field label="Starting price (₹)" hint="Ignored when quotation-based">
              <TextInput type="number" min={0} step="0.01" value={form.starting_price} onChange={(e) => set('starting_price', e.target.value)} disabled={form.quotation_based} />
            </Field>
            <Field label="Pricing">
              <Select value={form.quotation_based ? 'quote' : 'fixed'} onChange={(e) => set('quotation_based', e.target.value === 'quote')}>
                <option value="fixed">Starting price</option>
                <option value="quote">Quotation based</option>
              </Select>
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => set('status', e.target.value)}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </Field>
          </div>
          <Field label="Description"><TextArea rows={3} maxLength={1500} value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Supported EV brands" hint="Comma separated"><TextInput value={form.brands} onChange={(e) => set('brands', e.target.value)} placeholder="Tata Motors, Ola Electric, Ather" /></Field>
            <Field label="Required technician skills" hint="Comma separated"><TextInput value={form.required_skills} onChange={(e) => set('required_skills', e.target.value)} placeholder="HV battery diagnostics, Cell repair" /></Field>
          </div>
          <Field label="Supported vehicle categories">
            <div className="flex flex-wrap gap-2">
              {(catalog?.vehicle_categories ?? []).map((c) => {
                const checked = form.categories.includes(c.value);
                return (
                  <label key={c.value} className={cx('flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold', checked ? 'border-brand-primary bg-brand-primary-50 text-brand-primary-600' : 'border-brand-line text-brand-muted')}>
                    <input type="checkbox" className="hidden" checked={checked} onChange={(e) => set('categories', e.target.checked ? [...form.categories, c.value] : form.categories.filter((x) => x !== c.value))} />
                    {c.label}
                  </label>
                );
              })}
            </div>
          </Field>
          <div className="flex items-center gap-2 text-[11px] text-brand-muted"><Settings2 size={13} /> Only your own organization can see and edit these services.</div>
        </form>
      </Modal>
    </div>
  );
}
