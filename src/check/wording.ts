/**
 * The result's own words (constitution 3: never "safe", never reassuring). The no-flags sentences
 * are spec/product.md done-list 7 verbatim. A medication that could not be checked is said to be
 * not checked, never folded into "no interactions".
 */

/**
 * Whether the no-flags sentence may be shown: no flags, and at least one checkable medication.
 * When no label ingredient is recognised it is still true that the list found nothing, so it is
 * shown alongside NONE_RECOGNISED (owner decision, 2026-11-21); with no checkable medication it
 * is not, since "your medications" were not looked at.
 */
export function mayShowNoFlags(flags: number, checkedMedications: number): boolean {
  return flags === 0 && checkedMedications > 0;
}

/** "You added or changed: gelatin, zinc." for names the person typed into the list themselves. */
export function addedByPersonSentence(names: readonly string[]): string | null {
  return names.length === 0 ? null : `Added or changed by you: ${names.join(', ')}.`;
}

/** Review, when the list is empty once blanks are dropped (Check is disabled). */
export const NOTHING_TO_CHECK = 'No ingredients to check. Add at least one from the label.';

export const NO_FLAGS = "No interactions found in Label Check's list for these ingredients and your medications";
export const NOT_COMPLETE = 'This list is not complete. It does not mean this product is safe for you. Ask your pharmacist.';
/** When no label ingredient is in the rule table: nothing was compared, so never the no-flags sentence. */
export const NONE_RECOGNISED =
  "None of these ingredients are in Label Check's list, so nothing could be checked. Ask your pharmacist about this product.";
export const NONE_CHECKABLE = 'None of your medications could be checked, so these ingredients were not checked against them.';

/** The not-checked medications, by name, and how many saved records could not be read; null when none. */
export function notCheckedSentence(names: readonly string[], unreadable: number): string | null {
  const parts: string[] = [];
  if (names.length > 0) {
    const one = names.length === 1;
    parts.push(
      `Label Check doesn't recognise ${one ? 'this medication' : 'these medications'}, so ${one ? 'it was' : 'they were'} ` +
        `not checked: ${names.join(', ')}. Ask your pharmacist about ${one ? 'it' : 'them'}.`,
    );
  }
  if (unreadable > 0) {
    const one = unreadable === 1;
    parts.push(
      `${one ? '1 saved medication' : `${unreadable} saved medications`} couldn't be read on this phone, so ` +
        `${one ? 'it was' : 'they were'} not checked. See My medications.`,
    );
  }
  return parts.length === 0 ? null : parts.join(' ');
}

/** Label ingredients the rule table has nothing on. */
export function unrecognisedSentence(names: readonly string[]): string {
  return `${names.join(', ')}. Label Check's list has nothing on ${names.length === 1 ? 'this ingredient' : 'these ingredients'}.`;
}
