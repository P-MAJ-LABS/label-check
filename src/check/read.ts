/**
 * Label text → the check's reading (spec/product.md flow 5; photo text in chunk 8 comes the same
 * way). `extractIngredients` never rejects for an AI failure; anything else that goes wrong becomes
 * a sentence the person can act on (constitution 6).
 */
import { extractIngredients } from '../extract';
import type { CheckInput } from '../types';
import { getCheckFlow, setReading } from './flow';

/**
 * `superseded`: the person started another check while this label was being read; the reading was
 * dropped and the caller must not move on with it.
 */
export type ReadOutcome = { ok: true } | { ok: false; message: string } | { ok: 'superseded' };

export const NOTHING_TO_READ = 'Type or paste the ingredients from the label first.';
export const READ_FAILED = "The label couldn't be read. Try again, or check the text and try once more.";

/**
 * Reads label text into check `checkId`: by default the check that is current now; an input that
 * captured the label earlier (a photo, read on the phone first) passes the id it took at capture, so
 * a label from a check the person has since left is dropped. On success the review screen has a list.
 */
export async function readLabel(
  labelText: string,
  input: Exclude<CheckInput, 'barcode'>,
  checkId: number = getCheckFlow().id,
): Promise<ReadOutcome> {
  if (labelText.trim() === '') return { ok: false, message: NOTHING_TO_READ };
  try {
    const extraction = await extractIngredients(labelText);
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
    // Never the label text or a medication name: only that reading failed and the error's class.
    console.error('[check] reading the label failed:', error instanceof Error ? error.name : typeof error);
    return { ok: false, message: READ_FAILED };
  }
}
