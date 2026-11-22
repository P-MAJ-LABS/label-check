/**
 * The supplement vocabulary: every canonical supplement name in the rule table with its synonyms,
 * and the deterministic normaliser from a label ingredient string to a canonical name. Chunk 4 hands
 * the vocabulary to the model and uses the normaliser on the no-AI path; the matcher uses it too.
 * Nothing here guesses: a string that does not reduce to a known name is unrecognised.
 */
import type { InteractionRule } from '../types';

export type SupplementEntry = {
  /** Canonical name, lower case, as in InteractionRule.supplement. */
  name: string;
  synonyms: string[];
};

export type Vocabulary = {
  /** Sorted by name. */
  supplements: SupplementEntry[];
  /** Comparison key (see `vocabularyKey`) → canonical name. */
  byKey: ReadonlyMap<string, string>;
};

/**
 * The form two spellings are compared in: diacritics, case, apostrophes and punctuation dropped,
 * and a lone letter joined to the number after it ("vitamin b-12" and "Vitamin B12" agree).
 */
export function vocabularyKey(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b([a-z]) (\d+)\b/g, '$1$2')
    .trim();
}

/** Builds the vocabulary; throws when one spelling would mean two supplements (a table bug). */
export function buildVocabulary(rules: readonly InteractionRule[]): Vocabulary {
  const synonyms = new Map<string, Set<string>>();
  for (const r of rules) {
    const set = synonyms.get(r.supplement) ?? new Set<string>();
    r.supplementSynonyms.forEach((s) => set.add(s));
    synonyms.set(r.supplement, set);
  }
  const byKey = new Map<string, string>();
  const supplements: SupplementEntry[] = [];
  for (const [name, set] of [...synonyms].sort(([a], [b]) => a.localeCompare(b))) {
    supplements.push({ name, synonyms: [...set] });
    for (const spelling of [name, ...set]) {
      const key = vocabularyKey(spelling);
      const owner = byKey.get(key);
      if (owner !== undefined && owner !== name)
        throw new Error(`Rule table: "${spelling}" would mean both ${owner} and ${name}`);
      byKey.set(key, name);
    }
  }
  return { supplements, byKey };
}

/** Amounts and label boilerplate: "250 mg", "400 mcg DFE", "1,000 IU", "50%", "% DV", "daily value". */
const AMOUNT = /(?<![a-z0-9])\d[\d,.]*\s*(?:mg|mcg|µg|μg|ug|g|kg|iu|ml|cfu|%)(?:\s+(?:dfe|rae|ne|ate))?(?![a-z])/g;
const BOILERPLATE = /%\s*dv\b|\bdaily value\b|\bdv\b/g;
/** Product-form words a label adds after the ingredient ("Ginkgo biloba extract", "Turmeric powder"). */
const FORM_WORDS = /\b(?:extract|powder|standardized|standardised|concentrate)\b/g;
/** "(as magnesium oxide)", "(from fish oil)", "[cholecalciferol]". */
const GROUP = /[([]([^)\]]*)[)\]]/g;

/** The spellings worth looking up for one label string, most literal first. */
function candidates(label: string): string[] {
  const lower = label.toLowerCase();
  const plain = lower.replace(AMOUNT, ' ').replace(BOILERPLATE, ' ');
  const head = plain.replace(GROUP, ' ');
  const inner = [...plain.matchAll(GROUP)].map((m) => (m[1] ?? '').replace(/^\s*(?:as|from)\s+/, ''));
  const all = [lower, plain, head, ...inner];
  return [...all, ...all.map((s) => s.replace(FORM_WORDS, ' '))];
}

/** The canonical supplement a label ingredient names, or null when it is not in the vocabulary. */
export function normaliseIngredient(label: string, vocabulary: Vocabulary): string | null {
  for (const candidate of candidates(label)) {
    const key = vocabularyKey(candidate);
    if (!key) continue;
    const name = vocabulary.byKey.get(key);
    if (name !== undefined) return name;
  }
  return null;
}
