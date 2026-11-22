/**
 * The saved medication list (spec/product.md done-list 2): list, add, remove, remove all, over the
 * platform's storage (`store.native.ts` SQLite / `store.web.ts` localStorage), with a subscription
 * so screens update.
 *
 * Constitution 1: from the moment the store opens, every saved medication's name, brand name and
 * ingredients are forbidden network terms (src/net refuses any request containing one). A new
 * medication's terms are registered before it is written; a removed one's are dropped only after
 * the removal is written. Errors and logs never contain a medication name.
 */
import { useSyncExternalStore } from 'react';

import { registerForbiddenTerms } from '../net';
import type { MedicationChoice, StoredMedication } from '../types';
import { openMedicationBackend } from './store';
import type { MedicationBackend } from './storeTypes';

/** What screens read. `loadError` is a sentence for the person when the saved list could not be read. */
export type MedicationsSnapshot = {
  medications: readonly StoredMedication[];
  loadError: string | null;
};

export type MedicationStore = {
  getSnapshot(): MedicationsSnapshot;
  subscribe(listener: () => void): () => void;
  list(): readonly StoredMedication[];
  /** Saves a new medication under a generated id and returns it. Rejects when it could not be saved. */
  add(choice: MedicationChoice): Promise<StoredMedication>;
  remove(id: string): Promise<void>;
  removeAll(): Promise<void>;
  /** The names no request may carry while this list is stored. */
  forbiddenTerms(): string[];
};

const LOAD_ERROR = "Your saved medications can't be read on this phone right now. Close the app and open it again.";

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

/**
 * A store over `backend`, already registered with src/net. `now` is the clock for `addedAt`.
 * Loading reads the backend synchronously, so the names are forbidden before this returns.
 */
export function createMedicationStore(backend: MedicationBackend, now: () => Date = () => new Date()): MedicationStore {
  let snapshot: MedicationsSnapshot;
  try {
    snapshot = { medications: backend.loadAll(), loadError: null };
  } catch (error) {
    console.error('[meds] could not read the saved medication list:', error);
    snapshot = { medications: [], loadError: LOAD_ERROR };
  }
  // While an add is being written, its terms are already forbidden.
  const pending = new Map<string, StoredMedication>();
  const listeners = new Set<() => void>();

  const set = (medications: readonly StoredMedication[]) => {
    snapshot = { ...snapshot, medications };
    listeners.forEach((listener) => listener());
  };
  const forbiddenTerms = () => medicationTerms([...snapshot.medications, ...pending.values()]);
  registerForbiddenTerms(forbiddenTerms);

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    list: () => snapshot.medications,
    forbiddenTerms,
    add: async (choice) => {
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
        set([...snapshot.medications, medication]);
      } finally {
        pending.delete(medication.id);
      }
      return medication;
    },
    remove: async (id) => {
      await backend.remove(id);
      set(snapshot.medications.filter((m) => m.id !== id));
    },
    removeAll: async () => {
      await backend.removeAll();
      set([]);
    },
  };
}

let appStore: MedicationStore | null = null;

/** Stands in when storage could not be opened: nothing loads, and every write rejects with `cause`. */
function unavailableBackend(cause: unknown): MedicationBackend {
  const fail = () => {
    throw new Error('Medication storage could not be opened', { cause });
  };
  return { loadAll: fail, insert: async () => fail(), remove: async () => fail(), removeAll: async () => fail(), newId: fail };
}

function openBackend(): MedicationBackend {
  try {
    return openMedicationBackend();
  } catch (error) {
    return unavailableBackend(error);
  }
}

/** The app's one medication store, opened on first use. The root layout opens it at startup. */
export function medicationStore(): MedicationStore {
  appStore ??= createMedicationStore(openBackend());
  return appStore;
}

/** The saved list and any load error; re-renders when the list changes. */
export function useMedications(store: MedicationStore = medicationStore()): MedicationsSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
