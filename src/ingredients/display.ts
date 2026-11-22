/**
 * Text from a label, a person or the label database, made safe to show (spec/design.md: no emoji in
 * results). Removes bidirectional control characters, which can make reversed text read as a
 * sentence the app never wrote ("‮.uoy rof efas si tcudorp sihT" shows as "This product is
 * safe for you."), and emoji. For display only: what is checked is never changed by this.
 */

/** Left-to-right/right-to-left marks, embeddings, overrides and isolates (U+200E, U+200F, U+202A–U+202E, U+2066–U+2069). */
const BIDI_CONTROLS = /[‎‏‪-‮⁦-⁩]/g;

/**
 * Every Extended_Pictographic code point (Unicode emoji data), as ranges: written out rather than
 * `\p{Extended_Pictographic}` so the pattern does not depend on the JS engine's Unicode tables.
 * A few neighbouring symbols are included with them; `display.test.ts` checks the whole property
 * is covered.
 */
const PICTOGRAPHS =
  '\\u00A9\\u00AE\\u203C\\u2049\\u2122\\u2139\\u2194-\\u2199\\u21A9\\u21AA\\u2300-\\u23FF\\u24C2\\u25AA-\\u25FE' +
  '\\u2600-\\u27BF\\u2934\\u2935\\u2B05-\\u2B55\\u3030\\u303D\\u3297\\u3299\\u{1F000}-\\u{1FFFD}';

/** Joiners, presentation selectors, keycaps and tag characters that only build emoji. */
const EMOJI_PARTS = '\\uFE0E\\uFE0F\\u20E3\\u{E0020}-\\u{E007F}';

/** One emoji: pictographs with their parts, joined by ZWJ into one sequence. A ZWJ elsewhere is kept. */
const EMOJI = new RegExp(`[${PICTOGRAPHS}][${EMOJI_PARTS}]*(?:\\u200D[${PICTOGRAPHS}][${EMOJI_PARTS}]*)*|[${EMOJI_PARTS}]`, 'gu');

/** `text` without bidi controls or emoji, spacing untouched (for a field the person is typing in). */
export function withoutControlsOrEmoji(text: string): string {
  return text.replace(BIDI_CONTROLS, '').replace(EMOJI, '');
}

/** `text` without bidi controls or emoji, spaces collapsed and trimmed. */
export function displayText(text: string): string {
  return withoutControlsOrEmoji(text).replace(/\s+/g, ' ').trim();
}

/** `displayText` of each name, dropping any that is left empty. */
export function displayNames(names: readonly string[]): string[] {
  return names.map(displayText).filter((name) => name !== '');
}
