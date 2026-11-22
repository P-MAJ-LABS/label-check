/**
 * What the result screen shows, decided from the current check and its medication list. Flags come
 * only from `checkIngredients` (src/rules, constitution 2). Every state that is not a real check
 * against at least one checkable medication is its own kind, so the screen can never word it as
 * "no interactions" (constitution 3).
 */
import { useMedications, useQuickCheckList } from '../meds';
import { checkIngredients } from '../rules';
import type { CheckResult, StoredMedication } from '../types';
import { type CheckFlow, type Reading, useCheckFlow } from './flow';

export type ListKind = 'saved' | 'quick';

export type CheckOutcome =
  /** No label has been read in this check (e.g. the page was opened directly). */
  | { kind: 'nothing-read' }
  /** The reviewed list is empty. */
  | { kind: 'no-ingredients'; reading: Reading }
  /** The saved list could not be read at all; `message` is the store's sentence. */
  | { kind: 'medications-unreadable'; reading: Reading; message: string }
  /** There are no medications to check against. */
  | { kind: 'no-medications'; reading: Reading; list: ListKind }
  | {
      kind: 'checked';
      reading: Reading;
      list: ListKind;
      result: CheckResult;
      /** Medications with RxNorm ingredients, i.e. actually compared with the rule table. */
      checkedCount: number;
      /** Saved records that could not be read, so were not checked. */
      unreadable: number;
    };

type MedicationsView = { medications: readonly StoredMedication[]; loadError: string | null; unreadable: number };

/** Pure: the outcome for a check and the medications it runs against. */
export function decideOutcome(flow: CheckFlow, meds: MedicationsView): CheckOutcome {
  const { reading } = flow;
  if (reading === null) return { kind: 'nothing-read' };
  if (reading.ingredients.length === 0) return { kind: 'no-ingredients', reading };
  const list: ListKind = flow.medications.kind;
  if (meds.loadError !== null) return { kind: 'medications-unreadable', reading, message: meds.loadError };
  if (meds.medications.length === 0 && meds.unreadable === 0) return { kind: 'no-medications', reading, list };
  const result = checkIngredients(reading.ingredients, meds.medications);
  const checkedCount = meds.medications.length - result.notChecked.length;
  return { kind: 'checked', reading, list, result, checkedCount, unreadable: meds.unreadable };
}

/** The current check's outcome; re-renders when the check, the saved list or the quick-check list changes. */
export function useCheckOutcome(): CheckOutcome {
  const flow = useCheckFlow();
  const saved = useMedications();
  // Subscribed so a quick-check list cleared while the result is open (the app went to the
  // background) stops being shown at once; the list itself is read through the check's source.
  useQuickCheckList();
  const source = flow.medications;
  const meds: MedicationsView =
    source.kind === 'saved' ? saved : { medications: source.read(), loadError: null, unreadable: 0 };
  // The matcher is a few lookups over a short list; recomputing on each render keeps it current.
  return decideOutcome(flow, meds);
}
