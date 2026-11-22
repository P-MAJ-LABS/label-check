/**
 * The state of one check while the person moves through it (spec/product.md "CheckRequest": in
 * memory only, never stored or sent): which medication list it checks against, and, once a label
 * has been read, the ingredients, how they were obtained and where the reading ran. Every input
 * screen (type, photo, barcode) writes a reading here; review edits it; result reads it. Starting a
 * new check clears it.
 */
import { useSyncExternalStore } from 'react';

import { quickCheckList } from '../meds';
import type { CheckInput, RanOn, StoredMedication } from '../types';

/**
 * Which medications a check runs against. `saved`: the person's saved list (the default).
 * `quick`: quick check's in-memory list (chunk 9), read through `read` each time so a list quick
 * check has cleared is never held here.
 */
export type MedicationSource = { kind: 'saved' } | { kind: 'quick'; read: () => readonly StoredMedication[] };

/** One label's ingredients and how they reached the check. */
export type Reading = {
  input: CheckInput;
  /** The list the person reviews and edits, in label order. */
  ingredients: readonly string[];
  ranOn: RanOn;
  /**
   * Names in `ingredients` that the deterministic scan of the label text found and the AI did not
   * list (src/extract): shown as found by text search, never as read by the AI. Empty without AI.
   */
  foundByTextSearch: readonly string[];
  /**
   * Names in `ingredients` the person added or changed by hand: shown as "Added by you", never
   * under the reading's badge (constitution 4). Empty until review edits the list.
   */
  addedByPerson: readonly string[];
  /** Why the reading did not run on the phone, as a sentence; null when it did or used no AI. */
  fallbackReason: string | null;
  /** The product's name when the label database supplied it (barcode); null otherwise. */
  productName: string | null;
};

/** What an input screen hands over; nothing has been edited by the person yet. */
export type NewReading = Omit<Reading, 'addedByPerson'>;

export type CheckFlow = {
  /**
   * Which check this is. Every `startCheck` makes a new one, so a reading that arrives after the
   * person started another check is recognised as stale and dropped.
   */
  id: number;
  medications: MedicationSource;
  /** Null until an input screen has read a label. */
  reading: Reading | null;
};

const SAVED: MedicationSource = { kind: 'saved' };

let state: CheckFlow = { id: 0, medications: SAVED, reading: null };
const listeners = new Set<() => void>();

function set(next: CheckFlow): void {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getCheckFlow(): CheckFlow {
  return state;
}

/** The current check; re-renders when it changes. */
export function useCheckFlow(): CheckFlow {
  return useSyncExternalStore(subscribe, getCheckFlow, getCheckFlow);
}

/**
 * Starts a new check against `medications` (the saved list unless given), forgetting the last one.
 * A check against the saved list means quick check is over, so its list is cleared (done-list 9).
 */
export function startCheck(medications: MedicationSource = SAVED): void {
  if (medications.kind === 'saved') quickCheckList().clear();
  set({ id: state.id + 1, medications, reading: null });
}

/**
 * Records what an input screen read for check `checkId` (taken from `getCheckFlow().id` before
 * the read began). Returns false, changing nothing, when a newer check has started since.
 */
export function setReading(reading: NewReading, checkId: number): boolean {
  if (checkId !== state.id) return false;
  set({ ...state, reading: { ...reading, addedByPerson: [] } });
  return true;
}

/** Replaces the reviewed list and which of its names the person added or changed. Does nothing before a label was read. */
export function setIngredients(ingredients: readonly string[], addedByPerson: readonly string[]): void {
  if (state.reading === null) return;
  set({ ...state, reading: { ...state.reading, ingredients, addedByPerson } });
}

/** Forgets everything about the current check (back to the saved list, nothing read). */
export function clearCheck(): void {
  startCheck();
}
