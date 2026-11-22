import type { StoredMedication } from '../types';
import { openMedicationBackend, STORAGE_KEY, STORAGE_VERSION } from './store.web';

/** A Storage held in a Map, so each test starts empty and can inspect what was written. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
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

describe('localStorage medication backend', () => {
  it('starts empty', () => {
    expect(openMedicationBackend(memoryStorage()).loadAll()).toEqual([]);
  });

  it('adds in order, removes one and removes all', async () => {
    const storage = memoryStorage();
    const backend = openMedicationBackend(storage);
    await backend.insert(warfarin);
    await backend.insert(unknown);
    expect(backend.loadAll()).toEqual([warfarin, unknown]);
    await backend.remove('a1');
    expect(backend.loadAll()).toEqual([unknown]);
    await backend.removeAll();
    expect(backend.loadAll()).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('keeps the list for a new backend on the same storage (a page reload)', async () => {
    const storage = memoryStorage();
    await openMedicationBackend(storage).insert(warfarin);
    expect(openMedicationBackend(storage).loadAll()).toEqual([warfarin]);
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? '')).toEqual({ version: STORAGE_VERSION, medications: [warfarin] });
  });

  it('refuses a list stored in another format version', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION + 1, medications: [] }));
    expect(() => openMedicationBackend(storage).loadAll()).toThrow(/version/);
  });

  it('refuses a malformed record, naming only its id', () => {
    const storage = memoryStorage();
    const bad = { ...warfarin, displayName: 'secretdrug', ingredients: 'warfarin' };
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, medications: [bad] }));
    expect(() => openMedicationBackend(storage).loadAll()).toThrow('Stored medication a1 is malformed');
  });

  it('generates distinct UUID v4 ids', () => {
    const backend = openMedicationBackend(memoryStorage());
    const ids = new Set(Array.from({ length: 50 }, () => backend.newId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
