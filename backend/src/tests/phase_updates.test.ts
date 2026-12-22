import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_PASSWORD, futureDate, login, setupTestApp, type TestServer } from './helpers.js';

let server: TestServer;

before(async () => {
  server = await setupTestApp('phase_updates');
});

after(async () => {
  await server.close();
});

test('forgot-password and reset-password flow validates tokens and updates password', async () => {
  const unknown = await server.raw('POST', '/api/auth/forgot-password', {
    body: { email: 'nobody@example.com' },
  });
  assert.equal(unknown.status, 200);

  const req = await server.raw('POST', '/api/auth/forgot-password', {
    body: { email: 'priya@example.com' },
  });
  assert.equal(req.status, 200);
  assert.ok(req.data.demo_reset_url, 'dev mode returns demo reset link');
  const token = String(req.data.demo_reset_url).split('token=')[1];
  assert.ok(token && token.length > 10);

  const reset = await server.raw('POST', '/api/auth/reset-password', {
    body: { token, new_password: 'NewStrong@123' },
  });
  assert.equal(reset.status, 200);

  // Re-using the same token must fail
  const reuse = await server.raw('POST', '/api/auth/reset-password', {
    body: { token, new_password: 'Another@123' },
  });
  assert.equal(reuse.status, 400);

  // New password signs in; old password fails
  const oldLogin = await server.raw('POST', '/api/auth/login', {
    body: { email: 'priya@example.com', password: 'Demo@123' },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await login(server, 'priya@example.com', 'NewStrong@123');
  assert.equal(newLogin.user.email, 'priya@example.com');
});

test('provider verification documents upload and admin document checklist work', async () => {
  const pendingOwner = await login(server, 'owner@sparkev.in');
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);

  const created = await server.raw('POST', '/api/provider/documents', {
    token: pendingOwner.token,
    body: {
      doc_type: 'OWNER_ID',
      title: 'Owner Identity Proof',
      file_url: '/uploads/owner-id-demo.pdf',
    },
  });
  assert.equal(created.status, 201);
  const docId = created.data.id as string;

  const list = await server.raw('GET', `/api/admin/organizations/${pendingOwner.me.organization.id}/documents`, {
    token: admin.token,
  });
  assert.equal(list.status, 200);
  assert.ok(list.data.documents.some((d: any) => d.id === docId));

  const approve = await server.raw('PATCH', `/api/admin/documents/${docId}`, {
    token: admin.token,
    body: { status: 'APPROVED', note: 'Verified' },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.status, 'APPROVED');

  // Approved document cannot be deleted by owner
  const delAttempt = await server.raw('DELETE', `/api/provider/documents/${docId}`, {
    token: pendingOwner.token,
  });
  assert.equal(delAttempt.status, 403);
});

test('customer saved centers, saved addresses, AI assistant guardrails, and booking reschedule work', async () => {
  const customer = await login(server, 'arjun@example.com');
  const owner = await login(server, 'owner@voltguru.in');

  const centers = await server.raw('GET', '/api/service-centers');
  const centerId = centers.data.centers[0].id as string;

  const saveCenter = await server.raw('POST', '/api/customer/saved-centers', {
    token: customer.token,
    body: { center_id: centerId },
  });
  assert.equal(saveCenter.status, 201);

  const savedAddr = await server.raw('POST', '/api/customer/saved-addresses', {
    token: customer.token,
    body: { label: 'Office', address: 'Cyber Towers, Madhapur', city: 'Hyderabad', pincode: '500081' },
  });
  assert.equal(savedAddr.status, 201);

  // Assistant safety guardrail for thermal/swelling keywords
  const hazardAsk = await server.raw('POST', '/api/assistant/ask', {
    token: customer.token,
    body: { question: 'My battery pack is swollen and feels hot with smoke' },
  });
  assert.equal(hazardAsk.status, 200);
  assert.equal(hazardAsk.data.safety_alert, true);
  assert.match(hazardAsk.data.answer, /112/);

  // Create a booking on a fresh vehicle and reschedule it
  const vRes = await server.raw('POST', '/api/vehicles', {
    token: customer.token,
    body: { category: 'car', brand: 'MG', model: 'ZS EV', registration_number: 'TS09RESCH1' },
  });
  assert.equal(vRes.status, 201);

  const bRes = await server.raw('POST', '/api/service-requests', {
    token: customer.token,
    body: {
      center_id: centerId,
      vehicle_id: vRes.data.id,
      service_type: 'Battery Health Inspection',
      preferred_date: futureDate(2),
      time_slot: '09:00 – 11:00',
    },
  });
  assert.equal(bRes.status, 201);
  const reqId = bRes.data.request.id as string;

  const resched = await server.raw('PATCH', `/api/service-requests/${reqId}/reschedule`, {
    token: customer.token,
    body: { preferred_date: futureDate(3), time_slot: '14:00 – 16:00', note: 'Shifted to afternoon' },
  });
  assert.equal(resched.status, 200);
  assert.equal(resched.data.request.preferred_date, futureDate(3));
  assert.ok(resched.data.history.some((h: any) => String(h.note).includes('Rescheduled')));

  // Branch transfer by center owner
  const branches = await server.raw('GET', '/api/provider/branches', { token: owner.token });
  assert.ok(branches.data.branches.length > 0);
  const branchId = branches.data.branches[0].id as string;
  const xfer = await server.raw('POST', `/api/center/requests/${reqId}/transfer`, {
    token: owner.token,
    body: { branch_id: branchId, note: 'Assigned to flagship bay' },
  });
  assert.equal(xfer.status, 200);
  assert.equal(xfer.data.request.branch_id, branchId);
});

test('inventory purchase ledger, technician respond/timer/availability, and admin system health work', async () => {
  const owner = await login(server, 'owner@voltguru.in');
  const tech = await login(server, 'tech@voltguru.in');
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);

  // Inventory purchase + movement log
  const inv = await server.raw('GET', '/api/center/inventory', { token: owner.token });
  const part = inv.data.inventory[0];
  const beforeQty = Number(part.quantity);

  const purchase = await server.raw('POST', '/api/center/inventory/purchases', {
    token: owner.token,
    body: { part_id: part.id, supplier_name: 'EV Parts India', quantity: 5, unit_cost: 1200 },
  });
  assert.equal(purchase.status, 201);

  const invAfter = await server.raw('GET', '/api/center/inventory', { token: owner.token });
  const updatedPart = invAfter.data.inventory.find((p: any) => p.id === part.id);
  assert.equal(Number(updatedPart.quantity), beforeQty + 5);

  const movs = await server.raw('GET', '/api/center/inventory/movements', { token: owner.token });
  assert.equal(movs.status, 200);
  assert.ok(movs.data.purchases.length >= 1);
  assert.ok(movs.data.movements.some((m: any) => m.reason === 'PURCHASE' && m.delta === 5));

  // Technician availability & timer
  const avail = await server.raw('PATCH', '/api/technician/availability', {
    token: tech.token,
    body: { availability: 'BUSY' },
  });
  assert.equal(avail.status, 200);
  assert.equal(avail.data.availability, 'BUSY');

  const jobs = await server.raw('GET', '/api/technician/jobs', { token: tech.token });
  const activeJob = jobs.data.jobs.find((j: any) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(j.request_status));
  if (activeJob) {
    const startT = await server.raw('POST', `/api/technician/jobs/${activeJob.id}/timer`, {
      token: tech.token,
      body: { action: 'START' },
    });
    assert.equal(startT.status, 200);
    const pauseT = await server.raw('POST', `/api/technician/jobs/${activeJob.id}/timer`, {
      token: tech.token,
      body: { action: 'PAUSE' },
    });
    assert.equal(pauseT.status, 200);
    assert.ok(pauseT.data.total_minutes >= 1);
  }

  // Admin system health & error logs
  const health = await server.raw('GET', '/api/admin/system-health', { token: admin.token });
  assert.equal(health.status, 200);
  assert.equal(health.data.api, 'ok');
  const errLogs = await server.raw('GET', '/api/admin/error-logs', { token: admin.token });
  assert.equal(errLogs.status, 200);
  assert.ok(Array.isArray(errLogs.data.logs));
});
