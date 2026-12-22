import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_PASSWORD, login, registerCustomer, setupTestApp, type TestServer } from './helpers.js';

let server: TestServer;

before(async () => {
  server = await setupTestApp('batteries');
});

after(async () => {
  await server.close();
});

test('vehicle ownership, unknown spec handling and CRUD lifecycle', async () => {
  const customer = await registerCustomer(server, 'battery.owner@example.com', 'Battery Owner');

  // Missing required fields are rejected with a validation error.
  const invalid = await server.raw('POST', '/api/vehicles', { token: customer.token, body: { brand: 'NoModel' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.error.code, 'VALIDATION_ERROR');

  // Unknown technical fields stay NULL - the backend never invents pack specs.
  const minimal = await server.raw('POST', '/api/vehicles', {
    token: customer.token,
    body: { category: 'two_wheeler', brand: 'Ola', model: 'S1 X', registration_number: 'ts 09 ab 1234' },
  });
  assert.equal(minimal.status, 201);
  const vehicle = minimal.data;
  assert.equal(vehicle.battery.chemistry, null);
  assert.equal(vehicle.battery.capacity_kwh, null);
  assert.equal(vehicle.battery.nominal_voltage, null);
  assert.equal(vehicle.battery.bms_type, null);
  assert.equal(vehicle.warranty, null);
  assert.equal(vehicle.latest_prediction, null);

  // Duplicate registration (case-insensitive) is blocked for the same owner.
  const dup = await server.raw('POST', '/api/vehicles', {
    token: customer.token,
    body: { category: 'two_wheeler', brand: 'Ola', model: 'S1 X', registration_number: 'TS 09 AB 1234' },
  });
  assert.equal(dup.status, 409);

  // Patch preserves unknown fields while updating what was provided.
  const patched = await server.raw('PATCH', `/api/vehicles/${vehicle.id}`, {
    token: customer.token,
    body: { model: 'S1 X Plus', battery_capacity_kwh: 4.5, notes: 'Added by test' },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.model, 'S1 X Plus');
  assert.equal(patched.data.battery.capacity_kwh, 4.5);
  assert.equal(patched.data.battery.chemistry, null);

  // Another customer cannot view, edit or delete this vehicle.
  const other = await registerCustomer(server, 'nosy.customer@example.com', 'Nosy Customer');
  assert.equal((await server.raw('GET', `/api/vehicles/${vehicle.id}`, { token: other.token })).status, 404);
  assert.equal((await server.raw('PATCH', `/api/vehicles/${vehicle.id}`, { token: other.token, body: { model: 'Hacked' } })).status, 404);
  assert.equal((await server.raw('DELETE', `/api/vehicles/${vehicle.id}`, { token: other.token })).status, 404);

  // Non-customers cannot create vehicles.
  const owner = await login(server, 'owner@voltguru.in');
  assert.equal(
    (await server.raw('POST', '/api/vehicles', { token: owner.token, body: { category: 'car', brand: 'X', model: 'Y', registration_number: 'TS00XX0001' } })).status,
    403,
  );

  // Owner can list and then delete their own vehicle.
  const list = await server.raw('GET', '/api/vehicles', { token: customer.token });
  assert.equal(list.status, 200);
  assert.equal(list.data.vehicles.length, 1);
  assert.equal((await server.raw('DELETE', `/api/vehicles/${vehicle.id}`, { token: customer.token })).status, 200);
  assert.deepEqual((await server.raw('GET', '/api/vehicles', { token: customer.token })).data.vehicles, []);
});

test('seeded customers only see their own vehicles and batteries', async () => {
  const arjun = await login(server, 'arjun@example.com');
  const priya = await login(server, 'priya@example.com');

  const arjunVehicles = await server.raw('GET', '/api/vehicles', { token: arjun.token });
  assert.equal(arjunVehicles.status, 200);
  assert.equal(arjunVehicles.data.vehicles.length, 2);
  const nexon = arjunVehicles.data.vehicles.find((v: any) => v.brand === 'Tata Motors');
  assert.ok(nexon);
  assert.equal(nexon.battery.chemistry, 'LFP');

  const priyaVehicles = await server.raw('GET', '/api/vehicles', { token: priya.token });
  assert.equal(priyaVehicles.data.vehicles.length, 2);
  assert.ok(priyaVehicles.data.vehicles.every((v: any) => v.owner_id === priya.user.id));

  // Priya cannot read Arjun's vehicle or battery health.
  assert.equal((await server.raw('GET', `/api/vehicles/${nexon.id}`, { token: priya.token })).status, 404);
  assert.equal((await server.raw('GET', `/api/batteries/${nexon.battery.id}/health`, { token: priya.token })).status, 404);
  assert.equal((await server.raw('POST', `/api/batteries/${nexon.battery.id}/simulate`, { token: priya.token, body: { scenario: 'normal' } })).status, 404);
  assert.equal((await server.raw('POST', '/api/ai/analyze', { token: priya.token, body: { battery_id: nexon.battery.id } })).status, 404);

  // Priya also cannot trigger a session using Arjun's vehicle.
  const station = await server.raw('GET', '/api/charging-stations');
  const station_ = station.data.stations.find((s: any) => s.chargers.some((c: any) => c.status === 'AVAILABLE'));
  const charger = station_.chargers.find((c: any) => c.status === 'AVAILABLE');
  const connector = charger.connectors.find((c: any) => c.status === 'AVAILABLE');
  const hijack = await server.raw('POST', '/api/charging-sessions', {
    token: priya.token,
    body: { charger_id: charger.id, connector_id: connector.id, vehicle_id: nexon.id, start_soc: 40 },
  });
  assert.equal(hijack.status, 404);
});

test('simulated readings run AI analysis, store a report and produce a PDF', async () => {
  const customer = await registerCustomer(server, 'sim.owner@example.com', 'Sim Owner');
  const vehicleRes = await server.raw('POST', '/api/vehicles', {
    token: customer.token,
    body: {
      category: 'car',
      brand: 'Demo Motors',
      model: 'Volt 40',
      registration_number: 'TS09 EV 4040',
      year: 2025,
      battery_chemistry: 'LFP',
      battery_capacity_kwh: 40,
      battery_nominal_voltage: 320,
      warranty_provider: 'Demo Warranty Co',
      warranty_start: '2025-01-01',
      warranty_end: '2030-01-01',
    },
  });
  assert.equal(vehicleRes.status, 201);
  const batteryId = vehicleRes.data.battery.id as string;

  // Invalid simulation scenario rejected.
  const badScenario = await server.raw('POST', `/api/batteries/${batteryId}/simulate`, { token: customer.token, body: { scenario: 'meltdown' } });
  assert.equal(badScenario.status, 400);

  // Normal scenario: stored as SIMULATED and analysed by the fallback engine (AI URL unreachable in tests).
  const normal = await server.raw('POST', `/api/batteries/${batteryId}/simulate`, { token: customer.token, body: { scenario: 'normal' } });
  assert.equal(normal.status, 201);
  assert.equal(normal.data.reading.source, 'SIMULATED');
  assert.equal(normal.data.engine, 'node_fallback');
  assert.equal(normal.data.prediction.model_version, 'evcare-soh-fallback-v1.0');
  assert.equal(normal.data.prediction.data_source, 'SIMULATED');
  assert.ok(['low', 'moderate'].includes(normal.data.prediction.risk_level));
  assert.ok(normal.data.prediction.soh_estimate > 70 && normal.data.prediction.soh_estimate <= 100);
  assert.ok(normal.data.report?.id, 'report should be generated');
  assert.match(normal.data.disclaimer, /synthetic|simulat|not a certified/i);

  // Hot scenario triggers high-temperature anomaly + safety phrasing, never claiming a certified diagnosis.
  const hot = await server.raw('POST', `/api/batteries/${batteryId}/simulate`, { token: customer.token, body: { scenario: 'hot' } });
  assert.equal(hot.status, 201);
  assert.equal(hot.data.reading.source, 'SIMULATED');
  assert.ok(hot.data.reading.temperature >= 60);
  assert.equal(hot.data.prediction.is_anomaly, true);
  assert.ok(['high', 'critical'].includes(hot.data.prediction.risk_level));
  assert.ok(hot.data.prediction.recommendation_priority);
  const hotText = JSON.stringify(hot.data.prediction) + JSON.stringify(hot.data.report);
  assert.match(hotText, /temperature/i);
  assert.match(hotText, /not a certified|AI-assisted/i);

  // Imbalance scenario flags cell voltage imbalance.
  const imbalance = await server.raw('POST', `/api/batteries/${batteryId}/simulate`, { token: customer.token, body: { scenario: 'imbalance' } });
  assert.equal(imbalance.status, 201);
  assert.equal(imbalance.data.prediction.is_anomaly, true);
  assert.match(JSON.stringify(imbalance.data.prediction), /imbalance/i);

  // Explicit AI analysis creates a fresh prediction that references the latest reading.
  const analyzed = await server.raw('POST', '/api/ai/analyze', { token: customer.token, body: { battery_id: batteryId } });
  assert.equal(analyzed.status, 201);
  assert.ok(analyzed.data.prediction.id);
  assert.ok(analyzed.data.report.id);
  assert.equal(analyzed.data.engine, 'node_fallback');

  // Predictions, health and insights endpoints.
  const predictions = await server.raw('GET', `/api/batteries/${batteryId}/predictions`, { token: customer.token });
  assert.equal(predictions.status, 200);
  assert.ok(predictions.data.predictions.length >= 4);
  const health = await server.raw('GET', `/api/batteries/${batteryId}/health`, { token: customer.token });
  assert.equal(health.status, 200);
  assert.equal(health.data.latest_reading.source, 'SIMULATED');
  assert.equal(health.data.battery.capacity_kwh, 40);
  assert.ok(health.data.warranty, 'warranty should be returned');
  assert.ok(health.data.summary.reading_count >= 3);
  const insights = await server.raw('GET', `/api/batteries/${batteryId}/ai-insights`, { token: customer.token });
  assert.equal(insights.status, 200);
  assert.ok(insights.data.model_info.model_version);

  // Reports list + detail + PDF.
  const reports = await server.raw('GET', `/api/batteries/${batteryId}/reports`, { token: customer.token });
  assert.equal(reports.status, 200);
  assert.ok(reports.data.reports.length >= 4);
  const reportId = reports.data.reports[0].id as string;
  const detail = await server.raw('GET', `/api/reports/${reportId}`, { token: customer.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.report.id, reportId);
  assert.ok(detail.data.prediction, 'report should include prediction snapshot');
  const pdf = await server.raw('GET', `/api/reports/${reportId}/pdf`, { token: customer.token });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('content-type') ?? '', /application\/pdf/);
  assert.equal(pdf.buffer.subarray(0, 5).toString('latin1'), '%PDF-');

  // Another customer cannot read the report or its PDF.
  const other = await login(server, 'priya@example.com');
  assert.equal((await server.raw('GET', `/api/reports/${reportId}`, { token: other.token })).status, 404);
  assert.equal((await server.raw('GET', `/api/reports/${reportId}/pdf`, { token: other.token })).status, 404);

  // A super admin / centre owner can verify the report; a customer cannot.
  assert.equal((await server.raw('POST', `/api/reports/${reportId}/verify`, { token: customer.token })).status, 403);
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);
  const verified = await server.raw('POST', `/api/reports/${reportId}/verify`, { token: admin.token });
  assert.equal(verified.status, 200);
  assert.equal(verified.data.verified_by_name, 'Platform Admin');
  const afterVerify = await server.raw('GET', `/api/reports/${reportId}`, { token: customer.token });
  assert.ok(afterVerify.data.report.verified_at);
});

test('manual readings are restricted to clinical roles and validated; technician flow links to booked vehicles', async () => {
  const customer = await login(server, 'arjun@example.com');
  const vehicles = await server.raw('GET', '/api/vehicles', { token: customer.token });
  const nexon = vehicles.data.vehicles.find((v: any) => v.brand === 'Tata Motors');
  const batteryId = nexon.battery.id as string;

  // Customers cannot record technician-grade readings directly.
  const asCustomer = await server.raw('POST', `/api/batteries/${batteryId}/readings`, {
    token: customer.token,
    body: { source: 'TEST_DEVICE', soh: 88, soc: 55, voltage: 330, temperature: 34 },
  });
  assert.equal(asCustomer.status, 403);

  // Invalid source rejected.
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);
  const invalidSource = await server.raw('POST', `/api/batteries/${batteryId}/readings`, {
    token: admin.token,
    body: { source: 'MADE_UP', soh: 88, soc: 55, voltage: 330, temperature: 34 },
  });
  assert.equal(invalidSource.status, 400);

  // Required fields enforced.
  const missing = await server.raw('POST', `/api/batteries/${batteryId}/readings`, {
    token: admin.token,
    body: { source: 'TEST_DEVICE', soh: 88 },
  });
  assert.equal(missing.status, 400);

  // A technician from a centre not linked to the vehicle gets 404.
  const otherTech = await login(server, 'tech@ecovolt.in');
  const notLinked = await server.raw('POST', `/api/batteries/${batteryId}/readings`, {
    token: otherTech.token,
    body: { source: 'TEST_DEVICE', soh: 88, soc: 55, voltage: 330, temperature: 34 },
  });
  assert.equal(notLinked.status, 404);

  // Admin can record a validated reading and gets an automatic prediction + report.
  const ok = await server.raw('POST', `/api/batteries/${batteryId}/readings`, {
    token: admin.token,
    body: { source: 'TEST_DEVICE', soh: 87.5, soc: 54, voltage: 330.2, current: 12.5, temperature: 35.4, cycle_count: 410, cell_voltage_min: 3.28, cell_voltage_max: 3.31 },
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.reading.source, 'TEST_DEVICE');
  assert.equal(ok.data.reading.soh, 87.5);
  assert.ok(ok.data.prediction.id);
  assert.equal(ok.data.prediction.risk_level !== undefined, true);

  // Out-of-range temperature rejected.
  const outOfRange = await server.raw('POST', `/api/batteries/${batteryId}/readings`, {
    token: admin.token,
    body: { source: 'TEST_DEVICE', soh: 88, soc: 55, voltage: 330, temperature: 500 },
  });
  assert.equal(outOfRange.status, 400);

  // Future timestamp rejected.
  const future = await server.raw('POST', `/api/batteries/${batteryId}/readings`, {
    token: admin.token,
    body: { source: 'TEST_DEVICE', soh: 88, soc: 55, voltage: 330, temperature: 34, recorded_at: new Date(Date.now() + 3600_000).toISOString() },
  });
  assert.equal(future.status, 400);
});
