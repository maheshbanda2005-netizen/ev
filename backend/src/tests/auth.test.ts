import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_PASSWORD, futureDate, login, registerCustomer, setupTestApp, type TestServer } from './helpers.js';

let server: TestServer;

before(async () => {
  server = await setupTestApp('auth');
});

after(async () => {
  await server.close();
});

test('health check is public and every seeded role can sign in', async () => {
  const health = await server.raw('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.environment, 'test');

  const customer = await login(server, 'arjun@example.com');
  assert.equal(customer.user.role, 'customer');

  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);
  assert.equal(admin.user.role, 'super_admin');

  const owner = await login(server, 'owner@voltguru.in');
  assert.equal(owner.user.role, 'center_owner');
  assert.equal(owner.me.organization.status, 'APPROVED');
  assert.equal(owner.me.organization.business_type, 'service_center');
  assert.ok(owner.me.center, 'approved center owner should receive center profile');

  const technician = await login(server, 'tech@voltguru.in');
  assert.equal(technician.user.role, 'technician');
  assert.equal(technician.me.technician.organization_id, owner.me.organization.id);

  const operator = await login(server, 'operator@chargehub.in');
  assert.equal(operator.user.role, 'station_operator');
  assert.equal(operator.me.organization.status, 'APPROVED');
  assert.equal(operator.me.organization.business_type, 'charging_operator');
});

test('login rejects wrong passwords and suspended accounts', async () => {
  const wrong = await server.raw('POST', '/api/auth/login', {
    body: { email: 'arjun@example.com', password: 'WrongPassword1!' },
  });
  assert.equal(wrong.status, 401);

  const suspended = await server.raw('POST', '/api/auth/login', {
    body: { email: 'rahul@example.com', password: 'Demo@123' },
  });
  assert.equal(suspended.status, 403);
  assert.match(suspended.data.error.message, /suspended/i);

  const invalid = await server.raw('POST', '/api/auth/login', { body: { email: 'not-an-email', password: '' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.error.code, 'VALIDATION_ERROR');
});

test('customer registration validates input, blocks duplicates and returns a working session', async () => {
  const weak = await server.raw('POST', '/api/auth/register', {
    body: { accountType: 'customer', name: 'Weak Password', email: 'weak@example.com', phone: '+91 98000 00000', password: 'short' },
  });
  assert.equal(weak.status, 400);

  const duplicate = await server.raw('POST', '/api/auth/register', {
    body: { accountType: 'customer', name: 'Arjun Clone', email: 'ARJUN@example.com', phone: '+91 98000 00000', password: 'Strong@123' },
  });
  assert.equal(duplicate.status, 409);

  const created = await registerCustomer(server, 'new.customer@example.com', 'New Customer');
  assert.equal(created.user.role, 'customer');

  const me = await server.raw('GET', '/api/auth/me', { token: created.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'new.customer@example.com');

  const badToken = await server.raw('GET', '/api/auth/me', { token: 'not-a-jwt' });
  assert.equal(badToken.status, 401);

  // The new customer has no vehicles or service requests yet.
  const vehicles = await server.raw('GET', '/api/vehicles', { token: created.token });
  assert.equal(vehicles.status, 200);
  assert.deepEqual(vehicles.data.vehicles, []);
});

test('business registration creates a pending organization and locks workspace actions until approval', async () => {
  const res = await server.raw('POST', '/api/auth/register', {
    body: {
      accountType: 'business',
      businessType: 'service_center',
      name: 'Pending Owner',
      email: 'pending.owner@example.com',
      phone: '+91 98111 22333',
      password: 'Strong@123',
      organizationName: 'Pending EV Workshop',
      address: 'Plot 5, Test Road',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500001',
      operatingHours: 'Mon–Sat, 10:00 AM – 6:00 PM',
    },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.pendingApproval, true);
  assert.equal(res.data.user.role, 'center_owner');
  assert.equal(res.data.organization.status, 'PENDING');
  const token = res.data.token as string;

  // Read-only overview works and signals the pending state.
  const overview = await server.raw('GET', '/api/center/overview', { token });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.pending_approval, true);
  assert.equal(overview.data.overview.total_requests, 0);

  const technicians = await server.raw('GET', '/api/center/technicians', { token });
  assert.equal(technicians.status, 200);
  assert.equal(technicians.data.pending_approval, true);
  assert.deepEqual(technicians.data.technicians, []);

  // Mutating workspace routes are locked with a clear message.
  const requests = await server.raw('GET', '/api/service-requests', { token });
  assert.equal(requests.status, 200);
  assert.deepEqual(requests.data.requests, []);

  const inventory = await server.raw('POST', '/api/center/inventory', {
    token,
    body: { name: 'Blocked Part', quantity: 1, unit_price: 100, reorder_level: 1 },
  });
  assert.equal(inventory.status, 403);

  const technicianCreate = await server.raw('POST', '/api/center/technicians', {
    token,
    body: { name: 'Blocked Tech', email: 'blocked.tech@example.com', phone: '+91 98111 22334', password: 'Strong@123' },
  });
  assert.equal(technicianCreate.status, 403);
});

test('pending and rejected businesses exist in seed and can sign in but cannot act', async () => {
  const pending = await login(server, 'owner@sparkev.in');
  assert.equal(pending.me.organization.status, 'PENDING');
  const blocked = await server.raw('POST', '/api/center/inventory', {
    token: pending.token,
    body: { name: 'Blocked Part', quantity: 1, unit_price: 100, reorder_level: 1 },
  });
  assert.equal(blocked.status, 403);
  assert.match(blocked.data.error.message, /awaiting platform verification/i);

  const rejected = await login(server, 'owner@chargeright.in');
  assert.equal(rejected.me.organization.status, 'REJECTED');
  const overview = await server.raw('GET', '/api/center/overview', { token: rejected.token });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.pending_approval, true);
  assert.ok(overview.data.review_note, 'rejected org should expose its review note');
  const rejectedBlocked = await server.raw('POST', '/api/center/inventory', {
    token: rejected.token,
    body: { name: 'Blocked Part', quantity: 1, unit_price: 100, reorder_level: 1 },
  });
  assert.equal(rejectedBlocked.status, 403);
  assert.match(rejectedBlocked.data.error.message, /awaiting platform verification/i);
});

test('role boundaries block cross-role access', async () => {
  const customer = await login(server, 'arjun@example.com');
  const owner = await login(server, 'owner@voltguru.in');
  const technician = await login(server, 'tech@voltguru.in');
  const operator = await login(server, 'operator@chargehub.in');
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);

  const noAuth = await server.raw('GET', '/api/vehicles');
  assert.equal(noAuth.status, 401);

  assert.equal((await server.raw('GET', '/api/admin/overview', { token: customer.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/admin/overview', { token: owner.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/admin/overview', { token: operator.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/admin/overview', { token: admin.token })).status, 200);

  assert.equal((await server.raw('GET', '/api/center/overview', { token: customer.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/technician/overview', { token: owner.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/operator/overview', { token: technician.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/service-requests', { token: operator.token })).status, 403);
  assert.equal((await server.raw('POST', '/api/vehicles', { token: technician.token, body: {} })).status, 403);

  // A customer cannot enter the operator, center or technician workspaces.
  assert.equal((await server.raw('GET', '/api/operator/sessions', { token: customer.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/technician/jobs', { token: customer.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/center/invoices', { token: customer.token })).status, 403);

  // Public endpoints stay public.
  const centers = await server.raw('GET', '/api/service-centers');
  assert.equal(centers.status, 200);
  assert.ok(centers.data.centers.length >= 2);
  const stations = await server.raw('GET', '/api/charging-stations');
  assert.equal(stations.status, 200);
  assert.ok(stations.data.stations.length >= 3);
  const catalog = await server.raw('GET', '/api/catalog');
  assert.equal(catalog.status, 200);
  assert.ok(Array.isArray(catalog.data.time_slots) && catalog.data.time_slots.length === 4);
  assert.ok(catalog.data.service_catalog.length >= 6);
  assert.ok(futureDate(1) > new Date().toISOString().slice(0, 10));
});
