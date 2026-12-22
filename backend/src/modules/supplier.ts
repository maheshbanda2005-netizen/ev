import { Router } from 'express';
import { z } from 'zod';
import { all, get, parseJson, run, tx } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { conflict, notFound } from '../utils/errors.js';
import { newId, notifyUser, nowIso, recordAudit, round2 } from '../utils/helpers.js';

const router = Router();

// ================================================================ SUPPLIER WORKSPACE
router.use('/supplier', requireAuth, requireRole('spare_parts_supplier'));

const productSchema = z.object({
  name: z.string().trim().min(2).max(160),
  brand: z.string().trim().max(80).optional().nullable(),
  category: z.string().trim().max(80).optional().nullable(),
  part_number: z.string().trim().max(80).optional().nullable(),
  compatible_models: z.array(z.string().trim().max(120)).max(40).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  price: z.coerce.number().min(0).max(10_000_000),
  stock: z.coerce.number().int().min(0).max(1_000_000).default(0),
  warranty: z.string().trim().max(200).optional().nullable(),
  condition: z.string().trim().max(40).optional().nullable(),
  image_url: z.string().trim().max(500).optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

function parseProduct(row: any) {
  return row ? { ...row, compatible_models: parseJson<string[]>(row.compatible_models, []) } : null;
}

router.get('/supplier/overview', (req, res) => {
  const supplierId = req.user!.id;
  const products = all<any>('SELECT * FROM supplier_products WHERE supplier_id = ? ORDER BY created_at DESC', supplierId).map(parseProduct);
  const orders = all<any>('SELECT * FROM supplier_orders WHERE supplier_id = ? ORDER BY created_at DESC LIMIT 200', supplierId);
  const revenue = orders.filter((o) => o.status === 'DELIVERED').reduce((s, o) => s + Number(o.total), 0);
  const monthlyRaw = all<{ month: string; total: number; orders: number }>(
    `SELECT substr(created_at, 1, 7) AS month, COALESCE(SUM(total), 0) AS total, COUNT(*) AS orders
     FROM supplier_orders WHERE supplier_id = ? AND status != 'CANCELLED' GROUP BY substr(created_at, 1, 7)`,
    supplierId,
  );
  const monthlyMap = new Map(monthlyRaw.map((m) => [m.month, m]));
  const months: string[] = [];
  const base = new Date();
  base.setUTCDate(1);
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  res.json({
    overview: {
      product_count: products.length,
      active_products: products.filter((p) => p.status === 'ACTIVE').length,
      low_stock: products.filter((p) => Number(p.stock) <= 5).length,
      out_of_stock: products.filter((p) => Number(p.stock) === 0).length,
      order_count: orders.length,
      pending_orders: orders.filter((o) => o.status === 'PENDING').length,
      delivered_orders: orders.filter((o) => o.status === 'DELIVERED').length,
      revenue: round2(revenue),
      monthly: months.map((month) => ({ month, total: round2(monthlyMap.get(month)?.total ?? 0), orders: monthlyMap.get(month)?.orders ?? 0 })),
    },
    products: products.slice(0, 6),
    low_stock_products: products.filter((p) => Number(p.stock) <= 5),
    recent_orders: all(
      `SELECT o.*, p.name AS product_name, u.name AS customer_name FROM supplier_orders o
       JOIN supplier_products p ON p.id = o.product_id JOIN users u ON u.id = o.customer_id
       WHERE o.supplier_id = ? ORDER BY o.created_at DESC LIMIT 8`,
      supplierId,
    ),
  });
});

router.get('/supplier/products', (req, res) => {
  const products = all('SELECT * FROM supplier_products WHERE supplier_id = ? ORDER BY created_at DESC', req.user!.id).map(parseProduct);
  res.json({ products });
});

router.post('/supplier/products', (req, res) => {
  const body = productSchema.parse(req.body);
  const id = newId();
  const now = nowIso();
  run(
    `INSERT INTO supplier_products (id, supplier_id, name, brand, category, part_number, compatible_models, description, price, stock, warranty, condition, image_url, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    req.user!.id,
    body.name,
    body.brand || null,
    body.category || null,
    body.part_number || null,
    JSON.stringify(body.compatible_models ?? []),
    body.description || null,
    round2(body.price),
    body.stock,
    body.warranty || null,
    body.condition || 'NEW',
    body.image_url || null,
    body.status ?? 'ACTIVE',
    now,
    now,
  );
  recordAudit(req, 'SUPPLIER_PRODUCT_ADDED', 'supplier_product', id, { name: body.name, price: body.price, stock: body.stock });
  res.status(201).json(parseProduct(get('SELECT * FROM supplier_products WHERE id = ?', id)));
});

router.patch('/supplier/products/:id', (req, res) => {
  const existing = get<any>('SELECT * FROM supplier_products WHERE id = ? AND supplier_id = ?', String(req.params.id), req.user!.id);
  if (!existing) throw notFound('Product not found');
  const body = productSchema.partial().parse(req.body);
  run(
    `UPDATE supplier_products SET name = ?, brand = ?, category = ?, part_number = ?, compatible_models = ?, description = ?, price = ?, stock = ?, warranty = ?, condition = ?, image_url = ?, status = ?, updated_at = ? WHERE id = ?`,
    body.name ?? existing.name,
    body.brand !== undefined ? body.brand || null : existing.brand,
    body.category !== undefined ? body.category || null : existing.category,
    body.part_number !== undefined ? body.part_number || null : existing.part_number,
    body.compatible_models !== undefined ? JSON.stringify(body.compatible_models) : existing.compatible_models,
    body.description !== undefined ? body.description || null : existing.description,
    body.price !== undefined ? round2(body.price) : existing.price,
    body.stock ?? existing.stock,
    body.warranty !== undefined ? body.warranty || null : existing.warranty,
    body.condition !== undefined ? body.condition || 'NEW' : existing.condition,
    body.image_url !== undefined ? body.image_url || null : existing.image_url,
    body.status ?? existing.status,
    nowIso(),
    existing.id,
  );
  recordAudit(req, 'SUPPLIER_PRODUCT_UPDATED', 'supplier_product', existing.id, { fields: Object.keys(body) });
  res.json(parseProduct(get('SELECT * FROM supplier_products WHERE id = ?', existing.id)));
});

router.delete('/supplier/products/:id', (req, res) => {
  const existing = get<{ id: string; name: string }>('SELECT id, name FROM supplier_products WHERE id = ? AND supplier_id = ?', String(req.params.id), req.user!.id);
  if (!existing) throw notFound('Product not found');
  const ordered = get('SELECT id FROM supplier_orders WHERE product_id = ? LIMIT 1', existing.id);
  if (ordered) throw conflict('This product has order history. Set it to inactive instead of deleting it.');
  run('DELETE FROM supplier_products WHERE id = ?', existing.id);
  recordAudit(req, 'SUPPLIER_PRODUCT_REMOVED', 'supplier_product', existing.id, { name: existing.name });
  res.json({ success: true });
});

router.get('/supplier/orders', (req, res) => {
  const status = String(req.query.status ?? '').trim();
  const orders = all<Record<string, any>>(
    `SELECT o.*, p.name AS product_name, p.part_number, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
     FROM supplier_orders o JOIN supplier_products p ON p.id = o.product_id JOIN users u ON u.id = o.customer_id
     WHERE o.supplier_id = ? ${status && status !== 'all' ? 'AND o.status = ?' : ''} ORDER BY o.created_at DESC LIMIT 300`,
    req.user!.id,
    ...(status && status !== 'all' ? [status] : []),
  );
  res.json({ orders });
});

router.patch('/supplier/orders/:id', (req, res) => {
  const body = z.object({ status: z.enum(['CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED']) }).parse(req.body);
  const order = get<any>('SELECT * FROM supplier_orders WHERE id = ? AND supplier_id = ?', String(req.params.id), req.user!.id);
  if (!order) throw notFound('Order not found');
  if (['DELIVERED', 'CANCELLED'].includes(order.status)) throw conflict(`This order is already ${order.status.toLowerCase()}`);
  tx(() => {
    if (body.status === 'CANCELLED') {
      run('UPDATE supplier_products SET stock = stock + ?, updated_at = ? WHERE id = ?', order.quantity, nowIso(), order.product_id);
    }
    run('UPDATE supplier_orders SET status = ?, updated_at = ? WHERE id = ?', body.status, nowIso(), order.id);
  });
  notifyUser(order.customer_id, {
    title: `Order ${order.order_number} ${body.status.toLowerCase()}`,
    message: `Your spare-part order is now ${body.status.toLowerCase()}.`,
    type: body.status === 'CANCELLED' ? 'WARNING' : 'SUCCESS',
    link: '/customer/marketplace',
  });
  recordAudit(req, 'SUPPLIER_ORDER_UPDATED', 'supplier_order', order.id, { status: body.status });
  res.json(get('SELECT * FROM supplier_orders WHERE id = ?', order.id));
});

// ================================================================ CUSTOMER MARKETPLACE
router.get('/marketplace/products', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const brand = String(req.query.brand ?? '').trim().toLowerCase();
  const category = String(req.query.category ?? '').trim().toLowerCase();
  let products = all<any>(
    `SELECT p.*, u.name AS supplier_name, u.email AS supplier_email FROM supplier_products p JOIN users u ON u.id = p.supplier_id
     WHERE p.status = 'ACTIVE' ORDER BY p.created_at DESC`,
  ).map(parseProduct);
  if (q) products = products.filter((p) => `${p.name} ${p.brand ?? ''} ${p.part_number ?? ''} ${p.compatible_models.join(' ')} ${p.supplier_name}`.toLowerCase().includes(q));
  if (brand) products = products.filter((p) => String(p.brand ?? '').toLowerCase().includes(brand));
  if (category) products = products.filter((p) => String(p.category ?? '').toLowerCase().includes(category));
  res.json({
    products,
    total: products.length,
    brands: Array.from(new Set(products.map((p) => p.brand).filter(Boolean))).sort(),
    categories: Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort(),
  });
});

router.get('/marketplace/products/:id', (req, res) => {
  const product = get<any>(
    `SELECT p.*, u.name AS supplier_name, u.email AS supplier_email, u.phone AS supplier_phone
     FROM supplier_products p JOIN users u ON u.id = p.supplier_id WHERE p.id = ? AND p.status = 'ACTIVE'`,
    String(req.params.id),
  );
  if (!product) throw notFound('Product not found');
  res.json(parseProduct(product));
});

router.post('/marketplace/orders', requireAuth, requireRole('customer'), (req, res) => {
  const body = z.object({
    product_id: z.string().min(1),
    quantity: z.coerce.number().int().min(1).max(100),
    shipping_address: z.string().trim().min(5, 'Add a delivery address').max(500),
    notes: z.string().trim().max(500).optional().nullable(),
  }).parse(req.body);
  const product = get<any>("SELECT * FROM supplier_products WHERE id = ? AND status = 'ACTIVE'", body.product_id);
  if (!product) throw notFound('Product not found');
  if (Number(product.stock) < body.quantity) throw conflict(`Only ${product.stock} unit(s) left in stock`);
  const id = newId();
  const now = nowIso();
  const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
  const total = round2(Number(product.price) * body.quantity);
  tx(() => {
    run(
      `INSERT INTO supplier_orders (id, order_number, customer_id, supplier_id, product_id, quantity, unit_price, total, status, shipping_address, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
      id,
      orderNumber,
      req.user!.id,
      product.supplier_id,
      product.id,
      body.quantity,
      product.price,
      total,
      body.shipping_address,
      body.notes || null,
      now,
      now,
    );
    run('UPDATE supplier_products SET stock = stock - ?, updated_at = ? WHERE id = ?', body.quantity, now, product.id);
  });
  notifyUser(product.supplier_id, {
    title: 'New spare-part order',
    message: `${req.user!.name} ordered ${body.quantity} × ${product.name} (${orderNumber}) for INR ${total.toLocaleString('en-IN')}.`,
    type: 'INFO',
    link: '/supplier/orders',
  });
  recordAudit(req, 'MARKETPLACE_ORDER_PLACED', 'supplier_order', id, { order_number: orderNumber, product_id: product.id, quantity: body.quantity, total });
  res.status(201).json(get('SELECT * FROM supplier_orders WHERE id = ?', id));
});

router.get('/marketplace/orders', requireAuth, requireRole('customer'), (req, res) => {
  const orders = all(
    `SELECT o.*, p.name AS product_name, p.part_number, u.name AS supplier_name
     FROM supplier_orders o JOIN supplier_products p ON p.id = o.product_id JOIN users u ON u.id = o.supplier_id
     WHERE o.customer_id = ? ORDER BY o.created_at DESC`,
    req.user!.id,
  );
  res.json({ orders });
});

router.post('/marketplace/orders/:id/cancel', requireAuth, requireRole('customer'), (req, res) => {
  const order = get<any>('SELECT * FROM supplier_orders WHERE id = ? AND customer_id = ?', String(req.params.id), req.user!.id);
  if (!order) throw notFound('Order not found');
  if (!['PENDING', 'CONFIRMED'].includes(order.status)) throw conflict(`This order is already ${order.status.toLowerCase()} and cannot be cancelled`);
  tx(() => {
    run("UPDATE supplier_orders SET status = 'CANCELLED', updated_at = ? WHERE id = ?", nowIso(), order.id);
    run('UPDATE supplier_products SET stock = stock + ?, updated_at = ? WHERE id = ?', order.quantity, nowIso(), order.product_id);
  });
  notifyUser(order.supplier_id, {
    title: 'Order cancelled by customer',
    message: `Order ${order.order_number} was cancelled. Stock has been restored.`,
    type: 'WARNING',
    link: '/supplier/orders',
  });
  recordAudit(req, 'MARKETPLACE_ORDER_CANCELLED', 'supplier_order', order.id, { order_number: order.order_number });
  res.json(get('SELECT * FROM supplier_orders WHERE id = ?', order.id));
});

export default router;
