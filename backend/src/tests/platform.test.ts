import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_PASSWORD,
  customerWithVehicle,
  login,
  registerCustomer,
  setupTestApp,
  type TestServer,
} from './helpers.js';

let server: TestServer;

before(async () => {
  server = await setupTestApp('platform');
});

after(async () => {
  await server.close();
});

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function publicStations() {
  return (await server.raw('GET', '/api/charging-stations')).data.stations as any[];
}

function findFreeCharger(stations: any[], excludeStationId?: string) {
  for (const station of stations) {
    if (excludeStationId && station.id === excludeStationId) continue;
    for (const charger of station.chargers) {
      if (charger.status !== 'AVAILABLE') continue;
      const connector = charger.connectors.find((c: any) => c.status === 'AVAILABLE');
      if (connector) return { station, charger, connector };
    }
  }
  return null;
}

test('simulated charging session lifecycle: start, stop, invoice, payment, cancel, access isolation', async () => {
  const customer = await customerWithVehicle(server, {
    email: 'charger.customer@example.com',
    category: 'two_wheeler',
    brand: 'Ather',
    model: 'Rizta',
    reg: 'TS09 CH 5005',
    capacityKwh: 3.5,
    nominalVoltage: 51.2,
  });
  const priya = await login(server, 'priya@example.com');
  const opChargehub = await login(server, 'operator@chargehub.in');
  const opEcocharge = await login(server, 'operator@ecocharge.in');

  const stations = await publicStations();
  assert.ok(!stations.some((s: any) => s.org_name?.includes('VoltPulse')), 'pending operator stations must stay hidden');
  const slot = findFreeCharger(stations);
  assert.ok(slot, 'expected at least one available charger in seed');
  const { station, charger, connector } = slot;

  // Validation: SOC bounds and wrong connector.
  const badSoc = await server.raw('POST', '/api/charging-sessions', {
    token: customer.token,
    body: { charger_id: charger.id, connector_id: connector.id, vehicle_id: customer.vehicleId, start_soc: 99 },
  });
  assert.equal(badSoc.status, 400);
  const otherChargerConnector = stations
    .flatMap((s: any) => s.chargers)
    .find((c: any) => c.id !== charger.id && c.connectors.length)?.connectors[0];
  const badConnector = await server.raw('POST', '/api/charging-sessions', {
    token: customer.token,
    body: { charger_id: charger.id, connector_id: otherChargerConnector.id, vehicle_id: customer.vehicleId, start_soc: 40 },
  });
  assert.equal(badConnector.status, 400);

  // Start.
  const started = await server.raw('POST', '/api/charging-sessions', {
    token: customer.token,
    body: { charger_id: charger.id, connector_id: connector.id, vehicle_id: customer.vehicleId, start_soc: 40 },
  });
  assert.equal(started.status, 201);
  const sessionId = started.data.id as string;
  assert.equal(started.data.status, 'CHARGING');
  assert.equal(started.data.mode, 'SIMULATED');
  assert.equal(started.data.station_name, station.name);
  assert.equal(started.data.charger_name, charger.name);
  assert.ok(started.data.live, 'active session should expose live simulated estimates');

  // Connector and charger reflect the active session publicly and for the operator.
  const afterStart = await publicStations();
  const startedStation = afterStart.find((s: any) => s.id === station.id);
  const startedCharger = startedStation.chargers.find((c: any) => c.id === charger.id);
  assert.equal(startedCharger.status, 'CHARGING');
  assert.equal(startedCharger.connectors.find((c: any) => c.id === connector.id).status, 'IN_USE');

  // One active session per customer.
  const secondStart = await server.raw('POST', '/api/charging-sessions', {
    token: customer.token,
    body: { charger_id: charger.id, connector_id: connector.id, vehicle_id: customer.vehicleId, start_soc: 40 },
  });
  assert.equal(secondStart.status, 409);

  // Privacy: other customers cannot see/stop/cancel the session.
  assert.equal((await server.raw('GET', `/api/charging-sessions/${sessionId}`, { token: priya.token })).status, 404);
  assert.equal((await server.raw('POST', `/api/charging-sessions/${sessionId}/stop`, { token: priya.token, body: {} })).status, 404);
  assert.equal((await server.raw('POST', `/api/charging-sessions/${sessionId}/cancel`, { token: priya.token, body: {} })).status, 404);
  // Customers cannot start sessions through operator endpoints.
  assert.equal((await server.raw('GET', '/api/operator/overview', { token: customer.token })).status, 403);
  // Another operator cannot view or stop a session that belongs to a different operator.
  const owningOp = station.org_name.includes('EcoCharge') ? opEcocharge : opChargehub;
  const otherOp = owningOp === opEcocharge ? opChargehub : opEcocharge;
  assert.equal((await server.raw('GET', `/api/charging-sessions/${sessionId}`, { token: otherOp.token })).status, 404);
  assert.equal((await server.raw('POST', `/api/charging-sessions/${sessionId}/stop`, { token: otherOp.token, body: {} })).status, 404);
  // The owning operator can view the session.
  assert.equal((await server.raw('GET', `/api/charging-sessions/${sessionId}`, { token: owningOp.token })).status, 200);

  // Operator cannot put a charger under maintenance while a session is active.
  const blockMaintenance = await server.raw('PATCH', `/api/operator/chargers/${charger.id}`, { token: owningOp.token, body: { status: 'MAINTENANCE' } });
  assert.equal(blockMaintenance.status, 409);

  // Stop with a simulated duration: energy capped by usable capacity headroom.
  const stopped = await server.raw('POST', `/api/charging-sessions/${sessionId}/stop`, { token: customer.token, body: { simulate_minutes: 30 } });
  assert.equal(stopped.status, 200);
  assert.equal(stopped.data.status, 'COMPLETED');
  assert.equal(stopped.data.simulated, true);
  assert.equal(stopped.data.energy_kwh, 1.75);
  assert.equal(stopped.data.end_soc, 90);
  assert.equal(stopped.data.simulated_minutes, 30);
  assert.equal(stopped.data.summary.energy_kwh, 1.75);
  assert.equal(stopped.data.summary.tax, round2(stopped.data.summary.subtotal * 0.18));
  assert.ok(stopped.data.invoice, 'charging invoice should be generated');
  assert.equal(stopped.data.invoice.category, 'CHARGING');
  assert.equal(stopped.data.invoice.status, 'PENDING');
  assert.equal(stopped.data.invoice.subtotal, stopped.data.summary.subtotal);
  assert.equal(stopped.data.invoice.total, stopped.data.summary.total);
  assert.equal(stopped.data.invoice.id, stopped.data.invoice_id);
  assert.equal(stopped.data.amount, stopped.data.invoice.total);
  assert.ok(stopped.data.payment, 'pending simulated payment should exist');
  assert.equal(stopped.data.payment.status, 'PENDING');
  assert.equal(stopped.data.payment.gateway, 'SIMULATED');
  assert.match(stopped.data.invoice.description, /simulated/i);
  assert.equal(stopped.data.summary.subtotal, round2(1.75 * stopped.data.unit_price));

  // Charger and connector are free again.
  const afterStop = await publicStations();
  const freeCharger = afterStop.find((s: any) => s.id === station.id).chargers.find((c: any) => c.id === charger.id);
  assert.equal(freeCharger.status, 'AVAILABLE');
  assert.equal(freeCharger.connectors.find((c: any) => c.id === connector.id).status, 'AVAILABLE');
  assert.equal((await server.raw('POST', `/api/charging-sessions/${sessionId}/stop`, { token: customer.token, body: {} })).status, 409);
  assert.equal((await server.raw('POST', `/api/charging-sessions/${sessionId}/cancel`, { token: customer.token, body: {} })).status, 409);

  // Pay the charging invoice via the simulated gateway.
  const pay = await server.raw('POST', '/api/payments/create', { token: customer.token, body: { invoice_id: stopped.data.invoice.id, method: 'Card' } });
  assert.equal(pay.status, 200);
  assert.equal(pay.data.payment.status, 'PAID');
  assert.equal(pay.data.payment.gateway, 'SIMULATED');
  assert.equal(pay.data.invoice.status, 'PAID');
  const receipt = await server.raw('GET', `/api/payments/${pay.data.payment.id}/receipt`, { token: customer.token });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.buffer.subarray(0, 5).toString('latin1'), '%PDF-');

  // Customer session list shows the completed session with invoice metadata.
  const history = await server.raw('GET', '/api/charging-sessions?status=completed', { token: customer.token });
  assert.equal(history.status, 200);
  const mine = history.data.sessions.find((s: any) => s.id === sessionId);
  assert.ok(mine);
  assert.equal(mine.invoice_status, 'PAID');

  // Start a second session and cancel it: no invoice, no amount, resources restored.
  const second = await server.raw('POST', '/api/charging-sessions', {
    token: customer.token,
    body: { charger_id: charger.id, connector_id: connector.id, vehicle_id: customer.vehicleId, start_soc: 30 },
  });
  assert.equal(second.status, 201);
  const cancelled = await server.raw('POST', `/api/charging-sessions/${second.data.id}/cancel`, { token: customer.token, body: {} });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.status, 'CANCELLED');
  assert.equal(cancelled.data.energy_kwh, 0);
  assert.equal(cancelled.data.amount, 0);
  assert.equal(cancelled.data.invoice, null);
  const afterCancel = await publicStations();
  const restored = afterCancel.find((s: any) => s.id === station.id).chargers.find((c: any) => c.id === charger.id);
  assert.equal(restored.status, 'AVAILABLE');
  assert.equal(restored.connectors.find((c: any) => c.id === connector.id).status, 'AVAILABLE');
});

test('operator workspace: pending lock, station submission, charger/connector management, org isolation and admin station approval', async () => {
  const opChargehub = await login(server, 'operator@chargehub.in');
  const opEcocharge = await login(server, 'operator@ecocharge.in');
  const opVoltpulse = await login(server, 'operator@voltpulse.in');
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);

  // Approved operator overview.
  const overview = await server.raw('GET', '/api/operator/overview', { token: opChargehub.token });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.pending_approval, false);
  assert.equal(overview.data.organization.name, 'ChargeHub Charging Network');
  assert.ok(overview.data.overview.station_count >= 3);
  assert.ok(Array.isArray(overview.data.overview.active_session_list));

  // Pending operator: read-only banner state, blocked mutations.
  const pendingOverview = await server.raw('GET', '/api/operator/overview', { token: opVoltpulse.token });
  assert.equal(pendingOverview.status, 200);
  assert.equal(pendingOverview.data.pending_approval, true);
  assert.equal(pendingOverview.data.overview, null);
  const pendingStations = await server.raw('GET', '/api/operator/stations', { token: opVoltpulse.token });
  assert.equal(pendingStations.data.pending_approval, true);
  const pendingCreate = await server.raw('POST', '/api/operator/stations', {
    token: opVoltpulse.token,
    body: { name: 'Blocked Station', address: 'Somewhere long enough', city: 'Hyderabad', state: 'Telangana', pincode: '500001' },
  });
  assert.equal(pendingCreate.status, 403);

  // Role boundaries for operator routes.
  const customer = await login(server, 'arjun@example.com');
  assert.equal((await server.raw('GET', '/api/operator/stations', { token: customer.token })).status, 403);

  // ChargeHub submits a new station + charger.
  const stationRes = await server.raw('POST', '/api/operator/stations', {
    token: opChargehub.token,
    body: {
      name: 'ChargeHub Kondapur',
      address: 'Plot 12, Kondapur Main Road',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500084',
      lat: 17.46,
      lng: 78.36,
      amenities: ['Parking', 'Wi-Fi'],
    },
  });
  assert.equal(stationRes.status, 201);
  assert.equal(stationRes.data.status, 'PENDING');
  const newStationId = stationRes.data.id as string;
  assert.ok(!(await publicStations()).some((s: any) => s.id === newStationId), 'pending station is not public');

  const chargerRes = await server.raw('POST', `/api/operator/stations/${newStationId}/chargers`, {
    token: opChargehub.token,
    body: { name: 'Kondapur DC-1', model: 'DemoDC 30', power_kw: 30, charger_type: 'DC', price_per_kwh: 19, connectors: [{ connector_type: 'CCS2' }] },
  });
  assert.equal(chargerRes.status, 201);
  const newChargerId = chargerRes.data.charger_id as string;

  // Invalid charger payload rejected.
  const badCharger = await server.raw('POST', `/api/operator/stations/${newStationId}/chargers`, {
    token: opChargehub.token,
    body: { name: 'No Connectors', power_kw: 30, charger_type: 'DC', price_per_kwh: 19, connectors: [] },
  });
  assert.equal(badCharger.status, 400);

  // Organisation isolation: EcoCharge cannot touch ChargeHub resources.
  assert.equal((await server.raw('PATCH', `/api/operator/chargers/${newChargerId}`, { token: opEcocharge.token, body: { price_per_kwh: 1 } })).status, 404);
  assert.equal((await server.raw('POST', `/api/operator/stations/${newStationId}/chargers`, { token: opEcocharge.token, body: { name: 'Rogue', power_kw: 7, charger_type: 'AC', price_per_kwh: 9, connectors: [{ connector_type: 'Type 2' }] } })).status, 404);
  assert.equal((await server.raw('PATCH', `/api/operator/stations/${newStationId}`, { token: opEcocharge.token, body: { name: 'Hijacked' } })).status, 404);
  assert.equal((await server.raw('DELETE', `/api/operator/chargers/${newChargerId}`, { token: opEcocharge.token })).status, 404);

  // ChargeHub manages connectors and charger status.
  let stations = (await server.raw('GET', '/api/operator/stations', { token: opChargehub.token })).data.stations;
  let station = stations.find((s: any) => s.id === newStationId);
  let charger = station.chargers.find((c: any) => c.id === newChargerId);
  assert.equal(charger.status, 'AVAILABLE');
  const connectorId = charger.connectors[0].id as string;

  const connectorMaint = await server.raw('PATCH', `/api/operator/connectors/${connectorId}`, { token: opChargehub.token, body: { status: 'MAINTENANCE' } });
  assert.equal(connectorMaint.status, 200);
  assert.equal(connectorMaint.data.status, 'MAINTENANCE');
  stations = (await server.raw('GET', '/api/operator/stations', { token: opChargehub.token })).data.stations;
  charger = stations.find((s: any) => s.id === newStationId).chargers.find((c: any) => c.id === newChargerId);
  assert.equal(charger.status, 'MAINTENANCE', 'charger with no available connectors becomes maintenance');

  const blockedRestore = await server.raw('PATCH', `/api/operator/connectors/${connectorId}`, { token: opChargehub.token, body: { status: 'AVAILABLE' } });
  assert.equal(blockedRestore.status, 409, 'connector cannot be restored while charger is in maintenance');

  const chargerAvailable = await server.raw('PATCH', `/api/operator/chargers/${newChargerId}`, { token: opChargehub.token, body: { status: 'AVAILABLE', price_per_kwh: 21.5 } });
  assert.equal(chargerAvailable.status, 200);
  assert.equal(chargerAvailable.data.status, 'AVAILABLE');
  assert.equal(chargerAvailable.data.price_per_kwh, 21.5);
  stations = (await server.raw('GET', '/api/operator/stations', { token: opChargehub.token })).data.stations;
  charger = stations.find((s: any) => s.id === newStationId).chargers.find((c: any) => c.id === newChargerId);
  assert.equal(charger.connectors[0].status, 'AVAILABLE');

  // Reports & settings-facing endpoints.
  const reports = await server.raw('GET', '/api/operator/reports', { token: opChargehub.token });
  assert.equal(reports.status, 200);
  assert.ok(reports.data.report.totals.sessions >= 1);
  assert.ok(reports.data.report.by_station.length >= 3);
  const sessions = await server.raw('GET', '/api/operator/sessions', { token: opChargehub.token });
  assert.equal(sessions.status, 200);
  assert.ok(sessions.data.sessions.length >= 1);
  const pendingReports = await server.raw('GET', '/api/operator/reports', { token: opVoltpulse.token });
  assert.equal(pendingReports.status, 200);
  assert.equal(pendingReports.data.pending_approval, true);

  // Admin station approval flow.
  const adminApprove = await server.raw('PATCH', `/api/admin/stations/${newStationId}/status`, { token: admin.token, body: { status: 'APPROVED' } });
  assert.equal(adminApprove.status, 200);
  assert.equal(adminApprove.data.status, 'APPROVED');
  assert.ok((await publicStations()).some((s: any) => s.id === newStationId));
  const detail = await server.raw('GET', `/api/charging-stations/${newStationId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.chargers.length, 1);

  // Reject requires a note; rejected station leaves the public map.
  assert.equal((await server.raw('PATCH', `/api/admin/stations/${newStationId}/status`, { token: admin.token, body: { status: 'REJECTED' } })).status, 400);
  const rejected = await server.raw('PATCH', `/api/admin/stations/${newStationId}/status`, { token: admin.token, body: { status: 'REJECTED', note: 'Incomplete address proof' } });
  assert.equal(rejected.status, 200);
  assert.ok(!(await publicStations()).some((s: any) => s.id === newStationId));
  assert.equal((await server.raw('GET', `/api/charging-stations/${newStationId}`)).status, 404);

  // Pending organisation's stations cannot be approved until the organisation is approved.
  const adminStations = await server.raw('GET', '/api/admin/stations?status=PENDING', { token: admin.token });
  const voltpulseStation = adminStations.data.stations.find((s: any) => s.organization_name?.includes('VoltPulse'));
  assert.ok(voltpulseStation, 'seed should include a pending VoltPulse station');
  const earlyApprove = await server.raw('PATCH', `/api/admin/stations/${voltpulseStation.id}/status`, { token: admin.token, body: { status: 'APPROVED' } });
  assert.equal(earlyApprove.status, 409);
  // Approve VoltPulse organisation, then its station.
  const orgs = await server.raw('GET', '/api/admin/organizations?status=PENDING', { token: admin.token });
  const voltpulseOrg = orgs.data.organizations.find((o: any) => o.name.includes('VoltPulse'));
  assert.ok(voltpulseOrg);
  assert.equal((await server.raw('PATCH', `/api/admin/organizations/${voltpulseOrg.id}/status`, { token: admin.token, body: { status: 'REJECTED' } })).status, 400);
  assert.equal((await server.raw('PATCH', `/api/admin/organizations/${voltpulseOrg.id}/status`, { token: admin.token, body: { status: 'APPROVED' } })).status, 200);
  const laterApprove = await server.raw('PATCH', `/api/admin/stations/${voltpulseStation.id}/status`, { token: admin.token, body: { status: 'APPROVED' } });
  assert.equal(laterApprove.status, 200);
  assert.ok((await publicStations()).some((s: any) => s.id === voltpulseStation.id));
  const activated = await server.raw('GET', '/api/operator/overview', { token: opVoltpulse.token });
  assert.equal(activated.data.pending_approval, false);
  assert.ok(activated.data.overview);
});

test('super admin: organisation approval unlocks workspace, user suspension takes effect immediately', async () => {
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);

  for (const path of ['/api/admin/overview', '/api/admin/users', '/api/admin/organizations', '/api/admin/service-centers', '/api/admin/stations', '/api/admin/transactions', '/api/admin/complaints', '/api/admin/reports', '/api/admin/ai-models', '/api/admin/audit-logs', '/api/admin/battery-models', '/api/admin/settings']) {
    const res = await server.raw('GET', path, { token: admin.token });
    assert.equal(res.status, 200, `${path} should be readable by super admin`);
  }

  const overview = await server.raw('GET', '/api/admin/overview', { token: admin.token });
  assert.ok(overview.data.users.total >= 16);
  assert.ok(overview.data.organizations.pending >= 1);
  assert.ok(Array.isArray(overview.data.monthly_gmv));
  assert.ok(overview.data.pending_organizations.some((o: any) => o.name.includes('SparkEV')));

  // SparkEV owner before approval: read-only pending workspace, blocked mutations.
  const spark = await login(server, 'owner@sparkev.in');
  assert.equal(spark.me.organization.status, 'PENDING');
  const before = await server.raw('POST', '/api/center/inventory', { token: spark.token, body: { name: 'Blocked', quantity: 1, unit_price: 10 } });
  assert.equal(before.status, 403);
  const pendingOrg = overview.data.pending_organizations.find((o: any) => o.name.includes('SparkEV'));

  // Admin approves; same token immediately gains access.
  const approve = await server.raw('PATCH', `/api/admin/organizations/${pendingOrg.id}/status`, { token: admin.token, body: { status: 'APPROVED' } });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.status, 'APPROVED');
  const after = await server.raw('POST', '/api/center/inventory', { token: spark.token, body: { name: 'Approved Stock', quantity: 2, unit_price: 250, reorder_level: 1 } });
  assert.equal(after.status, 201);
  const sparkOverview = await server.raw('GET', '/api/center/overview', { token: spark.token });
  assert.equal(sparkOverview.data.pending_approval, false);

  // User suspension: existing tokens stop working immediately; login blocked; reactivation restores.
  const arjun = await login(server, 'arjun@example.com');
  const users = await server.raw('GET', '/api/admin/users?q=arjun', { token: admin.token });
  const arjunRow = users.data.users.find((u: any) => u.email === 'arjun@example.com');
  assert.ok(arjunRow);
  const selfSuspend = await server.raw('PATCH', `/api/admin/users/${admin.user.id}/status`, { token: admin.token, body: { status: 'SUSPENDED' } });
  assert.equal(selfSuspend.status, 400);
  const suspend = await server.raw('PATCH', `/api/admin/users/${arjunRow.id}/status`, { token: admin.token, body: { status: 'SUSPENDED' } });
  assert.equal(suspend.status, 200);
  assert.equal(suspend.data.user.status, 'SUSPENDED');
  assert.equal((await server.raw('GET', '/api/vehicles', { token: arjun.token })).status, 403);
  const blockedLogin = await server.raw('POST', '/api/auth/login', { body: { email: 'arjun@example.com', password: 'Demo@123' } });
  assert.equal(blockedLogin.status, 403);
  const reactivate = await server.raw('PATCH', `/api/admin/users/${arjunRow.id}/status`, { token: admin.token, body: { status: 'ACTIVE' } });
  assert.equal(reactivate.status, 200);
  assert.equal((await server.raw('GET', '/api/vehicles', { token: arjun.token })).status, 200);

  // AI model monitoring reflects seeded predictions and fallback engine.
  const ai = await server.raw('GET', '/api/admin/ai-models', { token: admin.token });
  assert.equal(ai.status, 200);
  assert.ok(ai.data.stats.total_predictions >= 4);
  assert.ok(ai.data.by_source.length >= 1);
  const modelInfo = await server.raw('GET', '/api/ai/model-info');
  assert.equal(modelInfo.status, 200);
  assert.ok(modelInfo.data.model_version);

  // Audit logs record admin actions.
  const logs = await server.raw('GET', '/api/admin/audit-logs?action=ORGANIZATION_APPROVED', { token: admin.token });
  assert.equal(logs.status, 200);
  assert.ok(logs.data.logs.some((l: any) => l.entity === 'organization'));
});

test('admin catalogue management, platform settings and complaint handling', async () => {
  const admin = await login(server, 'admin@evcare.in', ADMIN_PASSWORD);

  // Battery model catalogue: unknown technical fields remain NULL, duplicates blocked.
  const created = await server.raw('POST', '/api/admin/battery-models', { token: admin.token, body: { brand: 'TestVolt', model: 'Cell 9', chemistry: 'LFP' } });
  assert.equal(created.status, 201);
  assert.equal(created.data.capacity_kwh, null);
  assert.equal(created.data.nominal_voltage, null);
  const modelId = created.data.id as string;
  assert.equal((await server.raw('POST', '/api/admin/battery-models', { token: admin.token, body: { brand: 'testvolt', model: 'cell 9' } })).status, 409);
  const patched = await server.raw('PATCH', `/api/admin/battery-models/${modelId}`, { token: admin.token, body: { capacity_kwh: 3.2 } });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.capacity_kwh, 3.2);
  assert.equal(patched.data.nominal_voltage, null);
  const catalog = await server.raw('GET', '/api/catalog');
  assert.ok(catalog.data.battery_models.some((m: any) => m.id === modelId));
  assert.equal((await server.raw('DELETE', `/api/admin/battery-models/${modelId}`, { token: admin.token })).status, 200);
  assert.ok(!(await server.raw('GET', '/api/catalog')).data.battery_models.some((m: any) => m.id === modelId));
  assert.equal((await server.raw('DELETE', `/api/admin/battery-models/${modelId}`, { token: admin.token })).status, 404);

  // Platform settings + service catalog are public via /api/catalog after update.
  const settings = await server.raw('GET', '/api/admin/settings', { token: admin.token });
  assert.equal(settings.status, 200);
  assert.ok(Array.isArray(settings.data.service_catalog) && settings.data.service_catalog.length >= 1);
  const updatedCatalog = [
    { name: 'Battery Health Inspection', base_price: 549, duration: '45 min', description: 'Updated demo inspection price.' },
    { name: 'Battery Diagnostic Scan', base_price: 849, duration: '60 min', description: 'Updated demo scan price.' },
  ];
  const updated = await server.raw('PATCH', '/api/admin/settings', {
    token: admin.token,
    body: { platform: { support_email: 'support@evcare.in', safety_notice: 'Demo safety notice: battery diagnostics are AI-assisted estimates and not certified safety inspections.' }, service_catalog: updatedCatalog },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.platform.support_email, 'support@evcare.in');
  const publicCatalog = await server.raw('GET', '/api/catalog');
  assert.equal(publicCatalog.data.service_catalog.find((s: any) => s.name === 'Battery Health Inspection').base_price, 549);
  // Duplicate catalog names rejected.
  const dupCatalog = await server.raw('PATCH', '/api/admin/settings', {
    token: admin.token,
    body: { service_catalog: [{ name: 'Duplicate', base_price: 100, duration: '30 min' }, { name: 'duplicate', base_price: 200, duration: '30 min' }] },
  });
  assert.equal(dupCatalog.status, 400);

  // Public contact form -> complaint appears in admin queue and can be resolved.
  const contact = await server.raw('POST', '/api/contact', {
    body: { name: 'Concerned Citizen', email: 'citizen@example.com', subject: 'Charging receipt query', message: 'I would like a copy of my simulated charging receipt for a demo claim.' },
  });
  assert.equal(contact.status, 201);
  const invalidContact = await server.raw('POST', '/api/contact', { body: { name: 'X', email: 'bad', subject: '', message: 'short' } });
  assert.equal(invalidContact.status, 400);

  const complaints = await server.raw('GET', '/api/admin/complaints', { token: admin.token });
  assert.equal(complaints.status, 200);
  const complaint = complaints.data.complaints.find((c: any) => c.id === contact.data.id);
  assert.ok(complaint);
  assert.equal(complaint.status, 'OPEN');
  // Customers cannot access the admin complaint queue or update it.
  const customer = await login(server, 'priya@example.com');
  assert.equal((await server.raw('GET', '/api/admin/complaints', { token: customer.token })).status, 403);
  assert.equal((await server.raw('PATCH', `/api/admin/complaints/${complaint.id}`, { token: customer.token, body: { status: 'RESOLVED' } })).status, 403);

  assert.equal((await server.raw('PATCH', `/api/admin/complaints/${complaint.id}`, { token: admin.token, body: { status: 'RESOLVED' } })).status, 400);
  const resolved = await server.raw('PATCH', `/api/admin/complaints/${complaint.id}`, { token: admin.token, body: { status: 'RESOLVED', resolution: 'Receipt re-sent by email (simulated).' } });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.data.status, 'RESOLVED');
  assert.equal(resolved.data.resolution, 'Receipt re-sent by email (simulated).');
});

test('profile update, password change and account deletion', async () => {
  const customer = await registerCustomer(server, 'profile.demo@example.com', 'Profile Demo', 'Start@1234');

  const bad = await server.raw('PATCH', '/api/profile', { token: customer.token, body: { phone: '123' } });
  assert.equal(bad.status, 400);
  const taken = await server.raw('PATCH', '/api/profile', { token: customer.token, body: { email: 'arjun@example.com' } });
  assert.equal(taken.status, 409);
  const updated = await server.raw('PATCH', '/api/profile', { token: customer.token, body: { name: 'Profile Updated', phone: '+91 90000 55555' } });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.name, 'Profile Updated');
  const me = await server.raw('GET', '/api/auth/me', { token: customer.token });
  assert.equal(me.data.user.name, 'Profile Updated');

  const wrongCurrent = await server.raw('POST', '/api/profile/change-password', { token: customer.token, body: { current_password: 'NotMyPassword', new_password: 'NewPass@1234' } });
  assert.equal(wrongCurrent.status, 401);
  const changed = await server.raw('POST', '/api/profile/change-password', { token: customer.token, body: { current_password: 'Start@1234', new_password: 'NewPass@1234' } });
  assert.equal(changed.status, 200);
  assert.equal((await server.raw('POST', '/api/auth/login', { body: { email: 'profile.demo@example.com', password: 'Start@1234' } })).status, 401);
  const relog = await login(server, 'profile.demo@example.com', 'NewPass@1234');
  assert.equal(relog.user.role, 'customer');

  // Business accounts cannot self-delete.
  const owner = await login(server, 'owner@voltguru.in');
  assert.equal((await server.raw('DELETE', '/api/profile', { token: owner.token, body: { password: 'Demo@123', confirmation: 'DELETE' } })).status, 403);

  // Customer deletion requires password + explicit DELETE confirmation.
  assert.equal((await server.raw('DELETE', '/api/profile', { token: relog.token, body: { password: 'NewPass@1234', confirmation: 'delete' } })).status, 400);
  assert.equal((await server.raw('DELETE', '/api/profile', { token: relog.token, body: { password: 'wrong', confirmation: 'DELETE' } })).status, 401);
  const deleted = await server.raw('DELETE', '/api/profile', { token: relog.token, body: { password: 'NewPass@1234', confirmation: 'DELETE' } });
  assert.equal(deleted.status, 200);
  assert.equal((await server.raw('POST', '/api/auth/login', { body: { email: 'profile.demo@example.com', password: 'NewPass@1234' } })).status, 401);
  assert.equal((await server.raw('GET', '/api/auth/me', { token: relog.token })).status, 401);
});
