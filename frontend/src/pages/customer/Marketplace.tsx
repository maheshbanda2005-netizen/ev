import { useState } from 'react';
import { Package, ShoppingBag, Store, Truck } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, post } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, PageLoader, SearchInput, Select, StatusBadge, Tabs, TextArea, TextInput } from '../../components/ui';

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
  supplier_name: string;
  supplier_email: string;
}

export default function CustomerMarketplace() {
  const toast = useToast();
  const [tab, setTab] = useState('shop');
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('');
  const { data, loading, error, reload } = useApi(async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (brand) params.set('brand', brand);
    if (category) params.set('category', category);
    const [products, orders] = await Promise.all([
      get<{ products: Product[]; brands: string[]; categories: string[] }>(`/marketplace/products?${params.toString()}`),
      get<{ orders: any[] }>('/marketplace/orders'),
    ]);
    return { ...products, orders: orders.orders };
  }, [q, brand, category]);

  const [target, setTarget] = useState<Product | null>(null);
  const [orderForm, setOrderForm] = useState({ quantity: '1', shipping_address: '', notes: '' });
  const [busy, setBusy] = useState(false);

  const products = data?.products ?? [];
  const orders = data?.orders ?? [];

  const placeOrder = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await post('/marketplace/orders', {
        product_id: target.id,
        quantity: Number(orderForm.quantity),
        shipping_address: orderForm.shipping_address.trim(),
        notes: orderForm.notes.trim() || null,
      });
      toast.success('Order placed. The supplier has been notified.');
      setTarget(null);
      setOrderForm({ quantity: '1', shipping_address: '', notes: '' });
      setTab('orders');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not place the order.');
    } finally {
      setBusy(false);
    }
  };

  const cancelOrder = async (order: any) => {
    try {
      await post(`/marketplace/orders/${order.id}/cancel`);
      toast.info('Order cancelled and stock restored.');
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not cancel the order.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Spare parts marketplace"
        subtitle="Genuine and compatible EV parts from verified suppliers. Orders are arranged directly with the supplier."
        actions={<Button variant="outline" size="sm" onClick={() => setTab('orders')} icon={<Truck size={14} />}>My orders ({orders.length})</Button>}
      />

      <Tabs
        className="mb-4 max-w-xs"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'shop', label: 'Shop parts', count: products.length },
          { value: 'orders', label: 'My orders', count: orders.length },
        ]}
      />

      {tab === 'shop' ? (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_190px_190px]">
            <SearchInput value={q} onChange={setQ} placeholder="Search part, brand, compatible model…" />
            <Select value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">All brands</option>
              {(data?.brands ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {(data?.categories ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>

          {loading ? (
            <PageLoader label="Loading spare parts…" />
          ) : error ? (
            <EmptyState title="Could not load the marketplace" text={error} />
          ) : products.length === 0 ? (
            <EmptyState icon={<ShoppingBag size={22} />} title="No spare parts match" text="Try clearing the filters. Suppliers publish new parts regularly." />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {products.map((p) => (
                <Card key={p.id} className="flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span className="rounded-xl bg-brand-primary-50 p-2.5 text-brand-primary"><Package size={18} /></span>
                      <div>
                        <h3 className="text-sm font-bold text-brand-deep">{p.name}</h3>
                        <p className="text-[11px] text-brand-muted">{p.brand ?? 'Generic'} · {p.category ?? 'Uncategorised'}{p.part_number ? ` · ${p.part_number}` : ''}</p>
                      </div>
                    </div>
                    <Badge tone={p.stock === 0 ? 'red' : p.stock <= 5 ? 'amber' : 'green'}>{p.stock === 0 ? 'Out of stock' : `${p.stock} left`}</Badge>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-brand-muted">{p.description ?? 'No description provided.'}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone="gray">{p.condition}</Badge>
                    {p.warranty && <Badge tone="blue">{p.warranty}</Badge>}
                    {p.compatible_models.slice(0, 2).map((m) => <Badge key={m} tone="green">{m}</Badge>)}
                  </div>
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-brand-muted"><Store size={11} /> Sold by {p.supplier_name}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    <span className="text-lg font-extrabold text-brand-deep">{inr(p.price, 2)}</span>
                    <Button size="sm" disabled={p.stock === 0} onClick={() => { setTarget(p); setOrderForm({ quantity: '1', shipping_address: '', notes: '' }); }} icon={<ShoppingBag size={13} />}>Order</Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        <Card>
          {loading ? (
            <PageLoader label="Loading orders…" />
          ) : orders.length === 0 ? (
            <EmptyState icon={<Truck size={22} />} title="No orders yet" text="Spare parts you order from suppliers will appear here." action={<Button size="sm" onClick={() => setTab('shop')}>Browse parts</Button>} />
          ) : (
            <ul className="grid gap-3">
              {orders.map((o) => (
                <li key={o.id} className="rounded-xl border border-brand-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] font-bold text-brand-deep">{o.order_number}</p>
                      <p className="text-sm font-bold text-brand-deep">{o.product_name}</p>
                      <p className="text-[11px] text-brand-muted">{o.supplier_name} · placed {formatDate(o.created_at)}</p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={o.status} />
                      <p className="mt-1 text-sm font-extrabold text-brand-deep">{inr(o.total, 2)}</p>
                      <p className="text-[10px] text-brand-muted">{o.quantity} unit(s)</p>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-brand-muted">Delivery: {o.shipping_address}</p>
                  {['PENDING', 'CONFIRMED'].includes(o.status) && (
                    <div className="mt-2 flex justify-end">
                      <Button size="sm" variant="ghost" onClick={() => void cancelOrder(o)}>Cancel order</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-brand-muted">Marketplace orders are between you and the supplier; the platform records the order and notifies both sides. No payment is collected for spare parts in this demo. Battery and high-voltage parts must be fitted by a qualified technician.</p>

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title={target ? `Order ${target.name}` : ''}
        subtitle={target ? `${inr(target.price, 2)} per unit · ${target.stock} in stock · ${target.supplier_name}` : undefined}
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button loading={busy} disabled={!orderForm.shipping_address.trim()} onClick={() => void placeOrder()} icon={<ShoppingBag size={14} />}>Place order</Button></>}
      >
        {target && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantity" required><TextInput type="number" min={1} max={target.stock} value={orderForm.quantity} onChange={(e) => setOrderForm({ ...orderForm, quantity: e.target.value })} /></Field>
              <Field label="Line total"><p className="input flex items-center font-bold">{inr(Number(target.price) * Number(orderForm.quantity || 0), 2)}</p></Field>
            </div>
            <Field label="Delivery address" required><TextArea rows={3} value={orderForm.shipping_address} onChange={(e) => setOrderForm({ ...orderForm, shipping_address: e.target.value })} placeholder="Street, area, city, state, PIN code" required /></Field>
            <Field label="Notes for the supplier"><TextArea rows={2} value={orderForm.notes} onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })} placeholder="Vehicle model, fitting questions…" /></Field>
            {target.compatible_models.length > 0 && <p className="text-[11px] text-brand-muted">Compatible with: {target.compatible_models.join(', ')}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
