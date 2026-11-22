import { act, renderHook } from '@testing-library/react-native';

import { containsForbiddenTerm, NetError, netFetch } from '../net';
import { openMedicationBackend } from './store.web';
import { createMedicationStore, medicationTerms } from './storeCore';
import type { MedicationBackend } from './storeTypes';
import { useMedications } from './index';

// Jest resolves `./store` to the Android side, whose module would load the native SQLite binding.
jest.mock('expo-sqlite', () => ({ openDatabaseSync: jest.fn() }));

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

const NOW = new Date('2026-11-21T10:00:00.000Z');
const coumadin = { displayName: 'Coumadin (warfarin)', rxcui: '202421', ingredients: ['warfarin'] };
const lanoxin = { displayName: 'Lanoxin (digoxin)', rxcui: '151', ingredients: ['digoxin'] };

describe('medication store', () => {
  it('adds under a generated id, never the name, and lists in the order added', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()), () => NOW);
    const saved = await store.add(coumadin);
    await store.add({ displayName: '  qqwip ', rxcui: null, ingredients: [] });
    expect(saved).toEqual({ ...coumadin, id: expect.stringMatching(/^[0-9a-f-]{36}$/), addedAt: NOW.toISOString() });
    expect(store.list().map((m) => m.displayName)).toEqual(['Coumadin (warfarin)', 'qqwip']);
  });

  it('survives a restart: a new store on the same storage loads the list', async () => {
    const storage = memoryStorage();
    await createMedicationStore(openMedicationBackend(storage)).add(lanoxin);
    expect(createMedicationStore(openMedicationBackend(storage)).list()).toMatchObject([lanoxin]);
  });

  it('removes one, and removes all', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const a = await store.add(coumadin);
    await store.add(lanoxin);
    await store.remove(a.id);
    expect(store.list()).toMatchObject([lanoxin]);
    await store.removeAll();
    expect(store.list()).toEqual([]);
  });

  it('tells subscribers about every change', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const listener = jest.fn();
    const unsubscribe = store.subscribe(listener);
    const a = await store.add(coumadin);
    await store.remove(a.id);
    unsubscribe();
    await store.add(lanoxin);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('reports a list it cannot read as a sentence, without crashing', () => {
    const storage = memoryStorage();
    storage.setItem('label-check.medications', '{not json');
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = createMedicationStore(openMedicationBackend(storage));
    expect(store.getSnapshot()).toEqual({ medications: [], loadError: expect.stringMatching(/can't be read/) });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('does not keep a medication whose write failed', async () => {
    const backend: MedicationBackend = {
      ...openMedicationBackend(memoryStorage()),
      insert: () => Promise.reject(new Error('disk full')),
    };
    const store = createMedicationStore(backend);
    await expect(store.add(coumadin)).rejects.toThrow('disk full');
    expect(store.list()).toEqual([]);
  });
});

describe('saved names are forbidden network terms (constitution 1)', () => {
  it('derives the name shown, the brand alone and each ingredient', () => {
    const terms = medicationTerms([{ ...coumadin, id: 'x', addedAt: '' }, { ...lanoxin, id: 'y', addedAt: '' }]);
    expect(terms).toEqual(['Coumadin (warfarin)', 'Coumadin', 'warfarin', 'Lanoxin (digoxin)', 'Lanoxin', 'digoxin']);
  });

  it('forbids a name from the moment it is added until it is removed', async () => {
    // Every store registers with src/net for the whole test run, so each test uses names of its own.
    const brand = { displayName: 'Qlanox (qdigox)', rxcui: '1', ingredients: ['qdigox'] };
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const url = 'https://api.example/search?q=Qlanox';
    expect(containsForbiddenTerm(url)).toBe(false);
    const saved = await store.add(brand);
    expect(containsForbiddenTerm(url)).toBe(true);
    expect(containsForbiddenTerm('https://api.example/', { body: '{"i":"QDIGOX"}' })).toBe(true);
    await expect(netFetch(url)).rejects.toBeInstanceOf(NetError);
    await store.remove(saved.id);
    expect(containsForbiddenTerm(url)).toBe(false);
  });

  it('forbids a name while its write is still in progress', async () => {
    let finish: () => void = () => undefined;
    const backend: MedicationBackend = {
      ...openMedicationBackend(memoryStorage()),
      insert: () => new Promise<void>((resolve) => (finish = resolve)),
    };
    const store = createMedicationStore(backend);
    const adding = store.add({ displayName: 'qqpend', rxcui: null, ingredients: [] });
    expect(containsForbiddenTerm('https://api.example/?q=qqpend')).toBe(true);
    finish();
    await adding;
    expect(containsForbiddenTerm('https://api.example/?q=qqpend')).toBe(true);
    await store.removeAll();
    expect(containsForbiddenTerm('https://api.example/?q=qqpend')).toBe(false);
  });

  it('forbids names already saved as soon as the store opens (app start)', async () => {
    const storage = memoryStorage();
    const first = createMedicationStore(openMedicationBackend(storage));
    await first.add({ displayName: 'qqzzdrug', rxcui: null, ingredients: [] });
    expect(createMedicationStore(openMedicationBackend(storage)).forbiddenTerms()).toEqual(['qqzzdrug']);
    await first.removeAll();
  });
});

describe('useMedications', () => {
  it('re-renders with the list when it changes', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const { result } = await renderHook(() => useMedications(store));
    expect(result.current.medications).toEqual([]);
    await act(async () => {
      await store.add(coumadin);
    });
    expect(result.current.medications).toMatchObject([coumadin]);
  });
});
