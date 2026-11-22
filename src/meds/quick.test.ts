/**
 * Quick check's list (done-list 9): memory only, the saved list's add rules, forbidden network
 * terms exactly while it holds them, cleared on background, and the "still in quick check" rule.
 */
import { AppState, type AppStateStatus } from 'react-native';

import { containsForbiddenTerm } from '../net';
import type { MedicationChoice } from '../types';
import { createQuickCheckList, type QuickCheckDeps, RESUME_GRACE_MS, stillInQuickCheck, SYSTEM_DIALOG_CAP_MS } from './quick';

// Any touch of on-phone storage fails the test: SQLite (the native pair) and localStorage (web).
const mockOpenDatabase = jest.fn();
jest.mock('expo-sqlite', () => ({ openDatabaseSync: (...args: unknown[]) => mockOpenDatabase(...args) }));
const storage = { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), clear: jest.fn(), key: jest.fn(), length: 0 };
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

const WARFARIN: MedicationChoice = { displayName: 'warfarin', rxcui: '11289', ingredients: ['warfarin'] };
const LANOXIN: MedicationChoice = { displayName: 'Lanoxin (digoxin)', rxcui: '202472', ingredients: ['digoxin'] };

type TestDeps = QuickCheckDeps & {
  /** The app goes to the background (or a dialog pauses it): AppState says so and the event fires. */
  background: () => void;
  /** The app is in the foreground again. */
  foreground: () => void;
  watching: () => boolean;
};

function deps(overrides: Partial<QuickCheckDeps> = {}): TestDeps {
  let onBackground: (() => void) | null = null;
  let away = false;
  let n = 0;
  return {
    newId: () => `id-${++n}`,
    now: () => new Date('2026-01-02T03:04:05Z'),
    watchBackground: (callback) => {
      onBackground = callback;
      return () => {
        onBackground = null;
      };
    },
    isInBackground: () => away,
    background: () => {
      away = true;
      onBackground?.();
    },
    foreground: () => {
      away = false;
    },
    watching: () => onBackground !== null,
    ...overrides,
  };
}

const sends = (text: string) => !containsForbiddenTerm(`https://example.test/?q=${encodeURIComponent(text)}`);

describe('quick-check list', () => {
  afterEach(() => {
    expect(mockOpenDatabase).not.toHaveBeenCalled();
    for (const fn of [storage.getItem, storage.setItem, storage.removeItem, storage.clear, storage.key]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it('adds under generated ids, refuses duplicates and short unrecognised names, removes and clears, in memory only', () => {
    const list = createQuickCheckList(deps());
    const listener = jest.fn();
    list.subscribe(listener);

    const added = list.add(WARFARIN);
    expect(added).toEqual({
      status: 'added',
      medication: { id: 'id-1', displayName: 'warfarin', rxcui: '11289', ingredients: ['warfarin'], addedAt: '2026-01-02T03:04:05.000Z' },
    });
    expect(list.add({ ...WARFARIN, displayName: 'Warfarin' })).toEqual({ status: 'duplicate', medication: list.list()[0] });
    expect(list.add({ displayName: 'zq', rxcui: null, ingredients: [] })).toEqual({ status: 'too-short' });
    list.add({ displayName: 'zzqx', rxcui: null, ingredients: [] });
    expect(list.add({ displayName: 'ZZQX ', rxcui: null, ingredients: [] }).status).toBe('duplicate');
    list.add(LANOXIN);
    expect(list.list().map((m) => m.id)).toEqual(['id-1', 'id-2', 'id-3']);

    list.remove('id-2');
    expect(list.list().map((m) => m.displayName)).toEqual(['warfarin', 'Lanoxin (digoxin)']);
    list.clear();
    expect(list.list()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(5);
  });

  it('default ids are random UUIDs, not derived from the name', () => {
    const list = createQuickCheckList();
    const a = list.add(WARFARIN);
    list.clear();
    const b = list.add(WARFARIN);
    list.clear();
    if (a.status !== 'added' || b.status !== 'added') throw new Error('not added');
    expect(a.medication.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a.medication.id).not.toBe(b.medication.id);
  });

  it('forbids its names, brands and ingredients while present, and lifts them when cleared', () => {
    const list = createQuickCheckList(deps());
    expect(sends('warfarin')).toBe(true);
    list.add(WARFARIN);
    list.add(LANOXIN);
    expect(sends('warfarin')).toBe(false);
    expect(sends('Lanoxin')).toBe(false);
    expect(sends('digoxin')).toBe(false);
    expect(sends('vitamin k')).toBe(true);

    list.remove(list.list()[0]?.id ?? '');
    expect(sends('warfarin')).toBe(true);
    expect(sends('digoxin')).toBe(false);

    list.clear();
    expect(sends('Lanoxin')).toBe(true);
    expect(sends('digoxin')).toBe(true);
  });

  it('is cleared when the app goes to the background, and stops watching once empty', () => {
    const d = deps();
    const list = createQuickCheckList(d);
    expect(d.watching()).toBe(false);
    list.add(WARFARIN);
    expect(d.watching()).toBe(true);
    d.background();
    expect(list.list()).toEqual([]);
    expect(sends('warfarin')).toBe(true);
    expect(d.watching()).toBe(false);
  });

  it('by default watches AppState: background and inactive clear, active keeps', () => {
    const remove = jest.fn();
    let handler: ((state: AppStateStatus) => void) | null = null;
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      handler = listener;
      return { remove };
    });
    try {
      const list = createQuickCheckList();
      list.add(WARFARIN);
      expect(spy).toHaveBeenCalledWith('change', expect.any(Function));
      const send = (state: AppStateStatus) => {
        if (handler === null) throw new Error('not watching');
        handler(state);
      };
      send('active');
      expect(list.list()).toHaveLength(1);
      send('inactive');
      expect(list.list()).toEqual([]);
      expect(remove).toHaveBeenCalledTimes(1);

      list.add(WARFARIN);
      send('background');
      expect(list.list()).toEqual([]);
      expect(remove).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('whileSystemDialog', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  /** A permission request the test settles by hand. */
  function dialog() {
    let settle: (granted: boolean) => void = () => {};
    const promise = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    return { request: () => promise, settle };
  }

  it('a dialog that pauses the app does not clear the list, and its result comes through', async () => {
    const d = deps();
    const list = createQuickCheckList(d);
    list.add(WARFARIN);
    const permission = dialog();
    const result = list.whileSystemDialog(permission.request);
    d.background(); // Android pauses the activity for the dialog
    expect(list.list()).toHaveLength(1);
    // The result arrives before AppState reports the app active again.
    permission.settle(true);
    await expect(result).resolves.toBe(true);
    d.foreground();
    jest.advanceTimersByTime(RESUME_GRACE_MS);
    expect(list.list()).toHaveLength(1);
    expect(sends('warfarin')).toBe(false);
    list.clear();
  });

  it('a real trip to the background after the dialog settles clears the list', async () => {
    const d = deps();
    const list = createQuickCheckList(d);
    list.add(WARFARIN);
    const permission = dialog();
    const result = list.whileSystemDialog(permission.request);
    d.background();
    permission.settle(false);
    await result;
    d.foreground();
    jest.advanceTimersByTime(RESUME_GRACE_MS);
    expect(list.list()).toHaveLength(1);

    d.background();
    expect(list.list()).toEqual([]);
    expect(sends('warfarin')).toBe(true);
  });

  it('if the app is still away when the dialog ends (the person left from it), the list is cleared', async () => {
    const d = deps();
    const list = createQuickCheckList(d);
    list.add(WARFARIN);
    const permission = dialog();
    const result = list.whileSystemDialog(permission.request);
    d.background();
    permission.settle(true);
    await result;
    expect(list.list()).toHaveLength(1);
    jest.advanceTimersByTime(RESUME_GRACE_MS);
    expect(list.list()).toEqual([]);
  });

  it('a dialog holds off clearing for at most the cap', async () => {
    const d = deps();
    const list = createQuickCheckList(d);
    list.add(WARFARIN);
    const permission = dialog();
    const result = list.whileSystemDialog(permission.request);
    d.background();
    jest.advanceTimersByTime(SYSTEM_DIALOG_CAP_MS - 1);
    expect(list.list()).toHaveLength(1);
    jest.advanceTimersByTime(1 + RESUME_GRACE_MS);
    expect(list.list()).toEqual([]);

    // After the cap, a background trip clears even though the request is still pending.
    list.add(WARFARIN);
    d.background();
    expect(list.list()).toEqual([]);
    permission.settle(true);
    await expect(result).resolves.toBe(true);
  });

  it('a dialog that fails still ends the pause', async () => {
    const d = deps();
    const list = createQuickCheckList(d);
    list.add(WARFARIN);
    await expect(list.whileSystemDialog(() => Promise.reject(new Error('no camera')))).rejects.toThrow('no camera');
    d.background();
    expect(list.list()).toEqual([]);
  });
});

describe('stillInQuickCheck', () => {
  it('stays in through the check steps and back, leaves for anything else', () => {
    expect(stillInQuickCheck(['index', 'quick'])).toBe(true);
    expect(stillInQuickCheck(['index', 'quick', 'check/type', 'check/review', 'result'])).toBe(true);
    expect(stillInQuickCheck(['index', 'quick', 'check/photo'])).toBe(true);
    expect(stillInQuickCheck(['index', 'quick', 'check/barcode', 'check/review'])).toBe(true);
    // The result's "Check another label" replaces the result with home.
    expect(stillInQuickCheck(['index', 'quick', 'check/type', 'check/review', 'index'])).toBe(false);
    expect(stillInQuickCheck(['index', 'quick', 'meds'])).toBe(false);
    expect(stillInQuickCheck(['index', 'quick', 'settings'])).toBe(false);
    expect(stillInQuickCheck(['index'])).toBe(false);
  });
});
