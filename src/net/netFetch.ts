/**
 * The only way this app sends a network request (constitution 1, defence in depth). Before
 * sending, it refuses any request whose URL path, query or fragment, header values or body contains
 * a forbidden term (a stored or quick-check medication name, registered by the medication stores),
 * case-insensitive, also after URL decoding, and blind to accents, hyphenated line breaks and
 * spacing (see `matchForm`). The scheme and host are not searched: hosts are fixed
 * constants in code, never user data, so a short saved name ("com", "nih") cannot block every
 * request to a domain. A provider that cannot know its terms (its storage is unreadable) returns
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

/** The current terms, lower case, or BLOCK_ALL_REQUESTS when any provider cannot know its own. */
function currentTerms(): string[] | typeof BLOCK_ALL_REQUESTS {
  const terms: string[] = [];
  for (const provider of providers) {
    const provided = provider();
    if (provided === BLOCK_ALL_REQUESTS) return BLOCK_ALL_REQUESTS;
    terms.push(...provided);
  }
  return terms.map(matchForm).filter((term) => term !== '');
}

/** Combining marks left by NFKD ("warfarín" → "warfarin"). */
const COMBINING_MARKS = /[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]/g;
/** A word broken across lines with a hyphen ("War-\nfarin"), as OCR returns it. */
const LINE_BREAK_HYPHEN = /-[ \t]*\r?\n\s*/g;

/**
 * The form texts and terms are compared in: NFKD with combining marks dropped, lower case,
 * hyphenated line breaks joined, every run of whitespace one space. Look-alike letters from other
 * scripts (Cyrillic "а") are deliberately not folded: they come from someone typing to evade the
 * check, not from a printed label or OCR, and the person's own list is what is being protected.
 */
function matchForm(text: string): string {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    // A JSON body carries line breaks as the two characters "\n".
    .replace(/\\[nrt]/g, '\n')
    .replace(LINE_BREAK_HYPHEN, '')
    .replace(/\s+/g, ' ')
    .trim();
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

const withoutSpaces = (text: string) => text.replace(/ /g, '');

/** A term is found as written, or with all spaces removed on both sides ("folic\nacid", "folic  acid", "folicacid"). */
function found(part: string, term: string): boolean {
  return part.includes(term) || withoutSpaces(part).includes(withoutSpaces(term));
}

/** The URL without its scheme and authority ("https://host:port"): path, query and fragment. */
function urlPart(url: string): string {
  return url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
}

/** True when the URL's path, query or fragment, a header value or the body contains a forbidden term. */
export function containsForbiddenTerm(url: string, request: NetRequest = {}): boolean {
  const terms = currentTerms();
  if (terms === BLOCK_ALL_REQUESTS) return true;
  if (terms.length === 0) return false;
  const parts = [urlPart(url), request.body ?? '', ...Object.values(request.headers ?? {})].flatMap(searchableForms);
  return parts.some((part) => terms.some((term) => found(part, term)));
}

/**
 * Sends the request, or throws NetError without sending it: ERR_TERMS_UNKNOWN while the
 * medication list can't be read, ERR_FORBIDDEN_TERM when the request carries a saved name. The
 * message never names the term, so it is safe to log.
 */
export async function netFetch(url: string, request: NetRequest = {}): Promise<Response> {
  if (currentTerms() === BLOCK_ALL_REQUESTS) {
    throw new NetError(
      'ERR_TERMS_UNKNOWN',
      "Request not sent: your saved medications can't be read right now, so nothing is sent until they can.",
    );
  }
  if (containsForbiddenTerm(url, request)) {
    throw new NetError(
      'ERR_FORBIDDEN_TERM',
      'Request not sent: it contained a name from your medication list, which never leaves this phone.',
    );
  }
  return fetch(url, request);
}
