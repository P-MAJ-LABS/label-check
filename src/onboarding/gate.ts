/**
 * The disclaimer acknowledgement (spec/product.md done-list 1, flow 1): read once from the phone
 * when first asked, written when the person taps "I understand", with a subscription so the root
 * layout's gate opens the moment it is recorded.
 *
 * The acknowledgement is tied to the text that was shown: it is stored with a short version (a
 * hash) of that text. When the disclaimer in effect changes (the owner edits Remote Config
 * `disclaimer_text`, or an app update changes the bundled one), the gate shows /welcome again once.
 * An earlier acknowledgement keeps the app open while the text in effect may still change (Remote
 * Config not yet applied this session), so a launch never flashes /welcome before the fetch lands;
 * once the text is known and differs, every route goes to /welcome until it is acknowledged.
 *
 * A storage that can't be read counts as "not acknowledged" (the disclaimer shows again, which is
 * the cautious side). A write that fails still opens the app for this session; both are logged.
 */
import { useSyncExternalStore } from 'react';

import { getConfig, isConfigApplied, subscribeConfig } from '../firebase';
import { openAcknowledgementStorage } from './storage';
import type { AcknowledgementStorage } from './storageTypes';

/**
 * The key the acknowledgement is stored under. Its value is `<version> <ISO time>`; a value from
 * before versioning holds only the time, which matches no version.
 */
export const ACKNOWLEDGED_KEY = 'label-check.disclaimer-acknowledged';

/**
 * - `checking`: the acknowledgement is being read; the layout renders nothing yet. Reads are
 *   synchronous on both platforms, so this store never reports it; the layout handles it anyway.
 * - `show-welcome`: not acknowledged; the layout redirects every route to /welcome.
 * - `done`: acknowledged; the app opens normally.
 */
export type FirstRunGate = 'checking' | 'show-welcome' | 'done';

/** Where the disclaimer text in effect comes from: Remote Config, or a test's own. */
export type DisclaimerSource = {
  text(): string;
  /** True once the text cannot change any more this session (Remote Config applied). */
  settled(): boolean;
  subscribe(listener: () => void): () => void;
};

const remoteConfigDisclaimer: DisclaimerSource = {
  text: () => getConfig().disclaimer_text,
  settled: isConfigApplied,
  subscribe: subscribeConfig,
};

/** A short, stable version of a disclaimer text: 32-bit FNV-1a, as 8 hex digits. */
export function disclaimerVersion(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export type AcknowledgementStore = {
  /** Whether the disclaimer in effect counts as acknowledged (see the file comment). */
  isAcknowledged(): boolean;
  /**
   * Records that `shownText` was acknowledged, on the phone, and re-evaluates the gate. Returns
   * false when it could not be saved (the gate still opens for this session); the caller tells
   * the person.
   */
  acknowledge(shownText: string): boolean;
  /** Hears acknowledgements and changes to the disclaimer in effect. */
  subscribe(listener: () => void): () => void;
};

type StoreOptions = { disclaimer?: DisclaimerSource; now?: () => Date };

/** The version stored under ACKNOWLEDGED_KEY, '' for a value with none, or null when nothing is stored. */
function readVersion(storage: AcknowledgementStorage): string | null {
  try {
    const value = storage.read(ACKNOWLEDGED_KEY);
    if (value === null || value === '') return null;
    const space = value.indexOf(' ');
    return space > 0 ? value.slice(0, space) : '';
  } catch (error) {
    console.error('[onboarding] could not read the disclaimer acknowledgement; showing the disclaimer:', error);
    return null;
  }
}

/** A store over `storage`, read now. */
export function createAcknowledgementStore(
  storage: AcknowledgementStorage,
  { disclaimer = remoteConfigDisclaimer, now = () => new Date() }: StoreOptions = {},
): AcknowledgementStore {
  let version = readVersion(storage);
  const listeners = new Set<() => void>();

  return {
    isAcknowledged: () => {
      if (version === null) return false;
      return version === disclaimerVersion(disclaimer.text()) || !disclaimer.settled();
    },
    acknowledge: (shownText) => {
      const shown = disclaimerVersion(shownText);
      let saved = true;
      try {
        storage.write(ACKNOWLEDGED_KEY, `${shown} ${now().toISOString()}`);
      } catch (error) {
        console.error('[onboarding] could not save the disclaimer acknowledgement; it will show again next launch:', error);
        saved = false;
      }
      version = shown;
      listeners.forEach((listener) => listener());
      return saved;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      const unsubscribeText = disclaimer.subscribe(listener);
      return () => {
        listeners.delete(listener);
        unsubscribeText();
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

/** Whether every route goes to /welcome first. Re-renders on acknowledgement and on a new disclaimer. */
export function useFirstRunGate(): FirstRunGate {
  const store = acknowledgementStore();
  const acknowledged = useSyncExternalStore(store.subscribe, store.isAcknowledged, store.isAcknowledged);
  return acknowledged ? 'done' : 'show-welcome';
}

/** The disclaimer text in effect, re-rendering when Remote Config replaces it. */
export function useDisclaimerText(): string {
  return useSyncExternalStore(remoteConfigDisclaimer.subscribe, remoteConfigDisclaimer.text, remoteConfigDisclaimer.text);
}
