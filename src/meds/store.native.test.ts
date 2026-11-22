/**
 * The SQLite backend against a real in-memory SQLite (Node's node:sqlite) at the expo-sqlite seam,
 * so the SQL, the migrations and the meta table are exercised for real.
 */
import { DatabaseSync } from 'node:sqlite';

import type { StoredMedication } from '../types';
import { type MedicationDb, MIGRATIONS, migrate, openMedicationBackend, schemaVersion } from './store.native';

// The real module loads the native SQLite binding, which does not exist under Jest.
jest.mock('expo-sqlite', () => ({ openDatabaseSync: jest.fn() }));

type Row = Record<string, unknown>;

/** Copies a row into this test realm (Jest's `instanceof Uint8Array` is per realm). */
function localRow(row: Record<string, unknown>): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) out[key] = ArrayBuffer.isView(value) ? Uint8Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) : value;
  return out;
}

function memoryDb(sqlite = new DatabaseSync(':memory:')): MedicationDb & { sqlite: DatabaseSync } {
  return {
    sqlite,
    exec: (sql) => sqlite.exec(sql),
    first: (sql) => {
      const row = sqlite.prepare(sql).get();
      return row === undefined ? null : localRow(row);
    },
    all: (sql) => sqlite.prepare(sql).all().map(localRow),
    run: async (sql, params) => {
      sqlite.prepare(sql).run(...params);
    },
    transaction: (task) => {
      sqlite.exec('BEGIN');
      try {
        task();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

const warfarin: StoredMedication = {
  id: 'a1',
  displayName: 'warfarin',
  rxcui: '11289',
  ingredients: ['warfarin'],
  addedAt: '2026-11-21T10:00:00.000Z',
};
const unknown: StoredMedication = { id: 'b2', displayName: 'zzqx', rxcui: null, ingredients: [], addedAt: '2026-11-21T10:01:00.000Z' };

describe('SQLite medication backend', () => {
  it('creates the schema on a new database and records its version in meta', () => {
    const db = memoryDb();
    openMedicationBackend(db);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.first("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'medications'")).not.toBeNull();
  });

  it('does not re-run migrations on an up-to-date database', () => {
    const db = memoryDb();
    migrate(db);
    expect(() => migrate(db)).not.toThrow();
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
  });

  it('refuses a database written by a newer app version', () => {
    const db = memoryDb();
    migrate(db);
    db.exec(`UPDATE meta SET value = '${MIGRATIONS.length + 1}' WHERE key = 'schema_version'`);
    expect(() => openMedicationBackend(db)).toThrow(/schema version/);
  });

  it('adds, lists oldest first, removes one and removes all', async () => {
    const backend = openMedicationBackend(memoryDb());
    await backend.insert(unknown);
    await backend.insert(warfarin);
    expect(backend.loadAll().medications).toEqual([warfarin, unknown]);
    await backend.remove('a1');
    expect(backend.loadAll().medications).toEqual([unknown]);
    await backend.removeAll();
    expect(backend.loadAll().medications).toEqual([]);
  });

  it('keeps the list when the database is opened again (an app restart)', async () => {
    const sqlite = new DatabaseSync(':memory:');
    await openMedicationBackend(memoryDb(sqlite)).insert(warfarin);
    expect(openMedicationBackend(memoryDb(sqlite)).loadAll().medications).toEqual([warfarin]);
  });

  it('generates distinct UUID v4 ids', () => {
    const backend = openMedicationBackend(memoryDb());
    const ids = new Set(Array.from({ length: 50 }, () => backend.newId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('skips and counts corrupt rows, keeps the good ones, and salvages their names', async () => {
    const db = memoryDb();
    const backend = openMedicationBackend(db);
    await backend.insert(warfarin);
    const insert = db.sqlite.prepare('INSERT INTO medications VALUES (?, ?, ?, ?, ?)');
    insert.run('c3', 'secretdrug', null, '"not a list"', 'x'); // valid JSON, wrong shape
    insert.run('c4', 'Otherdrug', '55', '["Lisinopril', 'y'); // invalid JSON
    const loaded = backend.loadAll();
    expect(loaded.medications).toEqual([warfarin]);
    expect(loaded.unreadable).toBe(2);
    expect(loaded.unreadableTerms).toEqual(expect.arrayContaining(['secretdrug', 'Otherdrug', 'Lisinopril']));
    expect(loaded.unreadableTerms).not.toContain('55');
  });
});
