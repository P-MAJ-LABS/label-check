/**
 * Web side of the medication storage pair: the list lives in this browser's localStorage under one
 * key, as `{ version, medications }`. Never synced or sent anywhere (constitution 1).
 *
 * Writes keep records they cannot read exactly as stored, so a bad record is never silently lost
 * with its name; only "Remove all" clears it.
 */
import type { StoredMedication } from '../types';
import { type MedicationBackend, parseMedication, readRecords, uuidV4FromBytes } from './storeTypes';

export const STORAGE_KEY = 'label-check.medications';

/** The stored format's version. A future format change bumps it and converts older values in `readRaw`. */
export const STORAGE_VERSION = 1;

/** The stored records as they are, unchecked; throws when the stored value as a whole is unreadable. */
function readRaw(storage: Storage): unknown[] {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || !('version' in parsed) || !('medications' in parsed)) {
    throw new Error('Stored medication list has an unknown shape');
  }
  if (parsed.version !== STORAGE_VERSION) {
    throw new Error(`Stored medication list has version ${String(parsed.version)}; this app reads ${STORAGE_VERSION}`);
  }
  if (!Array.isArray(parsed.medications)) throw new Error('Stored medication list is not a list');
  return parsed.medications;
}

function write(storage: Storage, records: unknown[]): void {
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, medications: records }));
}

function hasId(record: unknown, id: string): boolean {
  return typeof record === 'object' && record !== null && 'id' in record && record.id === id;
}

/** The localStorage backend. `storage` is the browser's localStorage unless a test passes its own. */
export function openMedicationBackend(storage: Storage = globalThis.localStorage): MedicationBackend {
  return {
    loadAll: () => readRecords(readRaw(storage), parseMedication),
    insert: async (medication: StoredMedication) => write(storage, [...readRaw(storage), medication]),
    remove: async (id) => write(storage, readRaw(storage).filter((r) => !hasId(r, id))),
    removeAll: async () => storage.removeItem(STORAGE_KEY),
    // getRandomValues, not randomUUID: it also exists outside secure contexts (a LAN http address).
    newId: () => uuidV4FromBytes(globalThis.crypto.getRandomValues(new Uint8Array(16))),
  };
}
