import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_PASSWORD, login, setupTestApp, type TestServer } from './helpers.js';

let server: TestServer;

before(async () => {
  server = await setupTestApp('provider');
});

after(async () => {
  await server.close();
});

test('provider service and branch management is organization-scoped and locked while pending', async () => {
  const owner = await login(server, 'owner@voltguru.in');
  const pending = await login(server, 'owner@sparkev.in');
  const other = await login(server, 'owner@ecovolt.in');

  const seeded = await server.raw('GET', '/api/provider/services', { token: owner.token });
  assert.equal(seeded.status, 200);
  assert.ok(seeded.data.services.length >= 3, 'seeded provider services expected');
  assert.ok(seeded.data.services.every((s: any) => Array.isArray(s.brands) && Array.isArray(s.categories)));

  const created = await server.raw('POST', '/api/provider/services', {
    token: owner.token,
    body: { name: 'Battery Thermal Imaging', description: 'Infrared inspection of the pack.', brands: ['Tata Motors'], categories: ['car'], duration: '45 min', starting_price: 899, required_skills: ['Thermal diagnostics'] },
  });
  assert.equal(created.status, 201);
  const serviceId = created.data.id as string;

  const patched = await server.raw('PATCH', `/api/provider/services/${serviceId}`, { token: owner.token, body: { starting_price: 999, status: 'INACTIVE' } });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.starting_price, 999);
  assert.equal(patched.data.status, 'INACTIVE');

  const forbidden = await server.raw('PATCH', `/api/provider/services/${serviceId}`, { token: other.token, body: { name: 'Hijacked' } });
  assert.equal(forbidden.status, 404, 'another organization must not see the service');

  const pendingCreate = await server.raw('POST', '/api/provider/services', { token: pending.token, body: { name: 'Should fail' } });
  assert.equal(pendingCreate.status, 403, 'pending businesses are read-only');

  const removed = await server.raw('DELETE', `/api/provider/services/${serviceId}`, { token: owner.token });
  assert.equal(removed.status, 200);

  const branch = await server.raw('POST', '/api/provider/branches', {
    token: owner.token,
    body: { name: 'Test Satellite Bay', city: 'Hyderabad', state: 'Telangana', pincode: '500081', phone: '+91 90000 12345', manager_name: 'Test Manager' },
  });
  assert.equal(branch.status, 201);
  const branchList = await server.raw('GET', '/api/provider/branches', { token: owner.token });
  assert.ok(branchList.data.branches.some((b: any) => b.id === branch.data.id));
  const branchDelete = await server.raw('DELETE', `/api/provider/branches/${branch.data.id}`, { token: owner.token });
  assert.equal(branchDelete.status, 200);
});

test('quotation lifecycle: provider creates/sends, customer approves, invalid re-answer blocked', async () => {
  const owner = await login(server, 'owner@ecovolt.in');
  const customer = await login(server, 'priya@example.com');
  const otherOwner = await login(server, 'owner@voltguru.in');

  const requests = await server.raw('GET', '/api/service-requests', { token: customer.token });
  const diagnosisRequest = requests.data.requests.find((r: any) => r.reference === 'SVC-DEMO-1003');
  assert.ok(diagnosisRequest, 'seeded diagnosis-completed request should exist');

  const quotes = await server.raw('GET', '/api/quotations', { token: customer.token });
  assert.equal(quotes.status, 200);
  const sent = quotes.data.quotations.find((q: any) => q.service_request_id === diagnosisRequest.id && q.status === 'SENT');
  assert.ok(sent, 'seeded SENT quotation expected');
  assert.equal(sent.tax_rate, 0.18);

  const crossOrg = await server.raw('POST', '/api/provider/quotations', {
    token: otherOwner.token,
    body: { service_request_id: diagnosisRequest.id, items: [{ description: 'x', quantity: 1, unit_price: 10 }], send: true },
  });
  assert.equal(crossOrg.status, 404, 'a provider cannot quote another organization request');

  const approved = await server.raw('POST', `/api/quotations/${sent.id}/respond`, { token: customer.token, body: { decision: 'APPROVED', note: 'Please proceed.' } });
  assert.equal(approved.status, 200);
  assert.equal(approved.data.status, 'APPROVED');

  const detail = await server.raw('GET', `/api/service-requests/${diagnosisRequest.id}`, { token: customer.token });
  assert.equal(detail.data.request.status, 'REPAIR_APPROVED', 'approval should advance the workflow');

  const again = await server.raw('POST', `/api/quotations/${sent.id}/respond`, { token: customer.token, body: { decision: 'REJECTED' } });
  assert.equal(again.status, 409, 'a quotation can only be answered once');

  const foreignCustomer = await server.raw('POST', `/api/quotations/${sent.id}/respond`, { token: (await login(server, 'arjun@example.com')).token, body: { decision: 'REJECTED' } });
  assert.equal(foreignCustomer.status, 404, 'another customer cannot answer');

  // Draft → send → customer rejects, then a revised quotation supersedes the old one.
  const draft = await server.raw('POST', '/api/provider/quotations', {
    token: owner.token,
    body: { service_request_id: diagnosisRequest.id, items: [{ description: 'Revised module work', type: 'service', quantity: 1, unit_price: 1200 }], labour_charge: 300, notes: 'Revision after extra inspection.' },
  });
  assert.equal(draft.status, 201);
  assert.equal(draft.data.status, 'DRAFT');
  const sentDraft = await server.raw('POST', `/api/provider/quotations/${draft.data.id}/send`, { token: owner.token });
  assert.equal(sentDraft.status, 200);
  assert.equal(sentDraft.data.status, 'SENT');
  const rejected = await server.raw('POST', `/api/quotations/${draft.data.id}/respond`, { token: customer.token, body: { decision: 'REJECTED', note: 'Too expensive.' } });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.data.status, 'REJECTED');
});

test('pickup and roadside requests can be updated by their own center only', async () => {
  const owner = await login(server, 'owner@voltguru.in');
  const other = await login(server, 'owner@ecovolt.in');

  const pickups = await server.raw('GET', '/api/provider/pickups', { token: owner.token });
  assert.ok(pickups.data.pickups.length >= 1, 'seeded pickup request expected');
  const pickup = pickups.data.pickups[0];

  const cross = await server.raw('PATCH', `/api/provider/pickups/${pickup.id}`, { token: other.token, body: { pickup_status: 'DELIVERED' } });
  assert.equal(cross.status, 404, 'other organizations cannot update this pickup');

  const updated = await server.raw('PATCH', `/api/provider/pickups/${pickup.id}`, { token: owner.token, body: { pickup_status: 'PICKED_UP', pickup_person: 'Ramesh (driver)', note: 'Vehicle collected.' } });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.pickup_status, 'PICKED_UP');
  assert.equal(updated.data.pickup_person, 'Ramesh (driver)');

  const invalid = await server.raw('PATCH', `/api/provider/pickups/${pickup.id}`, { token: owner.token, body: { pickup_status: 'NOT_A_STATUS' } });
  assert.equal(invalid.status, 400);

  const roadside = await server.raw('GET', '/api/provider/roadside', { token: owner.token });
  assert.ok(roadside.data.assistance.length >= 1, 'seeded roadside request expected');
  const assistance = roadside.data.assistance[0];
  const arrived = await server.raw('PATCH', `/api/provider/roadside/${assistance.id}`, { token: owner.token, body: { roadside_status: 'ARRIVED', assigned_mobile_tech: 'Ravi Kumar (van 1)', note: 'Reached the customer.' } });
  assert.equal(arrived.status, 200);
  assert.equal(arrived.data.roadside_status, 'ARRIVED');
});

test('supplier catalogue, marketplace ordering, stock changes and order status transitions', async () => {
  const supplier = await login(server, 'supplier@evparts.in');
  const customer = await login(server, 'arjun@example.com');

  const overview = await server.raw('GET', '/api/supplier/overview', { token: supplier.token });
  assert.equal(overview.status, 200);
  assert.ok(overview.data.overview.product_count >= 6);

  const denied = await server.raw('POST', '/api/supplier/products', { token: customer.token, body: { name: 'Nope', price: 1 } });
  assert.equal(denied.status, 403);

  const product = await server.raw('POST', '/api/supplier/products', {
    token: supplier.token,
    body: { name: 'Test EV Fuse Pack', brand: 'Generic', category: 'Electrical', part_number: 'TEST-FUSE-01', price: 250, stock: 4, compatible_models: ['Ola S1 Pro'] },
  });
  assert.equal(product.status, 201);
  assert.deepEqual(product.data.compatible_models, ['Ola S1 Pro']);

  const marketplace = await server.raw('GET', '/api/marketplace/products?q=Test%20EV%20Fuse');
  assert.equal(marketplace.status, 200);
  assert.equal(marketplace.data.products.length, 1);

  const order = await server.raw('POST', '/api/marketplace/orders', {
    token: customer.token,
    body: { product_id: product.data.id, quantity: 2, shipping_address: 'Flat 1, Test Street, Hyderabad 500032' },
  });
  assert.equal(order.status, 201);
  assert.equal(order.data.total, 500);
  assert.equal(order.data.status, 'PENDING');

  const afterOrder = await server.raw('GET', '/api/marketplace/products?q=Test%20EV%20Fuse');
  assert.equal(afterOrder.data.products[0].stock, 2, 'stock should be reduced by the order');

  const orders = await server.raw('GET', '/api/supplier/orders', { token: supplier.token });
  const found = orders.data.orders.find((o: any) => o.id === order.data.id);
  assert.ok(found);
  const shipped = await server.raw('PATCH', `/api/supplier/orders/${order.data.id}`, { token: supplier.token, body: { status: 'SHIPPED' } });
  assert.equal(shipped.status, 200);
  assert.equal(shipped.data.status, 'SHIPPED');

  const lateCancel = await server.raw('POST', `/api/marketplace/orders/${order.data.id}/cancel`, { token: customer.token });
  assert.equal(lateCancel.status, 409, 'shipped orders cannot be cancelled');

  const second = await server.raw('POST', '/api/marketplace/orders', {
    token: customer.token,
    body: { product_id: product.data.id, quantity: 1, shipping_address: 'Flat 1, Test Street, Hyderabad 500032' },
  });
  assert.equal(second.status, 201);
  const cancelled = await server.raw('POST', `/api/marketplace/orders/${second.data.id}/cancel`, { token: customer.token });
  assert.equal(cancelled.status, 200);
  const restored = await server.raw('GET', '/api/marketplace/products?q=Test%20EV%20Fuse');
  assert.equal(restored.data.products[0].stock, 2, 'cancelling restores stock');
});

test('support desk triage, replies, customer conversation and resolution rules', async () => {
  const support = await login(server, 'support@evcare.in');
  const customer = await login(server, 'meera@example.com');

  const forbidden = await server.raw('GET', '/api/support/tickets', { token: customer.token });
  assert.equal(forbidden.status, 403);

  const overview = await server.raw('GET', '/api/support/overview', { token: support.token });
  assert.equal(overview.status, 200);
  assert.ok(overview.data.counts.total >= 4);

  const tickets = await server.raw('GET', '/api/support/tickets', { token: support.token });
  const ticket = tickets.data.tickets.find((t: any) => t.subject.includes('connector latch'));
  assert.ok(ticket, 'seeded connector complaint expected');

  const triage = await server.raw('PATCH', `/api/support/tickets/${ticket.id}`, { token: support.token, body: { status: 'IN_REVIEW', priority: 'URGENT', assign_to_me: true } });
  assert.equal(triage.status, 200);
  assert.equal(triage.data.priority, 'URGENT');
  assert.ok(triage.data.assigned_to);

  const reply = await server.raw('POST', `/api/support/tickets/${ticket.id}/messages`, { token: support.token, body: { message: 'We have asked the operator to inspect the connector.' } });
  assert.equal(reply.status, 201);

  const mine = await server.raw('GET', '/api/my-support-tickets', { token: customer.token });
  const myTicket = mine.data.tickets.find((t: any) => t.id === ticket.id);
  assert.ok(myTicket, 'customer should see their own ticket');
  const conversation = await server.raw('GET', `/api/my-support-tickets/${ticket.id}`, { token: customer.token });
  assert.ok(conversation.data.messages.some((m: any) => m.message.includes('inspect the connector')));
  const customerReply = await server.raw('POST', `/api/my-support-tickets/${ticket.id}/messages`, { token: customer.token, body: { message: 'Thank you, please keep me posted.' } });
  assert.equal(customerReply.status, 201);

  const noResolution = await server.raw('PATCH', `/api/support/tickets/${ticket.id}`, { token: support.token, body: { status: 'RESOLVED' } });
  assert.equal(noResolution.status, 400, 'resolution note required');
  const resolved = await server.raw('PATCH', `/api/support/tickets/${ticket.id}`, { token: support.token, body: { status: 'RESOLVED', resolution: 'Operator replaced the latch; customer confirmed.' } });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.data.status, 'RESOLVED');
});

test('notification preferences persist per user', async () => {
  const customer = await login(server, 'arjun@example.com');
  const initial = await server.raw('GET', '/api/notification-preferences', { token: customer.token });
  assert.equal(initial.status, 200);
  assert.equal(initial.data.preferences.email, 1);
  const updated = await server.raw('PATCH', '/api/notification-preferences', { token: customer.token, body: { email: false, marketing: true } });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.preferences.email, 0);
  assert.equal(updated.data.preferences.marketing, 1);
  const reread = await server.raw('GET', '/api/notification-preferences', { token: customer.token });
  assert.equal(reread.data.preferences.email, 0);
  const unauthenticated = await server.raw('GET', '/api/notification-preferences');
  assert.equal(unauthenticated.status, 401);
});
