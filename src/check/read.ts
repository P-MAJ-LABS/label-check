/**
 * Label text → the check's reading (spec/product.md flow 3 and 5). `extractIngredients` never
 * rejects for an AI failure; anything else that goes wrong becomes a sentence the person can act on
 * (constitution 6). A photo's text reaches Google's cloud only after the person has seen it and
 * agreed (`needs-consent`); typed text is the person's own and keeps going.
 */
import { type CloudUse, extractIngredients, isReadingCancelled, needsCloudConsent } from '../extract';
import type { CheckInput } from '../types';
import { getCheckFlow, setReading } from './flow';

/**
 * `superseded`: the person started another check while this label was being read, or cancelled the
 * reading; the reading was dropped and the caller must not move on with it. `needs-consent`: nothing was read or sent; the
 * screen shows `text` (exactly what the cloud would receive) and reads it again with the person's
 * answer (`allowed` or `declined`).
 */
export type ReadOutcome =
  | { ok: true }
  | { ok: false; message: string }
  | { ok: 'superseded' }
  | { ok: 'needs-consent'; text: string };

/** Label text waiting for the person to edit it on the type screen, for one check only. In memory. */
let draft: { text: string; checkId: number } | null = null;

export const NOTHING_TO_READ ='Type or paste the ingredients from the label first.';
export const READ_FAILED = "The label couldn't be read. Try again, or check the text and try once more.";

/**
 * Reads label text into check `checkId`: by default the check that is current now; an input that
 * captured the label earlier (a photo, read on the phone first) passes the id it took at capture, so
 * a label from a check the person has since left is dropped. On success the review screen has a list.
 * `cloud` defaults to asking first for a photo and to allowed for typed text. `cancel` is the
 * screen's Cancel: once it aborts, the AI step stops and nothing this reading finds is ever written,
 * however late it arrives.
 */
export async function readLabel(
  labelText: string,
  input: Exclude<CheckInput, 'barcode'>,
  checkId: number = getCheckFlow().id,
  cloud: CloudUse = input === 'photo' ? 'ask' : 'allowed',
  cancel?: AbortSignal,
): Promise<ReadOutcome> {
  if (labelText.trim() === '') return { ok: false, message: NOTHING_TO_READ };
  // A draft is for the next read only: once any label is read, it is not kept.
  draft = null;
  try {
    const extraction = await extractIngredients(labelText, { cloud, signal: cancel });
    if (cancel?.aborted) return { ok: 'superseded' };
    if (needsCloudConsent(extraction)) {
      return getCheckFlow().id === checkId ? { ok: 'needs-consent', text: extraction.labelText } : { ok: 'superseded' };
    }
    const kept = setReading({
      input,
      ingredients: extraction.ingredients,
      ranOn: extraction.ranOn,
      foundByTextSearch: extraction.foundByTextSearch,
      fallbackReason: extraction.fallbackReason,
      productName: null,
    }, checkId);
    return kept ? { ok: true } : { ok: 'superseded' };
  } catch (error) {
    if (isReadingCancelled(error)) return { ok: 'superseded' };
    // Never the label text or a medication name: only that reading failed and the error's class.
    console.error('[check] reading the label failed:', error instanceof Error ? error.name : typeof error);
    return { ok: false, message: READ_FAILED };
  }
}

/** Hands `text` to the type screen to edit before anything reads it ("Edit text first"). */
export function setLabelDraft(text: string, checkId: number = getCheckFlow().id): void {
  draft = { text, checkId };
}

/** The text to start the type screen with: the draft for the current check, else empty. */
export function labelDraft(): string {
  if (draft === null || draft.checkId !== getCheckFlow().id) {
    draft = null;
    return '';
  }
  return draft.text;
}
