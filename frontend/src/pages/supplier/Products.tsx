import { useMemo, useState, type FormEvent } from 'react';
import { Minus, Package, Pencil, Plus, Search } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post } from '../../lib/api';
import { inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, Select, TextArea, TextInput, TableWrap } from '../../components/ui';
import { InlineConfirm } from '../../components/common';

interface Product {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  part_number: string | null;
  compatible_models: string[];
  description: string | null;
  price: number;
  stock: number;
  warranty: string | null;
  condition: string;
  status: string;
}

const EMPTY = { name: '', brand: '', category: '', part_number: '', compatible: '', description: '', price: '0', stock: '0', warranty: '', condition: 'NEW', status: 'ACTIVE' };

export default function SupplierProducts() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => get<{ products: Product[] }>('/supplier/products'), []);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const products = data?.products ?? [];
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (!ql) return products;
    return products.filter((p) => `${p.name} ${p.brand ?? ''} ${p.part_number ?? ''} ${p.compatible_models.join(' ')}`.toLowerCase().includes(ql));
  }, [products, q]);

  const openAdd = () => { setEditing(null); setForm(EMPTY); setOpen(true); };
  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name, brand: p.brand ?? '', category: p.category ?? '', part_number: p.part_number ?? '', compatible: p.compatible_models.join(', '),
      description: p.description ?? '', price: String(p.price), stock: String(p.stock), warranty: p.warranty ?? '', condition: p.condition ?? 'NEW', status: p.status,
    });
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        category: form.category.trim() || null,
        part_number: form.part_number.trim() || null,
        compatible_models: form.compatible.split(',').map((s) => s.trim()).filter(Boolean),
        description: form.description.trim() || null,
        price: Number(form.price),
        stock: Number(form.stock),
        warranty: form.warranty.trim() || null,
        condition: form.condition.trim() || 'NEW',
        status: form.status,
      };
      if (editing) {
        await patch(`/supplier/products/${editing.id}`, payload);
        toast.success('Product updated.');
      } else {
        await post('/supplier/products', payload);
        toast.success('Product added.');
      }
      setOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save the product.');
    } finally {
      setBusy(false);
    }
  };

  const adjust = async (p: Product, by: number) => {
    try {
      await patch(`/supplier/products/${p.id}`, { stock: Math.max(0, Number(p.stock) + by) });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not adjust stock.');
    }
  };

  const toggle = async (p: Product) => {
    try {
      await patch(`/supplier/products/${p.id}`, { status: p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the product.');
    }
  };

  const remove = async (id: string) => {
    try {
      await del(`/supplier/products/${id}`);
      toast.success('Product removed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not remove the product.');
    }
  };

  return (
    <div>
      <PageHeader title="Products & stock" subtitle="Your spare-parts catalogue. Stock is reduced automatically by marketplace orders." actions={<Button icon={<Plus size={15} />} onClick={openAdd}>Add product</Button>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-brand-muted" />
          <TextInput className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product, brand, part number…" />
        </div>
        <p className="text-xs text-brand-muted">{filtered.length} product(s) · {products.filter((p) => p.status === 'ACTIVE').length} active</p>
      </div>

      {loading ? (
        <PageLoader label="Loading products…" />
      ) : error ? (
        <EmptyState title="Could not load products" text={error} />
      ) : products.length === 0 ? (
        <EmptyState icon={<Package size={22} />} title="No products yet" text="Add spare parts so EV owners can order them." action={<Button onClick={openAdd} icon={<Plus size={14} />}>Add product</Button>} />
      ) : (
        <TableWrap>
          <thead><tr><th>Product</th><th>Brand / category</th><th>Compatibility</th><th>Price</th><th>Stock</th><th>Status</th><th>Adjust</th><th /></tr></thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td><p className="text-xs font-bold text-brand-deep">{p.name}</p><p className="text-[10px] text-brand-muted">{p.part_number ?? 'No part number'} · {p.condition}</p></td>
                <td className="text-[11px]">{p.brand ?? '—'}<span className="block text-[10px] text-brand-muted">{p.category ?? 'Uncategorised'}</span></td>
                <td className="max-w-[200px] text-[10px] text-brand-muted">{p.compatible_models.length ? p.compatible_models.join(', ') : 'Universal / not specified'}</td>
                <td className="text-xs font-semibold">{inr(p.price, 2)}</td>
                <td><Badge tone={Number(p.stock) === 0 ? 'red' : Number(p.stock) <= 5 ? 'amber' : 'green'}>{p.stock} in stock</Badge></td>
                <td><button onClick={() => void toggle(p)}><Badge tone={p.status === 'ACTIVE' ? 'green' : 'gray'}>{p.status}</Badge></button></td>
                <td>
                  <div className="flex items-center gap-1">
                    <button className="rounded-md border border-brand-line p-1 hover:bg-[#f4f7f5]" onClick={() => void adjust(p, -1)} aria-label="Decrease stock"><Minus size={11} /></button>
                    <button className="rounded-md border border-brand-line p-1 hover:bg-[#f4f7f5]" onClick={() => void adjust(p, 1)} aria-label="Increase stock"><Plus size={11} /></button>
                    <button className="rounded-md border border-brand-line px-1.5 py-1 text-[10px] hover:bg-[#f4f7f5]" onClick={() => void adjust(p, 10)}>+10</button>
                  </div>
                </td>
                <td>
                  <div className="flex items-center gap-1">
                    <button className="btn btn-ghost btn-sm" onClick={() => openEdit(p)} aria-label="Edit product"><Pencil size={13} /></button>
                    <InlineConfirm label="" danger onConfirm={() => void remove(p.id)} />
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
        title={editing ? `Edit ${editing.name}` : 'Add a product'}
        subtitle="Published to the EV owner spare-parts marketplace when active."
        wide
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="supplier-product-form" type="submit" loading={busy}>{editing ? 'Save changes' : 'Add product'}</Button></>}
      >
        <form id="supplier-product-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Product name" required><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Brand"><TextInput value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></Field>
            <Field label="Category"><TextInput value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Battery, Braking…" /></Field>
            <Field label="Part number"><TextInput value={form.part_number} onChange={(e) => setForm({ ...form, part_number: e.target.value })} /></Field>
            <Field label="Price (₹)" required><TextInput type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></Field>
            <Field label="Stock quantity" required><TextInput type="number" min={0} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} required /></Field>
            <Field label="Condition">
              <Select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                {['NEW', 'TESTED', 'REFURBISHED', 'USED'].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Compatible EV models" hint="Comma separated"><TextInput value={form.compatible} onChange={(e) => setForm({ ...form, compatible: e.target.value })} placeholder="Tata Nexon EV, MG ZS EV" /></Field>
          <Field label="Warranty"><TextInput value={form.warranty} onChange={(e) => setForm({ ...form, warranty: e.target.value })} placeholder="e.g. 6 months manufacturing warranty" /></Field>
          <Field label="Description"><TextArea rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="ACTIVE">Active · visible in marketplace</option>
              <option value="INACTIVE">Inactive · hidden</option>
            </Select>
          </Field>
          <p className="text-[11px] leading-relaxed text-brand-muted">Battery and high-voltage parts are sold for professional fitting. Include clear compatibility and safety notes in the description.</p>
        </form>
      </Modal>
    </div>
  );
}
