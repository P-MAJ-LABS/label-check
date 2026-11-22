/**
 * Web side of the medication storage pair: the list lives in this browser's localStorage under one
 * key, as `{ version, medications }`. Never synced or sent anywhere (constitution 1).
 */
import type { StoredMedication } from '../types';
import { type MedicationBackend, parseMedication, uuidV4FromBytes } from './storeTypes';

export const STORAGE_KEY = 'label-check.medications';

/** The stored format's version. A future format change bumps it and converts older values in `read`. */
export const STORAGE_VERSION = 1;

function read(storage: Storage): StoredMedication[] {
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
  return parsed.medications.map(parseMedication);
}

function write(storage: Storage, medications: StoredMedication[]): void {
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, medications }));
}

/** The localStorage backend. `storage` is the browser's localStorage unless a test passes its own. */
export function openMedicationBackend(storage: Storage = globalThis.localStorage): MedicationBackend {
  return {
    loadAll: () => read(storage),
    insert: async (medication) => write(storage, [...read(storage), medication]),
    remove: async (id) => write(storage, read(storage).filter((m) => m.id !== id)),
    removeAll: async () => storage.removeItem(STORAGE_KEY),
    // getRandomValues, not randomUUID: it also exists outside secure contexts (a LAN http address).
    newId: () => uuidV4FromBytes(globalThis.crypto.getRandomValues(new Uint8Array(16))),
  };
}
