/**
 * Android side of the medication storage pair: a SQLite database on the phone (expo-sqlite),
 * table `medications` keyed by a generated id, schema version in table `meta`, numbered migrations
 * (spec/architecture.md "Data"). Android cloud backup is off for app data (`allowBackup: false`).
 */
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import type { StoredMedication } from '../types';
import { type MedicationBackend, parseMedication, readRecords, uuidV4FromBytes } from './storeTypes';

export const DATABASE_NAME = 'label-check.db';

type SqlRow = Record<string, unknown>;

/** The SQL this backend needs: the seam where tests put an in-memory SQLite in place of expo-sqlite. */
export type MedicationDb = {
  /** Runs statements without parameters or results (schema changes). */
  exec(sql: string): void;
  first(sql: string): SqlRow | null;
  all(sql: string): SqlRow[];
  run(sql: string, params: (string | null)[]): Promise<void>;
  /** Runs `task` in one transaction: all of it is written, or none. */
  transaction(task: () => void): void;
};

/** The app's database, through expo-sqlite. */
export function expoMedicationDb(db: SQLiteDatabase = openDatabaseSync(DATABASE_NAME)): MedicationDb {
  return {
    exec: (sql) => db.execSync(sql),
    first: (sql) => db.getFirstSync<SqlRow>(sql),
    all: (sql) => db.getAllSync<SqlRow>(sql),
    run: async (sql, params) => {
      await db.runAsync(sql, params);
    },
    transaction: (task) => db.withTransactionSync(task),
  };
}

/**
 * Migration N (1-based) takes the schema from version N-1 to N. Append only: never edit or reorder
 * one that has shipped.
 */
export const MIGRATIONS: readonly ((db: MedicationDb) => void)[] = [
  // 1: the medication list. `ingredients` is a JSON array of lower-case RxNorm ingredient names.
  (db) =>
    db.exec(
      `CREATE TABLE medications (
        id TEXT PRIMARY KEY NOT NULL,
        display_name TEXT NOT NULL,
        rxcui TEXT,
        ingredients TEXT NOT NULL,
        added_at TEXT NOT NULL
      )`,
    ),
];

/** The schema version recorded in `meta`; 0 for a new database. */
export function schemaVersion(db: MedicationDb): number {
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)');
  const row = db.first("SELECT value FROM meta WHERE key = 'schema_version'");
  return row === null ? 0 : Number(row.value);
}

/** Brings the schema up to the newest migration, each step in one transaction with its version. */
export function migrate(db: MedicationDb): void {
  const current = schemaVersion(db);
  if (!Number.isInteger(current) || current < 0 || current > MIGRATIONS.length) {
    throw new Error(`Medication database has schema version ${current}; this app knows up to ${MIGRATIONS.length}`);
  }
  MIGRATIONS.slice(current).forEach((step, i) => {
    const version = current + i + 1;
    db.transaction(() => {
      step(db);
      db.exec(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '${version}')`);
    });
  });
}

/** A `medications` row as a StoredMedication; throws (the caller counts it as unreadable) when it is not one. */
function fromRow(value: unknown): StoredMedication {
  if (typeof value !== 'object' || value === null) throw new Error('Medication row is not an object');
  const row: SqlRow = { ...value };
  const ingredients: unknown = typeof row.ingredients === 'string' ? JSON.parse(row.ingredients) : null;
  return parseMedication({
    id: row.id,
    displayName: row.display_name,
    rxcui: row.rxcui,
    ingredients,
    addedAt: row.added_at,
  });
}

/** The SQLite backend, migrated on open. `db` is the app's database unless a test passes its own. */
export function openMedicationBackend(db: MedicationDb = expoMedicationDb()): MedicationBackend {
  migrate(db);
  return {
    loadAll: () => readRecords(db.all('SELECT * FROM medications ORDER BY added_at, rowid'), fromRow),
    insert: (m) =>
      db.run('INSERT INTO medications (id, display_name, rxcui, ingredients, added_at) VALUES (?, ?, ?, ?, ?)', [
        m.id,
        m.displayName,
        m.rxcui,
        JSON.stringify(m.ingredients),
        m.addedAt,
      ]),
    remove: (id) => db.run('DELETE FROM medications WHERE id = ?', [id]),
    removeAll: () => db.run('DELETE FROM medications', []),
    // SQLite's randomblob comes from its own OS-seeded generator, so no crypto dependency is needed.
    newId: () => {
      const bytes = db.first('SELECT randomblob(16) AS bytes')?.bytes;
      if (!(bytes instanceof Uint8Array)) throw new Error('SQLite returned no random bytes');
      return uuidV4FromBytes(bytes);
    },
  };
}
