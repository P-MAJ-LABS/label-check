/**
 * The barcode screen's state (spec/product.md done-list 5, flow 4): look a number up, then hand a
 * found product's ingredients to the check flow. Every failure is a sentence the person can act on
 * (constitution 6); a raw error code is never shown.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { getCheckFlow, setReading } from '../check';
import { getConfig } from '../firebase';
import { normaliseLabelIngredient } from '../rules';
import { barcodeDigits, lookupDigits, type Symbology } from './barcode';
import { lookupBarcode } from './lookup';
import { type DsldProduct, DsldError } from './types';

export const LOOKUPS_OFF = 'Barcode lookups are turned off right now. You can scan the label or type the ingredients instead.';
export const INVALID_NUMBER = 'A barcode number has 8 to 14 digits. Check the number under the barcode and try again.';
export const NOT_FOUND = "We couldn't find this product in the NIH label database.";
export const UNREACHABLE = "The NIH label database couldn't be reached right now.";
export const REFUSED = "Label Check didn't send this lookup to protect your medication list.";
export const UNREADABLE = "The NIH label database sent an answer Label Check couldn't read. Try again later.";
/** A refusal while the saved list can't be read: every request is held back, whatever the list holds. */
export const REFUSED_LIST_UNREADABLE =
  "Your saved medications couldn't be read on this phone, so Label Check didn't send this lookup. Nothing was sent. Open My medications to fix this.";
/** A found product whose name the database does not give as text. */
export const NAME_NOT_GIVEN = 'Name not given in the database';
/** A found product with ingredient entries that could not be read. */
export const SOME_INGREDIENTS_UNREADABLE = "Some ingredients on this record couldn't be read. Check the label itself.";

/**
 * The sentence to show for a failed lookup. `savedListUnreadable`: src/meds could not read the
 * saved list, so src/net refuses every request; a refusal then says so rather than suggesting the
 * lookup held a medication name.
 */
export function shownFailure(message: string, savedListUnreadable: boolean): string {
  return savedListUnreadable && message === REFUSED ? REFUSED_LIST_UNREADABLE : message;
}

export type LookupState =
  | { status: 'idle' }
  | { status: 'invalid' }
  | { status: 'looking' }
  /** `checkId`: the check this lookup belongs to (src/check), taken when it started. */
  | { status: 'found'; product: DsldProduct; ingredients: string[]; checkId: number }
  | { status: 'not-found' }
  | { status: 'failed'; message: string };

/** The sentence for a failed lookup. */
export function failureMessage(error: unknown): string {
  if (!(error instanceof DsldError)) return UNREACHABLE;
  if (error.refused) return REFUSED;
  return error.code === 'ERR_BAD_RESPONSE' ? UNREADABLE : UNREACHABLE;
}

/** Label names as the check reads them: canonical where the rule table knows them, de-duplicated. */
function checkNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.flatMap((name) => {
    const checked = normaliseLabelIngredient(name) ?? name.trim();
    const key = checked.toLowerCase();
    if (checked === '' || seen.has(key)) return [];
    seen.add(key);
    return [checked];
  });
}

/** True while Remote Config allows barcode lookups (`dsld_lookup_enabled`). */
export function lookupsEnabled(): boolean {
  return getConfig().dsld_lookup_enabled;
}

export function useBarcodeLookup() {
  const [state, setState] = useState<LookupState>({ status: 'idle' });
  // A lookup that finishes after a newer one started (or after reset) is ignored.
  const latest = useRef(0);
  // The running lookup's controller: cancel, reset and leaving the screen stop its requests.
  const running = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    latest.current += 1;
    running.current?.abort();
    running.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const lookUp = useCallback((typedOrScanned: string, symbology?: Symbology) => {
    const digits = barcodeDigits(typedOrScanned);
    if (digits === null) {
      setState({ status: 'invalid' });
      return;
    }
    stop();
    const run = latest.current;
    const controller = new AbortController();
    running.current = controller;
    const checkId = getCheckFlow().id;
    setState({ status: 'looking' });
    lookupBarcode(lookupDigits(digits, symbology), controller.signal).then(
      (result) => {
        if (run !== latest.current) return;
        setState(
          result.found
            ? { status: 'found', product: result, ingredients: checkNames(result.ingredients), checkId }
            : { status: 'not-found' },
        );
      },
      (error: unknown) => {
        if (run !== latest.current) return;
        // Only the error's class and code: the request held digits only, and no medication name is logged.
        console.warn('[dsld] barcode lookup failed:', error instanceof DsldError ? `${error.code}${error.refused ? ' (refused)' : ''}` : typeof error);
        setState({ status: 'failed', message: failureMessage(error) });
      },
    );
  }, [stop]);

  /** Back to the number field; a running lookup is stopped (the "Cancel" button, "Try another number"). */
  const reset = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  return { state, lookUp, reset };
}

/**
 * Puts a found product's ingredients into check `checkId` (review reads them next). False when a
 * newer check has started since the lookup began: the reading is dropped and nothing should open.
 */
export function checkProduct(product: DsldProduct, ingredients: readonly string[], checkId: number): boolean {
  return setReading(
    {
      input: 'barcode',
      ingredients,
      ranOn: 'label-database',
      foundByTextSearch: [],
      fallbackReason: null,
      productName: product.productName === '' ? null : product.productName,
    },
    checkId,
  );
}
