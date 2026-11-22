/**
 * The disclaimer acknowledgement (spec/product.md done-list 1, flow 1): read once from the phone
 * when first asked, written when the person taps "I understand", with a subscription so the root
 * layout's gate opens the moment it is recorded.
 *
 * A storage that can't be read counts as "not acknowledged" (the disclaimer shows again, which is
 * the cautious side). A write that fails still opens the app for this session; both are logged.
 */
import { useSyncExternalStore } from 'react';

import { openAcknowledgementStorage } from './storage';
import type { AcknowledgementStorage } from './storageTypes';

/** The key the acknowledgement is stored under; its value is the ISO time it was given. */
export const ACKNOWLEDGED_KEY = 'label-check.disclaimer-acknowledged';

/**
 * - `checking`: the acknowledgement is being read; the layout renders nothing yet. Reads are
 *   synchronous on both platforms, so this store never reports it; the layout handles it anyway.
 * - `show-welcome`: not acknowledged; the layout redirects every route to /welcome.
 * - `done`: acknowledged; the app opens normally.
 */
export type FirstRunGate = 'checking' | 'show-welcome' | 'done';

export type AcknowledgementStore = {
  isAcknowledged(): boolean;
  /**
   * Records the acknowledgement on the phone and opens the gate. Returns false when it could not
   * be saved (the gate still opens for this session); the caller tells the person.
   */
  acknowledge(): boolean;
  subscribe(listener: () => void): () => void;
};

/** A store over `storage`, read now. `now` is the clock for the stored time. */
export function createAcknowledgementStore(
  storage: AcknowledgementStorage,
  now: () => Date = () => new Date(),
): AcknowledgementStore {
  let acknowledged: boolean;
  try {
    const value = storage.read(ACKNOWLEDGED_KEY);
    acknowledged = value !== null && value !== '';
  } catch (error) {
    console.error('[onboarding] could not read the disclaimer acknowledgement; showing the disclaimer:', error);
    acknowledged = false;
  }
  const listeners = new Set<() => void>();

  return {
    isAcknowledged: () => acknowledged,
    acknowledge: () => {
      let saved = true;
      try {
        storage.write(ACKNOWLEDGED_KEY, now().toISOString());
      } catch (error) {
        console.error('[onboarding] could not save the disclaimer acknowledgement; it will show again next launch:', error);
        saved = false;
      }
      acknowledged = true;
      listeners.forEach((listener) => listener());
      return saved;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

let shared: AcknowledgementStore | null = null;

/** The app's store over this platform's storage, opened on first use. */
export function acknowledgementStore(): AcknowledgementStore {
  if (shared) return shared;
  let storage: AcknowledgementStorage;
  try {
    storage = openAcknowledgementStorage();
  } catch (error) {
    console.error('[onboarding] could not open storage for the disclaimer acknowledgement:', error);
    storage = {
      read: () => null,
      write: () => {
        throw new Error('acknowledgement storage did not open');
      },
    };
  }
  shared = createAcknowledgementStore(storage);
  return shared;
}

/** Whether every route goes to /welcome first. Re-renders when the disclaimer is acknowledged. */
export function useFirstRunGate(): FirstRunGate {
  const store = acknowledgementStore();
  const acknowledged = useSyncExternalStore(store.subscribe, store.isAcknowledged, store.isAcknowledged);
  return acknowledged ? 'done' : 'show-welcome';
}
