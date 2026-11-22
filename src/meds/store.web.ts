/**
 * Web side of the medication storage pair: the list lives in this browser's localStorage under one
 * key, as `{ version, medications }`. Never synced or sent anywhere (constitution 1).
 *
 * Writes keep records they cannot read exactly as stored, so a bad record is never silently lost
 * with its name; only "Remove all" clears it. Every tab of the site shares the key, so writes start
 * from what is stored now, and `shared` tells the store when another tab has written.
 */
import type { StoredMedication } from '../types';
import { type MedicationBackend, parseMedication, readRecords, uuidV4FromBytes } from './storeTypes';

export const STORAGE_KEY = 'label-check.medications';

/** The stored format's version. A future format change bumps it and converts older values in `parseStored`. */
export const STORAGE_VERSION = 1;

/** The records in the stored text, unchecked; throws when the stored value as a whole is unreadable. */
function parseStored(raw: string | null): unknown[] {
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

/** The stored records as they are now (another tab may have written since this one loaded). */
function readRaw(storage: Storage): unknown[] {
  return parseStored(storage.getItem(STORAGE_KEY));
}

function write(storage: Storage, records: unknown[]): void {
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, medications: records }));
}

function hasId(record: unknown, id: string): boolean {
  return typeof record === 'object' && record !== null && 'id' in record && record.id === id;
}

/** Where the browser announces another tab's storage writes: the window, absent outside a page. */
type StorageEvents = Pick<Window, 'addEventListener' | 'removeEventListener'>;

/** The page's window when it can carry events (a test renderer's `window` stand-in may not). */
function browserWindow(): StorageEvents | undefined {
  return typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : undefined;
}

/** True for a `storage` event that may have changed the list: its key, or every key (`clear()`, key null). */
function touchesList(event: Event): boolean {
  const key: unknown = 'key' in event ? event.key : null;
  return key === null || key === STORAGE_KEY;
}

/**
 * The localStorage backend. `storage` is the browser's localStorage and `events` the window unless
 * a test passes its own. Every tab of the site shares the list: `shared` lets the store notice
 * another tab's writes, both from the `storage` event and by comparing the stored text before each
 * request (an event can arrive after a request is already being checked).
 */
export function openMedicationBackend(
  storage: Storage = globalThis.localStorage,
  events: StorageEvents | undefined = browserWindow(),
): MedicationBackend {
  // The stored text the last load read (undefined: never read).
  let loaded: string | null | undefined;
  return {
    loadAll: () => {
      const raw = storage.getItem(STORAGE_KEY);
      // Recorded before parsing: an unreadable text is what the store's blocked state reflects, so
      // only a different text (another tab's Remove all) is a change worth loading again.
      loaded = raw;
      return readRecords(parseStored(raw), parseMedication);
    },
    shared: {
      changedSinceLoad: () => storage.getItem(STORAGE_KEY) !== loaded,
      watch: (onChange) => {
        const listener = (event: Event) => {
          if (touchesList(event)) onChange();
        };
        events?.addEventListener('storage', listener);
        return () => events?.removeEventListener('storage', listener);
      },
    },
    insert: async (medication: StoredMedication) => write(storage, [...readRaw(storage), medication]),
    remove: async (id) => write(storage, readRaw(storage).filter((r) => !hasId(r, id))),
    removeAll: async () => storage.removeItem(STORAGE_KEY),
    // getRandomValues, not randomUUID: it also exists outside secure contexts (a LAN http address).
    newId: () => uuidV4FromBytes(globalThis.crypto.getRandomValues(new Uint8Array(16))),
  };
}
