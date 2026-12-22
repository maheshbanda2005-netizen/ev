import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, History, Minus, Package, Pencil, Plus, ShoppingCart } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { del, get, patch, post } from '../../lib/api';
import { formatDate, formatDateTime, inr, todayInput } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, PageLoader, Select, StatCard, Tabs, TextArea, TextInput, TableWrap, cx } from '../../components/ui';
import { InlineConfirm } from '../../components/common';

interface Part {
  id: string;
  name: string;
  sku: string | null;
  quantity: number;
  unit_price: number;
  reorder_level: number;
  updated_at: string;
}

const EMPTY = { name: '', sku: '', quantity: '0', unit_price: '0', reorder_level: '5' };

export default function CenterInventory() {
  const toast = useToast();
  const [tab, setTab] = useState<'stock' | 'ledger'>('stock');
  const { data, loading, error, reload } = useApi(async () => {
    const [inv, mov] = await Promise.all([
      get<{ inventory: Part[] }>('/center/inventory'),
      get<{ movements: any[]; purchases: any[] }>('/center/inventory/movements').catch(() => ({ movements: [], purchases: [] })),
    ]);
    return { inventory: inv.inventory, movements: mov.movements, purchases: mov.purchases };
  }, []);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Part | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({ part_id: '', supplier_name: '', quantity: '10', unit_cost: '0', purchased_at: todayInput(0), note: '' });

  const inventory = data?.inventory ?? [];
  const movements = data?.movements ?? [];
  const purchases = data?.purchases ?? [];
  const totals = useMemo(
    () => ({
      value: inventory.reduce((s, p) => s + Number(p.quantity) * Number(p.unit_price), 0),
      low: inventory.filter((p) => Number(p.quantity) <= Number(p.reorder_level)).length,
      units: inventory.reduce((s, p) => s + Number(p.quantity), 0),
    }),
    [inventory],
  );

  const openAdd = () => { setEditing(null); setForm(EMPTY); setOpen(true); };
  const openEdit = (p: Part) => {
    setEditing(p);
    setForm({ name: p.name, sku: p.sku ?? '', quantity: String(p.quantity), unit_price: String(p.unit_price), reorder_level: String(p.reorder_level) });
    setOpen(true);
  };
  const openPurchase = () => {
    setPurchaseForm({
      part_id: inventory[0]?.id ?? '',
      supplier_name: '',
      quantity: '10',
      unit_cost: inventory[0] ? String(inventory[0].unit_price) : '0',
      purchased_at: todayInput(0),
      note: '',
    });
    setPurchaseOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = { name: form.name.trim(), sku: form.sku.trim() || null, quantity: Number(form.quantity), unit_price: Number(form.unit_price), reorder_level: Number(form.reorder_level) };
      if (editing) {
        await patch(`/center/inventory/${editing.id}`, payload);
        toast.success('Spare part updated.');
      } else {
        await post('/center/inventory', payload);
        toast.success('Spare part added.');
      }
      setOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not save the spare part.');
    } finally {
      setBusy(false);
    }
  };

  const submitPurchase = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post('/center/inventory/purchases', {
        part_id: purchaseForm.part_id,
        supplier_name: purchaseForm.supplier_name.trim(),
        quantity: Number(purchaseForm.quantity),
        unit_cost: Number(purchaseForm.unit_cost),
        purchased_at: purchaseForm.purchased_at,
        note: purchaseForm.note.trim() || null,
      });
      toast.success('Purchase recorded and stock updated.');
      setPurchaseOpen(false);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not record purchase.');
    } finally {
      setBusy(false);
    }
  };

  const adjust = async (p: Part, by: number) => {
    try {
      await patch(`/center/inventory/${p.id}`, { adjust: by });
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not adjust stock.');
    }
  };

  const remove = async (id: string) => {
    try {
      await del(`/center/inventory/${id}`);
      toast.success('Spare part removed.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not remove the spare part.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Spare inventory"
        subtitle="Parts used by technicians, purchase records and stock movement audit trail."
        actions={
          <>
            {inventory.length > 0 && (
              <Button variant="outline" icon={<ShoppingCart size={14} />} onClick={openPurchase}>
                Record purchase
              </Button>
            )}
            <Button icon={<Plus size={15} />} onClick={openAdd}>
              Add spare part
            </Button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Parts" value={inventory.length} icon={<Package size={18} />} />
        <StatCard label="Units in stock" value={totals.units} icon={<Package size={18} />} tone="blue" />
        <StatCard label="Stock value" value={inr(totals.value)} icon={<Package size={18} />} />
        <StatCard label="Low stock" value={totals.low} icon={<AlertTriangle size={18} />} tone="amber" />
      </div>

      <Tabs
        className="mb-4 max-w-sm"
        value={tab}
        onChange={(v) => setTab(v as 'stock' | 'ledger')}
        tabs={[
          { value: 'stock', label: 'Current stock', count: inventory.length },
          { value: 'ledger', label: 'Purchase & movement log', count: movements.length },
        ]}
      />

      {loading ? (
        <PageLoader label="Loading inventory…" />
      ) : error ? (
        <EmptyState title="Could not load inventory" text={error} />
      ) : tab === 'stock' ? (
        inventory.length === 0 ? (
          <EmptyState icon={<Package size={22} />} title="No spare parts yet" text="Add the parts your technicians commonly request so spare requests can be fulfilled." action={<Button onClick={openAdd} icon={<Plus size={14} />}>Add first part</Button>} />
        ) : (
          <TableWrap>
            <thead><tr><th>Part</th><th>SKU</th><th>Quantity</th><th>Reorder level</th><th>Unit price</th><th>Stock value</th><th>Adjust</th><th /></tr></thead>
            <tbody>
              {inventory.map((p) => {
                const low = Number(p.quantity) <= Number(p.reorder_level);
                return (
                  <tr key={p.id}>
                    <td className="text-xs font-bold text-brand-deep">{p.name}{low && <Badge tone="amber" className="ml-2">Low</Badge>}</td>
                    <td className="font-mono text-[11px] text-brand-muted">{p.sku ?? '—'}</td>
                    <td><span className={cx('tabular-nums', low ? 'font-extrabold text-amber-700' : 'font-bold')}>{p.quantity}</span></td>
                    <td className="tabular-nums text-xs">{p.reorder_level}</td>
                    <td className="tabular-nums text-xs">{inr(p.unit_price, 2)}</td>
                    <td className="tabular-nums text-xs font-semibold">{inr(Number(p.quantity) * Number(p.unit_price), 2)}</td>
                    <td>
                      <div className="flex items-center gap-1">
                        <button className="rounded-md border border-brand-line p-1 hover:bg-[#f4f7f5]" onClick={() => void adjust(p, -1)} aria-label="Decrease stock"><Minus size={12} /></button>
                        <button className="rounded-md border border-brand-line p-1 hover:bg-[#f4f7f5]" onClick={() => void adjust(p, 1)} aria-label="Increase stock"><Plus size={12} /></button>
                        <button className="rounded-md border border-brand-line px-1.5 py-0.5 text-[11px] font-semibold hover:bg-[#f4f7f5]" onClick={() => void adjust(p, 10)} aria-label="Add ten">+10</button>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <button className="btn btn-ghost btn-sm" onClick={() => openEdit(p)} aria-label="Edit part"><Pencil size={13} /></button>
                        <InlineConfirm label="" danger ariaLabel={`Remove ${p.name}`} onConfirm={() => void remove(p.id)} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-brand-deep"><ShoppingCart size={15} className="text-brand-primary" /> Stock purchases</h3>
            {purchases.length === 0 ? (
              <EmptyState icon={<ShoppingCart size={20} />} title="No purchases recorded" text="Use Record purchase to log incoming spare-part deliveries." />
            ) : (
              <TableWrap>
                <thead><tr><th>Date</th><th>Part</th><th>Supplier</th><th>Qty</th><th>Unit cost</th></tr></thead>
                <tbody>
                  {purchases.map((pu) => (
                    <tr key={pu.id}>
                      <td className="whitespace-nowrap text-[11px]">{formatDate(pu.purchased_at)}</td>
                      <td className="text-xs font-bold">{pu.part_name}</td>
                      <td className="text-xs">{pu.supplier_name}</td>
                      <td className="tabular-nums text-xs font-semibold text-emerald-700">+{pu.quantity}</td>
                      <td className="tabular-nums text-xs">{inr(pu.unit_cost, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </div>
          <div>
            <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-brand-deep"><History size={15} className="text-brand-primary" /> Movement ledger</h3>
            {movements.length === 0 ? (
              <EmptyState icon={<History size={20} />} title="No stock movements yet" />
            ) : (
              <TableWrap>
                <thead><tr><th>When</th><th>Part</th><th>Delta</th><th>Reason</th><th>Note</th></tr></thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap text-[10px] text-brand-muted">{formatDateTime(m.created_at)}</td>
                      <td className="text-xs font-semibold">{m.part_name}</td>
                      <td className={cx('tabular-nums text-xs font-extrabold', m.delta >= 0 ? 'text-emerald-700' : 'text-red-600')}>{m.delta >= 0 ? `+${m.delta}` : m.delta}</td>
                      <td><Badge tone={m.reason === 'PURCHASE' ? 'green' : m.reason === 'PART_ISSUE' ? 'blue' : 'gray'}>{m.reason.replace('_', ' ')}</Badge></td>
                      <td className="max-w-[160px] truncate text-[11px] text-brand-muted">{m.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </div>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add a spare part'}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button form="part-form" type="submit" loading={busy}>{editing ? 'Save changes' : 'Add part'}</Button></>}
      >
        <form id="part-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Part name" required><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} placeholder="e.g. BMS controller module" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="SKU"><TextInput value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="EV-BMS-001" /></Field>
            <Field label="Reorder level"><TextInput type="number" min={0} value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} /></Field>
            <Field label="Quantity in stock"><TextInput type="number" min={0} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
            <Field label="Unit price (₹)"><TextInput type="number" min={0} step="0.01" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} /></Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        title="Record stock purchase"
        subtitle="Adds received units to inventory and records a purchase ledger entry."
        footer={<><Button variant="ghost" onClick={() => setPurchaseOpen(false)}>Cancel</Button><Button form="purchase-form" type="submit" loading={busy}>Record purchase</Button></>}
      >
        <form id="purchase-form" className="grid gap-4" onSubmit={submitPurchase}>
          <Field label="Spare part" required>
            <Select value={purchaseForm.part_id} onChange={(e) => setPurchaseForm({ ...purchaseForm, part_id: e.target.value })} required>
              {inventory.map((p) => <option key={p.id} value={p.id}>{p.name} (current: {p.quantity})</option>)}
            </Select>
          </Field>
          <Field label="Supplier name" required>
            <TextInput value={purchaseForm.supplier_name} onChange={(e) => setPurchaseForm({ ...purchaseForm, supplier_name: e.target.value })} required minLength={2} placeholder="e.g. EV Parts India" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Quantity" required><TextInput type="number" min={1} value={purchaseForm.quantity} onChange={(e) => setPurchaseForm({ ...purchaseForm, quantity: e.target.value })} required /></Field>
            <Field label="Unit cost (₹)" required><TextInput type="number" min={0} step="0.01" value={purchaseForm.unit_cost} onChange={(e) => setPurchaseForm({ ...purchaseForm, unit_cost: e.target.value })} required /></Field>
            <Field label="Purchase date" required><input className="input" type="date" value={purchaseForm.purchased_at} onChange={(e) => setPurchaseForm({ ...purchaseForm, purchased_at: e.target.value })} required /></Field>
          </div>
          <Field label="Note"><TextArea rows={2} value={purchaseForm.note} onChange={(e) => setPurchaseForm({ ...purchaseForm, note: e.target.value })} placeholder="Invoice ref, batch…" /></Field>
        </form>
      </Modal>
    </div>
  );
}
