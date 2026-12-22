/**
 * Shared integration-test helpers.
 *
 * Every test file gets its own seeded SQLite database under backend/data/test/
 * and a real HTTP server on an ephemeral port. The AI engine URL is pointed at
 * a closed port so tests exercise the deterministic Node fallback analyzer and
 * never depend on the Python service being up.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

const here = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(here, '..', '..');
const TEST_DATA_DIR = path.join(BACKEND_ROOT, 'data', 'test');

export interface RequestOptions {
  token?: string | null;
  body?: unknown;
}

export interface ApiResult<T = any> {
  status: number;
  data: T;
  headers: Headers;
  buffer: Buffer;
}

export interface TestServer {
  baseUrl: string;
  raw: <T = any>(method: string, urlPath: string, opts?: RequestOptions) => Promise<ApiResult<T>>;
  close: () => Promise<void>;
}

export const DEMO_PASSWORD = 'Demo@123';
export const ADMIN_PASSWORD = 'Admin@123';

/** Configure environment variables and (re)seed a dedicated test database before importing app code. */
async function prepareTestDatabase(name: string): Promise<void> {
  fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
  const dbPath = path.join(TEST_DATA_DIR, `${name}.db`);
  process.env.NODE_ENV = 'test';
  process.env.DB_PATH = dbPath;
  process.env.UPLOADS_DIR = path.join(TEST_DATA_DIR, 'uploads');
  process.env.AI_SERVICE_URL = 'http://127.0.0.1:9';
  process.env.JWT_SECRET = 'ev-care-charge-integration-test-secret';
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }

  const seed = await import('../db/seed.js');
  const originalLog = console.log;
  console.log = () => undefined;
  try {
    await seed.seedDatabase();
  } finally {
    console.log = originalLog;
  }
}

export async function setupTestApp(name: string): Promise<TestServer> {
  await prepareTestDatabase(name);

  const { app } = await import('../app.js');
  const server = await new Promise<Server>((resolve, reject) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const raw = async <T = any>(method: string, urlPath: string, opts: RequestOptions = {}): Promise<ApiResult<T>> => {
    const headers: Record<string, string> = {};
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body });
    const contentType = res.headers.get('content-type') ?? '';
    const buffer = Buffer.from(await res.arrayBuffer());
    let data: any = null;
    if (contentType.includes('application/json')) {
      try {
        data = JSON.parse(buffer.toString('utf8'));
      } catch {
        data = null;
      }
    }
    return { status: res.status, data: data as T, headers: res.headers, buffer };
  };

  const close = () =>
    new Promise<void>((resolve, reject) => {
      server.closeAllConnections?.();
      server.close((err) => (err ? reject(err) : resolve()));
    });

  return { baseUrl, raw, close };
}

export async function login(server: TestServer, email: string, password: string = DEMO_PASSWORD) {
  const res = await server.raw('POST', '/api/auth/login', { body: { email, password } });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: HTTP ${res.status} ${JSON.stringify(res.data)}`);
  }
  return {
    token: res.data.token as string,
    user: res.data.user as { id: string; name: string; email: string; role: string },
    me: res.data as Record<string, any>,
  };
}

/** Register a customer account and return its token + user. */
export async function registerCustomer(server: TestServer, email: string, name = 'Test Customer', password = 'Test@1234') {
  const res = await server.raw('POST', '/api/auth/register', {
    body: { accountType: 'customer', name, email, phone: '+91 98000 12345', password },
  });
  if (res.status !== 201) {
    throw new Error(`Register failed for ${email}: HTTP ${res.status} ${JSON.stringify(res.data)}`);
  }
  return {
    token: res.data.token as string,
    user: res.data.user as { id: string; name: string; email: string; role: string },
    password,
  };
}

/** Register a customer with one vehicle (and battery) attached; returns ids used by tests. */
export async function customerWithVehicle(
  server: TestServer,
  opts: {
    email: string;
    name?: string;
    brand?: string;
    model?: string;
    reg?: string;
    category?: string;
    capacityKwh?: number;
    nominalVoltage?: number;
    chemistry?: string;
  },
) {
  const customer = await registerCustomer(server, opts.email, opts.name ?? 'Test Customer');
  const vehicleRes = await server.raw('POST', '/api/vehicles', {
    token: customer.token,
    body: {
      category: opts.category ?? 'two_wheeler',
      brand: opts.brand ?? 'TestBrand',
      model: opts.model ?? 'E1',
      registration_number: opts.reg ?? 'TS09 TS 1001',
      year: 2025,
      battery_chemistry: opts.chemistry ?? 'LFP',
      battery_capacity_kwh: opts.capacityKwh ?? 3.5,
      battery_nominal_voltage: opts.nominalVoltage ?? 51.2,
    },
  });
  if (vehicleRes.status !== 201) {
    throw new Error(`Vehicle creation failed: HTTP ${vehicleRes.status} ${JSON.stringify(vehicleRes.data)}`);
  }
  return {
    ...customer,
    vehicle: vehicleRes.data as Record<string, any>,
    vehicleId: vehicleRes.data.id as string,
    batteryId: vehicleRes.data.battery.id as string,
  };
}

export function futureDate(days = 2): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
