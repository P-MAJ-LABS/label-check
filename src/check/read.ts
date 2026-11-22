/**
 * Label text → the check's reading (spec/product.md flow 5; photo text in chunk 8 comes the same
 * way). `extractIngredients` never rejects for an AI failure; anything else that goes wrong becomes
 * a sentence the person can act on (constitution 6).
 */
import { extractIngredients } from '../extract';
import type { CheckInput } from '../types';
import { setReading } from './flow';

export type ReadOutcome = { ok: true } | { ok: false; message: string };

export const NOTHING_TO_READ = 'Type or paste the ingredients from the label first.';
export const READ_FAILED = "The label couldn't be read. Try again, or check the text and try once more.";

/** Reads label text into the current check. On success the review screen has a list to show. */
export async function readLabel(labelText: string, input: Exclude<CheckInput, 'barcode'>): Promise<ReadOutcome> {
  if (labelText.trim() === '') return { ok: false, message: NOTHING_TO_READ };
  try {
    const extraction = await extractIngredients(labelText);
    setReading({
      input,
      ingredients: extraction.ingredients,
      ranOn: extraction.ranOn,
      foundByTextSearch: extraction.foundByTextSearch,
      fallbackReason: extraction.fallbackReason,
      productName: null,
    });
    return { ok: true };
  } catch (error) {
    // Never the label text or a medication name: only that reading failed and the error's class.
    console.error('[check] reading the label failed:', error instanceof Error ? error.name : typeof error);
    return { ok: false, message: READ_FAILED };
  }
}
