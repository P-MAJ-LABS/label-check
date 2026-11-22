/**
 * Keeping the model honest with the label text, deterministically:
 * - Grounding: a name the model returns counts only if its words are on the label. A hallucinated
 *   name, or one a prompt injection asked for that the label does not print, is dropped. The model
 *   can therefore add nothing the label text does not say.
 * - The vocabulary scan: every rule-table supplement name and synonym found in the full label text
 *   (word-bounded) is added to the result, so the model cannot hide one either, and nothing is lost
 *   when the on-device model only read the first part of a long label.
 * Both compare in src/rules' `vocabularyKey` form (case, accents, punctuation, "B 12" = "B12")
 * after joining hyphenated line breaks.
 */
import { joinLineBreakHyphens, stripAmounts } from '../ingredients';
import { vocabularyKey, type Vocabulary } from '../rules';

/**
 * The label text in comparison form, padded with spaces so every phrase match is word-bounded.
 * Amounts go first: the key joins a lone letter to the number after it ("B 12" = "B12"), which
 * would otherwise read "Vitamin K 100 mcg" as "vitamin k100".
 */
export function labelKey(labelText: string): string {
  return ` ${vocabularyKey(stripAmounts(joinLineBreakHyphens(labelText)))} `;
}

const GROUP = /[([]([^)\]]*)[)\]]/g;

/**
 * True when the name, as one phrase, is on the label; or, for "Head (as Source)" / "Head
 * (Source)", when the head and each bracketed part are (a model may reshape the brackets).
 */
export function isGrounded(name: string, label: string): boolean {
  const on = (text: string) => {
    const key = vocabularyKey(text);
    return key !== '' && label.includes(` ${key} `);
  };
  if (on(name)) return true;
  const inner = [...name.matchAll(GROUP)].map((m) => (m[1] ?? '').replace(/^\s*(?:as|from)\s+/i, ''));
  if (inner.length === 0) return false;
  return [name.replace(GROUP, ' '), ...inner].every(on);
}

type Hit = { start: number; end: number; supplement: string };

/**
 * Canonical supplements whose name or a synonym appears in the label, in label order. Where two
 * terms overlap the longer wins ("calcium ascorbate" is vitamin C, not calcium).
 */
export function vocabularyHits(label: string, vocabulary: Vocabulary): string[] {
  const hits: Hit[] = [];
  for (const { name, synonyms } of vocabulary.supplements) {
    for (const term of [name, ...synonyms]) {
      const key = ` ${vocabularyKey(term)} `;
      if (key.trim() === '') continue;
      for (let at = label.indexOf(key); at !== -1; at = label.indexOf(key, at + 1)) {
        hits.push({ start: at, end: at + key.length - 1, supplement: name });
      }
    }
  }
  const kept: Hit[] = [];
  for (const hit of hits.sort((a, b) => b.end - b.start - (a.end - a.start))) {
    if (kept.every((k) => hit.end <= k.start || hit.start >= k.end)) kept.push(hit);
  }
  const ordered = kept.sort((a, b) => a.start - b.start).map((h) => h.supplement);
  return [...new Set(ordered)];
}
