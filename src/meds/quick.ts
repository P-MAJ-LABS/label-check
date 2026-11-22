/**
 * Quick check's medication list (spec/product.md done-list 9, flow 6): the customer's medications a
 * staff member enters for one check on their own phone. Memory only: never written to SQLite,
 * localStorage or anything else, and never sent (constitution 1). Adding follows the saved list's
 * rules (duplicates and unrecognised names under 3 letters are refused), under generated ids.
 *
 * While it holds anything, its names, brands and ingredients are forbidden network terms (src/net),
 * registered before an entry becomes visible and dropped when the list empties. It is cleared:
 * - when the person leaves quick check (src/app/quick.tsx, deciding with `stillInQuickCheck`);
 * - when a check against the saved list starts (src/check `startCheck`);
 * - when the app goes to the background (AppState `background` / `inactive`; on web,
 *   react-native-web reports a hidden document, `visibilityState === 'hidden'`, as `background`).
 *
 * One narrow exception: a system dialog the app itself opens (the camera permission prompt) pauses
 * the app too (Android: `background`, iOS: `inactive`). `whileSystemDialog(fn)` suspends
 * background-clearing only while `fn` is pending, for at most `SYSTEM_DIALOG_CAP_MS`; if the app
 * is still not in the foreground shortly after it ends, the list is cleared then. Opening the
 * system Settings app is leaving, so it is never wrapped.
 */
import { useSyncExternalStore } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { registerForbiddenTerms } from '../net';
import type { MedicationChoice, StoredMedication } from '../types';
import { type AddResult, canSaveUnrecognised, findDuplicate, medicationTerms } from './storeCore';
import { uuidV4FromBytes } from './storeTypes';

export type QuickCheckList = {
  /** The customer's medications, in the order they were added. */
  list(): readonly StoredMedication[];
  subscribe(listener: () => void): () => void;
  /** Adds to memory under a generated id; same refusals as the saved list. */
  add(choice: MedicationChoice): AddResult;
  remove(id: string): void;
  /** Forgets every entry and drops their forbidden terms. */
  clear(): void;
  /** Runs `fn` (a system dialog the app opens) without clearing on the pause it causes; see the file comment. */
  whileSystemDialog<T>(fn: () => Promise<T>): Promise<T>;
};

/** The longest a system dialog may hold off background-clearing. */
export const SYSTEM_DIALOG_CAP_MS = 60_000;
/**
 * After a dialog ends, how long the app has to report it is in the foreground again before the
 * list is cleared. Android delivers a permission result before the activity resumes, so AppState
 * can still say `background` at the moment the request's promise settles.
 */
export const RESUME_GRACE_MS = 1_000;

export type QuickCheckDeps = {
  newId: () => string;
  now: () => Date;
  /** Calls `onBackground` each time the app leaves the foreground, until the returned function is called. */
  watchBackground: (onBackground: () => void) => () => void;
  /** Whether the app is out of the foreground right now. */
  isInBackground: () => boolean;
};

/**
 * An id for a row that lives only in memory and is never stored or sent: it only tells rows apart,
 * so Math.random bytes are enough (Hermes has no Web Crypto, and opening SQLite for a random blob
 * would touch storage). Never derived from the name (constitution 7).
 */
function memoryId(): string {
  return uuidV4FromBytes(Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)));
}

function isAway(state: AppStateStatus): boolean {
  return state === 'background' || state === 'inactive';
}

function watchAppState(onBackground: () => void): () => void {
  const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
    if (isAway(state)) onBackground();
  });
  return () => subscription.remove();
}

const DEFAULT_DEPS: QuickCheckDeps = {
  newId: memoryId,
  now: () => new Date(),
  watchBackground: watchAppState,
  isInBackground: () => isAway(AppState.currentState),
};

/** A quick-check list. Nothing is registered or watched until the first entry is added. */
export function createQuickCheckList(deps: QuickCheckDeps = DEFAULT_DEPS): QuickCheckList {
  let entries: readonly StoredMedication[] = [];
  // Present exactly while the list holds anything.
  let release: (() => void) | null = null;
  const listeners = new Set<() => void>();
  // How many system dialogs are open right now; while any is, going to the background does not clear.
  let dialogs = 0;

  function set(next: readonly StoredMedication[]): void {
    if (next.length > 0 && release === null) {
      // Forbidden before the entry is visible to anything else (the provider reads `entries` live).
      const unregister = registerForbiddenTerms(() => medicationTerms(entries));
      const unwatch = deps.watchBackground(() => {
        if (dialogs === 0) clear();
      });
      release = () => {
        unregister();
        unwatch();
      };
    }
    entries = next;
    if (next.length === 0 && release !== null) {
      release();
      release = null;
    }
    listeners.forEach((listener) => listener());
  }

  function clear(): void {
    if (entries.length > 0) set([]);
  }

  /** Ends one dialog's pause (once); if the app is still away shortly after, it was a real departure. */
  function endDialog(): void {
    dialogs -= 1;
    if (dialogs > 0 || !deps.isInBackground()) return;
    setTimeout(() => {
      if (dialogs === 0 && deps.isInBackground()) clear();
    }, RESUME_GRACE_MS);
  }

  async function whileSystemDialog<T>(fn: () => Promise<T>): Promise<T> {
    dialogs += 1;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      clearTimeout(cap);
      endDialog();
    };
    const cap = setTimeout(end, SYSTEM_DIALOG_CAP_MS);
    try {
      return await fn();
    } finally {
      end();
    }
  }

  return {
    list: () => entries,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add: (choice) => {
      if (choice.rxcui === null && !canSaveUnrecognised(choice.displayName)) return { status: 'too-short' };
      const duplicate = findDuplicate(entries, choice);
      if (duplicate !== undefined) return { status: 'duplicate', medication: duplicate };
      const medication: StoredMedication = {
        id: deps.newId(),
        displayName: choice.displayName.trim(),
        rxcui: choice.rxcui,
        ingredients: choice.ingredients,
        addedAt: deps.now().toISOString(),
      };
      set([...entries, medication]);
      return { status: 'added', medication };
    },
    remove: (id) => set(entries.filter((m) => m.id !== id)),
    clear,
    whileSystemDialog,
  };
}

let appList: QuickCheckList | null = null;

/** The app's one quick-check list. */
export function quickCheckList(): QuickCheckList {
  appList ??= createQuickCheckList();
  return appList;
}

/**
 * Runs `fn`, a system dialog the app opens from quick check (the camera permission request),
 * without the pause it causes clearing the customer's list. Never wrap leaving the app (Settings).
 */
export function whileSystemDialog<T>(fn: () => Promise<T>): Promise<T> {
  return quickCheckList().whileSystemDialog(fn);
}

/** The quick-check list's entries; re-renders when they change. */
export function useQuickCheckList(list: QuickCheckList = quickCheckList()): readonly StoredMedication[] {
  return useSyncExternalStore(list.subscribe, list.list, list.list);
}

/** The routes one check passes through after the quick-check screen: the three inputs, review, result. */
const CHECK_STEPS = new Set(['check/photo', 'check/barcode', 'check/type', 'check/review', 'result']);

/**
 * Whether the person is still in quick check, from the root stack's route names, bottom to top:
 * the quick-check screen is in the stack and every screen above it is a step of a check. Going
 * back from a result to quick check (back, or the result's "Check another label" / "Back to quick
 * check", which return to the quick-check screen in the stack) stays in; home or any other screen
 * opened above it leaves.
 */
export function stillInQuickCheck(routeNames: readonly string[]): boolean {
  const quick = routeNames.lastIndexOf('quick');
  return quick >= 0 && routeNames.slice(quick + 1).every((name) => CHECK_STEPS.has(name));
}
