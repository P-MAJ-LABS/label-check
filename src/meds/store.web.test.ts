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
    expect(openMedicationBackend(memoryStorage()).loadAll().medications).toEqual([]);
  });

  it('adds in order, removes one and removes all', async () => {
    const storage = memoryStorage();
    const backend = openMedicationBackend(storage);
    await backend.insert(warfarin);
    await backend.insert(unknown);
    expect(backend.loadAll().medications).toEqual([warfarin, unknown]);
    await backend.remove('a1');
    expect(backend.loadAll().medications).toEqual([unknown]);
    await backend.removeAll();
    expect(backend.loadAll().medications).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('keeps the list for a new backend on the same storage (a page reload)', async () => {
    const storage = memoryStorage();
    await openMedicationBackend(storage).insert(warfarin);
    expect(openMedicationBackend(storage).loadAll().medications).toEqual([warfarin]);
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? '')).toEqual({ version: STORAGE_VERSION, medications: [warfarin] });
  });

  it('refuses a list stored in another format version', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION + 1, medications: [] }));
    expect(() => openMedicationBackend(storage).loadAll()).toThrow(/version/);
  });

  it('skips and counts a malformed record, keeps the good ones, and salvages its names', () => {
    const storage = memoryStorage();
    const bad = { ...warfarin, displayName: 'Secretdrug (secretingr)', ingredients: 'secretingr' };
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, medications: [bad, unknown, 42] }));
    const loaded = openMedicationBackend(storage).loadAll();
    expect(loaded.medications).toEqual([unknown]);
    expect(loaded.unreadable).toBe(2);
    expect(loaded.unreadableTerms).toEqual(expect.arrayContaining(['Secretdrug', 'secretingr']));
    expect(loaded.unreadableTerms).not.toContain('a1');
  });

  it('keeps an unreadable record through later writes', async () => {
    const storage = memoryStorage();
    const bad = { id: 'z9', displayName: 'secretdrug' };
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, medications: [bad] }));
    const backend = openMedicationBackend(storage);
    await backend.insert(warfarin);
    await backend.remove('a1');
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? '').medications).toEqual([bad]);
  });

  it('throws when the stored value as a whole is unreadable', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{not json');
    expect(() => openMedicationBackend(storage).loadAll()).toThrow(SyntaxError);
  });

  it('generates distinct UUID v4 ids', () => {
    const backend = openMedicationBackend(memoryStorage());
    const ids = new Set(Array.from({ length: 50 }, () => backend.newId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
