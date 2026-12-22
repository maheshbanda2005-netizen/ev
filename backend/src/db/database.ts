import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { env } from '../config/env.js';
import { SCHEMA_SQL } from './schema.js';

fs.mkdirSync(path.dirname(env.dbPath), { recursive: true });
fs.mkdirSync(env.uploadsDir, { recursive: true });

export const db = new DatabaseSync(env.dbPath);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

export function initSchema(): void {
  db.exec(SCHEMA_SQL);
  // Lightweight forward-compatible migrations for databases created by older builds.
  ensureColumn('service_requests', 'service_mode', "TEXT NOT NULL DEFAULT 'center'");
  ensureColumn('service_requests', 'pickup_address', 'TEXT');
  ensureColumn('service_requests', 'pickup_status', 'TEXT');
  ensureColumn('service_requests', 'pickup_person', 'TEXT');
  ensureColumn('service_requests', 'roadside_status', 'TEXT');
  ensureColumn('service_requests', 'assigned_mobile_tech', 'TEXT');
  ensureColumn('service_requests', 'emergency_contact', 'TEXT');
  ensureColumn('reviews', 'response', 'TEXT');
  ensureColumn('reviews', 'responded_by', 'TEXT');
  ensureColumn('reviews', 'responded_at', 'TEXT');
  ensureColumn('complaints', 'ticket_number', 'TEXT');
  ensureColumn('complaints', 'priority', "TEXT NOT NULL DEFAULT 'MEDIUM'");
  ensureColumn('complaints', 'assigned_to', 'TEXT');
  ensureColumn('users', 'avatar_url', 'TEXT');
  ensureColumn('service_requests', 'branch_id', 'TEXT');
  ensureColumn('job_cards', 'branch_id', 'TEXT');
  ensureColumn('job_cards', 'total_minutes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('job_cards', 'timer_started_at', 'TEXT');
  ensureColumn('job_cards', 'signed_by_name', 'TEXT');
  ensureColumn('job_cards', 'signed_at', 'TEXT');
  ensureColumn('technicians', 'branch_id', 'TEXT');
  ensureColumn('technicians', 'availability', "TEXT NOT NULL DEFAULT 'AVAILABLE'");
}

function ensureColumn(table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (columns.some((c) => c.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

export type SqlParam = SQLInputValue | undefined | boolean;

function clean(params: SqlParam[]): SQLInputValue[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

export function all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): T[] {
  const stmt = db.prepare(sql);
  return stmt.all(...clean(params)) as unknown as T[];
}

export function get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): T | undefined {
  const stmt = db.prepare(sql);
  return stmt.get(...clean(params)) as unknown as T | undefined;
}

export function run(sql: string, ...params: SqlParam[]): { changes: number; lastInsertRowid: number | bigint } {
  const stmt = db.prepare(sql);
  const result = stmt.run(...clean(params));
  return { changes: Number(result.changes), lastInsertRowid: result.lastInsertRowid };
}

export function exec(sql: string): void {
  db.exec(sql);
}

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw error;
  }
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') return (value as T) ?? fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
