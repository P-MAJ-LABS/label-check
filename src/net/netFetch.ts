/**
 * The only way this app sends a network request (constitution 1, defence in depth). Before
 * sending, it refuses any request whose URL query or fragment, header values or body contains a
 * forbidden term (a stored or quick-check medication name, registered by the medication stores) as
 * a whole word, case-insensitive, also after URL decoding, and blind to accents, hyphenated line
 * breaks and spacing (see `matchForm` and `patternFor`). The scheme, host and path are not
 * searched: they are fixed constants in code, never user data, so a short saved name ("com",
 * "dsld", "label") cannot block every request to an endpoint. A provider that cannot know its terms (its storage is unreadable) returns
 * BLOCK_ALL_REQUESTS, and nothing is sent until it can. A refused request is never sent. ESLint
 * forbids calling `fetch` anywhere outside src/net.
 */

/** Returned by a provider that cannot say what its terms are: every request is refused (fail closed). */
export const BLOCK_ALL_REQUESTS: unique symbol = Symbol('block all requests');

/**
 * A function that returns the terms no request may contain right now (e.g. current medication
 * names), or BLOCK_ALL_REQUESTS when it cannot know them.
 */
export type ForbiddenTermsProvider = () => readonly string[] | typeof BLOCK_ALL_REQUESTS;

export type NetErrorCode = 'ERR_FORBIDDEN_TERM' | 'ERR_TERMS_UNKNOWN';

export class NetError extends Error {
  override name = 'NetError';
  constructor(
    readonly code: NetErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** What netFetch sends. Bodies are strings only, so every byte that leaves can be inspected. */
export type NetRequest = {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
};

const providers = new Set<ForbiddenTermsProvider>();

/** Adds a provider; returns the function that removes it. */
export function registerForbiddenTerms(provider: ForbiddenTermsProvider): () => void {
  providers.add(provider);
  return () => {
    providers.delete(provider);
  };
}

/** The current terms in term form, or BLOCK_ALL_REQUESTS when any provider cannot know its own. */
function currentTerms(): string[] | typeof BLOCK_ALL_REQUESTS {
  const terms: string[] = [];
  for (const provider of providers) {
    const provided = provider();
    if (provided === BLOCK_ALL_REQUESTS) return BLOCK_ALL_REQUESTS;
    terms.push(...provided);
  }
  return terms.map(termForm).filter((term) => term !== '');
}

/** Combining marks left by NFKD ("warfarín" → "warfarin"). */
const COMBINING_MARKS = /[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]/g;
/** A word broken across lines with a hyphen ("War-\nfarin"), as OCR returns it. */
const LINE_BREAK_HYPHEN = /-[ \t]*\r?\n\s*/g;

/**
 * The form texts are compared in: NFKD with combining marks dropped, lower case, hyphenated line
 * breaks joined, every run of whitespace one character (a line break when the run holds one, else
 * a space). Look-alike letters from other scripts (Cyrillic "а") are deliberately not folded: they
 * come from someone typing to evade the check, not from a printed label or OCR, and the person's
 * own list is what is being protected.
 */
function matchForm(text: string): string {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    // A JSON body carries line breaks as the two characters "\n".
    .replace(/\\[nrt]/g, '\n')
    .replace(LINE_BREAK_HYPHEN, '')
    .replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? '\n' : ' '))
    .trim();
}

/** A term in match form, with every whitespace a space (a term is one line). */
function termForm(term: string): string {
  return matchForm(term).replace(/\n/g, ' ');
}

/** `text` plus its URL-decoded form (`+` as a space), in match form. Malformed escapes keep only the raw text. */
function searchableForms(text: string): string[] {
  try {
    return [matchForm(text), matchForm(decodeURIComponent(text.replace(/\+/g, ' ')))];
  } catch (error) {
    if (error instanceof URIError) return [matchForm(text)];
    throw error;
  }
}

/** Escapes the pattern syntax characters (only these: with the `u` flag, escaping "-" or "/" is an error). */
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = new Map<string, RegExp>();

/**
 * How a term (in term form) is found in text (in match form): as a whole word, bounded on both
 * sides by the text's edge or a character that is neither a letter nor a digit, so "ery" is not
 * found in "every", nor "iron" in "irony". A line break may fall between any two of its
 * characters (OCR breaks a word across lines without a hyphen); a term of several words may also
 * lose or gain a space anywhere ("folic\nacid", "folic  acid", "folicacid"), a one-word term never
 * ("a rid" is not "arid").
 */
function patternFor(term: string): RegExp {
  let pattern = patterns.get(term);
  if (pattern === undefined) {
    const gap = term.includes(' ') ? '\\s?' : '\\n?';
    const body = [...term.replace(/ /g, '')].map(escapeRegExp).join(gap);
    pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'u');
    patterns.set(term, pattern);
  }
  return pattern;
}

/** True when any term (in term form) is found in any of the texts' searchable forms. */
function anyFound(texts: readonly string[], terms: readonly string[]): boolean {
  const parts = texts.flatMap(searchableForms);
  return terms.some((term) => parts.some((part) => patternFor(term).test(part)));
}

/**
 * The terms found in `text`, compared exactly as `netFetch` compares a request (see `patternFor`
 * and `matchForm`). For checking fixed text against a list of names (src/extract's tests scan the
 * AI instruction against the whole medication lexicon).
 */
export function termsIn(text: string, terms: readonly string[]): string[] {
  return terms.filter((term) => {
    const form = termForm(term);
    return form !== '' && anyFound([text], [form]);
  });
}

/**
 * The URL's query and fragment. The scheme, host and path are not searched: they are constants in
 * code (a DSLD label id in a path is digits), never user data, so a saved name such as "dsld" or
 * "label" cannot block a fixed endpoint.
 */
function urlPart(url: string): string {
  const start = url.search(/[?#]/);
  return start === -1 ? '' : url.slice(start);
}

/**
 * Why this request may not be sent, or null when it may: ERR_TERMS_UNKNOWN while a provider cannot
 * know its terms (fail closed), ERR_FORBIDDEN_TERM when the URL's query or fragment, a header value
 * or the body contains a forbidden term.
 */
export function refusalFor(url: string, request: NetRequest = {}): NetErrorCode | null {
  const terms = currentTerms();
  if (terms === BLOCK_ALL_REQUESTS) return 'ERR_TERMS_UNKNOWN';
  const texts = [urlPart(url), request.body ?? '', ...Object.values(request.headers ?? {})];
  return terms.length > 0 && anyFound(texts, terms) ? 'ERR_FORBIDDEN_TERM' : null;
}

/** True when the request may not be sent (`refusalFor` says why). */
export function containsForbiddenTerm(url: string, request: NetRequest = {}): boolean {
  return refusalFor(url, request) !== null;
}

/** Each refusal's sentence. It never names the term, so it is safe to log. */
const REFUSED: Record<NetErrorCode, string> = {
  ERR_TERMS_UNKNOWN: "Request not sent: your saved medications can't be read right now, so nothing is sent until they can.",
  ERR_FORBIDDEN_TERM: 'Request not sent: it contained a name from your medication list, which never leaves this phone.',
};

/**
 * Sends the request, or throws NetError without sending it: ERR_TERMS_UNKNOWN while the
 * medication list can't be read, ERR_FORBIDDEN_TERM when the request carries a saved name.
 */
export async function netFetch(url: string, request: NetRequest = {}): Promise<Response> {
  const refusal = refusalFor(url, request);
  if (refusal !== null) throw new NetError(refusal, REFUSED[refusal]);
  return fetch(url, request);
}
