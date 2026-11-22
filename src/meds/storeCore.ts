/**
 * The saved medication list (spec/product.md done-list 2): list, add, remove, remove all, over the
 * platform's storage (`store.native.ts` SQLite / `store.web.ts` localStorage), with a subscription
 * so screens update.
 *
 * Constitution 1: from the moment the store opens, every saved medication's name, brand name and
 * ingredients are forbidden network terms (src/net refuses any request containing one). A new
 * medication's terms are registered before it is written; a removed one's are dropped only after
 * the removal is written. A record that can't be read keeps its names forbidden; storage that
 * can't be read at all blocks every request (fail closed) until "Remove all" succeeds. Errors and
 * logs never contain a medication name.
 *
 * On web every tab shares the stored list: the store reloads it when another tab writes (the
 * `storage` event) and, so that no request can slip between that write and the event, checks
 * whether it changed each time src/net asks for the terms.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { BLOCK_ALL_REQUESTS, registerForbiddenTerms } from '../net';
import type { MedicationChoice, StoredMedication } from '../types';
import { openMedicationBackend } from './store';
import { hasThreeLetters, type LoadResult, logMedsError, type MedicationBackend } from './storeTypes';

/** What screens read. */
export type MedicationsSnapshot = {
  medications: readonly StoredMedication[];
  /** A sentence for the person when the saved list could not be read at all (nothing is sent meanwhile). */
  loadError: string | null;
  /** How many saved records could not be read; they are not listed, and "Remove all" clears them. */
  unreadable: number;
  /**
   * True when the storage could not even be opened: "Remove all" would fail too, so it is not
   * offered, and `loadError` says to restart (or reinstall) instead. Left out otherwise.
   */
  storageUnavailable?: true;
};

/**
 * What `add` did. `duplicate`: already saved (same RxNorm concept, or for a name not in the list
 * the same name ignoring case), nothing written. `too-short`: a name not in the list needs at
 * least 3 letters (a shorter one would be refused in too many requests to be useful).
 */
export type AddResult =
  | { status: 'added'; medication: StoredMedication }
  | { status: 'duplicate'; medication: StoredMedication }
  | { status: 'too-short' };

export type MedicationStore = {
  getSnapshot(): MedicationsSnapshot;
  subscribe(listener: () => void): () => void;
  list(): readonly StoredMedication[];
  /** Saves a new medication under a generated id. Rejects when it could not be written. */
  add(choice: MedicationChoice): Promise<AddResult>;
  remove(id: string): Promise<void>;
  /** Clears every saved record, readable or not, and lifts a fail-closed block. */
  removeAll(): Promise<void>;
  /** What no request may carry while this list is stored: the terms, or a block on every request. */
  forbiddenTerms(): readonly string[] | typeof BLOCK_ALL_REQUESTS;
};

const LOAD_ERROR =
  "Your saved medications can't be read on this phone right now, so Label Check isn't sending anything over the " +
  'network. Close the app and open it again. If this keeps happening, use Remove all and add them again.';

/** A brand label "Lanoxin (digoxin)" → "Lanoxin"; any other name unchanged. */
function brandOf(displayName: string): string {
  const open = displayName.indexOf(' (');
  return open > 0 ? displayName.slice(0, open) : displayName;
}

/** Every term that identifies these medications: the name shown, the brand alone, each ingredient. */
export function medicationTerms(medications: readonly StoredMedication[]): string[] {
  const terms = medications.flatMap((m) => [m.displayName, brandOf(m.displayName), ...m.ingredients]);
  return [...new Set(terms.map((t) => t.trim()).filter((t) => t !== ''))];
}

/** True when a name not in the lexicon is long enough to keep (and to forbid without blocking everything). */
export function canSaveUnrecognised(name: string): boolean {
  return hasThreeLetters(name);
}

/** The medication in `saved` that `choice` repeats, if any (also quick check's dedupe, `quick.ts`). */
export function findDuplicate(saved: Iterable<StoredMedication>, choice: MedicationChoice): StoredMedication | undefined {
  const name = choice.displayName.trim().toLowerCase();
  for (const m of saved) {
    if (choice.rxcui !== null ? m.rxcui === choice.rxcui : m.rxcui === null && m.displayName.toLowerCase() === name) {
      return m;
    }
  }
  return undefined;
}

function load(backend: MedicationBackend): { result: LoadResult; blocked: boolean } {
  try {
    const result = backend.loadAll();
    if (result.unreadable > 0) logMedsError(`${result.unreadable} saved medication record(s) could not be read`);
    return { result, blocked: false };
  } catch (error) {
    logMedsError('the saved medication list could not be read; blocking every request', error);
    return { result: { medications: [], unreadable: 0, unreadableTerms: [] }, blocked: true };
  }
}

/**
 * A store over `backend`, already registered with src/net. `now` is the clock for `addedAt`.
 * Loading reads the backend synchronously, so the names are forbidden before this returns.
 */
export function createMedicationStore(backend: MedicationBackend, now: () => Date = () => new Date()): MedicationStore {
  const loaded = load(backend);
  let blocked = loaded.blocked;
  let unreadableTerms = loaded.result.unreadableTerms;
  let snapshot: MedicationsSnapshot = {
    medications: loaded.result.medications,
    loadError: blocked ? LOAD_ERROR : null,
    unreadable: loaded.result.unreadable,
  };
  // While an add is being written, its terms are already forbidden.
  const pending = new Map<string, StoredMedication>();
  const listeners = new Set<() => void>();

  const set = (next: Partial<MedicationsSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    listeners.forEach((listener) => listener());
  };

  /**
   * Web: another tab shares the stored list. When it may have changed since the last load, load it
   * again (names added there become forbidden here, a removal there stops being listed here, and a
   * list that can no longer be read blocks every request). Cheap when nothing changed: one read of
   * the stored text and a comparison.
   */
  const syncWithOtherTabs = () => {
    if (backend.shared === undefined) return;
    let changed: boolean;
    try {
      changed = backend.shared.changedSinceLoad();
    } catch (error) {
      // Storage became unreadable: loading again blocks every request and logs it (once, not per request).
      if (!blocked) logMedsError('the saved medication list could not be checked for changes', error);
      changed = !blocked;
    }
    if (!changed) return;
    const reloaded = load(backend);
    blocked = reloaded.blocked;
    unreadableTerms = reloaded.result.unreadableTerms;
    set({
      medications: reloaded.result.medications,
      loadError: blocked ? LOAD_ERROR : null,
      unreadable: reloaded.result.unreadable,
    });
  };
  backend.shared?.watch(syncWithOtherTabs);

  // Read on every request and prompt, so a name saved in another tab a moment ago is already forbidden.
  const forbiddenTerms = () => {
    syncWithOtherTabs();
    return blocked ? BLOCK_ALL_REQUESTS : [...medicationTerms([...snapshot.medications, ...pending.values()]), ...unreadableTerms];
  };
  registerForbiddenTerms(forbiddenTerms);

  const add = async (choice: MedicationChoice): Promise<AddResult> => {
    syncWithOtherTabs();
    if (choice.rxcui === null && !canSaveUnrecognised(choice.displayName)) return { status: 'too-short' };
    const duplicate = findDuplicate([...snapshot.medications, ...pending.values()], choice);
    if (duplicate !== undefined) return { status: 'duplicate', medication: duplicate };
    const medication: StoredMedication = {
      id: backend.newId(),
      displayName: choice.displayName.trim(),
      rxcui: choice.rxcui,
      ingredients: choice.ingredients,
      addedAt: now().toISOString(),
    };
    pending.set(medication.id, medication);
    try {
      await backend.insert(medication);
      // On web the stored list (with this write and any other tab's) is read back; it is never listed twice.
      syncWithOtherTabs();
      if (!snapshot.medications.some((m) => m.id === medication.id)) set({ medications: [...snapshot.medications, medication] });
    } finally {
      pending.delete(medication.id);
    }
    return { status: 'added', medication };
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      // A screen that starts listening (the result, My medications) sees the list as stored now.
      syncWithOtherTabs();
      return () => {
        listeners.delete(listener);
      };
    },
    list: () => {
      syncWithOtherTabs();
      return snapshot.medications;
    },
    forbiddenTerms,
    add,
    remove: async (id) => {
      await backend.remove(id);
      set({ medications: snapshot.medications.filter((m) => m.id !== id) });
    },
    removeAll: async () => {
      await backend.removeAll();
      blocked = false;
      unreadableTerms = [];
      set({ medications: [], loadError: null, unreadable: 0 });
    },
  };
}

/** Stands in when storage could not be opened: loading fails (so requests are blocked), and every write rejects. */
function unavailableBackend(cause: unknown): MedicationBackend {
  const fail = () => {
    throw new Error('Medication storage could not be opened', { cause });
  };
  return { loadAll: fail, insert: async () => fail(), remove: async () => fail(), removeAll: async () => fail(), newId: fail };
}

/** When the storage can't be opened, Remove all can't run either: the advice is to restart, then reinstall. */
const STORAGE_UNAVAILABLE =
  "Your saved medications can't be read on this phone right now, so Label Check isn't sending anything over the " +
  'network. ' +
  (Platform.OS === 'web'
    ? 'Close Label Check completely and open it again. If this keeps happening, check that this browser lets sites store data.'
    : 'Close Label Check completely and open it again. If this keeps happening, reinstall the app.');

/**
 * A store over storage that could not be opened at all: it fails closed like any unreadable list
 * (every request blocked, every write rejects), and its snapshot says Remove all can't help.
 */
function unavailableStore(cause: unknown): MedicationStore {
  const store = createMedicationStore(unavailableBackend(cause));
  const snapshot: MedicationsSnapshot = { ...store.getSnapshot(), loadError: STORAGE_UNAVAILABLE, storageUnavailable: true };
  return { ...store, getSnapshot: () => snapshot };
}

/** Opens the platform's storage (`open`) and a store over it; storage that won't open gives `unavailableStore`. */
export function openMedicationStore(open: () => MedicationBackend = openMedicationBackend): MedicationStore {
  let backend: MedicationBackend;
  try {
    backend = open();
  } catch (error) {
    return unavailableStore(error);
  }
  return createMedicationStore(backend);
}

let appStore: MedicationStore | null = null;

/** The app's one medication store, opened on first use. The root layout opens it at startup. */
export function medicationStore(): MedicationStore {
  appStore ??= openMedicationStore();
  return appStore;
}

/** Adding a medication when the phone's storage is full. */
export const STORAGE_FULL =
  "This phone's storage is full, so that medication couldn't be saved. Free up some space and try again, or use quick check for now.";

/**
 * True when a failed write failed because storage is full: localStorage's QuotaExceededError on
 * web, SQLITE_FULL ("database or disk is full") on Android. Looks through `cause` too. The
 * message is only tested here, never logged or shown.
 */
export function isStorageFull(error: unknown): boolean {
  // Not `instanceof Error`: a DOMException is not an Error in every engine.
  let current: unknown = error;
  for (let depth = 0; typeof current === 'object' && current !== null && depth < 5; depth += 1) {
    const { name, message, cause }: { name?: unknown; message?: unknown; cause?: unknown } = current;
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
    if (typeof message === 'string' && /SQLITE_FULL|database or disk is full/i.test(message)) return true;
    current = cause;
  }
  return false;
}

/** The saved list, any load error and the unreadable count; re-renders when they change. */
export function useMedications(store: MedicationStore = medicationStore()): MedicationsSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
