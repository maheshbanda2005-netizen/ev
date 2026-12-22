import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, IndianRupee, Package, TrendingUp } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { get } from '../../lib/api';
import { formatDate, inr, monthLabel, num } from '../../lib/format';
import { AreaTrend } from '../../components/charts';
import { Badge, Card, CardTitle, EmptyState, PageHeader, PageLoader, StatCard, StatusBadge, TableWrap } from '../../components/ui';

export default function SupplierOverview() {
  const { data, loading, error } = useApi(() => get<any>('/supplier/overview'), []);

  if (loading) return <PageLoader label="Loading supplier workspace…" />;
  if (error || !data) return <EmptyState title="Could not load your supplier workspace" text={error ?? 'Try again.'} />;

  const o = data.overview;
  const monthly = o.monthly.map((m: any) => ({ ...m, label: monthLabel(m.month) }));

  return (
    <div>
      <PageHeader
        title="Supplier overview"
        subtitle="Your spare-parts catalogue, stock warnings and customer orders."
        actions={<><Link to="/supplier/products" className="btn btn-primary btn-sm no-underline"><Package size={14} /> Manage products</Link><Link to="/supplier/orders" className="btn btn-outline btn-sm no-underline"><ClipboardList size={14} /> Orders</Link></>}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Products" value={o.product_count} sub={`${o.active_products} active`} icon={<Package size={18} />} />
        <StatCard label="Orders" value={o.order_count} sub={`${o.pending_orders} awaiting action`} icon={<ClipboardList size={18} />} tone="blue" />
        <StatCard label="Revenue (delivered)" value={inr(o.revenue)} sub={`${o.delivered_orders} delivered orders`} icon={<IndianRupee size={18} />} />
        <StatCard label="Stock alerts" value={o.low_stock} sub={`${o.out_of_stock} out of stock`} icon={<TrendingUp size={18} />} tone="amber" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="grid gap-5">
          <Card>
            <CardTitle title="Order value" subtitle="Last six months (non-cancelled orders)" icon={<TrendingUp size={18} />} />
            <AreaTrend data={monthly} xKey="label" height={230} series={[{ key: 'total', name: 'Order value (₹)' }]} valueFormatter={(v) => inr(v)} />
          </Card>
          <Card>
            <CardTitle title="Recent orders" icon={<ClipboardList size={18} />} action={<Link to="/supplier/orders" className="text-xs font-bold text-brand-primary-600 no-underline">All orders →</Link>} />
            {data.recent_orders.length === 0 ? (
              <EmptyState title="No orders yet" text="Orders placed by EV owners through the marketplace appear here." />
            ) : (
              <TableWrap>
                <thead><tr><th>Order</th><th>Product</th><th>Customer</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
                <tbody>
                  {data.recent_orders.map((ord: any) => (
                    <tr key={ord.id}>
                      <td className="font-mono text-[10px] font-bold">{ord.order_number}</td>
                      <td className="text-xs">{ord.product_name}<span className="block text-[10px] text-brand-muted">{ord.quantity} unit(s)</span></td>
                      <td className="text-xs">{ord.customer_name}</td>
                      <td className="text-xs font-semibold">{inr(ord.total, 2)}</td>
                      <td><StatusBadge status={ord.status} /></td>
                      <td className="whitespace-nowrap text-[10px] text-brand-muted">{formatDate(ord.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardTitle title="Low stock" subtitle="5 units or fewer" icon={<Package size={18} />} action={<Link to="/supplier/products" className="text-xs font-bold text-brand-primary-600 no-underline">Restock →</Link>} />
            {data.low_stock_products.length === 0 ? (
              <p className="text-sm text-brand-muted">All products are above the low-stock threshold.</p>
            ) : (
              <ul className="grid gap-2">
                {data.low_stock_products.map((p: any) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
                    <div className="min-w-0"><p className="truncate text-xs font-bold text-brand-deep">{p.name}</p><p className="text-[10px] text-brand-muted">{p.part_number ?? 'No part number'}</p></div>
                    <Badge tone={Number(p.stock) === 0 ? 'red' : 'amber'}>{p.stock} left</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="bg-brand-deep text-white">
            <p className="text-[11px] font-bold tracking-wide text-emerald-200/70 uppercase">Supplier notes</p>
            <ul className="mt-2 grid gap-1.5 text-[12px] leading-relaxed text-emerald-50/80">
              <li>• Stock is reduced automatically when a customer orders.</li>
              <li>• Cancelling an order restores stock.</li>
              <li>• Products with order history can only be made inactive.</li>
              <li>• Battery and HV components need qualified fitting.</li>
            </ul>
            <Link to="/supplier/products" className="btn btn-primary btn-sm mt-3 w-full no-underline">Add a product <ArrowRight size={12} /></Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
