import crypto from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type CP = {
  id: string;
  name: string;
  kmMark?: string;
  expectedGap?: string;
  marshalToken: string;
};

export type Racer = {
  bib_number: string;
  first_name: string;
  last_name: string;
  category: string;
  team?: string;
  emergency_phone: string;
  gender?: string;
  dns: boolean;
  notes?: string;
  imported_at: string;
};

export type Split = {
  id: number;
  bib_number: string;
  cp_id: string;
  cp_name: string;
  server_timestamp: string;
  device_timestamp?: string;
  is_offline_sync: boolean;
  marshal_id: string;
  notes?: string;
  is_deleted: boolean;
  original_bib?: string;
};

export type AuditEntry = {
  id: number;
  action: string;
  entity: string;
  before?: unknown;
  after?: unknown;
  at: string;
};

export type AppState = {
  raceName: string;
  cps: CP[];
  racers: Racer[];
  splits: Split[];
  audits: AuditEntry[];
  lastIds: { split: number; audit: number };
};

const dataDir = resolve(process.cwd(), 'data');
const dbFile = resolve(dataDir, 'race_timekeeping.sqlite');

const defaultCps: CP[] = Array.from({ length: 11 }, (_, index) => {
  const id = `CP${String(index + 1).padStart(2, '0')}`;
  return {
    id,
    name: index === 0 ? 'Start Gate' : index === 10 ? 'Finish Line' : `Checkpoint ${index + 1}`,
    kmMark: `${index * 8} km`,
    expectedGap: index === 0 ? '—' : '30–120 min',
    marshalToken: crypto.createHash('sha256').update(id).digest('hex').slice(0, 10),
  };
});

function toBool(value: unknown) {
  return value === 1 || value === true;
}

function parseJson<T>(value: unknown): T | undefined {
  if (value == null || value === '') return undefined;
  if (typeof value === 'string') return JSON.parse(value) as T;
  return value as T;
}

function openDatabase() {
  mkdirSync(dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cps (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kmMark TEXT,
      expectedGap TEXT,
      marshalToken TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS racers (
      bib_number TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      category TEXT NOT NULL,
      team TEXT,
      emergency_phone TEXT NOT NULL,
      gender TEXT,
      dns INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      imported_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS splits (
      id INTEGER PRIMARY KEY,
      bib_number TEXT NOT NULL,
      cp_id TEXT NOT NULL,
      cp_name TEXT NOT NULL,
      server_timestamp TEXT NOT NULL,
      device_timestamp TEXT,
      is_offline_sync INTEGER NOT NULL DEFAULT 0,
      marshal_id TEXT NOT NULL,
      notes TEXT,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      original_bib TEXT
    );

    CREATE TABLE IF NOT EXISTS audits (
      id INTEGER PRIMARY KEY,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      at TEXT NOT NULL
    );
  `);

  const raceName = db.prepare('SELECT value FROM meta WHERE key = ?').get('raceName') as { value?: string } | undefined;
  if (!raceName) {
    db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('raceName', 'Race Timekeeping System');
  }

  const cpsCount = db.prepare('SELECT COUNT(*) AS count FROM cps').get() as { count: number };
  if (cpsCount.count === 0) {
    const insert = db.prepare('INSERT INTO cps (id, name, kmMark, expectedGap, marshalToken) VALUES (?, ?, ?, ?, ?)');
    for (const cp of defaultCps) {
      insert.run(cp.id, cp.name, cp.kmMark ?? null, cp.expectedGap ?? null, cp.marshalToken);
    }
  }

  return db;
}

const db = openDatabase();

function loadState(): AppState {
  const raceNameRow = db.prepare('SELECT value FROM meta WHERE key = ?').get('raceName') as { value: string } | undefined;
  const cps = db.prepare('SELECT id, name, kmMark, expectedGap, marshalToken FROM cps ORDER BY id').all().map((row) => row as CP);
  const racers = db
    .prepare('SELECT bib_number, first_name, last_name, category, team, emergency_phone, gender, dns, notes, imported_at FROM racers ORDER BY bib_number')
    .all()
    .map((row) => {
      const racer = row as {
        bib_number: string;
        first_name: string;
        last_name: string;
        category: string;
        team?: string | null;
        emergency_phone: string;
        gender?: string | null;
        dns: number;
        notes?: string | null;
        imported_at: string;
      };
      return {
        bib_number: racer.bib_number,
        first_name: racer.first_name,
        last_name: racer.last_name,
        category: racer.category,
        team: racer.team ?? undefined,
        emergency_phone: racer.emergency_phone,
        gender: racer.gender ?? undefined,
        dns: toBool(racer.dns),
        notes: racer.notes ?? undefined,
        imported_at: racer.imported_at,
      };
    });
  const splits = db
    .prepare('SELECT id, bib_number, cp_id, cp_name, server_timestamp, device_timestamp, is_offline_sync, marshal_id, notes, is_deleted, original_bib FROM splits ORDER BY id')
    .all()
    .map((row) => {
      const split = row as {
        id: number;
        bib_number: string;
        cp_id: string;
        cp_name: string;
        server_timestamp: string;
        device_timestamp?: string | null;
        is_offline_sync: number;
        marshal_id: string;
        notes?: string | null;
        is_deleted: number;
        original_bib?: string | null;
      };
      return {
        id: split.id,
        bib_number: split.bib_number,
        cp_id: split.cp_id,
        cp_name: split.cp_name,
        server_timestamp: split.server_timestamp,
        device_timestamp: split.device_timestamp ?? undefined,
        is_offline_sync: toBool(split.is_offline_sync),
        marshal_id: split.marshal_id,
        notes: split.notes ?? undefined,
        is_deleted: toBool(split.is_deleted),
        original_bib: split.original_bib ?? undefined,
      };
    });
  const audits = db
    .prepare('SELECT id, action, entity, before_json, after_json, at FROM audits ORDER BY id')
    .all()
    .map((row) => {
      const audit = row as { id: number; action: string; entity: string; before_json?: string; after_json?: string; at: string };
      return {
        id: audit.id,
        action: audit.action,
        entity: audit.entity,
        before: parseJson<unknown>(audit.before_json),
        after: parseJson<unknown>(audit.after_json),
        at: audit.at,
      } satisfies AuditEntry;
    });

  const maxSplit = db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM splits').get() as { maxId: number };
  const maxAudit = db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM audits').get() as { maxId: number };

  return {
    raceName: raceNameRow?.value ?? 'Race Timekeeping System',
    cps,
    racers,
    splits,
    audits,
    lastIds: { split: maxSplit.maxId, audit: maxAudit.maxId },
  };
}

export function readState(): AppState {
  return loadState();
}

export function writeState(state: AppState) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('raceName', state.raceName);
    db.exec('DELETE FROM cps; DELETE FROM racers; DELETE FROM splits; DELETE FROM audits;');

    const insertCp = db.prepare('INSERT INTO cps (id, name, kmMark, expectedGap, marshalToken) VALUES (?, ?, ?, ?, ?)');
    for (const cp of state.cps) {
      insertCp.run(cp.id, cp.name, cp.kmMark ?? null, cp.expectedGap ?? null, cp.marshalToken);
    }

    const insertRacer = db.prepare(
      'INSERT INTO racers (bib_number, first_name, last_name, category, team, emergency_phone, gender, dns, notes, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const racer of state.racers) {
      insertRacer.run(
        racer.bib_number,
        racer.first_name,
        racer.last_name,
        racer.category,
        racer.team ?? null,
        racer.emergency_phone,
        racer.gender ?? null,
        racer.dns ? 1 : 0,
        racer.notes ?? null,
        racer.imported_at,
      );
    }

    const insertSplit = db.prepare(
      'INSERT INTO splits (id, bib_number, cp_id, cp_name, server_timestamp, device_timestamp, is_offline_sync, marshal_id, notes, is_deleted, original_bib) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const split of state.splits) {
      insertSplit.run(
        split.id,
        split.bib_number,
        split.cp_id,
        split.cp_name,
        split.server_timestamp,
        split.device_timestamp ?? null,
        split.is_offline_sync ? 1 : 0,
        split.marshal_id,
        split.notes ?? null,
        split.is_deleted ? 1 : 0,
        split.original_bib ?? null,
      );
    }

    const insertAudit = db.prepare('INSERT INTO audits (id, action, entity, before_json, after_json, at) VALUES (?, ?, ?, ?, ?, ?)');
    for (const audit of state.audits) {
      insertAudit.run(
        audit.id,
        audit.action,
        audit.entity,
        audit.before === undefined ? null : JSON.stringify(audit.before),
        audit.after === undefined ? null : JSON.stringify(audit.after),
        audit.at,
      );
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function nextSplitId(state: AppState) {
  state.lastIds.split += 1;
  return state.lastIds.split;
}

export function nextAuditId(state: AppState) {
  state.lastIds.audit += 1;
  return state.lastIds.audit;
}
