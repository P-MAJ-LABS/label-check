/**
 * The deterministic label splitter (spec/architecture.md "Pipeline": the no-AI path, and what the
 * AI twin answers with). Label text in, ingredient names as written out: amounts, units and %DV
 * stripped, label headers dropped ("Other ingredients:" itself is dropped, what follows is kept),
 * duplicates removed. It does not decide what an ingredient is: names are normalised against the
 * rule table's vocabulary by src/rules, and anything that does not normalise stays as written.
 */

/**
 * Amounts: "120 mcg", "1,000 IU", "2.5 mg", "400 mcg DFE", "50%", "10 billion CFU". Replaced before
 * splitting so the comma in "1,000" never splits a name. Not preceded by a letter or digit, so
 * "B12" and "omega-3" survive.
 */
const AMOUNT =
  /(?<![a-z0-9])\d[\d,.]*\s*(?:(?:billion|million)\s*)?(?:mcg|mg|µg|μg|ug|g|kg|iu|ml|cfu|%)(?:\s+(?:dfe|rae|ne|ate))?(?![a-z])/gi;
/** Footnote marks: *, dagger, double dagger. */
const FOOTNOTE = /[*†‡]+/g;
/** "%DV", "% Daily Value", "Daily Value", a bare "DV". */
const DAILY_VALUE = /%\s*(?:dv|daily\s+values?)\b|\bdaily\s+values?\b|\bdv\b/gi;
/**
 * Stands where an amount or a footnote mark was. An amount ends an ingredient on a label printed as
 * one line ("St. John's Wort 300 mg† Ginkgo 60 mg†"), so outside brackets it separates; inside
 * brackets ("(as cholecalciferol 25 mcg)") it is a space.
 */
const BREAK = '\u0001';
/** A word broken across lines with a hyphen ("Vita-\nmin K"), as printed or OCR'd labels have them. */
const LINE_BREAK_HYPHEN = /([a-z])-[ \t]*\r?\n[ \t]*([a-z])/gi;

/** Headers removed from the start of a piece; whatever follows them is kept. */
const LEADING_HEADERS = [
  'supplement facts',
  'nutrition facts',
  'other ingredients',
  'inactive ingredients',
  'ingredients',
  'amount per serving',
  'proprietary blend',
  'contains',
];
/** Pieces that are label furniture, not ingredients, dropped whole ("Serving size 2 capsules"). */
const DROPPED = /^(?:serving size|servings per container|servings?|per serving|calories|not established)\b/i;
/** "2 capsules", "1 tablet", "60": what is left of a serving line after its header. */
const SERVING_COUNT = /^\d+\s*(?:tablets?|capsules?|caplets?|softgels?|gummies|gummy|scoops?|packets?|drops?|servings?)?$/i;
/** Words a period follows without ending the piece: "St. John's wort", "Vit. C". */
const ABBREVIATION = /(?:^|[^a-z])(?:st|vit|no|sp|spp)$/i;

/**
 * The text with every amount ("100 mcg", "1,000 IU", "50%") replaced by a space, so a comparison
 * form never reads "Vitamin K 100 mcg" as "vitamin k100".
 */
export function stripAmounts(text: string): string {
  return text.replace(AMOUNT, ' ');
}

/** Joins words a label broke across lines with a hyphen: "Vita-\nmin K" → "Vitamin K". */
export function joinLineBreakHyphens(text: string): string {
  return text.replace(LINE_BREAK_HYPHEN, '$1$2');
}

function stripLeadingHeaders(piece: string): string {
  let rest = piece;
  for (let changed = true; changed; ) {
    changed = false;
    for (const header of LEADING_HEADERS) {
      if (rest.toLowerCase().startsWith(header) && !/[a-z]/i.test(rest.charAt(header.length))) {
        rest = rest.slice(header.length).replace(/^[\s:.\-–]+/, '');
        changed = true;
      }
    }
  }
  return rest;
}

/** Splits at commas, semicolons, colons, new lines, sentence periods and " and " / " & ", never inside brackets. */
function topLevelPieces(text: string): string[] {
  const pieces: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (ch === '(' || ch === '[') depth += 1;
    if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;
    if (ch === BREAK && depth > 0) {
      current += ' ';
      continue;
    }
    if (depth === 0) {
      const conjunction = /^\s+(?:and|&)\s+/i.exec(text.slice(i));
      const sentenceEnd = ch === '.' && /^(?:\s|$)/.test(text.slice(i + 1)) && !ABBREVIATION.test(current.trimEnd());
      if (`,;:\n${BREAK}`.includes(ch) || sentenceEnd || conjunction) {
        pieces.push(current);
        current = '';
        if (conjunction) i += conjunction[0].length - 1;
        continue;
      }
    }
    current += ch;
  }
  pieces.push(current);
  return pieces;
}

/** Tidies one piece: empty brackets left by stripped amounts, stray punctuation, extra spaces. */
function tidy(piece: string): string {
  return piece
    .replace(/[([]\s*[)\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/([([]) | ([)\]])/g, '$1$2')
    .replace(/^[\s\-–.,:;]+|[\s\-–,:;]+$/g, '')
    .replace(/\.$/, '')
    .trim();
}

/** Ingredient names as written on the label, in label order, without amounts, headers or duplicates. */
export function splitLabelText(labelText: string): string[] {
  const text = joinLineBreakHyphens(labelText.replace(/\r\n?/g, '\n'))
    .replace(AMOUNT, BREAK)
    .replace(FOOTNOTE, BREAK)
    .replace(DAILY_VALUE, ' ');
  const names: string[] = [];
  const seen = new Set<string>();
  for (const raw of topLevelPieces(text)) {
    const piece = tidy(stripLeadingHeaders(tidy(raw)));
    if (!/[a-z]/i.test(piece) || DROPPED.test(piece) || SERVING_COUNT.test(piece)) continue;
    const key = piece.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(piece);
  }
  return names;
}
