import { act, renderHook } from '@testing-library/react-native';

import { BLOCK_ALL_REQUESTS, containsForbiddenTerm, NetError, netFetch } from '../net';
import type { StoredMedication } from '../types';
import { openMedicationBackend, STORAGE_KEY, STORAGE_VERSION } from './store.web';
import { type AddResult, createMedicationStore, isStorageFull, medicationTerms } from './storeCore';
import type { MedicationBackend } from './storeTypes';
import { useMedications } from './index';

// Jest resolves `./store` to the Android side, whose module would load the native SQLite binding.
jest.mock('expo-sqlite', () => ({ openDatabaseSync: jest.fn() }));

// Every store registers with src/net for the whole test run, so each forbidden-term test uses
// names of its own, and a test that blocks all requests lifts the block before it ends.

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

function storageWith(records: unknown[]): Storage {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, medications: records }));
  return storage;
}

function added(result: AddResult): StoredMedication {
  if (result.status !== 'added') throw new Error(`expected added, got ${result.status}`);
  return result.medication;
}

/** Captures console.error lines for the duration of `run`. */
async function errorsLogged(run: () => unknown): Promise<string[]> {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    await run();
    return spy.mock.calls.map((args) => args.map(String).join(' '));
  } finally {
    spy.mockRestore();
  }
}

const NOW = new Date('2026-11-21T10:00:00.000Z');
const coumadin = { displayName: 'Coumadin (warfarin)', rxcui: '202421', ingredients: ['warfarin'] };
const lanoxin = { displayName: 'Lanoxin (digoxin)', rxcui: '151', ingredients: ['digoxin'] };

describe('medication store', () => {
  it('adds under a generated id, never the name, and lists in the order added', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()), () => NOW);
    const saved = added(await store.add(coumadin));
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
    const a = added(await store.add(coumadin));
    await store.add(lanoxin);
    await store.remove(a.id);
    expect(store.list()).toMatchObject([lanoxin]);
    await store.removeAll();
    expect(store.list()).toEqual([]);
  });

  it('does not add a duplicate: same RxNorm concept, or the same unrecognised name in any case', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const first = added(await store.add(lanoxin));
    expect(await store.add({ ...lanoxin })).toEqual({ status: 'duplicate', medication: first });
    const unknown = added(await store.add({ displayName: 'Zzqx', rxcui: null, ingredients: [] }));
    expect(await store.add({ displayName: ' zZQX ', rxcui: null, ingredients: [] })).toEqual({
      status: 'duplicate',
      medication: unknown,
    });
    expect(store.list()).toHaveLength(2);
  });

  it('refuses an unrecognised name with fewer than 3 letters, but not a short lexicon entry', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    expect(await store.add({ displayName: 'co', rxcui: null, ingredients: [] })).toEqual({ status: 'too-short' });
    expect(await store.add({ displayName: 'a1-2', rxcui: null, ingredients: [] })).toEqual({ status: 'too-short' });
    expect((await store.add({ displayName: 'Jx', rxcui: '9', ingredients: ['jx'] })).status).toBe('added');
    expect(store.list()).toHaveLength(1);
  });

  it('tells subscribers about every change', async () => {
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const listener = jest.fn();
    const unsubscribe = store.subscribe(listener);
    const a = added(await store.add(coumadin));
    await store.remove(a.id);
    unsubscribe();
    await store.add(lanoxin);
    expect(listener).toHaveBeenCalledTimes(2);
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

describe('a record that cannot be read', () => {
  const good = { id: 'g1', displayName: 'qqgoodmed', rxcui: '7', ingredients: ['qqgoodmed'], addedAt: 'x' };
  const bad = { id: 'b1', displayName: 'Qqbadname (qqbadingr)', rxcui: '8', ingredients: 'qqbadingr', addedAt: 'x' };

  it('is skipped and counted; the rest still load', async () => {
    const logged = await errorsLogged(() => {
      const store = createMedicationStore(openMedicationBackend(storageWith([good, bad])));
      expect(store.getSnapshot()).toEqual({ medications: [good], loadError: null, unreadable: 1 });
    });
    expect(logged).toEqual(['[meds] 1 saved medication record(s) could not be read']);
  });

  it('keeps its names forbidden next to the readable ones', async () => {
    await errorsLogged(() => createMedicationStore(openMedicationBackend(storageWith([good, bad]))));
    for (const term of ['qqgoodmed', 'Qqbadname', 'qqbadingr']) {
      expect(containsForbiddenTerm(`https://api.example/?q=${term}`)).toBe(true);
    }
    // Its id and rxcui are not names, and are not forbidden.
    expect(containsForbiddenTerm('https://api.example/?q=b1&n=8')).toBe(false);
  });

  it('survives an add and a remove of other records, and Remove all clears it', async () => {
    const storage = storageWith([bad]);
    let store = createMedicationStore(openMedicationBackend(memoryStorage()));
    await errorsLogged(() => {
      store = createMedicationStore(openMedicationBackend(storage));
    });
    const m = added(await store.add({ displayName: 'qqother', rxcui: null, ingredients: [] }));
    await store.remove(m.id);
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? '').medications).toEqual([bad]);
    await store.removeAll();
    expect(store.getSnapshot().unreadable).toBe(0);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('storage that cannot be read at all fails closed', () => {
  it('blocks every request, says so, and logs no stored text', async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '"Qqlisinopril'); // JSON.parse quotes this text in its error message
    let store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const logged = await errorsLogged(() => {
      store = createMedicationStore(openMedicationBackend(storage));
    });
    expect(logged).toEqual(['[meds] the saved medication list could not be read; blocking every request (SyntaxError)']);
    expect(logged.join(' ').toLowerCase()).not.toContain('lisinopril');
    expect(store.getSnapshot()).toMatchObject({ medications: [], loadError: expect.stringMatching(/isn't sending anything/) });
    expect(store.forbiddenTerms()).toBe(BLOCK_ALL_REQUESTS);
    const blocked = netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=0000000000017');
    await expect(blocked).rejects.toMatchObject({ code: 'ERR_TERMS_UNKNOWN' });

    await store.removeAll();
    expect(store.getSnapshot()).toMatchObject({ loadError: null, unreadable: 0 });
    expect(store.forbiddenTerms()).toEqual([]);
  });

  it('blocks every request when the storage cannot even be opened', async () => {
    const broken: MedicationBackend = {
      loadAll: () => {
        throw new Error('no database');
      },
      insert: () => Promise.reject(new Error('no database')),
      remove: () => Promise.reject(new Error('no database')),
      // Clearing succeeds here, so the test can lift the block it causes.
      removeAll: () => Promise.resolve(),
      newId: () => 'unused',
    };
    let store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const logged = await errorsLogged(() => {
      store = createMedicationStore(broken);
    });
    expect(logged).toEqual(['[meds] the saved medication list could not be read; blocking every request (Error)']);
    expect(store.forbiddenTerms()).toBe(BLOCK_ALL_REQUESTS);
    expect(containsForbiddenTerm('https://api.example/')).toBe(true);
    await expect(store.add(lanoxin)).rejects.toThrow('no database');
    await store.removeAll();
    expect(containsForbiddenTerm('https://api.example/')).toBe(false);
  });
});

describe('saved names are forbidden network terms (constitution 1)', () => {
  it('derives the name shown, the brand alone and each ingredient', () => {
    const terms = medicationTerms([{ ...coumadin, id: 'x', addedAt: '' }, { ...lanoxin, id: 'y', addedAt: '' }]);
    expect(terms).toEqual(['Coumadin (warfarin)', 'Coumadin', 'warfarin', 'Lanoxin (digoxin)', 'Lanoxin', 'digoxin']);
  });

  it('forbids a name from the moment it is added until it is removed', async () => {
    const brand = { displayName: 'Qlanox (qdigox)', rxcui: '1', ingredients: ['qdigox'] };
    const store = createMedicationStore(openMedicationBackend(memoryStorage()));
    const url = 'https://api.example/search?q=Qlanox';
    expect(containsForbiddenTerm(url)).toBe(false);
    const saved = added(await store.add(brand));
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

describe('web: two tabs share one stored list', () => {
  /** Two tabs of the site: one localStorage, and a `storage` event in each tab for the other's writes. */
  function twoTabs() {
    const storage = memoryStorage();
    const windows = [new EventTarget(), new EventTarget()] as const;
    const [a, b] = windows.map((events) => createMedicationStore(openMedicationBackend(storage, events)));
    if (a === undefined || b === undefined) throw new Error('two tabs expected');
    /** What the browser does after a write in tab B: tell tab A. */
    const announceToA = (key: string | null = STORAGE_KEY) => windows[0].dispatchEvent(Object.assign(new Event('storage'), { key }));
    return { storage, a, b, announceToA };
  }
  const lisinopril = { displayName: 'lisinoprilxtab', rxcui: null, ingredients: [] };

  it('a name saved in tab B is forbidden in tab A at once, before any storage event', async () => {
    const { a, b } = twoTabs();
    expect(a.list()).toEqual([]);
    await b.add(lisinopril);
    expect(containsForbiddenTerm('', { body: 'Do not take with lisinoprilxtab.' })).toBe(true);
    expect(a.forbiddenTerms()).toContain('lisinoprilxtab');
    await b.removeAll();
  });

  it("tab A's list is current for a screen reading it, and its subscribers hear of B's change from the event", async () => {
    const { a, b, announceToA } = twoTabs();
    const heard = jest.fn();
    a.subscribe(heard);
    await b.add(lisinopril);
    announceToA();
    expect(heard).toHaveBeenCalled();
    expect(a.getSnapshot().medications.map((m) => m.displayName)).toEqual(['lisinoprilxtab']);
    expect(a.list()).toHaveLength(1);
    await b.removeAll();
    announceToA(null); // clear() announces key null
    expect(a.getSnapshot().medications).toEqual([]);
  });

  it('an event for another key does not reload', async () => {
    const { a, storage, announceToA } = twoTabs();
    const heard = jest.fn();
    a.subscribe(heard);
    storage.setItem('label-check.other', 'x');
    announceToA('label-check.other');
    expect(heard).not.toHaveBeenCalled();
  });

  it("tab A adds after B without losing B's medication or listing its own twice", async () => {
    const { a, b } = twoTabs();
    await b.add(lisinopril);
    await a.add(coumadin);
    expect(a.list().map((m) => m.displayName)).toEqual(['lisinoprilxtab', coumadin.displayName]);
    expect(b.list().map((m) => m.displayName)).toEqual(['lisinoprilxtab', coumadin.displayName]);
    await a.removeAll();
  });

  it('a list made unreadable in another tab blocks every request here, and Remove all there lifts it', async () => {
    const { a, b, storage } = twoTabs();
    storage.setItem(STORAGE_KEY, '{"version":1,"medications":[{"displayName":"lisin');
    await errorsLogged(() => expect(containsForbiddenTerm('https://example.org/?q=1')).toBe(true));
    expect(a.getSnapshot().loadError).not.toBeNull();
    await b.removeAll();
    expect(containsForbiddenTerm('https://example.org/?q=1')).toBe(false);
    expect(a.getSnapshot().loadError).toBeNull();
  });
});

/** A fresh copy of the store module and src/net, so a store that blocks for good blocks only there. */
function isolatedCore(): { core: typeof import('./storeCore'); net: typeof import('../net') } {
  let loaded: { core: typeof import('./storeCore'); net: typeof import('../net') } | null = null;
  jest.isolateModules(() => {
    loaded = { core: jest.requireActual('./storeCore'), net: jest.requireActual('../net') };
  });
  if (loaded === null) throw new Error('modules did not load');
  return loaded;
}

describe('storage that cannot be opened at all', () => {
  it('fails closed, says to restart then reinstall, and does not offer Remove all', async () => {
    const { core, net } = isolatedCore();
    let store = core.openMedicationStore(() => openMedicationBackend(memoryStorage()));
    const logged = await errorsLogged(() => {
      store = core.openMedicationStore(() => {
        throw new Error('unable to open database file');
      });
    });
    expect(logged).toEqual(['[meds] the saved medication list could not be read; blocking every request (Error)']);
    const snapshot = store.getSnapshot();
    expect(snapshot.storageUnavailable).toBe(true);
    expect(snapshot.loadError).toContain('Close Label Check completely and open it again. If this keeps happening, reinstall the app.');
    expect(snapshot.loadError).not.toMatch(/Remove all/);
    expect(store.getSnapshot()).toBe(snapshot);
    expect(store.forbiddenTerms()).toBe(net.BLOCK_ALL_REQUESTS);
    expect(net.containsForbiddenTerm('https://api.example/')).toBe(true);
    await expect(store.add(lanoxin)).rejects.toThrow('Medication storage could not be opened');
    await expect(store.removeAll()).rejects.toThrow('Medication storage could not be opened');
    expect(net.containsForbiddenTerm('https://api.example/')).toBe(true);
  });

  it('storage that opens but cannot be read still offers Remove all', async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, 'not json');
    const { core } = isolatedCore();
    let store = core.openMedicationStore(() => openMedicationBackend(memoryStorage()));
    await errorsLogged(() => {
      store = core.openMedicationStore(() => openMedicationBackend(storage));
    });
    expect(store.getSnapshot().storageUnavailable).toBeUndefined();
    expect(store.getSnapshot().loadError).toMatch(/use Remove all/);
  });
});

describe('storage full while adding', () => {
  /** localStorage whose writes fail as a full browser storage does. */
  function fullStorage(): Storage {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
    return storage;
  }

  it('web: the QuotaExceededError of a failed add is recognised, and nothing is kept', async () => {
    const store = createMedicationStore(openMedicationBackend(fullStorage()));
    const failure = await store.add(coumadin).then(
      () => null,
      (error: unknown) => error,
    );
    expect(isStorageFull(failure)).toBe(true);
    expect(store.list()).toEqual([]);
  });

  it('Android: SQLITE_FULL, directly or as the cause expo-sqlite wraps', () => {
    expect(isStorageFull(new Error('database or disk is full'))).toBe(true);
    expect(isStorageFull(new Error("Call to function 'NativeStatement.runAsync' has been rejected", { cause: new Error('SQLITE_FULL') }))).toBe(true);
  });

  it('any other failure is not called storage full', () => {
    expect(isStorageFull(new Error('no database'))).toBe(false);
    expect(isStorageFull(new DOMException('denied', 'SecurityError'))).toBe(false);
    expect(isStorageFull('QuotaExceededError')).toBe(false);
    expect(isStorageFull(undefined)).toBe(false);
  });
});
