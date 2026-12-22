/**
 * Deterministic demonstration seed for EV Care & Charge.
 *
 * Usage: npm run seed   (from the repository root)
 *
 * - Deletes the local SQLite database and recreates the schema.
 * - Loads clearly-labelled synthetic demonstration data (users, businesses, EVs,
 *   battery reading history, AI analyses, service workflow, charging sessions,
 *   invoices, payments, notifications, reviews, complaints, audit logs).
 * - Real AI models are used when the FastAPI AI engine is running; otherwise the
 *   backend's deterministic fallback analyzer is used and recorded as such.
 *
 * Every figure below is illustrative demo data — not real customer, vehicle or
 * financial records. All payments use the simulated demo gateway.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import type { ReadingRow } from '../services/diagnostics.js';
import type { ReadingSource, Role } from '../types.js';

const DAY = 86_400_000;
const MONTH_MS = 30.4375 * DAY;
const NOW = new Date();

function ago(days: number): string {
  return new Date(NOW.getTime() - days * DAY).toISOString();
}
function inDays(days: number): string {
  return new Date(NOW.getTime() + days * DAY).toISOString().slice(0, 10);
}
function agoDate(days: number): string {
  return ago(days).slice(0, 10);
}

export async function seedDatabase(): Promise<void> {
  // ------------------------------------------------------------------ reset database
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${env.dbPath}${suffix}`, { force: true });
  }

  const { initSchema, get, run } = await import('../db/database.js');
  const H = await import('../utils/helpers.js');
  const { analyzeReading } = await import('../services/diagnostics.js');
  const { newId, round1, round2, TAX_RATE, DEFAULT_PLATFORM_CONFIG, DEFAULT_SERVICE_CATALOG } = H;
  initSchema();

  const SERVICE_NAMES = DEFAULT_SERVICE_CATALOG.map((s) => s.name);
  const PASSWORD_DEMO = bcrypt.hashSync('Demo@123', 10);
  const PASSWORD_ADMIN = bcrypt.hashSync('Admin@123', 10);

  // ================================================================== USERS
  interface UserDef {
    name: string;
    email: string;
    phone: string;
    role: Role;
    createdDaysAgo: number;
    status?: 'ACTIVE' | 'SUSPENDED';
    password?: string;
  }
  function addUser(def: UserDef): string {
    const id = newId();
    const at = ago(def.createdDaysAgo);
    run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.name,
      def.email,
      def.phone,
      def.password ?? PASSWORD_DEMO,
      def.role,
      def.status ?? 'ACTIVE',
      at,
      at,
    );
    return id;
  }

  const users = {
    admin: addUser({ name: 'Platform Admin', email: 'admin@evcare.in', phone: '+91 90000 10001', role: 'super_admin', createdDaysAgo: 365, password: PASSWORD_ADMIN }),
    arjun: addUser({ name: 'Arjun Mehta', email: 'arjun@example.com', phone: '+91 98490 12345', role: 'customer', createdDaysAgo: 160 }),
    priya: addUser({ name: 'Priya Sharma', email: 'priya@example.com', phone: '+91 98765 43210', role: 'customer', createdDaysAgo: 130 }),
    rohan: addUser({ name: 'Rohan Verma', email: 'rohan@example.com', phone: '+91 99001 23456', role: 'customer', createdDaysAgo: 85 }),
    meera: addUser({ name: 'Meera Nair', email: 'meera@example.com', phone: '+91 98480 55667', role: 'customer', createdDaysAgo: 45 }),
    rahul: addUser({ name: 'Rahul Nair', email: 'rahul@example.com', phone: '+91 97000 88990', role: 'customer', status: 'SUSPENDED', createdDaysAgo: 50 }),
    vikram: addUser({ name: 'Vikram Reddy', email: 'owner@voltguru.in', phone: '+91 90000 20001', role: 'center_owner', createdDaysAgo: 130 }),
    sana: addUser({ name: 'Sana Khan', email: 'owner@ecovolt.in', phone: '+91 90000 20002', role: 'center_owner', createdDaysAgo: 105 }),
    naveen: addUser({ name: 'Naveen Kumar', email: 'owner@sparkev.in', phone: '+91 90000 20003', role: 'center_owner', createdDaysAgo: 3 }),
    farhan: addUser({ name: 'Farhan Ali', email: 'owner@chargeright.in', phone: '+91 90000 20004', role: 'center_owner', createdDaysAgo: 14 }),
    suresh: addUser({ name: 'Suresh Patil', email: 'tech@voltguru.in', phone: '+91 90000 30001', role: 'technician', createdDaysAgo: 110 }),
    kavita: addUser({ name: 'Kavita Rao', email: 'kavita@voltguru.in', phone: '+91 90000 30002', role: 'technician', createdDaysAgo: 62 }),
    manish: addUser({ name: 'Manish Gupta', email: 'tech@ecovolt.in', phone: '+91 90000 30003', role: 'technician', createdDaysAgo: 82 }),
    neha: addUser({ name: 'Neha Iyer', email: 'operator@chargehub.in', phone: '+91 90000 40001', role: 'station_operator', createdDaysAgo: 145 }),
    karthik: addUser({ name: 'Karthik Nair', email: 'operator@ecocharge.in', phone: '+91 90000 40002', role: 'station_operator', createdDaysAgo: 112 }),
    ananya: addUser({ name: 'Ananya Desai', email: 'operator@voltpulse.in', phone: '+91 90000 40003', role: 'station_operator', createdDaysAgo: 2 }),
    supplier: addUser({ name: 'Ravi Menon', email: 'supplier@evparts.in', phone: '+91 90000 50001', role: 'spare_parts_supplier', createdDaysAgo: 96 }),
    support: addUser({ name: 'Ishita Bose', email: 'support@evcare.in', phone: '+91 90000 60001', role: 'support_agent', createdDaysAgo: 150 }),
  };

  // ================================================================== ORGANIZATIONS
  interface OrgDef {
    name: string;
    type: 'service_center' | 'charging_operator';
    status: 'APPROVED' | 'PENDING' | 'REJECTED';
    ownerId: string;
    gstin: string | null;
    address: string;
    city: string;
    state: string;
    pincode: string;
    description: string;
    createdDaysAgo: number;
    reviewedDaysAgo?: number | null;
    reviewNote?: string | null;
  }
  function addOrg(def: OrgDef): string {
    const id = newId();
    const owner = get<{ email: string; phone: string }>('SELECT email, phone FROM users WHERE id = ?', def.ownerId)!;
    run(
      `INSERT INTO organizations (id, name, business_type, status, gstin, contact_email, contact_phone, address, city, state, pincode, description, created_by, reviewed_at, review_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.name,
      def.type,
      def.status,
      def.gstin,
      owner.email,
      owner.phone,
      def.address,
      def.city,
      def.state,
      def.pincode,
      def.description,
      def.ownerId,
      def.reviewedDaysAgo != null ? ago(def.reviewedDaysAgo) : null,
      def.reviewNote ?? null,
      ago(def.createdDaysAgo),
    );
    return id;
  }
  function addMembership(userId: string, orgId: string, role: string, createdDaysAgo: number): void {
    run(
      'INSERT INTO memberships (id, user_id, organization_id, role, created_at) VALUES (?, ?, ?, ?, ?)',
      newId(),
      userId,
      orgId,
      role,
      ago(createdDaysAgo),
    );
  }

  const orgs = {
    voltguru: addOrg({
      name: 'VoltGuru EV Care',
      type: 'service_center',
      status: 'APPROVED',
      ownerId: users.vikram,
      gstin: '36AAACV1001D1Z5',
      address: 'Plot 22, Gachibowli–Miyapur Road, Opp. DLF Cyber City',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500032',
      description: 'Multi-brand EV service center specialising in high-voltage battery diagnostics, module-level repair and periodic maintenance for two-wheelers, cars and fleet EVs.',
      createdDaysAgo: 127,
      reviewedDaysAgo: 125,
      reviewNote: 'Business registration, GSTIN and workshop address verified during demo onboarding.',
    }),
    ecovolt: addOrg({
      name: 'EcoVolt EV Service',
      type: 'service_center',
      status: 'APPROVED',
      ownerId: users.sana,
      gstin: '36AAACE2002E1Z7',
      address: 'Survey 78, Kothaguda–Kondapur Main Road',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500084',
      description: 'Neighbourhood EV care studio focused on battery health checks, software diagnostics and preventive maintenance for electric two-wheelers and cars.',
      createdDaysAgo: 102,
      reviewedDaysAgo: 100,
      reviewNote: 'GSTIN and premises details verified during demo onboarding.',
    }),
    sparkev: addOrg({
      name: 'SparkEV Diagnostics',
      type: 'service_center',
      status: 'PENDING',
      ownerId: users.naveen,
      gstin: '36AAACS3003F1Z9',
      address: 'MIG 112, KPHB Colony Main Road',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500072',
      description: 'Independent EV diagnostic workshop awaiting platform verification. Specialises in emergency battery diagnosis.',
      createdDaysAgo: 3,
    }),
    chargeright: addOrg({
      name: 'ChargeRight Auto EV',
      type: 'service_center',
      status: 'REJECTED',
      ownerId: users.farhan,
      gstin: null,
      address: 'Plot 9, Inner Ring Road, LB Nagar',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500074',
      description: 'Application rejected pending valid GSTIN and premises verification.',
      createdDaysAgo: 14,
      reviewedDaysAgo: 12,
      reviewNote: 'GSTIN and premises address could not be verified. Re-submit with a valid GST certificate and clear workshop photos.',
    }),
    chargehub: addOrg({
      name: 'ChargeHub Charging Network',
      type: 'charging_operator',
      status: 'APPROVED',
      ownerId: users.neha,
      gstin: '36AAACH4004G1Z2',
      address: '3rd Floor, Cyber Heights, Hitech City Main Road, Madhapur',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500081',
      description: 'Multi-station charging network operating AC and DC chargers across Hitech City, Gachibowli and Kukatpally.',
      createdDaysAgo: 148,
      reviewedDaysAgo: 145,
      reviewNote: 'Charging network operator verified during demo onboarding.',
    }),
    ecocharge: addOrg({
      name: 'EcoCharge Mobility',
      type: 'charging_operator',
      status: 'APPROVED',
      ownerId: users.karthik,
      gstin: '36AAACE5005H1Z4',
      address: 'Unit 204, Cyber Gateway, Hitech City, Madhapur',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500081',
      description: 'Metro-adjacent fast charging hub focused on convenient top-ups for city commuters.',
      createdDaysAgo: 115,
      reviewedDaysAgo: 112,
      reviewNote: 'Charging network operator verified during demo onboarding.',
    }),
    voltpulse: addOrg({
      name: 'VoltPulse Charging',
      type: 'charging_operator',
      status: 'PENDING',
      ownerId: users.ananya,
      gstin: '36AAACV6006J1Z8',
      address: 'Survey 120, Nanakramguda Road, Financial District',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500032',
      description: 'New charging operator awaiting verification before its Financial District station can go live.',
      createdDaysAgo: 2,
    }),
  };

  addMembership(users.vikram, orgs.voltguru, 'center_owner', 130);
  addMembership(users.sana, orgs.ecovolt, 'center_owner', 105);
  addMembership(users.naveen, orgs.sparkev, 'center_owner', 3);
  addMembership(users.farhan, orgs.chargeright, 'center_owner', 14);
  addMembership(users.suresh, orgs.voltguru, 'technician', 110);
  addMembership(users.kavita, orgs.voltguru, 'technician', 62);
  addMembership(users.manish, orgs.ecovolt, 'technician', 82);
  addMembership(users.neha, orgs.chargehub, 'station_operator', 145);
  addMembership(users.karthik, orgs.ecocharge, 'station_operator', 112);
  addMembership(users.ananya, orgs.voltpulse, 'station_operator', 2);

  // ================================================================== SERVICE CENTERS
  interface CenterDef {
    orgId: string;
    name: string;
    address: string;
    pincode: string;
    lat: number;
    lng: number;
    phone: string;
    services: string[];
    hours: string;
    description: string;
    createdDaysAgo: number;
  }
  function addCenter(def: CenterDef): string {
    const id = newId();
    const org = get<{ contact_email: string | null }>('SELECT contact_email FROM organizations WHERE id = ?', def.orgId)!;
    run(
      `INSERT INTO service_centers (id, organization_id, name, address, city, state, pincode, lat, lng, phone, email, services, operating_hours, description, created_at)
       VALUES (?, ?, ?, ?, 'Hyderabad', 'Telangana', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.orgId,
      def.name,
      def.address,
      def.pincode,
      def.lat,
      def.lng,
      def.phone,
      org.contact_email,
      JSON.stringify(def.services),
      def.hours,
      def.description,
      ago(def.createdDaysAgo),
    );
    return id;
  }

  const centers = {
    voltguru: addCenter({
      orgId: orgs.voltguru,
      name: 'VoltGuru EV Care – Gachibowli',
      address: 'Plot 22, Gachibowli–Miyapur Road, Opp. DLF Cyber City',
      pincode: '500032',
      lat: 17.4401,
      lng: 78.3489,
      phone: '+91 40 5550 1101',
      services: SERVICE_NAMES,
      hours: 'Mon–Sat, 9:00 AM – 7:00 PM',
      description: 'Flagship multi-brand EV service center with high-voltage battery diagnostics, module-level repair, battery replacement assistance and periodic maintenance.',
      createdDaysAgo: 125,
    }),
    ecovolt: addCenter({
      orgId: orgs.ecovolt,
      name: 'EcoVolt EV Service – Kondapur',
      address: 'Survey 78, Kothaguda–Kondapur Main Road',
      pincode: '500084',
      lat: 17.4615,
      lng: 78.342,
      phone: '+91 40 5550 2202',
      services: ['Battery Health Inspection', 'Battery Diagnostic Scan', 'Periodic Maintenance', 'Battery Repair', 'Emergency Battery Diagnosis'],
      hours: 'Mon–Sun, 8:30 AM – 8:00 PM',
      description: 'Neighbourhood EV care studio focused on battery health checks, software diagnostics and preventive maintenance.',
      createdDaysAgo: 100,
    }),
    sparkev: addCenter({
      orgId: orgs.sparkev,
      name: 'SparkEV Diagnostics – Kukatpally',
      address: 'MIG 112, KPHB Colony Main Road',
      pincode: '500072',
      lat: 17.4849,
      lng: 78.3884,
      phone: '+91 90000 20003',
      services: ['Battery Health Inspection', 'Battery Diagnostic Scan', 'Emergency Battery Diagnosis'],
      hours: 'Mon–Sat, 10:00 AM – 6:00 PM',
      description: 'New independent EV diagnostic workshop awaiting platform verification.',
      createdDaysAgo: 3,
    }),
    chargeright: addCenter({
      orgId: orgs.chargeright,
      name: 'ChargeRight Auto EV – LB Nagar',
      address: 'Plot 9, Inner Ring Road, LB Nagar',
      pincode: '500074',
      lat: 17.3457,
      lng: 78.5522,
      phone: '+91 90000 20004',
      services: ['Periodic Maintenance', 'Battery Repair'],
      hours: 'Mon–Sat, 9:00 AM – 7:00 PM',
      description: 'Application rejected pending valid GSTIN and premises verification.',
      createdDaysAgo: 14,
    }),
  };

  // ================================================================== TECHNICIANS
  function addTechnician(userId: string, orgId: string, specialization: string, createdDaysAgo: number, status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE'): string {
    const id = newId();
    const user = get<{ name: string; email: string; phone: string }>('SELECT name, email, phone FROM users WHERE id = ?', userId)!;
    run(
      `INSERT INTO technicians (id, organization_id, user_id, name, email, phone, specialization, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      orgId,
      userId,
      user.name,
      user.email,
      user.phone,
      specialization,
      status,
      ago(createdDaysAgo),
    );
    return id;
  }

  const techs = {
    suresh: addTechnician(users.suresh, orgs.voltguru, 'High-voltage EV battery systems', 110),
    kavita: addTechnician(users.kavita, orgs.voltguru, 'BMS diagnostics & battery pack repair', 62),
    manish: addTechnician(users.manish, orgs.ecovolt, 'Battery diagnostics & module balancing', 82),
  };

  // ================================================================== VEHICLES & BATTERIES
  function addVehicle(def: { ownerId: string; category: string; brand: string; model: string; reg: string; year: number; charger: string | null; notes: string; createdDaysAgo: number }): string {
    const id = newId();
    run(
      `INSERT INTO vehicles (id, owner_id, category, brand, model, registration_number, year, charger_compatibility, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.ownerId,
      def.category,
      def.brand,
      def.model,
      def.reg,
      def.year,
      def.charger,
      def.notes,
      ago(def.createdDaysAgo),
      ago(def.createdDaysAgo),
    );
    return id;
  }

  function addBattery(def: { vehicleId: string; serial: string | null; manufacturer: string | null; chemistry: string | null; capacityKwh: number | null; nominalVoltage: number | null; bms: string | null; manufacturedDate: string | null; createdDaysAgo: number }): string {
    const id = newId();
    run(
      `INSERT INTO batteries (id, vehicle_id, serial_number, manufacturer, chemistry, capacity_kwh, nominal_voltage, bms_type, manufactured_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.vehicleId,
      def.serial,
      def.manufacturer,
      def.chemistry,
      def.capacityKwh,
      def.nominalVoltage,
      def.bms,
      def.manufacturedDate,
      ago(def.createdDaysAgo),
    );
    return id;
  }

  function addWarranty(batteryId: string, provider: string, startDate: string, endDate: string, terms: string, createdDaysAgo: number): string {
    const id = newId();
    run(
      'INSERT INTO warranties (id, battery_id, provider, start_date, end_date, terms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      batteryId,
      provider,
      startDate,
      endDate,
      terms,
      ago(createdDaysAgo),
    );
    return id;
  }

  const vehicles = {
    nexon: addVehicle({ ownerId: users.arjun, category: 'car', brand: 'Tata Motors', model: 'Nexon EV', reg: 'TS09 EA 4521', year: 2023, charger: 'CCS2 fast charging, Type 2 AC', notes: 'Family car. Mostly AC home charging with occasional DC fast charging.', createdDaysAgo: 158 }),
    ola: addVehicle({ ownerId: users.arjun, category: 'two_wheeler', brand: 'Ola Electric', model: 'S1 Pro', reg: 'TS08 GH 7788', year: 2024, charger: 'Home charger / portable 15A socket (illustrative)', notes: 'Daily commute scooter, charged overnight at home.', createdDaysAgo: 92 }),
    ather: addVehicle({ ownerId: users.priya, category: 'two_wheeler', brand: 'Ather Energy', model: '450X', reg: 'TS07 KL 2210', year: 2024, charger: 'Ather home charger / public AC (illustrative)', notes: 'Used for daily office commute; frequent fast charging.', createdDaysAgo: 128 }),
    mg: addVehicle({ ownerId: users.priya, category: 'car', brand: 'MG', model: 'ZS EV', reg: 'TS10 MN 8842', year: 2023, charger: 'CCS2 fast charging, Type 2 AC', notes: 'Weekend car; mostly AC charging at home.', createdDaysAgo: 132 }),
    tvs: addVehicle({ ownerId: users.rohan, category: 'two_wheeler', brand: 'TVS', model: 'iQube', reg: 'TS09 PQ 3091', year: 2025, charger: 'Home 15A socket (illustrative)', notes: 'Short city trips and weekend rides.', createdDaysAgo: 86 }),
    tiago: addVehicle({ ownerId: users.meera, category: 'car', brand: 'Tata Motors', model: 'Tiago EV', reg: 'TS08 RS 6140', year: 2025, charger: 'CCS2 fast charging, Type 2 AC', notes: 'New car; first public fast-charge session.', createdDaysAgo: 46 }),
  };

  const batteries = {
    nexon: addBattery({ vehicleId: vehicles.nexon, serial: 'TATA-NEXON-30KWH-2306004521', manufacturer: 'Tata Motors (illustrative)', chemistry: 'LFP', capacityKwh: 30.2, nominalVoltage: 307.2, bms: 'Smart BMS', manufacturedDate: '2023-06-15', createdDaysAgo: 158 }),
    ola: addBattery({ vehicleId: vehicles.ola, serial: 'OLA-S1P-4KWH-2409007788', manufacturer: 'Ola Electric (illustrative)', chemistry: 'NMC', capacityKwh: 4.0, nominalVoltage: 51.2, bms: 'Smart BMS', manufacturedDate: '2024-09-01', createdDaysAgo: 92 }),
    ather: addBattery({ vehicleId: vehicles.ather, serial: 'ATHER-450X-37KWH-2411002210', manufacturer: 'Ather Energy (illustrative)', chemistry: 'NMC', capacityKwh: 3.7, nominalVoltage: 51.2, bms: 'Smart BMS', manufacturedDate: '2024-11-01', createdDaysAgo: 128 }),
    mg: addBattery({ vehicleId: vehicles.mg, serial: 'MG-ZS-50KWH-2309008842', manufacturer: 'MG (illustrative)', chemistry: 'NMC', capacityKwh: 50.3, nominalVoltage: 350, bms: 'Smart BMS', manufacturedDate: '2023-09-10', createdDaysAgo: 132 }),
    tvs: addBattery({ vehicleId: vehicles.tvs, serial: 'TVS-IQUBE-34KWH-2501003091', manufacturer: 'TVS Motor (illustrative)', chemistry: 'LFP', capacityKwh: 3.4, nominalVoltage: 51.2, bms: 'Smart BMS', manufacturedDate: '2025-01-20', createdDaysAgo: 86 }),
    tiago: addBattery({ vehicleId: vehicles.tiago, serial: 'TATA-TIAGO-24KWH-2505006140', manufacturer: 'Tata Motors (illustrative)', chemistry: 'LFP', capacityKwh: 24.0, nominalVoltage: 307.2, bms: 'Smart BMS', manufacturedDate: '2025-05-10', createdDaysAgo: 46 }),
  };

  addWarranty(batteries.nexon, 'Tata Motors – EV Battery Warranty (illustrative)', '2023-06-15', '2031-06-14', 'Demo record. Confirm actual coverage period and conditions with the manufacturer.', 158);
  addWarranty(batteries.ola, 'Ola Electric – Battery Warranty (illustrative)', '2024-09-01', '2027-08-31', 'Demo record. Confirm actual coverage period and conditions with the manufacturer.', 92);
  addWarranty(batteries.ather, 'Ather Energy – Battery Warranty (illustrative)', '2024-11-01', '2027-10-31', 'Demo record. Confirm actual coverage period and conditions with the manufacturer.', 128);
  addWarranty(batteries.tvs, 'TVS Motor – Battery Warranty (illustrative)', '2025-01-20', '2028-01-19', 'Demo record. Confirm actual coverage period and conditions with the manufacturer.', 86);
  addWarranty(batteries.tiago, 'Tata Motors – EV Battery Warranty (illustrative)', '2025-05-10', '2033-05-09', 'Demo record. Confirm actual coverage period and conditions with the manufacturer.', 46);

  // ================================================================== BATTERY READINGS (synthetic)
  /** Mirrors the physics-inspired synthetic generator used to train the demo AI models. */
  function computeSohAt(p: { cycle: number; atISO: string; manufacturedDate: string; avgTemp: number; maxTemp: number; dod: number; fastShare: number; imbalanceMv: number }): number {
    const ageMonths = Math.max(0, (new Date(p.atISO).getTime() - new Date(p.manufacturedDate).getTime()) / MONTH_MS);
    const cycleFade = 0.022 * p.cycle * (0.7 + 0.9 * p.dod) * Math.exp(0.03 * (p.avgTemp - 25)) * (1 + 0.3 * p.fastShare);
    const calendarFade = 0.05 * ageMonths * Math.exp(0.02 * (p.avgTemp - 25));
    const peakPenalty = 0.04 * Math.pow(Math.max(0, p.maxTemp - 50), 1.5);
    const imbalancePenalty = 0.008 * Math.max(0, p.imbalanceMv - 45);
    return round2(Math.max(52, Math.min(100, 100 - cycleFade - calendarFade - peakPenalty - imbalancePenalty)));
  }

  interface ReadingInput {
    batteryId: string;
    recordedAt: string;
    soh: number;
    soc: number;
    voltage: number;
    current: number;
    temperature: number;
    cycleCount: number;
    cellMin: number;
    cellMax: number;
    resistance: number;
    source: ReadingSource;
    notes: string;
    createdBy: string | null;
  }
  function insertReading(r: ReadingInput): string {
    const id = newId();
    run(
      `INSERT INTO battery_readings (id, battery_id, recorded_at, soh, soc, voltage, current, temperature, cycle_count,
         cell_voltage_min, cell_voltage_max, internal_resistance_mohm, source, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      r.batteryId,
      r.recordedAt,
      r.soh,
      r.soc,
      r.voltage,
      r.current,
      r.temperature,
      r.cycleCount,
      r.cellMin,
      r.cellMax,
      r.resistance,
      r.source,
      r.notes,
      r.createdBy,
      r.recordedAt,
    );
    return id;
  }

  interface SeriesConfig {
    batteryId: string;
    nominalVoltage: number;
    capacityKwh: number;
    cellCount: number;
    manufacturedDate: string;
    firstDaysAgo: number;
    stepDays: number;
    count: number;
    startCycles: number;
    cycleStep: number;
    avgTemp: number;
    maxTemp: number;
    dod: number;
    fastShare: number;
    temps: number[];
    socs: number[];
    imbalanceStart: number;
    imbalanceStep: number;
    irStart: number;
    irStep: number;
    ownerId: string;
    lastSource?: ReadingSource;
    techUserId?: string;
    notes: string;
    lastNotes?: string;
  }
  function addReadingSeries(cfg: SeriesConfig): string[] {
    const ids: string[] = [];
    for (let i = 0; i < cfg.count; i += 1) {
      const recordedAt = ago(cfg.firstDaysAgo - i * cfg.stepDays);
      const cycle = cfg.startCycles + i * cfg.cycleStep;
      const soc = cfg.socs[i % cfg.socs.length];
      const temperature = cfg.temps[i % cfg.temps.length];
      const imbalance = cfg.imbalanceStart + i * cfg.imbalanceStep;
      const soh = computeSohAt({
        cycle,
        atISO: recordedAt,
        manufacturedDate: cfg.manufacturedDate,
        avgTemp: cfg.avgTemp,
        maxTemp: cfg.maxTemp,
        dod: cfg.dod,
        fastShare: cfg.fastShare,
        imbalanceMv: imbalance,
      });
      const voltage = round1(cfg.nominalVoltage * (0.9 + (0.12 * soc) / 100));
      const cellV = voltage / cfg.cellCount;
      const cellMin = Math.round((cellV - imbalance / 2000) * 1000) / 1000;
      const cellMax = Math.round((cellMin + imbalance / 1000) * 1000) / 1000;
      const direction = i % 2 === 0 ? 1 : -1;
      const packAmps = (cfg.capacityKwh * 1000) / cfg.nominalVoltage;
      const current = round1(Math.max(-125, Math.min(125, direction * packAmps * 0.25)));
      const resistance = round1(cfg.irStart + i * cfg.irStep + (i % 3 === 0 ? 0.4 : 0));
      const isLast = i === cfg.count - 1;
      const source: ReadingSource = isLast && cfg.lastSource ? cfg.lastSource : 'SIMULATED';
      ids.push(
        insertReading({
          batteryId: cfg.batteryId,
          recordedAt,
          soh,
          soc,
          voltage,
          current,
          temperature,
          cycleCount: cycle,
          cellMin,
          cellMax,
          resistance,
          source,
          notes: isLast && cfg.lastNotes ? cfg.lastNotes : cfg.notes,
          createdBy: isLast && cfg.techUserId ? cfg.techUserId : cfg.ownerId,
        }),
      );
    }
    return ids;
  }

  async function analyzeAndBackdate(batteryId: string, atISO: string, actorId: string | null) {
    const reading = get<ReadingRow>(
      'SELECT * FROM battery_readings WHERE battery_id = ? ORDER BY recorded_at DESC, created_at DESC LIMIT 1',
      batteryId,
    )!;
    const result = await analyzeReading({ batteryId, reading, actorId, notify: false });
    run('UPDATE ai_predictions SET created_at = ? WHERE id = ?', atISO, result.prediction.id);
    run('UPDATE battery_reports SET created_at = ? WHERE id = ?', atISO, result.report.id);
    return { predictionId: result.prediction.id, reportId: result.report.id, risk: result.prediction.risk_level, soh: result.prediction.soh_estimate, engine: result.ai.engine ?? 'unknown' };
  }

  const analysis: Record<string, { predictionId: string; reportId: string; risk: string | null; soh: number | null; engine: string }> = {};

  // Arjun's Ola S1 Pro - primary demo battery: steady weekly history ending 2 days ago at ~91% SOH.
  addReadingSeries({
    batteryId: batteries.ola,
    nominalVoltage: 51.2,
    capacityKwh: 4.0,
    cellCount: 14,
    manufacturedDate: '2024-09-01',
    firstDaysAgo: 79,
    stepDays: 7,
    count: 12,
    startCycles: 20,
    cycleStep: 18,
    avgTemp: 28.5,
    maxTemp: 37,
    dod: 0.72,
    fastShare: 0.2,
    temps: [27.2, 29.1, 26.8, 30.4, 28.3, 31.6, 27.6, 30.8, 28.4, 29.2, 30.1, 32.0],
    socs: [64, 52, 70, 48, 61, 57, 72, 50, 66, 49, 68, 58],
    imbalanceStart: 20,
    imbalanceStep: 1.8,
    irStart: 42,
    irStep: 1.0,
    ownerId: users.arjun,
    lastSource: 'TEST_DEVICE',
    techUserId: users.suresh,
    notes: 'Weekly simulated BMS sync (seeded demo data).',
    lastNotes: 'Test-device capture at VoltGuru check-in (seeded demo reading). Cell balance drift noted at high SOC.',
  });

  // Arjun's Nexon EV - normal weekly history followed by a high-temperature test-device event during inspection.
  addReadingSeries({
    batteryId: batteries.nexon,
    nominalVoltage: 307.2,
    capacityKwh: 30.2,
    cellCount: 96,
    manufacturedDate: '2023-06-15',
    firstDaysAgo: 94,
    stepDays: 7,
    count: 10,
    startCycles: 24,
    cycleStep: 16,
    avgTemp: 29,
    maxTemp: 41,
    dod: 0.75,
    fastShare: 0.3,
    temps: [28.2, 30.4, 27.5, 31.0, 28.8, 32.1, 29.3, 30.0, 31.4, 28.9],
    socs: [58, 45, 66, 52, 61, 48, 70, 55, 63, 50],
    imbalanceStart: 16,
    imbalanceStep: 2.0,
    irStart: 46,
    irStep: 1.1,
    ownerId: users.arjun,
    notes: 'Weekly simulated BMS sync (seeded demo data).',
  });
  {
    const at = ago(24);
    const hotCycles = 184;
    const hotSoc = 54;
    const hotImbalance = 76;
    const hotTemp = 58.5;
    const hotSoh = computeSohAt({ cycle: hotCycles, atISO: at, manufacturedDate: '2023-06-15', avgTemp: 29, maxTemp: hotTemp, dod: 0.75, fastShare: 0.3, imbalanceMv: hotImbalance });
    const hotVoltage = round1(307.2 * (0.9 + (0.12 * hotSoc) / 100) * 0.965);
    const hotCell = hotVoltage / 96;
    insertReading({
      batteryId: batteries.nexon,
      recordedAt: at,
      soh: hotSoh,
      soc: hotSoc,
      voltage: hotVoltage,
      current: round1((30.2 * 1000 / 307.2) * 0.55),
      temperature: hotTemp,
      cycleCount: hotCycles,
      cellMin: Math.round((hotCell - hotImbalance / 2000) * 1000) / 1000,
      cellMax: Math.round((hotCell - hotImbalance / 2000 + hotImbalance / 1000) * 1000) / 1000,
      resistance: 64,
      source: 'TEST_DEVICE',
      notes: 'Peak-temperature load-test capture during inspection (58.5 °C, seeded demo reading).',
      createdBy: users.suresh,
    });
  }

  // Priya's Ather 450X - accelerated degradation history ending 3 days ago (~70% SOH).
  addReadingSeries({
    batteryId: batteries.ather,
    nominalVoltage: 51.2,
    capacityKwh: 3.7,
    cellCount: 14,
    manufacturedDate: '2024-11-01',
    firstDaysAgo: 59,
    stepDays: 7,
    count: 9,
    startCycles: 220,
    cycleStep: 40,
    avgTemp: 33,
    maxTemp: 45,
    dod: 0.9,
    fastShare: 0.5,
    temps: [31.5, 33.2, 34.8, 32.0, 35.1, 33.7, 36.2, 34.0, 41.0],
    socs: [62, 44, 70, 50, 58, 47, 66, 53, 60],
    imbalanceStart: 48,
    imbalanceStep: 5,
    irStart: 58,
    irStep: 3.5,
    ownerId: users.priya,
    lastSource: 'TEST_DEVICE',
    techUserId: users.manish,
    notes: 'Weekly simulated BMS sync (seeded demo data).',
    lastNotes: 'Test-device capacity check at EcoVolt (seeded demo reading). Module 4 cell groups are weak; imbalance 88 mV.',
  });

  // Priya's MG ZS EV - gentle history, no AI analysis yet.
  addReadingSeries({
    batteryId: batteries.mg,
    nominalVoltage: 350,
    capacityKwh: 50.3,
    cellCount: 96,
    manufacturedDate: '2023-09-10',
    firstDaysAgo: 75,
    stepDays: 14,
    count: 6,
    startCycles: 40,
    cycleStep: 14,
    avgTemp: 28.5,
    maxTemp: 36,
    dod: 0.65,
    fastShare: 0.25,
    temps: [27.8, 29.3, 28.1, 30.2, 28.6, 29.5],
    socs: [62, 50, 74, 55, 68, 48],
    imbalanceStart: 18,
    imbalanceStep: 2.2,
    irStart: 44,
    irStep: 0.8,
    ownerId: users.priya,
    notes: 'Fortnightly simulated BMS sync (seeded demo data).',
  });

  // Rohan's TVS iQube - healthy weekly history ending 15 days ago.
  addReadingSeries({
    batteryId: batteries.tvs,
    nominalVoltage: 51.2,
    capacityKwh: 3.4,
    cellCount: 14,
    manufacturedDate: '2025-01-20',
    firstDaysAgo: 64,
    stepDays: 7,
    count: 8,
    startCycles: 30,
    cycleStep: 12,
    avgTemp: 28,
    maxTemp: 34,
    dod: 0.7,
    fastShare: 0.15,
    temps: [27.2, 28.6, 26.9, 29.4, 27.8, 30.1, 28.3, 29.0],
    socs: [60, 48, 68, 54, 72, 46, 64, 52],
    imbalanceStart: 16,
    imbalanceStep: 1.8,
    irStart: 40,
    irStep: 0.9,
    ownerId: users.rohan,
    lastSource: 'TEST_DEVICE',
    techUserId: users.manish,
    notes: 'Weekly simulated BMS sync (seeded demo data).',
    lastNotes: 'Test-device capture during periodic maintenance at EcoVolt (seeded demo reading).',
  });

  analysis.ola = await analyzeAndBackdate(batteries.ola, ago(2), users.suresh);
  analysis.nexon = await analyzeAndBackdate(batteries.nexon, ago(24), users.suresh);
  analysis.ather = await analyzeAndBackdate(batteries.ather, ago(3), users.manish);
  analysis.tvs = await analyzeAndBackdate(batteries.tvs, ago(15), users.manish);

  // ================================================================== SERVICE REQUESTS & JOB CARDS
  type ChecklistItem = { id: string; label: string; checked: boolean; note?: string | null };

  function addServiceRequest(def: {
    reference: string;
    customerId: string;
    centerId: string;
    vehicleId: string;
    serviceType: string;
    description: string;
    preferredDate: string;
    timeSlot: string;
    status: string;
    estimatedCost: number;
    finalCost?: number | null;
    serviceMode?: 'center' | 'home' | 'pickup_drop' | 'roadside' | 'walk_in';
    pickupAddress?: string | null;
    pickupStatus?: string | null;
    pickupPerson?: string | null;
    roadsideStatus?: string | null;
    assignedMobileTech?: string | null;
    emergencyContact?: string | null;
    createdDaysAgo: number;
    updatedDaysAgo: number;
  }): string {
    const id = newId();
    run(
      `INSERT INTO service_requests (id, reference, customer_id, center_id, vehicle_id, service_type, description, preferred_date, time_slot, status, estimated_cost, final_cost, service_mode, pickup_address, pickup_status, pickup_person, roadside_status, assigned_mobile_tech, emergency_contact, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.reference,
      def.customerId,
      def.centerId,
      def.vehicleId,
      def.serviceType,
      def.description,
      def.preferredDate,
      def.timeSlot,
      def.status,
      def.estimatedCost,
      def.finalCost ?? null,
      def.serviceMode ?? 'center',
      def.pickupAddress ?? null,
      def.pickupStatus ?? null,
      def.pickupPerson ?? null,
      def.roadsideStatus ?? null,
      def.assignedMobileTech ?? null,
      def.emergencyContact ?? null,
      ago(def.createdDaysAgo),
      ago(def.updatedDaysAgo),
    );
    return id;
  }

  function addHistory(requestId: string, status: string, note: string, actorId: string | null, actorName: string, actorRole: string, atDaysAgo: number): void {
    run(
      `INSERT INTO service_status_history (id, service_request_id, status, note, changed_by, changed_by_name, changed_by_role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      requestId,
      status,
      note,
      actorId,
      actorName,
      actorRole,
      ago(atDaysAgo),
    );
  }

  function addJobCard(def: {
    requestId: string;
    technicianId: string;
    checklist: ChecklistItem[];
    inspectionNotes?: string | null;
    diagnosis?: string | null;
    repairNotes?: string | null;
    photos?: string[];
    finalReport?: string | null;
    status: string;
    startedDaysAgo?: number | null;
    completedDaysAgo?: number | null;
    createdDaysAgo: number;
    updatedDaysAgo: number;
  }): string {
    const id = newId();
    run(
      `INSERT INTO job_cards (id, service_request_id, technician_id, checklist, inspection_notes, diagnosis, repair_notes, photos, final_report, status, started_at, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.requestId,
      def.technicianId,
      JSON.stringify(def.checklist),
      def.inspectionNotes ?? null,
      def.diagnosis ?? null,
      def.repairNotes ?? null,
      JSON.stringify(def.photos ?? []),
      def.finalReport ?? null,
      def.status,
      def.startedDaysAgo != null ? ago(def.startedDaysAgo) : null,
      def.completedDaysAgo != null ? ago(def.completedDaysAgo) : null,
      ago(def.createdDaysAgo),
      ago(def.updatedDaysAgo),
    );
    return id;
  }

  function addRepair(def: { jobId: string; repairType: string; description: string; partsUsed: string[]; cost: number; createdBy: string | null; atDaysAgo: number }): string {
    const id = newId();
    run(
      `INSERT INTO repair_records (id, job_card_id, repair_type, description, parts_used, cost, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.jobId,
      def.repairType,
      def.description,
      JSON.stringify(def.partsUsed),
      round2(def.cost),
      def.createdBy,
      ago(def.atDaysAgo),
    );
    return id;
  }

  function addReview(def: { customerId: string; organizationId: string; requestId?: string | null; rating: number; comment: string; daysAgo: number }): string {
    const id = newId();
    run(
      `INSERT INTO reviews (id, customer_id, organization_id, service_request_id, rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.customerId,
      def.organizationId,
      def.requestId ?? null,
      def.rating,
      def.comment,
      ago(def.daysAgo),
    );
    return id;
  }

  interface InvoiceDef {
    invoiceNumber: string;
    customerId: string;
    organizationId: string;
    serviceRequestId?: string | null;
    sessionId?: string | null;
    category: 'SERVICE' | 'CHARGING';
    description: string;
    subtotal: number;
    notes?: string | null;
    createdDaysAgo: number;
    status: 'PENDING' | 'PAID';
    method?: string | null;
    payRef?: string | null;
    paidDaysAgo?: number | null;
  }
  function addInvoicePayment(def: InvoiceDef): { invoiceId: string; paymentId: string; total: number } {
    const invoiceId = newId();
    const paymentId = newId();
    const subtotal = round2(def.subtotal);
    const tax = round2(subtotal * TAX_RATE);
    const total = round2(subtotal + tax);
    const createdAt = ago(def.createdDaysAgo);
    const paidAt = def.status === 'PAID' ? ago(def.paidDaysAgo ?? def.createdDaysAgo) : null;
    run(
      `INSERT INTO invoices (id, invoice_number, customer_id, organization_id, service_request_id, charging_session_id, category, description, subtotal, tax, total, status, notes, due_date, created_at, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      invoiceId,
      def.invoiceNumber,
      def.customerId,
      def.organizationId,
      def.serviceRequestId ?? null,
      def.sessionId ?? null,
      def.category,
      def.description,
      subtotal,
      tax,
      total,
      def.status,
      def.notes ?? null,
      inDays(7 - def.createdDaysAgo),
      createdAt,
      paidAt,
    );
    run(
      `INSERT INTO payments (id, user_id, invoice_id, amount, type, status, method, reference, gateway, notes, created_at, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SIMULATED', ?, ?, ?)`,
      paymentId,
      def.customerId,
      invoiceId,
      total,
      def.category,
      def.status === 'PAID' ? 'PAID' : 'PENDING',
      def.method ?? null,
      def.payRef ?? null,
      def.status === 'PAID'
        ? 'Payment recorded using the simulated demo gateway. No real money was moved.'
        : 'Awaiting payment via the simulated demo gateway. No real money moves in this demo.',
      createdAt,
      paidAt,
    );
    if (def.sessionId) {
      run('UPDATE charging_sessions SET invoice_id = ?, amount = ? WHERE id = ?', invoiceId, total, def.sessionId);
    }
    return { invoiceId, paymentId, total };
  }

  // ---------------------------------------------------------------- SR1: Arjun · Ola S1 Pro · VoltGuru · INSPECTION
  const sr1 = addServiceRequest({
    reference: 'SVC-DEMO-1001',
    customerId: users.arjun,
    centerId: centers.voltguru,
    vehicleId: vehicles.ola,
    serviceType: 'Battery Diagnostic Scan',
    description: 'Range has dropped noticeably over the last month and the scooter takes longer to charge. Would like a full battery diagnostic.',
    preferredDate: inDays(2),
    timeSlot: '11:00 – 13:00',
    status: 'INSPECTION',
    estimatedCost: 799,
    createdDaysAgo: 2.1,
    updatedDaysAgo: 1.0,
  });
  addHistory(sr1, 'PENDING', 'Service request submitted by customer.', users.arjun, 'Arjun Mehta', 'customer', 2.1);
  addHistory(sr1, 'CONFIRMED', 'Appointment confirmed by VoltGuru EV Care. Please bring the vehicle along with the charging cable.', users.vikram, 'Vikram Reddy', 'center_owner', 2.05);
  addHistory(sr1, 'VEHICLE_RECEIVED', 'Vehicle received at the service center. Check-in inspection pending.', users.vikram, 'Vikram Reddy', 'center_owner', 1.05);
  addHistory(sr1, 'INSPECTION', 'Assigned to Suresh Patil. Battery inspection is in progress.', users.vikram, 'Vikram Reddy', 'center_owner', 1.0);
  const job1 = addJobCard({
    requestId: sr1,
    technicianId: techs.suresh,
    checklist: [
      { id: 'checkin', label: 'Vehicle check-in & customer symptom notes recorded', checked: true, note: 'Range drop and slower charging reported.' },
      { id: 'visual', label: 'Visual inspection of battery enclosure, connectors & mounts', checked: true, note: 'No swelling, dents or connector damage observed.' },
      { id: 'bms', label: 'BMS fault codes & telemetry read-out', checked: true, note: 'No active fault codes. Historical cell imbalance warning at high SOC.' },
      { id: 'thermal', label: 'Thermal management & cooling check', checked: false, note: null },
      { id: 'capacity', label: 'Capacity / range verification test', checked: false, note: null },
      { id: 'safety', label: 'High-voltage isolation & insulation check', checked: false, note: null },
    ],
    inspectionNotes: 'Initial check-in and BMS read-out complete. Cell balance drifts at high SOC; thermal and capacity tests still to be completed before the diagnosis is finalised.',
    status: 'ASSIGNED',
    createdDaysAgo: 1.0,
    startedDaysAgo: 1.05,
    updatedDaysAgo: 0.83,
  });
  run(
    `INSERT INTO spare_part_requests (id, job_card_id, organization_id, requested_by, part_name, quantity, notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?, ?)`,
    newId(),
    job1,
    orgs.voltguru,
    users.suresh,
    'Cell Balancing Harness',
    1,
    'May be needed if module balancing is approved after diagnosis.',
    ago(18 / 24),
    ago(18 / 24),
  );

  // ---------------------------------------------------------------- SR2: Arjun · Tata Nexon EV · VoltGuru · COMPLETED
  const sr2 = addServiceRequest({
    reference: 'SVC-DEMO-1002',
    customerId: users.arjun,
    centerId: centers.voltguru,
    vehicleId: vehicles.nexon,
    serviceType: 'Battery Health Inspection',
    description: 'High temperature warning appeared during a DC fast charge session. Requesting a battery health inspection and thermal check.',
    preferredDate: agoDate(24),
    timeSlot: '09:00 – 11:00',
    status: 'COMPLETED',
    estimatedCost: 499,
    finalCost: 1149,
    createdDaysAgo: 27,
    updatedDaysAgo: 23.7,
  });
  addHistory(sr2, 'PENDING', 'Service request submitted by customer.', users.arjun, 'Arjun Mehta', 'customer', 27);
  addHistory(sr2, 'CONFIRMED', 'Booking confirmed for 09:00 – 11:00. Please carry the vehicle registration and charging cable.', users.vikram, 'Vikram Reddy', 'center_owner', 26.8);
  addHistory(sr2, 'VEHICLE_RECEIVED', 'Vehicle received at the service center.', users.vikram, 'Vikram Reddy', 'center_owner', 24.3);
  addHistory(sr2, 'INSPECTION', 'Assigned to Suresh Patil. Battery inspection is in progress.', users.vikram, 'Vikram Reddy', 'center_owner', 24.25);
  addHistory(sr2, 'DIAGNOSIS_COMPLETED', 'Thermal event traced to a blocked cooling duct and degraded thermal pad. AI report flags a high-temperature event; no cell swelling found.', users.suresh, 'Suresh Patil', 'technician', 24.15);
  addHistory(sr2, 'REPAIR_APPROVED', 'Customer approved cooling-duct service and thermal pad replacement (INR 650).', users.arjun, 'Arjun Mehta', 'customer', 24.05);
  addHistory(sr2, 'REPAIR_IN_PROGRESS', 'Cooling duct cleaned; thermal pad replacement underway.', users.suresh, 'Suresh Patil', 'technician', 24.0);
  addHistory(sr2, 'QUALITY_CHECK', 'Post-service thermal test completed. Peak temperature 41 °C under load; fan operation normal.', users.suresh, 'Suresh Patil', 'technician', 23.8);
  addHistory(sr2, 'COMPLETED', 'Quality check passed. Vehicle ready for delivery; invoice generated.', users.vikram, 'Vikram Reddy', 'center_owner', 23.7);
  const job2 = addJobCard({
    requestId: sr2,
    technicianId: techs.suresh,
    checklist: [
      { id: 'checkin', label: 'Vehicle check-in & customer symptom notes recorded', checked: true, note: 'High-temperature alert during DC fast charging reported.' },
      { id: 'visual', label: 'Visual inspection of battery enclosure, connectors & mounts', checked: true, note: 'No swelling, dents or connector damage observed.' },
      { id: 'bms', label: 'BMS fault codes & telemetry read-out', checked: true, note: 'Historical thermal warning reviewed; no active fault codes after service.' },
      { id: 'thermal', label: 'Thermal management & cooling check', checked: true, note: 'Cooling duct cleared; thermal pad replaced; post-service load test peaked at 41 °C.' },
      { id: 'capacity', label: 'Capacity / range verification test', checked: true, note: 'Capacity and range verification completed; no abnormal drop.' },
      { id: 'safety', label: 'High-voltage isolation & insulation check', checked: true, note: 'Insulation resistance and HV isolation checks passed.' },
    ],
    inspectionNotes: 'Cooling duct partially blocked by debris and the thermal pad had hardened. Cells balanced within 31 mV after service.',
    diagnosis: 'High-temperature event during DC fast charging caused by restricted airflow in the cooling duct and a degraded thermal pad. AI report flags a thermal anomaly (58.5 °C peak) but no cell swelling, leakage or mechanical damage was found.',
    repairNotes: 'Removed debris from the cooling duct, replaced the thermal pad and re-tested under load. Fan and coolant flow verified.',
    finalReport:
      'Battery pack inspected following a high-temperature alert. Cooling duct debris was cleared and the thermal pad replaced. Post-service load test peaked at 41 °C with normal fan operation. Pack insulation and cell balance verified. No swelling or physical damage observed. Advise avoiding repeated DC fast charging above 80% SOC and re-checking thermal performance in 3 months.',
    status: 'COMPLETED',
    startedDaysAgo: 24.25,
    completedDaysAgo: 23.7,
    createdDaysAgo: 24.25,
    updatedDaysAgo: 23.7,
  });
  addRepair({
    jobId: job2,
    repairType: 'Battery cooling system service',
    description: 'Cleared debris from the battery cooling duct and replaced the hardened thermal pad; verified fan operation and post-service temperatures.',
    partsUsed: ['Thermal Interface Pad 100mm'],
    cost: 650,
    createdBy: users.suresh,
    atDaysAgo: 24.0,
  });
  const invSr2 = addInvoicePayment({
    invoiceNumber: 'INV-S-DEMO-0001',
    customerId: users.arjun,
    organizationId: orgs.voltguru,
    serviceRequestId: sr2,
    category: 'SERVICE',
    description: 'Battery Health Inspection – Tata Motors Nexon EV (TS09 EA 4521) • Ref SVC-DEMO-1002',
    subtotal: 1149,
    notes: 'Includes battery cooling-duct service and thermal pad replacement (INR 650). 18% tax is illustrative for this demo.',
    createdDaysAgo: 23.7,
    status: 'PAID',
    method: 'UPI',
    payRef: 'SIM-UPI-8F3K2A',
    paidDaysAgo: 23.6,
  });
  addReview({
    customerId: users.arjun,
    organizationId: orgs.voltguru,
    requestId: sr2,
    rating: 5,
    comment: 'The team explained every reading and shared a clear battery health report. My Nexon feels much better after the cooling duct service.',
    daysAgo: 22.5,
  });

  // ---------------------------------------------------------------- SR3: Priya · Ather 450X · EcoVolt · DIAGNOSIS_COMPLETED
  const sr3 = addServiceRequest({
    reference: 'SVC-DEMO-1003',
    customerId: users.priya,
    centerId: centers.ecovolt,
    vehicleId: vehicles.ather,
    serviceType: 'Battery Diagnostic Scan',
    description: 'Riding range has fallen from about 110 km to under 75 km on a full charge, and the scooter enters low-power mode at 20%.',
    preferredDate: agoDate(3),
    timeSlot: '14:00 – 16:00',
    status: 'DIAGNOSIS_COMPLETED',
    estimatedCost: 799,
    createdDaysAgo: 5,
    updatedDaysAgo: 3.05,
  });
  addHistory(sr3, 'PENDING', 'Service request submitted by customer.', users.priya, 'Priya Sharma', 'customer', 5);
  addHistory(sr3, 'CONFIRMED', 'Appointment confirmed for 14:00 – 16:00 at EcoVolt EV Service – Kondapur.', users.sana, 'Sana Khan', 'center_owner', 4.8);
  addHistory(sr3, 'VEHICLE_RECEIVED', 'Vehicle received at the service center.', users.sana, 'Sana Khan', 'center_owner', 3.2);
  addHistory(sr3, 'INSPECTION', 'Assigned to Manish Gupta. Battery inspection is in progress.', users.sana, 'Sana Khan', 'center_owner', 3.15);
  addHistory(sr3, 'DIAGNOSIS_COMPLETED', 'Capacity test and module balance check completed. Diagnosis shared with the customer for approval.', users.manish, 'Manish Gupta', 'technician', 3.05);
  addJobCard({
    requestId: sr3,
    technicianId: techs.manish,
    checklist: [
      { id: 'checkin', label: 'Vehicle check-in & customer symptom notes recorded', checked: true, note: 'Reduced range and early low-power mode reported.' },
      { id: 'visual', label: 'Visual inspection of battery enclosure, connectors & mounts', checked: true, note: 'No swelling or physical damage observed.' },
      { id: 'bms', label: 'BMS fault codes & telemetry read-out', checked: true, note: 'BMS logs show repeated cell-imbalance warnings in Module 4.' },
      { id: 'thermal', label: 'Thermal management & cooling check', checked: true, note: 'No abnormal temperature events recorded; cooling is functional.' },
      { id: 'capacity', label: 'Capacity / range verification test', checked: true, note: 'Usable capacity measured at about 71% of rated 3.7 kWh.' },
      { id: 'safety', label: 'High-voltage isolation & insulation check', checked: true, note: 'HV isolation check passed.' },
    ],
    inspectionNotes: 'Capacity test measured roughly 2.62 kWh usable (about 71% of rated 3.7 kWh). Cell group imbalance is 88 mV at 90% SOC; Module 4 is the weakest module.',
    diagnosis:
      'Battery health has declined to roughly 70% of rated capacity with two weak cell groups in Module 4. AI-assisted degradation projection indicates accelerated fade. Recommended work: module-level balancing and replacement of the two weak cell groups. No swelling or thermal damage found. Awaiting customer approval to proceed.',
    status: 'DIAGNOSIS_COMPLETE',
    startedDaysAgo: 3.2,
    createdDaysAgo: 3.15,
    updatedDaysAgo: 3.05,
  });

  // ---------------------------------------------------------------- SR4: Rohan · TVS iQube · EcoVolt · COMPLETED
  const sr4 = addServiceRequest({
    reference: 'SVC-DEMO-1004',
    customerId: users.rohan,
    centerId: centers.ecovolt,
    vehicleId: vehicles.tvs,
    serviceType: 'Periodic Maintenance',
    description: 'Scheduled 6-month check-up. Scooter feels fine but would like connectors and battery cooling checked.',
    preferredDate: agoDate(15),
    timeSlot: '11:00 – 13:00',
    status: 'COMPLETED',
    estimatedCost: 899,
    finalCost: 899,
    createdDaysAgo: 20,
    updatedDaysAgo: 14.9,
  });
  addHistory(sr4, 'PENDING', 'Service request submitted by customer.', users.rohan, 'Rohan Verma', 'customer', 20);
  addHistory(sr4, 'CONFIRMED', 'Appointment confirmed for 11:00 – 13:00 at EcoVolt EV Service – Kondapur.', users.sana, 'Sana Khan', 'center_owner', 19.7);
  addHistory(sr4, 'VEHICLE_RECEIVED', 'Vehicle received at the service center.', users.sana, 'Sana Khan', 'center_owner', 15.3);
  addHistory(sr4, 'INSPECTION', 'Assigned to Manish Gupta. Battery inspection is in progress.', users.sana, 'Sana Khan', 'center_owner', 15.25);
  addHistory(sr4, 'DIAGNOSIS_COMPLETED', 'No faults found. Pack health is within the expected range; routine maintenance is sufficient.', users.manish, 'Manish Gupta', 'technician', 15.15);
  addHistory(sr4, 'REPAIR_APPROVED', 'No repair work required. Routine maintenance approved for closure with the customer.', users.sana, 'Sana Khan', 'center_owner', 15.1);
  addHistory(sr4, 'REPAIR_IN_PROGRESS', 'Firmware check, connector cleaning and coolant top-up completed.', users.manish, 'Manish Gupta', 'technician', 15.05);
  addHistory(sr4, 'QUALITY_CHECK', 'Final road test and charging check completed.', users.manish, 'Manish Gupta', 'technician', 14.95);
  addHistory(sr4, 'COMPLETED', 'Quality check passed. Vehicle ready for delivery; invoice generated.', users.sana, 'Sana Khan', 'center_owner', 14.9);
  addJobCard({
    requestId: sr4,
    technicianId: techs.manish,
    checklist: [
      { id: 'checkin', label: 'Vehicle check-in & customer symptom notes recorded', checked: true, note: 'Routine 6-month maintenance; no complaints.' },
      { id: 'visual', label: 'Visual inspection of battery enclosure, connectors & mounts', checked: true, note: 'No damage. Charging pins clean and undamaged.' },
      { id: 'bms', label: 'BMS fault codes & telemetry read-out', checked: true, note: 'No fault codes. Cell balance 22 mV.' },
      { id: 'thermal', label: 'Thermal management & cooling check', checked: true, note: 'Normal temperatures during charge test.' },
      { id: 'capacity', label: 'Capacity / range verification test', checked: true, note: 'Range and capacity consistent with battery age.' },
      { id: 'safety', label: 'High-voltage isolation & insulation check', checked: true, note: 'Insulation check passed.' },
    ],
    inspectionNotes: 'Battery pack and BMS checked. Cell balance 22 mV; connector temperature normal.',
    diagnosis: 'No faults found. Pack health is within the expected range for its age and usage. Routine maintenance only.',
    repairNotes: 'Firmware verified, charging connectors cleaned, coolant level topped up and tyre pressure checked.',
    finalReport:
      'Periodic maintenance completed. Battery health check passed with no faults. Connectors cleaned, coolant topped up and firmware verified. Recommend continuing routine checks every 6 months and avoiding prolonged storage at very high state of charge.',
    status: 'COMPLETED',
    startedDaysAgo: 15.25,
    completedDaysAgo: 14.9,
    createdDaysAgo: 15.25,
    updatedDaysAgo: 14.9,
  });
  const invSr4 = addInvoicePayment({
    invoiceNumber: 'INV-S-DEMO-0002',
    customerId: users.rohan,
    organizationId: orgs.ecovolt,
    serviceRequestId: sr4,
    category: 'SERVICE',
    description: 'Periodic Maintenance – TVS iQube (TS09 PQ 3091) • Ref SVC-DEMO-1004',
    subtotal: 899,
    notes: '18% tax is illustrative for this demo.',
    createdDaysAgo: 14.9,
    status: 'PAID',
    method: 'Card',
    payRef: 'SIM-CARD-7H2M9Q',
    paidDaysAgo: 14.6,
  });
  addReview({
    customerId: users.rohan,
    organizationId: orgs.ecovolt,
    requestId: sr4,
    rating: 4,
    comment: 'Booked a periodic check-up for my iQube. Inspection was thorough and the staff kept me updated about the delivery time.',
    daysAgo: 13,
  });

  // ---------------------------------------------------------------- SR5: Priya · MG ZS EV · EcoVolt · PENDING
  const sr5 = addServiceRequest({
    reference: 'SVC-DEMO-1005',
    customerId: users.priya,
    centerId: centers.ecovolt,
    vehicleId: vehicles.mg,
    serviceType: 'Periodic Maintenance',
    description: 'Annual periodic maintenance and battery health check ahead of a long road trip.',
    preferredDate: inDays(4),
    timeSlot: '11:00 – 13:00',
    status: 'PENDING',
    estimatedCost: 899,
    createdDaysAgo: 0.25,
    updatedDaysAgo: 0.25,
  });
  addHistory(sr5, 'PENDING', 'Service request submitted by customer.', users.priya, 'Priya Sharma', 'customer', 0.25);

  // ---------------------------------------------------------------- SR6: Rohan · TVS iQube · VoltGuru · CONFIRMED
  const sr6 = addServiceRequest({
    reference: 'SVC-DEMO-1006',
    customerId: users.rohan,
    centerId: centers.voltguru,
    vehicleId: vehicles.tvs,
    serviceType: 'Emergency Battery Diagnosis',
    description: 'Scooter loses power and slows abruptly when charge falls below 20%. Happened twice this week.',
    preferredDate: inDays(1),
    timeSlot: '16:00 – 18:00',
    status: 'CONFIRMED',
    estimatedCost: 999,
    createdDaysAgo: 0.83,
    updatedDaysAgo: 0.6,
  });
  addHistory(sr6, 'PENDING', 'Service request submitted by customer.', users.rohan, 'Rohan Verma', 'customer', 0.83);
  addHistory(sr6, 'CONFIRMED', 'Priority slot confirmed for 16:00 – 18:00. Please bring the scooter with at least 30% charge if possible.', users.vikram, 'Vikram Reddy', 'center_owner', 0.6);

  // ---------------------------------------------------------------- SR7: Arjun · Nexon EV · VoltGuru · PICKUP & DROP
  const sr7 = addServiceRequest({
    reference: 'SVC-DEMO-1007',
    customerId: users.arjun,
    centerId: centers.voltguru,
    vehicleId: vehicles.nexon,
    serviceType: 'Pickup & Drop Service',
    description: 'Would like the car collected from home for a periodic battery check and returned the same evening.',
    preferredDate: inDays(1),
    timeSlot: '09:00 – 11:00',
    status: 'CONFIRMED',
    estimatedCost: 399,
    serviceMode: 'pickup_drop',
    pickupAddress: 'Flat 402, Lakeview Residency, Gachibowli, Hyderabad 500032',
    pickupStatus: 'ASSIGNED',
    pickupPerson: 'Ramesh (pickup driver)',
    createdDaysAgo: 0.7,
    updatedDaysAgo: 0.4,
  });
  addHistory(sr7, 'PENDING', 'Pickup & drop service request submitted by customer.', users.arjun, 'Arjun Mehta', 'customer', 0.7);
  addHistory(sr7, 'CONFIRMED', 'Pickup slot confirmed. Driver assigned for 09:00 – 11:00 tomorrow.', users.vikram, 'Vikram Reddy', 'center_owner', 0.4);

  // ---------------------------------------------------------------- SR8: Arjun · Ola S1 Pro · VoltGuru · ROADSIDE ASSISTANCE
  const sr8 = addServiceRequest({
    reference: 'SVC-DEMO-1008',
    customerId: users.arjun,
    centerId: centers.voltguru,
    vehicleId: vehicles.ola,
    serviceType: 'Roadside Assistance',
    description: 'Scooter stopped responding near Hitech City flyover. Battery shows 34% but throttle does nothing.',
    preferredDate: inDays(0),
    timeSlot: '14:00 – 16:00',
    status: 'CONFIRMED',
    estimatedCost: 499,
    serviceMode: 'roadside',
    pickupAddress: 'Near Hitech City flyover, Raheja Mindspace, Hyderabad',
    roadsideStatus: 'EN_ROUTE',
    assignedMobileTech: 'Ravi Kumar (mobile van 1)',
    emergencyContact: '+91 98490 12345',
    createdDaysAgo: 0.15,
    updatedDaysAgo: 0.05,
  });
  addHistory(sr8, 'PENDING', 'Emergency roadside assistance requested by customer.', users.arjun, 'Arjun Mehta', 'customer', 0.15);
  addHistory(sr8, 'CONFIRMED', 'Assistance accepted. Mobile technician dispatched and is en route.', users.vikram, 'Vikram Reddy', 'center_owner', 0.05);

  // ---------------------------------------------------------------- extra testimonials (no linked request)
  addReview({
    customerId: users.meera,
    organizationId: orgs.voltguru,
    rating: 5,
    comment: 'Very professional team. They walked me through the battery report on screen and explained every recommendation in simple language.',
    daysAgo: 30,
  });
  addReview({
    customerId: users.priya,
    organizationId: orgs.ecovolt,
    rating: 4,
    comment: 'Detailed diagnostic scan and honest advice. The workshop is clean and the staff clearly know their EVs.',
    daysAgo: 40,
  });

  // ================================================================== SPARE PARTS INVENTORY
  function addSparePart(orgId: string, name: string, sku: string, quantity: number, unitPrice: number, reorderLevel: number, createdDaysAgo: number): string {
    const id = newId();
    run(
      `INSERT INTO spare_parts (id, organization_id, name, sku, quantity, unit_price, reorder_level, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      orgId,
      name,
      sku,
      quantity,
      round2(unitPrice),
      reorderLevel,
      ago(createdDaysAgo),
      ago(createdDaysAgo),
    );
    return id;
  }
  addSparePart(orgs.voltguru, 'BMS Control Module – 51.2V', 'VG-BMS-51', 2, 6850, 3, 100);
  addSparePart(orgs.voltguru, 'Cell Balancing Harness', 'VG-CBH-01', 6, 1250, 4, 100);
  addSparePart(orgs.voltguru, 'Thermal Interface Pad 100mm', 'VG-TIP-100', 11, 320, 5, 100);
  addSparePart(orgs.voltguru, 'High Voltage Fuse 32A', 'VG-HVF-32', 1, 640, 4, 100);
  addSparePart(orgs.voltguru, 'EV Coolant 1L', 'VG-COOL-1L', 9, 480, 5, 100);
  addSparePart(orgs.voltguru, 'CCS2 Charging Port Dust Cap', 'VG-CCS2-CAP', 15, 150, 5, 80);
  addSparePart(orgs.voltguru, 'NMC 3.7V 50Ah Cell', 'VG-NMC-50', 0, 2450, 4, 90);
  addSparePart(orgs.voltguru, 'Battery Pack Sealant Kit', 'VG-SEAL-KIT', 4, 1750, 2, 90);
  addSparePart(orgs.ecovolt, 'BMS Control Module – 51.2V', 'EV-BMS-51', 5, 6850, 2, 95);
  addSparePart(orgs.ecovolt, 'EV Coolant 1L', 'EV-COOL-1L', 2, 480, 3, 95);
  addSparePart(orgs.ecovolt, 'Ather 450X Battery Connector', 'EV-ATH-CONN', 3, 890, 2, 85);
  addSparePart(orgs.ecovolt, 'Cell Balancing Harness', 'EV-CBH-01', 4, 1250, 2, 85);

  // ================================================================== CHARGING NETWORK (STATIONS, CHARGERS, CONNECTORS)
  function addStation(def: {
    orgId: string;
    name: string;
    address: string;
    pincode: string;
    lat: number;
    lng: number;
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'INACTIVE';
    hours: string;
    amenities: string[];
    description: string;
    createdDaysAgo: number;
    reviewedDaysAgo?: number | null;
    reviewNote?: string | null;
  }): string {
    const id = newId();
    run(
      `INSERT INTO charging_stations (id, organization_id, name, address, city, state, pincode, lat, lng, status, operating_hours, amenities, description, created_at, reviewed_at, review_note)
       VALUES (?, ?, ?, ?, 'Hyderabad', 'Telangana', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.orgId,
      def.name,
      def.address,
      def.pincode,
      def.lat,
      def.lng,
      def.status,
      def.hours,
      JSON.stringify(def.amenities),
      def.description,
      ago(def.createdDaysAgo),
      def.reviewedDaysAgo != null ? ago(def.reviewedDaysAgo) : null,
      def.reviewNote ?? null,
    );
    return id;
  }

  function addCharger(def: {
    stationId: string;
    name: string;
    model: string;
    powerKw: number;
    type: 'AC' | 'DC';
    status: 'AVAILABLE' | 'CHARGING' | 'MAINTENANCE' | 'OFFLINE';
    price: number;
    createdDaysAgo: number;
  }): string {
    const id = newId();
    run(
      `INSERT INTO chargers (id, station_id, name, model, power_kw, charger_type, protocol, status, price_per_kwh, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'OCPP 1.6J (simulated)', ?, ?, ?, ?)`,
      id,
      def.stationId,
      def.name,
      def.model,
      def.powerKw,
      def.type,
      def.status,
      round2(def.price),
      ago(def.createdDaysAgo),
      ago(def.createdDaysAgo),
    );
    return id;
  }

  function addConnector(
    chargerId: string,
    connectorType: string,
    powerKw: number,
    status: 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'OFFLINE',
    createdDaysAgo: number,
  ): string {
    const id = newId();
    run(
      'INSERT INTO connectors (id, charger_id, connector_type, power_kw, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      chargerId,
      connectorType,
      powerKw,
      status,
      ago(createdDaysAgo),
    );
    return id;
  }

  // ---- ChargeHub Charging Network (approved operator)
  const stHubHitech = addStation({
    orgId: orgs.chargehub,
    name: 'ChargeHub Fast Charge – Hitech City',
    address: 'Ground Level, Cyber Heights, Hitech City Main Road, Madhapur',
    pincode: '500081',
    lat: 17.4504,
    lng: 78.3808,
    status: 'APPROVED',
    hours: 'Open 24 hours',
    amenities: ['Café', 'Restroom', 'Wi-Fi', 'Covered parking'],
    description: 'Flagship DC fast-charging hub in Hitech City with two 60 kW CCS2 bays and a 22 kW AC bay. Demo chargers — live OCPP integration is not connected.',
    createdDaysAgo: 140,
    reviewedDaysAgo: 138,
    reviewNote: 'Site photos, electrical safety certificate and GSTIN verified during demo onboarding.',
  });
  const chH_dc1 = addCharger({ stationId: stHubHitech, name: 'DC Fast 60 kW – Bay 1', model: 'Delta DC Wallbox 60 (illustrative)', powerKw: 60, type: 'DC', status: 'AVAILABLE', price: 24.5, createdDaysAgo: 138 });
  const cH_dc1_a = addConnector(chH_dc1, 'CCS2', 60, 'AVAILABLE', 138);
  const chH_dc2 = addCharger({ stationId: stHubHitech, name: 'DC Fast 60 kW – Bay 2', model: 'Delta DC Wallbox 60 (illustrative)', powerKw: 60, type: 'DC', status: 'CHARGING', price: 24.5, createdDaysAgo: 138 });
  const cH_dc2_a = addConnector(chH_dc2, 'CCS2', 60, 'IN_USE', 138);
  const chH_ac1 = addCharger({ stationId: stHubHitech, name: 'AC Type 2 – 22 kW', model: 'ABB Terra AC 22 (illustrative)', powerKw: 22, type: 'AC', status: 'AVAILABLE', price: 14.5, createdDaysAgo: 138 });
  const cH_ac1_a = addConnector(chH_ac1, 'Type 2', 22, 'AVAILABLE', 138);

  const stHubGachi = addStation({
    orgId: orgs.chargehub,
    name: 'ChargeHub Charging Park – Gachibowli',
    address: 'Plot 12, Gachibowli Main Road, near DLF Cyber City',
    pincode: '500032',
    lat: 17.4435,
    lng: 78.3492,
    status: 'APPROVED',
    hours: '6:00 AM – 12:00 AM',
    amenities: ['Café', 'Restroom', 'Wi-Fi'],
    description: 'Neighbourhood charging park with one 50 kW DC bay and two 22 kW AC points for overnight and workplace charging.',
    createdDaysAgo: 135,
    reviewedDaysAgo: 133,
    reviewNote: 'Approved during demo onboarding.',
  });
  const chG_dc = addCharger({ stationId: stHubGachi, name: 'DC Fast 50 kW', model: 'Exicom 50 kW DC (illustrative)', powerKw: 50, type: 'DC', status: 'AVAILABLE', price: 23.5, createdDaysAgo: 133 });
  addConnector(chG_dc, 'CCS2', 50, 'AVAILABLE', 133);
  const chG_ac = addCharger({ stationId: stHubGachi, name: 'AC Type 2 – 22 kW', model: 'ABB Terra AC 22 (illustrative)', powerKw: 22, type: 'AC', status: 'AVAILABLE', price: 13.5, createdDaysAgo: 133 });
  addConnector(chG_ac, 'Type 2', 22, 'AVAILABLE', 133);
  addConnector(chG_ac, 'Type 2', 22, 'AVAILABLE', 133);

  const stHubKukat = addStation({
    orgId: orgs.chargehub,
    name: 'ChargeHub Kukatpally',
    address: 'Plot 4, KPHB Phase 6, Kukatpally Main Road',
    pincode: '500072',
    lat: 17.4933,
    lng: 78.3915,
    status: 'APPROVED',
    hours: 'Open 24 hours',
    amenities: ['Restroom', 'Convenience store'],
    description: 'Residential-hub charging point with a 30 kW DC bay and 7.4 kW AC points suited to two-wheelers and overnight car charging.',
    createdDaysAgo: 130,
    reviewedDaysAgo: 128,
    reviewNote: 'Approved during demo onboarding.',
  });
  const chK_dc = addCharger({ stationId: stHubKukat, name: 'DC Fast 30 kW', model: 'Servotech 30 kW DC (illustrative)', powerKw: 30, type: 'DC', status: 'AVAILABLE', price: 21, createdDaysAgo: 128 });
  addConnector(chK_dc, 'CCS2', 30, 'AVAILABLE', 128);
  const chK_ac = addCharger({ stationId: stHubKukat, name: 'AC 7.4 kW – Bay 1', model: 'Exicom Hawk AC 7.4 (illustrative)', powerKw: 7.4, type: 'AC', status: 'AVAILABLE', price: 11.5, createdDaysAgo: 128 });
  const cK_ac_1 = addConnector(chK_ac, 'Type 2', 7.4, 'AVAILABLE', 128);
  addConnector(chK_ac, 'Type 2', 7.4, 'MAINTENANCE', 128);

  // ---- EcoCharge Mobility (approved operator)
  const stEcoMetro = addStation({
    orgId: orgs.ecocharge,
    name: 'EcoCharge Metro Hub – Madhapur',
    address: 'Durgam Cheruvu Metro Station parking, Madhapur',
    pincode: '500081',
    lat: 17.4522,
    lng: 78.3885,
    status: 'APPROVED',
    hours: '5:00 AM – 11:30 PM',
    amenities: ['Metro access', 'CCTV', 'Covered parking'],
    description: 'Transit-oriented charging hub next to Durgam Cheruvu Metro with two 60 kW DC bays and a 22 kW AC point for park-and-ride commuters.',
    createdDaysAgo: 110,
    reviewedDaysAgo: 108,
    reviewNote: 'Approved during demo onboarding.',
  });
  const chE_dc1 = addCharger({ stationId: stEcoMetro, name: 'DC Fast 60 kW – Bay 1', model: 'Delta DC Wallbox 60 (illustrative)', powerKw: 60, type: 'DC', status: 'AVAILABLE', price: 24, createdDaysAgo: 108 });
  const cE_dc1 = addConnector(chE_dc1, 'CCS2', 60, 'AVAILABLE', 108);
  const chE_dc2 = addCharger({ stationId: stEcoMetro, name: 'DC Fast 60 kW – Bay 2', model: 'Delta DC Wallbox 60 (illustrative)', powerKw: 60, type: 'DC', status: 'AVAILABLE', price: 24, createdDaysAgo: 108 });
  const cE_dc2 = addConnector(chE_dc2, 'CCS2', 60, 'AVAILABLE', 108);
  const chE_ac = addCharger({ stationId: stEcoMetro, name: 'AC Type 2 – 22 kW', model: 'ABB Terra AC 22 (illustrative)', powerKw: 22, type: 'AC', status: 'AVAILABLE', price: 13, createdDaysAgo: 108 });
  addConnector(chE_ac, 'Type 2', 22, 'AVAILABLE', 108);

  const stEcoFin = addStation({
    orgId: orgs.ecocharge,
    name: 'EcoCharge Financial District',
    address: 'Survey 36, Nanakramguda Road, Financial District',
    pincode: '500032',
    lat: 17.4202,
    lng: 78.3437,
    status: 'APPROVED',
    hours: '6:00 AM – 11:00 PM',
    amenities: ['Wi-Fi', 'Café'],
    description: 'Workplace charging point serving the Financial District with a 60 kW DC bay and a 22 kW AC point.',
    createdDaysAgo: 95,
    reviewedDaysAgo: 93,
    reviewNote: 'Approved during demo onboarding.',
  });
  const chF_dc = addCharger({ stationId: stEcoFin, name: 'DC Fast 60 kW', model: 'Delta DC Wallbox 60 (illustrative)', powerKw: 60, type: 'DC', status: 'AVAILABLE', price: 24, createdDaysAgo: 93 });
  addConnector(chF_dc, 'CCS2', 60, 'AVAILABLE', 93);
  const chF_ac = addCharger({ stationId: stEcoFin, name: 'AC Type 2 – 22 kW', model: 'ABB Terra AC 22 (illustrative)', powerKw: 22, type: 'AC', status: 'AVAILABLE', price: 13, createdDaysAgo: 93 });
  addConnector(chF_ac, 'Type 2', 22, 'AVAILABLE', 93);

  // ---- VoltPulse Charging (pending operator — station awaiting admin approval)
  const stVpFin = addStation({
    orgId: orgs.voltpulse,
    name: 'VoltPulse Charging – Financial District',
    address: 'Survey 120, Nanakramguda Road, Financial District',
    pincode: '500032',
    lat: 17.4175,
    lng: 78.3396,
    status: 'PENDING',
    hours: 'Open 24 hours (proposed)',
    amenities: ['Wi-Fi', 'Café'],
    description: 'New charging site awaiting platform verification before going live for customers.',
    createdDaysAgo: 2,
  });
  const chVp_dc = addCharger({ stationId: stVpFin, name: 'DC Fast 60 kW – Bay 1', model: 'Delta DC Wallbox 60 (illustrative)', powerKw: 60, type: 'DC', status: 'OFFLINE', price: 25, createdDaysAgo: 2 });
  addConnector(chVp_dc, 'CCS2', 60, 'OFFLINE', 2);

  // ================================================================== CHARGING SESSIONS & INVOICES (SIMULATED)
  function addSession(def: {
    customerId: string;
    vehicleId: string;
    chargerId: string;
    connectorId: string;
    status: 'CHARGING' | 'COMPLETED' | 'CANCELLED';
    startSoc: number;
    endSoc?: number | null;
    energyKwh?: number;
    startDaysAgo: number;
    simulatedMinutes?: number | null;
    unitPrice: number;
  }): string {
    const id = newId();
    const start = ago(def.startDaysAgo);
    const endAt =
      def.status === 'CHARGING' || def.simulatedMinutes == null
        ? null
        : ago(def.startDaysAgo - def.simulatedMinutes / 1440);
    run(
      `INSERT INTO charging_sessions (id, customer_id, vehicle_id, charger_id, connector_id, status, start_soc, end_soc, energy_kwh, start_time, end_time, simulated_minutes, unit_price, amount, invoice_id, mode, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 'SIMULATED', ?)`,
      id,
      def.customerId,
      def.vehicleId,
      def.chargerId,
      def.connectorId,
      def.status,
      def.startSoc,
      def.endSoc ?? null,
      round2(def.energyKwh ?? 0),
      start,
      endAt,
      def.simulatedMinutes ?? null,
      def.unitPrice,
      start,
    );
    return id;
  }

  // CS1 — Arjun · Ola S1 Pro · ChargeHub Hitech City AC 22 kW · 12 days ago · PAID
  const cs1 = addSession({ customerId: users.arjun, vehicleId: vehicles.ola, chargerId: chH_ac1, connectorId: cH_ac1_a, status: 'COMPLETED', startSoc: 28, endSoc: 90, energyKwh: 2.48, startDaysAgo: 12, simulatedMinutes: 8, unitPrice: 14.5 });
  const cs1At = 12 - 8 / 1440;
  const invCs1 = addInvoicePayment({
    invoiceNumber: 'INV-C-DEMO-0001',
    customerId: users.arjun,
    organizationId: orgs.chargehub,
    sessionId: cs1,
    category: 'CHARGING',
    description: 'EV charging: 2.48 kWh at ChargeHub Fast Charge – Hitech City — AC Type 2 – 22 kW (Type 2), 8 simulated min @ INR 14.5/kWh',
    subtotal: round2(2.48 * 14.5),
    notes: 'Simulated demo charging session. No live charger or OCPP connection was used. 18% tax is illustrative.',
    createdDaysAgo: cs1At + 0.001,
    status: 'PAID',
    method: 'UPI',
    payRef: 'SIM-UPI-3K9D2M',
    paidDaysAgo: cs1At - 0.015,
  });

  // CS2 — Meera · Tiago EV · EcoCharge Metro Hub DC 60 kW · 5 days ago · PAID
  const cs2 = addSession({ customerId: users.meera, vehicleId: vehicles.tiago, chargerId: chE_dc1, connectorId: cE_dc1, status: 'COMPLETED', startSoc: 30, endSoc: 90, energyKwh: 14.4, startDaysAgo: 5, simulatedMinutes: 16, unitPrice: 24 });
  const cs2At = 5 - 16 / 1440;
  addInvoicePayment({
    invoiceNumber: 'INV-C-DEMO-0002',
    customerId: users.meera,
    organizationId: orgs.ecocharge,
    sessionId: cs2,
    category: 'CHARGING',
    description: 'EV charging: 14.40 kWh at EcoCharge Metro Hub – Madhapur — DC Fast 60 kW – Bay 1 (CCS2), 16 simulated min @ INR 24/kWh',
    subtotal: round2(14.4 * 24),
    notes: 'Simulated demo charging session. No live charger or OCPP connection was used. 18% tax is illustrative.',
    createdDaysAgo: cs2At + 0.001,
    status: 'PAID',
    method: 'Card',
    payRef: 'SIM-CARD-5R8T1W',
    paidDaysAgo: cs2At - 0.02,
  });

  // CS3 — Priya · MG ZS EV · ChargeHub Hitech City DC 60 kW · 18 days ago · PAID
  const cs3 = addSession({ customerId: users.priya, vehicleId: vehicles.mg, chargerId: chH_dc1, connectorId: cH_dc1_a, status: 'COMPLETED', startSoc: 22, endSoc: 86, energyKwh: 32.2, startDaysAgo: 18, simulatedMinutes: 35, unitPrice: 24.5 });
  const cs3At = 18 - 35 / 1440;
  addInvoicePayment({
    invoiceNumber: 'INV-C-DEMO-0003',
    customerId: users.priya,
    organizationId: orgs.chargehub,
    sessionId: cs3,
    category: 'CHARGING',
    description: 'EV charging: 32.20 kWh at ChargeHub Fast Charge – Hitech City — DC Fast 60 kW – Bay 1 (CCS2), 35 simulated min @ INR 24.5/kWh',
    subtotal: round2(32.2 * 24.5),
    notes: 'Simulated demo charging session. No live charger or OCPP connection was used. 18% tax is illustrative.',
    createdDaysAgo: cs3At + 0.001,
    status: 'PAID',
    method: 'UPI',
    payRef: 'SIM-UPI-9X2B7C',
    paidDaysAgo: cs3At - 0.03,
  });

  // CS4 — Arjun · Tata Nexon EV · EcoCharge Metro Hub DC 60 kW · 28 days ago · PAID
  const cs4 = addSession({ customerId: users.arjun, vehicleId: vehicles.nexon, chargerId: chE_dc2, connectorId: cE_dc2, status: 'COMPLETED', startSoc: 20, endSoc: 90, energyKwh: 21.14, startDaysAgo: 28, simulatedMinutes: 23, unitPrice: 24 });
  const cs4At = 28 - 23 / 1440;
  addInvoicePayment({
    invoiceNumber: 'INV-C-DEMO-0004',
    customerId: users.arjun,
    organizationId: orgs.ecocharge,
    sessionId: cs4,
    category: 'CHARGING',
    description: 'EV charging: 21.14 kWh at EcoCharge Metro Hub – Madhapur — DC Fast 60 kW – Bay 2 (CCS2), 23 simulated min @ INR 24/kWh',
    subtotal: round2(21.14 * 24),
    notes: 'Simulated demo charging session. No live charger or OCPP connection was used. 18% tax is illustrative.',
    createdDaysAgo: cs4At + 0.001,
    status: 'PAID',
    method: 'Card',
    payRef: 'SIM-CARD-2Q6N4L',
    paidDaysAgo: cs4At - 0.02,
  });

  // CS5 — Rohan · TVS iQube · ChargeHub Kukatpally AC 7.4 kW · 2 days ago · invoice awaiting payment
  const cs5 = addSession({ customerId: users.rohan, vehicleId: vehicles.tvs, chargerId: chK_ac, connectorId: cK_ac_1, status: 'COMPLETED', startSoc: 25, endSoc: 90, energyKwh: 2.21, startDaysAgo: 2, simulatedMinutes: 20, unitPrice: 11.5 });
  const cs5At = 2 - 20 / 1440;
  const invCs5 = addInvoicePayment({
    invoiceNumber: 'INV-C-DEMO-0005',
    customerId: users.rohan,
    organizationId: orgs.chargehub,
    sessionId: cs5,
    category: 'CHARGING',
    description: 'EV charging: 2.21 kWh at ChargeHub Kukatpally — AC 7.4 kW – Bay 1 (Type 2), 20 simulated min @ INR 11.5/kWh',
    subtotal: round2(2.21 * 11.5),
    notes: 'Simulated demo charging session. No live charger or OCPP connection was used. 18% tax is illustrative.',
    createdDaysAgo: cs5At + 0.001,
    status: 'PENDING',
  });

  // CS6 — Meera · Tiago EV · ChargeHub Hitech City DC Bay 2 · ACTIVE (simulated, started 14 minutes ago)
  addSession({ customerId: users.meera, vehicleId: vehicles.tiago, chargerId: chH_dc2, connectorId: cH_dc2_a, status: 'CHARGING', startSoc: 42, startDaysAgo: 14 / 1440, unitPrice: 24.5 });

  // ================================================================== COMPLAINTS
  function addComplaint(def: {
    customerId: string | null;
    name: string;
    email: string;
    orgId: string | null;
    subject: string;
    message: string;
    category: string;
    status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
    resolution?: string | null;
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
    createdDaysAgo: number;
    updatedDaysAgo: number;
  }): string {
    const id = newId();
    run(
      `INSERT INTO complaints (id, customer_id, name, email, organization_id, subject, message, category, status, resolution, ticket_number, priority, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      def.customerId,
      def.name,
      def.email,
      def.orgId,
      def.subject,
      def.message,
      def.category,
      def.status,
      def.resolution ?? null,
      `SUP-${id.slice(0, 8).toUpperCase()}`,
      def.priority ?? 'MEDIUM',
      ago(def.createdDaysAgo),
      ago(def.updatedDaysAgo),
    );
    return id;
  }

  const cmp1 = addComplaint({
    customerId: users.meera,
    name: 'Meera Nair',
    email: 'meera@example.com',
    orgId: orgs.chargehub,
    subject: 'Loose connector latch at Kukatpally AC bay',
    message: 'The Type 2 latch on the working AC bay felt loose when I plugged in last week. The session ran fine, but it should be checked before someone gets stranded. Also the second bay has been under maintenance for a while.',
    category: 'CHARGING',
    status: 'OPEN',
    priority: 'HIGH',
    createdDaysAgo: 1.2,
    updatedDaysAgo: 1.2,
  });
  addComplaint({
    customerId: users.priya,
    name: 'Priya Sharma',
    email: 'priya@example.com',
    orgId: orgs.ecovolt,
    subject: 'Unclear estimate before module balancing',
    message: 'I was told the module balancing estimate verbally at check-in but the booking page only shows the standard diagnostic fee. Please share a written estimate before work begins.',
    category: 'BILLING',
    status: 'IN_REVIEW',
    createdDaysAgo: 2.6,
    updatedDaysAgo: 2.1,
  });
  addComplaint({
    customerId: users.rohan,
    name: 'Rohan Verma',
    email: 'rohan@example.com',
    orgId: orgs.voltguru,
    subject: 'Waiting time at drop-off',
    message: 'My periodic maintenance appointment started about 25 minutes late because the check-in desk was busy. The service itself was good and the staff apologised.',
    category: 'SERVICE',
    status: 'RESOLVED',
    resolution: 'VoltGuru EV Care has added a second check-in desk for morning slots. Customer feedback noted and a 10% loyalty credit will be applied to the next service visit.',
    createdDaysAgo: 12,
    updatedDaysAgo: 8,
  });
  // A guest enquiry submitted through the public contact form (no linked customer account).
  addComplaint({
    customerId: null,
    name: 'Sandeep Rao',
    email: 'sandeep.rao@example.com',
    orgId: null,
    subject: 'Question about fleet battery inspections',
    message: 'We run a small delivery fleet of 14 electric three-wheelers in Secunderabad. Does the platform support bulk battery health inspections and monthly reports for commercial vehicles?',
    category: 'GENERAL',
    status: 'OPEN',
    createdDaysAgo: 0.7,
    updatedDaysAgo: 0.7,
  });
  const cmpArjun = addComplaint({
    customerId: users.arjun,
    name: 'Arjun Mehta',
    email: 'arjun@example.com',
    orgId: orgs.voltguru,
    subject: 'Invoice receipt did not download',
    message: 'I paid my last service invoice but the receipt PDF button did not download anything. Could you check and resend it? The payment shows as paid in my dashboard.',
    category: 'PAYMENT',
    status: 'IN_REVIEW',
    priority: 'HIGH',
    createdDaysAgo: 2.2,
    updatedDaysAgo: 1.1,
  });

  // ================================================================== NOTIFICATIONS
  function addNotification(userId: string, title: string, message: string, type: string, link: string | null, daysAgo: number, isRead = false): void {
    run(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      userId,
      title,
      message,
      type,
      link,
      isRead ? 1 : 0,
      ago(daysAgo),
    );
  }

  // Arjun
  addNotification(users.arjun, 'Battery inspection in progress – Ola S1 Pro', 'Suresh Patil has started inspecting your Ola S1 Pro (Ref SVC-DEMO-1001). We will notify you as soon as the diagnosis is ready.', 'BOOKING', '/customer/bookings', 1.0, false);
  addNotification(users.arjun, 'AI battery report ready – Ola S1 Pro', 'A new advisory battery health analysis is available for your Ola S1 Pro. Estimated SOH and degradation insights are shown in your report.', 'DIAGNOSIS', '/customer/battery', 2.0, true);
  addNotification(users.arjun, 'Service completed – Tata Nexon EV', 'Your Tata Nexon EV battery health inspection is complete. The final report and invoice are ready in your bookings.', 'SUCCESS', '/customer/bookings', 23.68, true);
  addNotification(users.arjun, 'Payment received – SVC-DEMO-1002', `Payment of INR ${invSr2.total.toFixed(2)} for invoice INV-S-DEMO-0001 was recorded via the simulated demo gateway.`, 'PAYMENT', '/customer/payments', 23.58, true);
  addNotification(users.arjun, 'High-temperature advisory – Tata Nexon EV', 'A high-temperature event (58.5 °C peak) was flagged in a recent reading for your Tata Nexon EV. Stop charging if the pack feels hot, park in a cool ventilated area and contact a qualified technician. AI outputs are advisory, not a certified safety diagnosis.', 'WARNING', '/customer/battery', 24.0, true);

  // Priya
  addNotification(users.priya, 'Repair approval needed – Ather 450X', 'Diagnosis for your Ather 450X (Ref SVC-DEMO-1003) is complete. Review the recommended module balancing work and approve it to proceed.', 'BOOKING', '/customer/bookings', 3.05, false);
  addNotification(users.priya, 'AI battery report ready – Ather 450X', 'Accelerated degradation was modelled from your latest test-device reading. Open your battery report to review the advisory estimate and recommendations.', 'DIAGNOSIS', '/customer/battery', 3.0, false);
  addNotification(users.priya, 'Service request submitted – MG ZS EV', 'Your Periodic Maintenance request (Ref SVC-DEMO-1005) is awaiting confirmation from EcoVolt EV Service.', 'BOOKING', '/customer/bookings', 0.25, true);

  // Rohan
  addNotification(users.rohan, 'Booking confirmed – VoltGuru EV Care', 'Your emergency battery diagnosis (Ref SVC-DEMO-1006) is confirmed for tomorrow, 16:00 – 18:00. Please bring the scooter with at least 30% charge if possible.', 'BOOKING', '/customer/bookings', 0.6, false);
  addNotification(users.rohan, 'Payment pending – charging session', `Invoice INV-C-DEMO-0005 for your simulated charging session at ChargeHub Kukatpally (INR ${invCs5.total.toFixed(2)}) is awaiting payment in the demo gateway.`, 'PAYMENT', '/customer/payments', 1.985, false);
  addNotification(users.rohan, 'Service completed – TVS iQube', 'Your periodic maintenance at EcoVolt EV Service is complete and the demo invoice is paid. Thanks for the review!', 'SUCCESS', '/customer/bookings', 14.88, true);

  // Meera
  addNotification(users.meera, 'Simulated charging session started', 'Your simulated charging session at ChargeHub Fast Charge – Hitech City (DC Fast 60 kW – Bay 2) is running. This is a software simulation; no live charger is connected.', 'CHARGING', '/customer/charging', 13 / 1440, false);
  addNotification(users.meera, 'Complaint received', 'We have received your complaint "Loose connector latch at Kukatpally AC bay" and the platform team will review it.', 'INFO', '/customer/notifications', 1.2, false);

  // Center owners
  addNotification(users.vikram, 'Spare part requested – SVC-DEMO-1001', 'Technician Suresh Patil requested 1 × Cell Balancing Harness for the Ola S1 Pro inspection. Review it in the job card.', 'INFO', '/center/requests', 0.75, false);
  addNotification(users.vikram, 'Low stock warning', 'High Voltage Fuse 32A is down to 1 unit (reorder level 4). NMC 3.7V 50Ah Cell is out of stock.', 'WARNING', '/center/inventory', 0.4, false);
  addNotification(users.vikram, 'New booking request – SVC-DEMO-1006', 'Rohan Verma requested an Emergency Battery Diagnosis for a TVS iQube. Confirm or reject the slot.', 'BOOKING', '/center/requests', 0.83, true);
  addNotification(users.sana, 'Diagnosis shared – awaiting customer approval', 'SVC-DEMO-1003 for Priya Sharma is marked Diagnosis Completed. The customer must approve the repair before work continues.', 'INFO', '/center/requests', 3.05, false);
  addNotification(users.sana, 'New booking request – SVC-DEMO-1005', 'Priya Sharma requested Periodic Maintenance for an MG ZS EV. Confirm or reject the slot.', 'BOOKING', '/center/requests', 0.25, false);

  // Technicians / operators
  addNotification(users.suresh, 'Job assigned – SVC-DEMO-1001', 'You have been assigned the Ola S1 Pro battery diagnostic scan. Complete the inspection checklist and record your findings.', 'BOOKING', '/technician/jobs', 1.0, false);
  addNotification(users.manish, 'Job awaiting customer approval – SVC-DEMO-1003', 'Diagnosis for the Ather 450X is complete. You can continue once the customer approves the repair.', 'INFO', '/technician/jobs', 3.05, false);
  addNotification(users.neha, 'Simulated session in progress', 'A simulated charging session is running on DC Fast 60 kW – Bay 2 at Hitech City. Remember, no live charger or OCPP connection is attached in this demo.', 'CHARGING', '/operator/sessions', 12 / 1440, false);
  addNotification(users.karthik, 'Payment received – EcoCharge', 'Invoice INV-C-DEMO-0002 for a simulated charging session at EcoCharge Metro Hub was paid via the demo gateway.', 'PAYMENT', '/operator/reports', 4.9, true);

  // Admin & pending businesses
  addNotification(users.admin, 'Pending organization approval – SparkEV Diagnostics', 'Naveen Kumar submitted SparkEV Diagnostics (service center, Hyderabad) for verification 3 days ago.', 'WARNING', '/admin/organizations', 3, false);
  addNotification(users.admin, 'Pending organization approval – VoltPulse Charging', 'Ananya Desai submitted VoltPulse Charging (charging operator, Hyderabad) with one proposed station in the Financial District.', 'WARNING', '/admin/stations', 2, false);
  addNotification(users.admin, 'New complaint received', 'Meera Nair reported "Loose connector latch at Kukatpally AC bay" against ChargeHub Charging Network.', 'WARNING', '/admin/complaints', 1.2, false);
  addNotification(users.naveen, 'Business verification pending', 'Your application for SparkEV Diagnostics is awaiting platform verification. You can sign in to track the status, but workspace actions stay locked until approval.', 'INFO', '/center/settings', 2.9, false);
  addNotification(users.ananya, 'Business verification pending', 'Your application for VoltPulse Charging is awaiting platform verification. Your station will go live for customers only after approval.', 'INFO', '/operator/settings', 1.9, false);

  // ================================================================== AUDIT LOG
  function addAudit(actorId: string | null, actorName: string, actorRole: string, action: string, entity: string, entityId: string | null, details: unknown, daysAgo: number): void {
    run(
      `INSERT INTO audit_logs (id, user_id, actor_name, actor_role, action, entity, entity_id, details, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      newId(),
      actorId,
      actorName,
      actorRole,
      action,
      entity,
      entityId,
      details === undefined ? null : typeof details === 'string' ? details : JSON.stringify(details),
      ago(daysAgo),
    );
  }

  addAudit(users.admin, 'Platform Admin', 'super_admin', 'ORGANIZATION_APPROVED', 'organization', orgs.voltguru, { name: 'VoltGuru EV Care', business_type: 'service_center' }, 125);
  addAudit(users.admin, 'Platform Admin', 'super_admin', 'ORGANIZATION_APPROVED', 'organization', orgs.ecovolt, { name: 'EcoVolt EV Service', business_type: 'service_center' }, 100);
  addAudit(users.admin, 'Platform Admin', 'super_admin', 'ORGANIZATION_APPROVED', 'organization', orgs.chargehub, { name: 'ChargeHub Charging Network', business_type: 'charging_operator' }, 145);
  addAudit(users.admin, 'Platform Admin', 'super_admin', 'ORGANIZATION_APPROVED', 'organization', orgs.ecocharge, { name: 'EcoCharge Mobility', business_type: 'charging_operator' }, 112);
  addAudit(users.admin, 'Platform Admin', 'super_admin', 'ORGANIZATION_REJECTED', 'organization', orgs.chargeright, { name: 'ChargeRight Auto EV', reason: 'GSTIN and premises address could not be verified.' }, 12);
  addAudit(users.arjun, 'Arjun Mehta', 'customer', 'SERVICE_REQUEST_CREATED', 'service_request', sr2, { reference: 'SVC-DEMO-1002', service_type: 'Battery Health Inspection' }, 27);
  addAudit(users.arjun, 'Arjun Mehta', 'customer', 'SERVICE_REQUEST_CREATED', 'service_request', sr1, { reference: 'SVC-DEMO-1001', service_type: 'Battery Diagnostic Scan' }, 2.1);
  addAudit(users.vikram, 'Vikram Reddy', 'center_owner', 'TECHNICIAN_ASSIGNED', 'service_request', sr1, { reference: 'SVC-DEMO-1001', technician: 'Suresh Patil' }, 1.0);
  addAudit(users.vikram, 'Vikram Reddy', 'center_owner', 'SERVICE_STATUS_CHANGED', 'service_request', sr2, { reference: 'SVC-DEMO-1002', from: 'QUALITY_CHECK', to: 'COMPLETED' }, 23.7);
  addAudit(users.arjun, 'Arjun Mehta', 'customer', 'INVOICE_PAID', 'invoice', invSr2.invoiceId, { invoice_number: 'INV-S-DEMO-0001', amount: invSr2.total, gateway: 'SIMULATED', method: 'UPI' }, 23.6);
  addAudit(users.arjun, 'Arjun Mehta', 'customer', 'REVIEW_SUBMITTED', 'review', orgs.voltguru, { rating: 5, service_request: 'SVC-DEMO-1002' }, 22.5);
  addAudit(users.arjun, 'Arjun Mehta', 'customer', 'CHARGING_SESSION_STARTED', 'charging_session', cs1, { station: 'ChargeHub Fast Charge – Hitech City', mode: 'SIMULATED' }, 12);
  addAudit(users.arjun, 'Arjun Mehta', 'customer', 'CHARGING_SESSION_STOPPED', 'charging_session', cs1, { energy_kwh: 2.48, amount: invCs1.total, mode: 'SIMULATED' }, cs1At);
  addAudit(users.arjun, 'Arjun Mehta', 'customer', 'INVOICE_PAID', 'invoice', invCs1.invoiceId, { invoice_number: 'INV-C-DEMO-0001', amount: invCs1.total, gateway: 'SIMULATED', method: 'UPI' }, cs1At - 0.015);
  addAudit(users.manish, 'Manish Gupta', 'technician', 'SERVICE_STATUS_CHANGED', 'service_request', sr3, { reference: 'SVC-DEMO-1003', from: 'INSPECTION', to: 'DIAGNOSIS_COMPLETED' }, 3.05);
  addAudit(users.sana, 'Sana Khan', 'center_owner', 'INVOICE_PAID', 'invoice', invSr4.invoiceId, { invoice_number: 'INV-S-DEMO-0002', amount: invSr4.total, gateway: 'SIMULATED', method: 'Card' }, 14.6);
  addAudit(users.admin, 'Platform Admin', 'super_admin', 'USER_SUSPENDED', 'user', users.rahul, { email: 'rahul@example.com', reason: 'Repeated fake booking spam (demo moderation example)' }, 9);
  addAudit(users.admin, 'Platform Admin', 'super_admin', 'COMPLAINT_STATUS_UPDATED', 'complaint', cmp1, { status: 'OPEN', assigned: 'Trust & Safety queue' }, 1.1);
  addAudit(users.neha, 'Neha Iyer', 'station_operator', 'CONNECTOR_STATUS_CHANGED', 'connector', cK_ac_1, { note: 'Second AC bay placed under maintenance for latch inspection (demo data).' }, 3.5);
  addAudit(users.admin, 'Platform Admin', 'super_admin', 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', 'platform_config', { demo_mode: true }, 60);

  // ================================================================== PLATFORM SETTINGS
  run(
    "INSERT INTO platform_settings (key, value, updated_at) VALUES ('platform_config', ?, ?)",
    JSON.stringify(DEFAULT_PLATFORM_CONFIG),
    ago(60),
  );
  run(
    "INSERT INTO platform_settings (key, value, updated_at) VALUES ('service_catalog', ?, ?)",
    JSON.stringify(DEFAULT_SERVICE_CATALOG),
    ago(60),
  );

  // ================================================================== BATTERY MODEL CATALOG (illustrative reference entries)
  function addBatteryModel(brand: string, model: string, chemistry: string | null, capacityKwh: number | null, nominalVoltage: number | null, notes: string, createdDaysAgo: number): void {
    run(
      `INSERT INTO battery_models (id, brand, model, chemistry, capacity_kwh, nominal_voltage, notes, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      newId(),
      brand,
      model,
      chemistry,
      capacityKwh,
      nominalVoltage,
      notes,
      ago(createdDaysAgo),
    );
  }
  addBatteryModel('Tata Motors', 'Nexon EV', 'LFP', 30.2, 307.2, 'Demo catalog entry. Reference values are illustrative — always confirm the exact pack variant on the vehicle plate.', 120);
  addBatteryModel('Tata Motors', 'Tiago EV', 'LFP', 24.0, 307.2, 'Demo catalog entry. Reference values are illustrative — confirm the installed pack variant.', 120);
  addBatteryModel('Ola Electric', 'S1 Pro', 'NMC', 4.0, 51.2, 'Demo catalog entry. Reference values are illustrative for the 4 kWh variant.', 120);
  addBatteryModel('Ather Energy', '450X', 'NMC', 3.7, 51.2, 'Demo catalog entry. Reference values are illustrative for the 3.7 kWh variant.', 120);
  addBatteryModel('MG', 'ZS EV', 'NMC', 50.3, 350, 'Demo catalog entry. Reference values are illustrative for the 50.3 kWh variant.', 120);
  addBatteryModel('TVS', 'iQube', 'LFP', 3.4, 51.2, 'Demo catalog entry. Reference values are illustrative for the 3.4 kWh variant.', 120);
  addBatteryModel('Bajaj Auto', 'Chetak', null, null, null, 'Demo catalog entry. Technical fields intentionally left blank because the pack variant is unknown — verify before use.', 120);

  // ================================================================== PROVIDER SERVICES, BRANCHES & QUOTATION
  function addProviderService(def: { orgId: string; name: string; description: string; brands: string[]; categories: string[]; duration: string; startingPrice: number | null; quotationBased?: boolean; skills: string[]; daysAgo: number }): void {
    run(
      `INSERT INTO provider_services (id, organization_id, name, description, brands, categories, duration, starting_price, quotation_based, required_skills, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      newId(),
      def.orgId,
      def.name,
      def.description,
      JSON.stringify(def.brands),
      JSON.stringify(def.categories),
      def.duration,
      def.startingPrice,
      def.quotationBased ? 1 : 0,
      JSON.stringify(def.skills),
      ago(def.daysAgo),
      ago(def.daysAgo),
    );
  }
  addProviderService({ orgId: orgs.voltguru, name: 'High-voltage Battery Health Check', description: 'Full pack health assessment with cell balance, insulation and thermal checks plus an AI-assisted report.', brands: ['Tata Motors', 'Ola Electric', 'Ather Energy', 'MG', 'TVS'], categories: ['car', 'two_wheeler', 'three_wheeler'], duration: '60 min', startingPrice: 499, skills: ['HV battery diagnostics'], daysAgo: 120 });
  addProviderService({ orgId: orgs.voltguru, name: 'Battery Module Repair', description: 'Module-level diagnosis, cell balancing and replacement with a written quotation.', brands: ['Tata Motors', 'Ola Electric', 'TVS'], categories: ['car', 'two_wheeler'], duration: '2–4 days', startingPrice: null, quotationBased: true, skills: ['Cell-level repair', 'Welding'], daysAgo: 118 });
  addProviderService({ orgId: orgs.voltguru, name: 'Roadside EV Assistance', description: 'Mobile technician for breakdowns, flat batteries, charging failures and minor repairs.', brands: ['All brands'], categories: ['car', 'two_wheeler', 'three_wheeler', 'commercial'], duration: 'On demand', startingPrice: 499, skills: ['Mobile diagnostics'], daysAgo: 110 });
  addProviderService({ orgId: orgs.ecovolt, name: 'EV General Servicing', description: 'Brakes, tyres, suspension, wiring and drivetrain inspection with a safety report.', brands: ['Ather Energy', 'MG', 'TVS'], categories: ['car', 'two_wheeler'], duration: '90 min', startingPrice: 699, skills: ['General EV servicing'], daysAgo: 95 });
  addProviderService({ orgId: orgs.ecovolt, name: 'Software Diagnostics & Updates', description: 'Firmware checks, fault-code readout and supported controller updates.', brands: ['Ather Energy', 'MG', 'Tata Motors'], categories: ['car', 'two_wheeler'], duration: '45 min', startingPrice: 599, skills: ['EV software diagnostics'], daysAgo: 92 });

  function addBranch(def: { orgId: string; name: string; address: string; city: string; state: string; pincode: string; lat: number; lng: number; phone: string; manager: string; daysAgo: number }): void {
    run(
      `INSERT INTO provider_branches (id, organization_id, name, address, city, state, pincode, lat, lng, phone, manager_name, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      newId(),
      def.orgId,
      def.name,
      def.address,
      def.city,
      def.state,
      def.pincode,
      def.lat,
      def.lng,
      def.phone,
      def.manager,
      ago(def.daysAgo),
    );
  }
  addBranch({ orgId: orgs.voltguru, name: 'VoltGuru Hitech City (flagship)', address: 'Plot 22, Gachibowli–Miyapur Road', city: 'Hyderabad', state: 'Telangana', pincode: '500032', lat: 17.4401, lng: 78.3489, phone: '+91 40 5550 1101', manager: 'Vikram Reddy', daysAgo: 126 });
  addBranch({ orgId: orgs.voltguru, name: 'VoltGuru Kondapur workshop', address: 'Survey 44, Kondapur Main Road', city: 'Hyderabad', state: 'Telangana', pincode: '500084', lat: 17.4622, lng: 78.3568, phone: '+91 40 5550 1102', manager: 'Kavita Rao', daysAgo: 70 });
  addBranch({ orgId: orgs.ecovolt, name: 'EcoVolt Kondapur studio', address: 'Survey 78, Kothaguda–Kondapur Main Road', city: 'Hyderabad', state: 'Telangana', pincode: '500084', lat: 17.4655, lng: 78.3612, phone: '+91 40 5550 2201', manager: 'Sana Khan', daysAgo: 100 });

  // A quotation awaiting the customer's decision on the DIAGNOSIS_COMPLETED request.
  const quoteItems = [
    { description: 'Module 4 cell-group balancing', type: 'service', quantity: 1, unit_price: 700 },
    { description: 'Replacement 18650 cell group (matched pair)', type: 'part', quantity: 2, unit_price: 450 },
  ];
  const quoteItemsTotal = 700 + 900;
  const quoteLabour = 500;
  const quoteParts = 0;
  const quoteSubtotal = round2(quoteItemsTotal + quoteLabour + quoteParts);
  const quoteTax = round2(quoteSubtotal * TAX_RATE);
  const quoteTotal = round2(quoteSubtotal + quoteTax);
  run(
    `INSERT INTO quotations (id, service_request_id, organization_id, version, items, labour_charge, parts_charge, tax_rate, tax, total, notes, status, created_by, created_at, sent_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 'SENT', ?, ?, ?)`,
    newId(),
    sr3,
    orgs.ecovolt,
    JSON.stringify(quoteItems),
    quoteLabour,
    quoteParts,
    TAX_RATE,
    quoteTax,
    quoteTotal,
    'Estimate valid for 7 days. Work starts after your approval. Additional findings will be sent as a revised quotation before any extra work.',
    users.sana,
    ago(3.0),
    ago(3.0),
  );

  // ================================================================== SPARE PARTS SUPPLIER & MARKETPLACE
  function addSupplierProduct(def: { name: string; brand: string; category: string; partNumber: string; compatible: string[]; description: string; price: number; stock: number; warranty: string; condition?: string; daysAgo: number }): string {
    const id = newId();
    run(
      `INSERT INTO supplier_products (id, supplier_id, name, brand, category, part_number, compatible_models, description, price, stock, warranty, condition, image_url, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'ACTIVE', ?, ?)`,
      id,
      users.supplier,
      def.name,
      def.brand,
      def.category,
      def.partNumber,
      JSON.stringify(def.compatible),
      def.description,
      def.price,
      def.stock,
      def.warranty,
      def.condition ?? 'NEW',
      ago(def.daysAgo),
      ago(def.daysAgo),
    );
    return id;
  }
  const supplierProducts = {
    brakePads: addSupplierProduct({ name: 'EV Ceramic Brake Pad Set', brand: 'Tata Motors', category: 'Braking', partNumber: 'EV-BRK-2210', compatible: ['Tata Nexon EV', 'Tata Tiago EV'], description: 'Low-dust ceramic pads for regenerative braking systems. Set of four.', price: 1850, stock: 25, warranty: '6 months manufacturing warranty', daysAgo: 80 }),
    connector: addSupplierProduct({ name: 'High-voltage Battery Connector', brand: 'Ola Electric', category: 'Battery', partNumber: 'EV-BAT-CN88', compatible: ['Ola S1 Pro', 'Ola S1 Air'], description: 'Genuine-style HV connector with sealed terminals. Fitting by a qualified technician required.', price: 720, stock: 8, warranty: '3 months', daysAgo: 75 }),
    controller: addSupplierProduct({ name: 'Motor Controller Unit 48V', brand: 'TVS', category: 'Motor & Controller', partNumber: 'EV-MCU-48A', compatible: ['TVS iQube'], description: '48 V controller with thermal protection. Diagnostic pairing may be required.', price: 6400, stock: 2, warranty: '1 year', daysAgo: 60 }),
    module: addSupplierProduct({ name: 'LFP Battery Module 3.2V 100Ah', brand: 'Generic', category: 'Battery', partNumber: 'EV-MOD-LFP32', compatible: ['Tata Nexon EV', 'Tata Tiago EV', 'MG ZS EV'], description: 'Prismatic LFP module. Cell matching, BMS calibration and HV safety procedures required.', price: 8900, stock: 0, warranty: 'Supplier testing report included', condition: 'TESTED', daysAgo: 55 }),
    port: addSupplierProduct({ name: 'Type 2 AC Charging Port', brand: 'Ather Energy', category: 'Charging', partNumber: 'EV-PORT-T2A', compatible: ['Ather 450X'], description: 'Type 2 AC inlet with dust shutter and temperature sensor.', price: 2300, stock: 6, warranty: '6 months', daysAgo: 50 }),
    bms: addSupplierProduct({ name: 'Smart BMS Controller Board', brand: 'Ola Electric', category: 'Battery', partNumber: 'EV-BMS-S1P', compatible: ['Ola S1 Pro'], description: 'Replacement smart BMS board. Requires software configuration by an authorized technician.', price: 4200, stock: 3, warranty: '6 months', daysAgo: 45 }),
  };
  function addSupplierOrder(productId: string, quantity: number, status: string, daysAgo: number): void {
    const product = get<{ price: number; supplier_id: string }>('SELECT price, supplier_id FROM supplier_products WHERE id = ?', productId)!;
    const total = round2(product.price * quantity);
    run(
      `INSERT INTO supplier_orders (id, order_number, customer_id, supplier_id, product_id, quantity, unit_price, total, status, shipping_address, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      newId(),
      `ORD-DEMO-${Math.floor(Math.random() * 9000 + 1000)}-${Math.floor(Math.random() * 90 + 10)}`,
      users.arjun,
      product.supplier_id,
      productId,
      quantity,
      product.price,
      total,
      status,
      'Flat 402, Lakeview Residency, Gachibowli, Hyderabad 500032',
      ago(daysAgo),
      ago(daysAgo - 0.5),
    );
  }
  addSupplierOrder(supplierProducts.brakePads, 1, 'DELIVERED', 22);
  addSupplierOrder(supplierProducts.connector, 2, 'SHIPPED', 4);
  addSupplierOrder(supplierProducts.bms, 1, 'PENDING', 0.5);

  // ================================================================== SUPPORT MESSAGES & PREFERENCES
  run(
    `INSERT INTO complaint_messages (id, complaint_id, sender_id, sender_name, sender_role, message, is_internal, created_at)
     VALUES (?, ?, ?, 'Ishita Bose', 'support_agent', ?, 0, ?)`,
    newId(),
    cmp1,
    users.support,
    'Thanks for flagging this. We have asked ChargeHub to inspect the Type 2 latch and the maintenance bay, and we will update you when the operator confirms the fix.',
    ago(0.8),
  );
  run(
    `INSERT INTO complaint_messages (id, complaint_id, sender_id, sender_name, sender_role, message, is_internal, created_at)
     VALUES (?, ?, NULL, 'Meera Nair', 'customer', ?, 0, ?)`,
    newId(),
    cmp1,
    'Thank you. I am not stranded right now, but please make sure someone checks it before the weekend.',
    ago(0.6),
  );
  run(
    `UPDATE complaints SET assigned_to = ?, status = 'IN_REVIEW', updated_at = ? WHERE id = ?`,
    users.support,
    ago(0.6),
    cmp1,
  );

  run(
    `INSERT INTO complaint_messages (id, complaint_id, sender_id, sender_name, sender_role, message, is_internal, created_at)
     VALUES (?, ?, ?, 'Ishita Bose', 'support_agent', ?, 0, ?)`,
    newId(),
    cmpArjun,
    users.support,
    'Thanks for reporting this. I can see the payment as PAID. I have re-generated the receipt and attached it to your account; please try the download again from Payments.',
    ago(1.0),
  );
  run(
    `UPDATE complaints SET assigned_to = ?, updated_at = ? WHERE id = ?`,
    users.support,
    ago(1.0),
    cmpArjun,
  );

  run(
    `INSERT OR IGNORE INTO notification_preferences (user_id, in_app, email, sms, whatsapp, push, booking_updates, payment_updates, battery_alerts, warranty_reminders, marketing, updated_at)
     SELECT id, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0, ? FROM users`,
    ago(20),
  );

  run(
    `UPDATE reviews SET response = ?, responded_by = ?, responded_at = ?
     WHERE id = (SELECT id FROM reviews WHERE organization_id = ? ORDER BY created_at DESC LIMIT 1)`,
    'Thank you for the detailed feedback. We have shared it with the workshop team and would be glad to help with your next service.',
    users.vikram,
    ago(9),
    orgs.voltguru,
  );

  // ================================================================== VERIFICATION DOCS, SAVED ITEMS & STOCK LEDGER
  run(
    `INSERT INTO provider_documents (id, organization_id, doc_type, title, file_url, status, review_note, uploaded_by, reviewed_by, reviewed_at, created_at)
     VALUES (?, ?, 'BUSINESS_REG', 'VoltGuru Certificate of Incorporation (Demo)', '/uploads/demo-voltguru-reg.pdf', 'APPROVED', 'Verified in demo seed', ?, ?, ?, ?)`,
    newId(),
    orgs.voltguru,
    users.vikram,
    users.admin,
    ago(120),
    ago(125),
  );
  run(
    `INSERT INTO provider_documents (id, organization_id, doc_type, title, file_url, status, uploaded_by, created_at)
     VALUES (?, ?, 'GST_CERT', 'SparkEV GST Registration Certificate (Demo)', '/uploads/demo-sparkev-gst.pdf', 'PENDING', ?, ?)`,
    newId(),
    orgs.sparkev,
    users.naveen,
    ago(3),
  );
  run(
    `INSERT INTO saved_centers (id, customer_id, center_id, created_at) VALUES (?, ?, ?, ?)`,
    newId(),
    users.arjun,
    centers.voltguru,
    ago(10),
  );
  run(
    `INSERT INTO saved_addresses (id, customer_id, label, address, city, state, pincode, is_default, created_at)
     VALUES (?, ?, 'Home', 'Flat 402, Lakeview Residency, Gachibowli', 'Hyderabad', 'Telangana', '500032', 1, ?)`,
    newId(),
    users.arjun,
    ago(15),
  );
  const voltBmsPart = get<{ id: string }>('SELECT id FROM spare_parts WHERE organization_id = ? LIMIT 1', orgs.voltguru);
  if (voltBmsPart) {
    const purchaseId = newId();
    run(
      `INSERT INTO stock_purchases (id, organization_id, part_id, supplier_name, quantity, unit_cost, purchased_at, note, created_by, created_at)
       VALUES (?, ?, ?, 'EV Parts India', 10, 3200, ?, 'Monthly workshop restock', ?, ?)`,
      purchaseId,
      orgs.voltguru,
      voltBmsPart.id,
      ago(18).slice(0, 10),
      users.vikram,
      ago(18),
    );
    run(
      `INSERT INTO stock_movements (id, organization_id, part_id, delta, reason, reference_id, note, created_by, created_at)
       VALUES (?, ?, ?, 10, 'PURCHASE', ?, 'Purchase from EV Parts India', ?, ?)`,
      newId(),
      orgs.voltguru,
      voltBmsPart.id,
      purchaseId,
      users.vikram,
      ago(18),
    );
  }

  // ================================================================== SUMMARY
  const count = (table: string): number => get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)!.n;
  console.log('[seed] Demo database ready:', env.dbPath);
  console.log(
    `[seed] users=${count('users')} organizations=${count('organizations')} service_centers=${count('service_centers')} vehicles=${count('vehicles')} batteries=${count('batteries')} readings=${count('battery_readings')} predictions=${count('ai_predictions')} reports=${count('battery_reports')}`,
  );
  console.log(
    `[seed] service_requests=${count('service_requests')} job_cards=${count('job_cards')} stations=${count('charging_stations')} chargers=${count('chargers')} connectors=${count('connectors')} sessions=${count('charging_sessions')} invoices=${count('invoices')} payments=${count('payments')}`,
  );
  console.log(
    `[seed] spare_parts=${count('spare_parts')} reviews=${count('reviews')} complaints=${count('complaints')} notifications=${count('notifications')} audit_logs=${count('audit_logs')} battery_models=${count('battery_models')}`,
  );
  console.log(
    `[seed] provider_services=${count('provider_services')} branches=${count('provider_branches')} quotations=${count('quotations')} supplier_products=${count('supplier_products')} supplier_orders=${count('supplier_orders')} support_messages=${count('complaint_messages')}`,
  );
  console.log('[seed] AI engines used:', Object.entries(analysis).map(([k, v]) => `${k}=${v.engine}`).join(', '));
  console.log('[seed] All data is synthetic demonstration content. Payments use the simulated gateway and demo chargers have no live OCPP connection.');
}

// Only auto-run when executed directly (`npm run seed`), not when imported by tests.
const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const selfPath = path.resolve(fileURLToPath(import.meta.url));
const isDirectRun = process.platform === 'win32' ? entryPath.toLowerCase() === selfPath.toLowerCase() : entryPath === selfPath;
if (isDirectRun) {
  seedDatabase().catch((error) => {
    console.error('[seed] Failed:', error);
    process.exit(1);
  });
}
