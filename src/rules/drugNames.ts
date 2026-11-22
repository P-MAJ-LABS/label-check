/**
 * Drug-name comparison for the matcher. RxNorm names some ingredients with their salt or ester
 * ("lithium carbonate", "dabigatran etexilate", "esomeprazole magnesium") and others without, and a
 * rule may use one form while the lexicon stores the other. Both sides are compared after removing
 * TRAILING salt/ester/hydrate words from the list below, never the first word, so an ingredient that
 * is itself a salt name keeps its identity ("potassium" stays "potassium").
 *
 * Self-contained (no runtime imports) so scripts/check-rules.mjs can load it with Node directly.
 * Only drug names go through this; supplement names go through vocabulary.ts, where salt forms are
 * listed synonyms and "magnesium stearate" stays unrecognised.
 */

/** Salt, ester and hydrate words RxNorm appends to an ingredient name. */
export const SALT_WORDS: readonly string[] = [
  'acetate', 'anhydrous', 'besylate', 'bitartrate', 'bromide', 'calcium', 'carbonate', 'cation', 'chloride',
  'citrate', 'cypionate', 'dihydrate', 'dipotassium', 'dipropionate', 'disodium', 'enanthate', 'etexilate',
  'fumarate', 'gluconate', 'hcl', 'hydrate', 'hydrobromide', 'hydrochloride', 'hyclate', 'ion', 'lactate',
  'magnesium', 'malate', 'maleate', 'mesylate', 'monohydrate', 'nitrate', 'oxalate', 'phosphate',
  'potassium', 'propionate', 'sesquihydrate', 'sodium', 'succinate', 'sulfate', 'tartrate', 'tosylate',
  'trihydrate', 'valerate',
];

const SALTS = new Set(SALT_WORDS);

/** The comparison form of a drug ingredient name: lower case, trailing salt words removed. */
export function drugKey(name: string): string {
  const words = name.toLowerCase().trim().split(/\s+/).filter(Boolean);
  while (words.length > 1 && SALTS.has(words[words.length - 1] ?? '')) words.pop();
  return words.join(' ');
}

/**
 * The names a source may use for one ingredient: as written, without its salt words, and an "-ate"
 * ingredient as its acid ("valproate" is the anion of "valproic acid", "ethacrynate" of "ethacrynic
 * acid"; RxNorm names the ingredient one way, fact sheets often the other). Used by
 * scripts/check-rules.mjs to decide whether a quote names a rule's drug; the matcher keeps drugKey.
 */
export function drugNameForms(name: string): string[] {
  const key = drugKey(name);
  const acid = /^[a-z]{3,}ate$/.test(key) ? `${key.slice(0, -3)}ic acid` : null;
  return [...new Set([name.toLowerCase().trim(), key, ...(acid ? [acid] : [])])];
}
