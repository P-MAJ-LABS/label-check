/**
 * How a rule's `sourceQuote` is cut from its source (constitution 2: the source's words, unchanged).
 * A quote is one or more pieces in the source's own order. Each piece is a run of whole sentences or
 * whole lines of the source section, copied exactly (a line break inside a piece reads as a space).
 * Pieces that follow each other in the source are one piece; where the source has words between two
 * pieces, the quote says so with QUOTE_GAP (" … "), so no reader takes two distant sentences for one
 * passage.
 *
 * Self-contained (no runtime imports) so scripts/check-rules.mjs can load it with Node directly.
 */

/** What stands between two pieces of a quote that are not next to each other in the source. */
export const QUOTE_GAP = ' … ';

/** The quote's pieces, in order. */
export function quotePieces(quote: string): string[] {
  return quote.split(QUOTE_GAP);
}

/** A sentence or list line ends here: . ! ? : optionally followed by a closing bracket or quote. */
const ENDS_SENTENCE = /[.!?:]["')\]]?$/;

/** Source section text as stored for audit, whitespace normalised (lines kept). */
export function normaliseSourceText(text: string): string {
  return text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}

function startsSegment(text: string, i: number): boolean {
  return i === 0 || text[i - 1] === '\n' || (text[i - 1] === ' ' && ENDS_SENTENCE.test(text.slice(0, i - 1)));
}

function endsSegment(text: string, end: number): boolean {
  return end === text.length || text[end] === '\n' || (text[end] === ' ' && ENDS_SENTENCE.test(text.slice(0, end)));
}

/** Where `piece` occurs in `text` as whole sentences/lines (line breaks read as spaces), as [start, end). */
function placesOf(text: string, piece: string): [number, number][] {
  const flat = text.replace(/\n/g, ' ');
  const out: [number, number][] = [];
  if (!piece) return out;
  for (let i = flat.indexOf(piece); i >= 0; i = flat.indexOf(piece, i + 1)) {
    const end = i + piece.length;
    if (startsSegment(text, i) && endsSegment(text, end)) out.push([i, end]);
  }
  return out;
}

/** Nothing but white space (or a line break) between the two offsets. */
const adjacent = (text: string, from: number, to: number) => text.slice(from, to).trim() === '';

/**
 * Why `quote` is not an honest cut of the (normalised) source `text`, or null when it is: every
 * piece is whole sentences/lines of the source, the pieces are in source order, and QUOTE_GAP
 * stands exactly where the source has words between two pieces.
 */
export function quoteProblem(quote: string, text: string): string | null {
  const pieces = quotePieces(quote);
  const places = pieces.map((p) => placesOf(text, p));
  const missing = pieces.findIndex((_p, i) => places[i]?.length === 0);
  if (missing >= 0) return `piece ${missing + 1} is not whole sentences of the source: "${pieces[missing]}"`;
  // Pieces are found in source order with words between each pair; a piece may occur more than once.
  const fits = (k: number, after: number): boolean =>
    k === pieces.length || (places[k] ?? []).some(([s, e]) => s >= after && (k === 0 || !adjacent(text, after, s)) && fits(k + 1, e));
  if (fits(0, 0)) return null;
  const inOrder = (k: number, after: number): boolean =>
    k === pieces.length || (places[k] ?? []).some(([s, e]) => s >= after && inOrder(k + 1, e));
  if (!inOrder(0, 0)) return 'pieces are not in the order of the source';
  return `"${QUOTE_GAP.trim()}" joins two pieces that are next to each other in the source (join them with a space)`;
}
