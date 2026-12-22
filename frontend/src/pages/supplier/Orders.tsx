import { useState } from 'react';
import { ClipboardList, Mail, MapPin, Phone } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get, patch } from '../../lib/api';
import { formatDateTime, inr } from '../../lib/format';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, EmptyState, Modal, PageHeader, PageLoader, Select, StatCard, StatusBadge, Tabs, TableWrap } from '../../components/ui';

export default function SupplierOrders() {
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const { data, loading, error, reload } = useApi(() => get<{ orders: any[] }>(`/supplier/orders?status=${tab}`), [tab]);
  const [target, setTarget] = useState<any | null>(null);
  const [status, setStatus] = useState('CONFIRMED');
  const [busy, setBusy] = useState(false);

  const orders = data?.orders ?? [];
  const revenue = orders.filter((o) => o.status === 'DELIVERED').reduce((s, o) => s + Number(o.total), 0);

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await patch(`/supplier/orders/${target.id}`, { status });
      toast.success(`Order ${status.toLowerCase()}.`);
      setTarget(null);
      await reload(true);
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not update the order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Orders" subtitle="Marketplace orders for your products. Confirm, ship, deliver or cancel." />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Orders" value={orders.length} icon={<ClipboardList size={18} />} />
        <StatCard label="Pending" value={orders.filter((o) => o.status === 'PENDING').length} icon={<ClipboardList size={18} />} tone="amber" />
        <StatCard label="Delivered" value={orders.filter((o) => o.status === 'DELIVERED').length} icon={<ClipboardList size={18} />} tone="blue" />
        <StatCard label="Revenue" value={inr(revenue)} icon={<ClipboardList size={18} />} />
      </div>

      <Tabs
        className="mb-4 max-w-2xl"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'CONFIRMED', label: 'Confirmed' },
          { value: 'SHIPPED', label: 'Shipped' },
          { value: 'DELIVERED', label: 'Delivered' },
          { value: 'CANCELLED', label: 'Cancelled' },
        ]}
      />

      {loading ? (
        <PageLoader label="Loading orders…" />
      ) : error ? (
        <EmptyState title="Could not load orders" text={error} />
      ) : orders.length === 0 ? (
        <EmptyState icon={<ClipboardList size={22} />} title="No orders in this tab" text="Orders from EV owners appear here as soon as they buy one of your products." />
      ) : (
        <TableWrap>
          <thead><tr><th>Order</th><th>Product</th><th>Customer</th><th>Qty / total</th><th>Shipping</th><th>Status</th><th>Placed</th><th /></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="font-mono text-[10px] font-bold">{o.order_number}</td>
                <td className="text-xs">{o.product_name}<span className="block text-[10px] text-brand-muted">{o.part_number ?? 'No part number'}</span></td>
                <td><p className="text-xs">{o.customer_name}</p><p className="text-[10px] text-brand-muted">{o.customer_email}</p></td>
                <td className="text-xs">{o.quantity} × {inr(o.unit_price, 2)}<span className="block font-bold">{inr(o.total, 2)}</span></td>
                <td className="max-w-[200px] text-[10px] text-brand-muted">{o.shipping_address}</td>
                <td><StatusBadge status={o.status} /></td>
                <td className="whitespace-nowrap text-[10px] text-brand-muted">{formatDateTime(o.created_at)}</td>
                <td>
                  {!['DELIVERED', 'CANCELLED'].includes(o.status) ? (
                    <Button size="sm" variant="outline" onClick={() => { setTarget(o); setStatus(o.status === 'PENDING' ? 'CONFIRMED' : o.status === 'CONFIRMED' ? 'SHIPPED' : 'DELIVERED'); }}>Update</Button>
                  ) : (
                    <span className="text-[10px] text-brand-muted">Closed</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-brand-muted">Cancelling an order restores its stock. Payments between suppliers and customers are arranged offline in this demo; no money moves through the platform for marketplace orders.</p>

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Update order"
        subtitle={target ? `${target.order_number} · ${target.product_name} · ${target.customer_name}` : undefined}
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button loading={busy} onClick={() => void submit()}>Save status</Button></>}
      >
        {target && (
          <div className="grid gap-3">
            <div className="rounded-xl border border-brand-line bg-[#fafcfb] p-3 text-xs text-brand-muted">
              <p className="flex items-center gap-1.5"><Mail size={12} /> {target.customer_email}</p>
              <p className="flex items-center gap-1.5"><Phone size={12} /> {target.customer_phone ?? 'No phone'}</p>
              <p className="mt-1 flex items-start gap-1.5"><MapPin size={12} className="mt-0.5" /> {target.shipping_address}</p>
              <p className="mt-1.5 font-semibold text-brand-deep">Total {inr(target.total, 2)} · {target.quantity} unit(s)</p>
            </div>
            <label className="label" htmlFor="order-status">New status</label>
            <Select id="order-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {['CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
            <Badge tone="amber">The customer receives an in-app notification.</Badge>
          </div>
        )}
      </Modal>
    </div>
  );
}
