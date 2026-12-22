import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_PASSWORD,
  customerWithVehicle,
  futureDate,
  login,
  registerCustomer,
  setupTestApp,
  type TestServer,
} from './helpers.js';

let server: TestServer;
let centerVoltguru: any;
let centerEcovolt: any;
let serviceType: string;
let timeSlot: string;

before(async () => {
  server = await setupTestApp('workflow');
  const catalog = await server.raw('GET', '/api/catalog');
  serviceType = catalog.data.service_catalog[0].name;
  timeSlot = catalog.data.time_slots[0];
  const centers = await server.raw('GET', '/api/service-centers');
  centerVoltguru = centers.data.centers.find((c: any) => c.org_name.includes('VoltGuru'));
  centerEcovolt = centers.data.centers.find((c: any) => c.org_name.includes('EcoVolt'));
  assert.ok(centerVoltguru && centerEcovolt, 'seeded approved centers should be listed');
});

after(async () => {
  await server.close();
});

function bookingBody(vehicleId: string, centerId: string, overrides: Record<string, unknown> = {}) {
  return {
    center_id: centerId,
    vehicle_id: vehicleId,
    service_type: serviceType,
    description: 'Battery drains faster on inclines; please inspect.',
    preferred_date: futureDate(4),
    time_slot: timeSlot,
    ...overrides,
  };
}

test('full service lifecycle: booking -> confirmation -> assignment -> diagnosis -> approval -> repair -> completion -> invoice -> simulated payment -> review', async () => {
  const me = await customerWithVehicle(server, { email: 'lifecycle@example.com', reg: 'TS09 LC 1001' });
  const owner = await login(server, 'owner@voltguru.in');
  const team = await server.raw('GET', '/api/center/technicians', { token: owner.token });
  const suresh = team.data.technicians.find((t: any) => t.name === 'Suresh Patil');
  const kavita = team.data.technicians.find((t: any) => t.name === 'Kavita Rao');
  const manish = (await server.raw('GET', '/api/center/technicians', { token: (await login(server, 'owner@ecovolt.in')).token })).data.technicians[0];
  assert.ok(suresh && kavita && manish);

  // Validation failures.
  assert.equal((await server.raw('POST', '/api/service-requests', { token: me.token, body: bookingBody(me.vehicleId, centerVoltguru.id, { preferred_date: '2020-01-01' }) })).status, 400);
  assert.equal((await server.raw('POST', '/api/service-requests', { token: me.token, body: bookingBody(me.vehicleId, centerVoltguru.id, { time_slot: '03:00 AM' }) })).status, 400);
  assert.equal((await server.raw('POST', '/api/service-requests', { token: me.token, body: bookingBody(me.vehicleId, centerVoltguru.id, { service_type: 'Free Engine Swap' }) })).status, 400);
  assert.equal((await server.raw('POST', '/api/service-requests', { token: owner.token, body: bookingBody(me.vehicleId, centerVoltguru.id) })).status, 403);

  // Create booking.
  const created = await server.raw('POST', '/api/service-requests', { token: me.token, body: bookingBody(me.vehicleId, centerVoltguru.id) });
  assert.equal(created.status, 201);
  const requestId = created.data.request.id as string;
  assert.equal(created.data.request.status, 'PENDING');
  assert.equal(created.data.request.estimated_cost, 499);
  assert.equal(created.data.history.length, 1);
  const jobCardId0 = created.data.job?.id;

  // One active request per vehicle.
  const second = await server.raw('POST', '/api/service-requests', { token: me.token, body: bookingBody(me.vehicleId, centerVoltguru.id) });
  assert.equal(second.status, 409);

  // Other customers cannot see or act on the request.
  const stranger = await registerCustomer(server, 'stranger.workflow@example.com');
  assert.equal((await server.raw('GET', `/api/service-requests/${requestId}`, { token: stranger.token })).status, 404);
  assert.equal((await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: stranger.token, body: { status: 'CANCELLED' } })).status, 404);
  assert.equal((await server.raw('POST', `/api/service-requests/${requestId}/review`, { token: stranger.token, body: { rating: 5, comment: 'Not mine' } })).status, 404);

  // Customer cannot confirm their own booking.
  const selfConfirm = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: me.token, body: { status: 'CONFIRMED' } });
  assert.equal(selfConfirm.status, 403);

  // Centre isolation: EcoVolt cannot list, read or transition a VoltGuru request.
  const ownerEco = await login(server, 'owner@ecovolt.in');
  const ecoList = await server.raw('GET', '/api/service-requests', { token: ownerEco.token });
  assert.ok(!ecoList.data.requests.some((r: any) => r.id === requestId));
  assert.equal((await server.raw('GET', `/api/service-requests/${requestId}`, { token: ownerEco.token })).status, 404);
  assert.equal((await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: ownerEco.token, body: { status: 'CONFIRMED' } })).status, 404);
  assert.equal((await server.raw('POST', `/api/service-requests/${requestId}/assign`, { token: ownerEco.token, body: { technician_id: manish.id } })).status, 404);

  // VoltGuru confirms -> vehicle received.
  const confirmed = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: owner.token, body: { status: 'CONFIRMED', note: 'Slot confirmed' } });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.request.status, 'CONFIRMED');
  // Cannot skip workflow stages.
  const skip = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: owner.token, body: { status: 'COMPLETED' } });
  assert.equal(skip.status, 409);
  const received = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: owner.token, body: { status: 'VEHICLE_RECEIVED' } });
  assert.equal(received.status, 200);
  assert.equal(received.data.request.status, 'VEHICLE_RECEIVED');

  // Assignment: foreign technician rejected; own technician creates job card and moves to INSPECTION.
  assert.equal((await server.raw('POST', `/api/service-requests/${requestId}/assign`, { token: owner.token, body: { technician_id: manish.id } })).status, 400);
  const assigned = await server.raw('POST', `/api/service-requests/${requestId}/assign`, { token: owner.token, body: { technician_id: suresh.id, note: 'Battery specialist' } });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.data.request.status, 'INSPECTION');
  assert.ok(assigned.data.job?.id);
  const jobCardId = assigned.data.job.id as string;
  assert.ok(!jobCardId0 || jobCardId === jobCardId0);
  assert.equal(assigned.data.job.technician_name, 'Suresh Patil');

  // A different technician in the same centre cannot see another technician's job.
  const kavitaLogin = await login(server, 'kavita@voltguru.in');
  assert.equal((await server.raw('GET', `/api/technician/jobs/${jobCardId}`, { token: kavitaLogin.token })).status, 404);
  assert.equal((await server.raw('PATCH', `/api/technician/jobs/${jobCardId}`, { token: kavitaLogin.token, body: { diagnosis: 'Nope' } })).status, 404);

  // Technician records inspection notes, checklist, diagnosis and photo.
  const tech = await login(server, 'tech@voltguru.in');
  const jobView = await server.raw('GET', `/api/technician/jobs/${jobCardId}`, { token: tech.token });
  assert.equal(jobView.status, 200);
  assert.equal(jobView.data.invoice, null, 'technician view never exposes billing');
  assert.equal(jobView.data.payment, null);

  const updated = await server.raw('PATCH', `/api/technician/jobs/${jobCardId}`, {
    token: tech.token,
    body: {
      checklist: [
        { id: 'c1', label: 'Pack voltage check', checked: true },
        { id: 'c2', label: 'Cell balance check', checked: true, note: 'Delta 22 mV' },
      ],
      inspection_notes: 'Pack inspected; cell delta acceptable, one weak module suspected.',
      diagnosis: 'Module 4 has elevated internal resistance causing faster drain under load.',
      photos: ['/uploads/demo-inspection-1.jpg'],
    },
  });
  assert.equal(updated.status, 200);

  // Technician records an additional TEST_DEVICE reading for the customer's battery (linked via booking).
  const reading = await server.raw('POST', `/api/batteries/${me.batteryId}/readings`, {
    token: tech.token,
    body: { source: 'TEST_DEVICE', soh: 86.4, soc: 58, voltage: 329.8, current: 18.2, temperature: 36.1, cycle_count: 220, cell_voltage_min: 3.27, cell_voltage_max: 3.30 },
  });
  assert.equal(reading.status, 201);
  assert.equal(reading.data.reading.source, 'TEST_DEVICE');

  // Cannot complete diagnosis before notes? (we have notes, so allowed). Technician can move to DIAGNOSIS_COMPLETED.
  const diagnosed = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: tech.token, body: { status: 'DIAGNOSIS_COMPLETED', note: 'Diagnosis shared with customer' } });
  assert.equal(diagnosed.status, 200);
  assert.equal(diagnosed.data.request.status, 'DIAGNOSIS_COMPLETED');
  assert.deepEqual(diagnosed.data.allowed_transitions.sort(), ['CANCELLED', 'REPAIR_APPROVED']);

  // Technician cannot approve on the customer's behalf or jump ahead.
  assert.equal((await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: tech.token, body: { status: 'REPAIR_APPROVED' } })).status, 403);
  assert.equal((await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: tech.token, body: { status: 'REPAIR_IN_PROGRESS' } })).status, 409);

  // Customer approves repair.
  const approved = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: me.token, body: { status: 'REPAIR_APPROVED', note: 'Approved – please replace the weak module' } });
  assert.equal(approved.status, 200);
  assert.equal(approved.data.request.status, 'REPAIR_APPROVED');

  // Owner starts repair, adds repair record and adds spare-part stock.
  const inProgress = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: owner.token, body: { status: 'REPAIR_IN_PROGRESS' } });
  assert.equal(inProgress.status, 200);
  const repair = await server.raw('POST', `/api/center/job-cards/${jobCardId}/repairs`, {
    token: owner.token,
    body: { repair_type: 'Module replacement', description: 'Replaced weak module 4 and balanced pack.', parts_used: ['Cell Balancing Harness'], cost: 1200 },
  });
  assert.equal(repair.status, 201);
  assert.equal(repair.data.cost, 1200);

  // Technician requests a spare part; owner fulfils it and stock decrements.
  const inventoryBefore = await server.raw('GET', '/api/center/inventory', { token: owner.token });
  const harnessBefore = inventoryBefore.data.inventory.find((p: any) => p.name === 'Cell Balancing Harness');
  assert.ok(harnessBefore && harnessBefore.quantity >= 2);
  const partReq = await server.raw('POST', `/api/technician/jobs/${jobCardId}/spare-requests`, { token: tech.token, body: { part_name: 'Cell Balancing Harness', quantity: 2, notes: 'For pack balancing' } });
  assert.equal(partReq.status, 201);
  const fulfilled = await server.raw('PATCH', `/api/center/spare-part-requests/${partReq.data.id}`, { token: owner.token, body: { status: 'FULFILLED' } });
  assert.equal(fulfilled.status, 200);
  assert.equal(fulfilled.data.status, 'FULFILLED');
  const inventoryAfter = await server.raw('GET', '/api/center/inventory', { token: owner.token });
  assert.equal(inventoryAfter.data.inventory.find((p: any) => p.name === 'Cell Balancing Harness').quantity, harnessBefore.quantity - 2);
  // Re-processing the same request conflicts.
  assert.equal((await server.raw('PATCH', `/api/center/spare-part-requests/${partReq.data.id}`, { token: owner.token, body: { status: 'REJECTED' } })).status, 409);
  // EcoVolt cannot fulfil VoltGuru's spare part request.
  assert.equal((await server.raw('PATCH', `/api/center/spare-part-requests/${partReq.data.id}`, { token: ownerEco.token, body: { status: 'REJECTED' } })).status, 404);

  // Technician repair notes + final report.
  const notes = await server.raw('PATCH', `/api/technician/jobs/${jobCardId}`, { token: tech.token, body: { repair_notes: 'Module 4 replaced; pack re-balanced and capacity test passed.' } });
  assert.equal(notes.status, 200);
  const shortReport = await server.raw('POST', `/api/technician/jobs/${jobCardId}/final-report`, { token: tech.token, body: { final_report: 'Too short' } });
  assert.equal(shortReport.status, 400);
  const report = await server.raw('POST', `/api/technician/jobs/${jobCardId}/final-report`, {
    token: tech.token,
    body: { final_report: 'Final post-repair inspection: pack imbalance resolved (delta 14 mV), insulation OK, capacity test at 87% SOH, vehicle road tested for 6 km with normal temperature.' },
  });
  assert.equal(report.status, 200);

  // QUALITY_CHECK then COMPLETED; auto invoice generated at completion with final cost + 18% illustrative tax.
  const qc = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: owner.token, body: { status: 'QUALITY_CHECK' } });
  assert.equal(qc.status, 200);
  const completed = await server.raw('PATCH', `/api/service-requests/${requestId}/status`, { token: owner.token, body: { status: 'COMPLETED', final_cost: 1499, note: 'Delivered to customer' } });
  assert.equal(completed.status, 200);
  assert.equal(completed.data.request.status, 'COMPLETED');
  assert.ok(completed.data.invoice, 'invoice should be auto-generated on completion');
  const invoice = completed.data.invoice;
  assert.equal(invoice.category, 'SERVICE');
  assert.equal(invoice.subtotal, 1499);
  assert.equal(invoice.tax, 269.82);
  assert.equal(invoice.total, 1768.82);
  assert.equal(invoice.status, 'PENDING');
  assert.ok(completed.data.payment, 'pending payment record should exist');
  assert.equal(completed.data.payment.status, 'PENDING');
  assert.equal(completed.data.payment.gateway, 'SIMULATED');
  assert.equal(completed.data.job.status, 'COMPLETED');
  assert.ok(completed.data.job.completed_at);
  const finalHistory = completed.data.history.map((h: any) => h.status);
  assert.deepEqual(finalHistory, [
    'PENDING',
    'CONFIRMED',
    'VEHICLE_RECEIVED',
    'INSPECTION',
    'DIAGNOSIS_COMPLETED',
    'REPAIR_APPROVED',
    'REPAIR_IN_PROGRESS',
    'QUALITY_CHECK',
    'COMPLETED',
  ]);

  // Review: only after completion, only once, rating validated.
  assert.equal((await server.raw('POST', `/api/service-requests/${requestId}/review`, { token: me.token, body: { rating: 6, comment: 'Invalid rating' } })).status, 400);
  const review = await server.raw('POST', `/api/service-requests/${requestId}/review`, { token: me.token, body: { rating: 5, comment: 'Clear diagnosis, quick module replacement and the pack feels healthy again.' } });
  assert.equal(review.status, 201);
  assert.equal((await server.raw('POST', `/api/service-requests/${requestId}/review`, { token: me.token, body: { rating: 4, comment: 'Second review' } })).status, 409);

  // Payment via simulated gateway.
  const pay = await server.raw('POST', '/api/payments/create', { token: me.token, body: { invoice_id: invoice.id, method: 'UPI' } });
  assert.equal(pay.status, 200);
  assert.equal(pay.data.simulated, true);
  assert.equal(pay.data.payment.status, 'PAID');
  assert.equal(pay.data.payment.gateway, 'SIMULATED');
  assert.match(pay.data.payment.reference, /^SIM-/);
  assert.equal(pay.data.invoice.status, 'PAID');
  // Paying the same invoice twice conflicts.
  assert.equal((await server.raw('POST', '/api/payments/create', { token: me.token, body: { invoice_id: invoice.id, method: 'Card' } })).status, 409);
  // Another customer cannot pay or download a receipt for this payment.
  const strangerPay = await server.raw('POST', '/api/payments/create', { token: stranger.token, body: { invoice_id: invoice.id, method: 'UPI' } });
  assert.equal(strangerPay.status, 404);
  const receipt = await server.raw('GET', `/api/payments/${pay.data.payment.id}/receipt`, { token: me.token });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.buffer.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.equal((await server.raw('GET', `/api/payments/${pay.data.payment.id}/receipt`, { token: stranger.token })).status, 404);
  // Customer cannot self-refund.
  assert.equal((await server.raw('POST', `/api/payments/${pay.data.payment.id}/refund`, { token: me.token, body: {} })).status, 403);

  // Admin refund marks payment + invoice REFUNDED (simulated).
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);
  const refund = await server.raw('POST', `/api/payments/${pay.data.payment.id}/refund`, { token: admin.token, body: { reason: 'Goodwill refund test' } });
  assert.equal(refund.status, 200);
  assert.equal(refund.data.payment.status, 'REFUNDED');
  const afterRefund = await server.raw('GET', `/api/service-requests/${requestId}`, { token: me.token });
  assert.equal(afterRefund.data.invoice.status, 'REFUNDED');
  assert.equal(afterRefund.data.payment.status, 'REFUNDED');
  assert.equal((await server.raw('POST', `/api/payments/${pay.data.payment.id}/refund`, { token: admin.token, body: {} })).status, 409);

  // Customer payment listing only includes their own records.
  const myPayments = await server.raw('GET', '/api/payments', { token: me.token });
  assert.equal(myPayments.status, 200);
  assert.ok(myPayments.data.payments.some((p: any) => p.id === pay.data.payment.id));
  assert.ok(myPayments.data.invoices.some((i: any) => i.id === invoice.id));

  // Customer notifications were generated across the workflow.
  const notifs = await server.raw('GET', '/api/notifications', { token: me.token });
  assert.equal(notifs.status, 200);
  assert.ok(notifs.data.notifications.length >= 6);
  const unread = notifs.data.unread_count as number;
  assert.ok(unread >= 1);
  const firstId = notifs.data.notifications[0].id;
  await server.raw('PATCH', `/api/notifications/${firstId}/read`, { token: me.token });
  const afterRead = await server.raw('GET', '/api/notifications', { token: me.token });
  assert.equal(afterRead.data.unread_count, unread - 1);
});

test('customer cancellation, rejection and re-booking rules', async () => {
  const me = await customerWithVehicle(server, { email: 'cancel@example.com', reg: 'TS09 CN 2002' });
  const owner = await login(server, 'owner@voltguru.in');

  const first = await server.raw('POST', '/api/service-requests', { token: me.token, body: bookingBody(me.vehicleId, centerVoltguru.id) });
  assert.equal(first.status, 201);
  const firstId = first.data.request.id;
  // Customer can cancel while PENDING.
  const cancel = await server.raw('PATCH', `/api/service-requests/${firstId}/status`, { token: me.token, body: { status: 'CANCELLED', note: 'Plans changed' } });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.data.request.status, 'CANCELLED');
  // Cancelling again is blocked (customer no longer has an allowed transition).
  assert.equal((await server.raw('PATCH', `/api/service-requests/${firstId}/status`, { token: me.token, body: { status: 'CANCELLED' } })).status, 403);

  // The vehicle can be booked again after cancellation.
  const rebook = await server.raw('POST', '/api/service-requests', { token: me.token, body: bookingBody(me.vehicleId, centerEcovolt.id) });
  assert.equal(rebook.status, 201);
  const rebookId = rebook.data.request.id;
  // Customer cannot cancel after the centre has marked the vehicle received.
  const ownerEco = await login(server, 'owner@ecovolt.in');
  await server.raw('PATCH', `/api/service-requests/${rebookId}/status`, { token: ownerEco.token, body: { status: 'CONFIRMED' } });
  await server.raw('PATCH', `/api/service-requests/${rebookId}/status`, { token: ownerEco.token, body: { status: 'VEHICLE_RECEIVED' } });
  const lateCancel = await server.raw('PATCH', `/api/service-requests/${rebookId}/status`, { token: me.token, body: { status: 'CANCELLED' } });
  assert.equal(lateCancel.status, 403);

  // Active request blocks vehicle deletion.
  assert.equal((await server.raw('DELETE', `/api/vehicles/${me.vehicleId}`, { token: me.token })).status, 409);

  // Reject flow on a second vehicle.
  const other = await customerWithVehicle(server, { email: 'reject@example.com', reg: 'TS09 RJ 3003' });
  const req = await server.raw('POST', '/api/service-requests', { token: other.token, body: bookingBody(other.vehicleId, centerVoltguru.id) });
  const reject = await server.raw('PATCH', `/api/service-requests/${req.data.request.id}/status`, { token: owner.token, body: { status: 'REJECTED', note: 'No battery-certified technician available on that date' } });
  assert.equal(reject.status, 200);
  assert.equal(reject.data.request.status, 'REJECTED');
  // After a terminal status the vehicle is free to book again.
  const rebookAfterReject = await server.raw('POST', '/api/service-requests', { token: other.token, body: bookingBody(other.vehicleId, centerVoltguru.id) });
  assert.equal(rebookAfterReject.status, 201);
});

test('centre workspace read endpoints work for an approved owner and reject other roles', async () => {
  const owner = await login(server, 'owner@voltguru.in');
  for (const path of [
    '/api/center/overview',
    '/api/center/job-cards',
    '/api/center/technicians',
    '/api/center/diagnostics',
    '/api/center/repairs',
    '/api/center/inventory',
    '/api/center/warranties',
    '/api/center/customers',
    '/api/center/invoices',
    '/api/center/reports',
    '/api/center/settings',
  ]) {
    const res = await server.raw('GET', path, { token: owner.token });
    assert.equal(res.status, 200, `${path} should be readable by centre owner`);
  }
  const overview = await server.raw('GET', '/api/center/overview', { token: owner.token });
  assert.equal(overview.data.organization.name, 'VoltGuru EV Care');
  assert.ok(overview.data.overview.completed_requests >= 1);
  const settings = await server.raw('GET', '/api/center/settings', { token: owner.token });
  assert.equal(settings.data.organization.name, 'VoltGuru EV Care');

  // Technician overview lists only their assigned jobs.
  const tech = await login(server, 'tech@voltguru.in');
  const techOverview = await server.raw('GET', '/api/technician/overview', { token: tech.token });
  assert.equal(techOverview.status, 200);
  assert.ok(techOverview.data.jobs.length >= 1);
  assert.ok(techOverview.data.jobs.every((j: any) => typeof j.reference === 'string'));
  // Technicians cannot read the centre workspace or payments.
  assert.equal((await server.raw('GET', '/api/center/overview', { token: tech.token })).status, 403);
  assert.equal((await server.raw('GET', '/api/payments', { token: tech.token })).status, 403);
});
