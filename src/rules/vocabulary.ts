/**
 * The supplement vocabulary: every canonical supplement name in the rule table with its synonyms,
 * and the deterministic normaliser from a label ingredient string to a canonical name. The model never
 * sees the vocabulary (spec/architecture.md: no vocabulary in the prompt); src/extract normalises every
 * extracted name with it and scans the full label text for its terms, and the matcher uses it too.
 * Nothing here guesses: a string that does not reduce to a known name is unrecognised.
 */
import { stripAmounts } from '../ingredients';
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

/**
 * Label boilerplate: "% DV", "daily value". Amounts ("250 mg", "10 billion CFU") are stripped by
 * src/ingredients' `stripAmounts`, the one amount rule every path shares.
 */
const BOILERPLATE = /%\s*dv\b|\bdaily value\b|\bdv\b/g;
/**
 * Plant-part and preparation words a label adds to an ingredient ("Ginkgo biloba leaf extract",
 * "Garlic bulb powder", "Yohimbine HCl"). Tried only after the literal spellings, so a synonym that
 * contains one ("fish oil", "licorice root") still matches as written. Salt words such as "stearate"
 * are deliberately absent: "magnesium stearate" is an excipient, not magnesium.
 */
const FORM_WORDS =
  /\b(?:extract|powder|standardi[sz]ed|concentrate|leaf|leaves|root|roots|bulb|flower|flowers|aerial|parts?|seed|seeds|bark|rhizome|herb|whole|plant|fruit|oil|hcl|hydrochloride)\b/g;
/** One whole word from FORM_WORDS. */
const FORM_WORD = new RegExp(`^(?:${FORM_WORDS.source})$`);
/** "(as magnesium oxide)", "(from fish oil)", "[cholecalciferol]". */
const GROUP = /[([]([^)\]]*)[)\]]/g;

/** The spellings worth looking up for one label string, most literal first. */
function candidates(label: string): string[] {
  const lower = label.toLowerCase();
  const plain = stripAmounts(lower).replace(BOILERPLATE, ' ');
  const head = plain.replace(GROUP, ' ');
  const inner = [...plain.matchAll(GROUP)].map((m) => (m[1] ?? '').replace(/^\s*(?:as|from)\s+/, ''));
  const all = [lower, plain, head, ...inner];
  return [...all, ...all.flatMap(withoutTrailingFormWords), ...all.map((s) => s.replace(FORM_WORDS, ' '))];
}

/** "fish oil concentrate" → ["fish oil", "fish"]: trailing form words dropped one at a time. */
function withoutTrailingFormWords(text: string): string[] {
  const words = vocabularyKey(text).split(' ');
  const out: string[] = [];
  while (words.length > 1 && FORM_WORD.test(words[words.length - 1] ?? '')) {
    words.pop();
    out.push(words.join(' '));
  }
  return out;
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
