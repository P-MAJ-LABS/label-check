/**
 * The result's own words (constitution 3: never "safe", never reassuring). The no-flags sentences
 * are spec/product.md done-list 7 verbatim. A medication that could not be checked is said to be
 * not checked, never folded into "no interactions".
 */

export const NO_FLAGS = "No interactions found in Label Check's list for these ingredients and your medications";
export const NOT_COMPLETE = 'This list is not complete. It does not mean this product is safe for you. Ask your pharmacist.';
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
