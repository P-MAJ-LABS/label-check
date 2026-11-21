/**
 * The only way this app sends a network request (constitution 1, defence in depth). Before
 * sending, it refuses any request whose URL, header values or body contains a forbidden term (a
 * stored or quick-check medication name, registered by the medication stores), case-insensitive,
 * also after URL decoding. A refused request is never sent. ESLint forbids calling `fetch`
 * anywhere outside src/net.
 */

/** A function that returns the terms no request may contain right now (e.g. current medication names). */
export type ForbiddenTermsProvider = () => readonly string[];

export type NetErrorCode = 'ERR_FORBIDDEN_TERM';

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

function currentTerms(): string[] {
  return [...providers]
    .flatMap((provider) => provider())
    .map((term) => term.trim().toLowerCase())
    .filter((term) => term !== '');
}

/** `text` plus its URL-decoded form (`+` as a space), lower case. Malformed escapes keep only the raw text. */
function searchableForms(text: string): string[] {
  const lower = text.toLowerCase();
  try {
    return [lower, decodeURIComponent(lower.replace(/\+/g, ' '))];
  } catch (error) {
    if (error instanceof URIError) return [lower];
    throw error;
  }
}

/** True when any part of the request contains a forbidden term. */
export function containsForbiddenTerm(url: string, request: NetRequest = {}): boolean {
  const terms = currentTerms();
  if (terms.length === 0) return false;
  const parts = [url, request.body ?? '', ...Object.values(request.headers ?? {})].flatMap(searchableForms);
  return parts.some((part) => terms.some((term) => part.includes(term)));
}

/**
 * Sends the request, or throws NetError ERR_FORBIDDEN_TERM without sending it. The message never
 * names the term, so it is safe to log.
 */
export async function netFetch(url: string, request: NetRequest = {}): Promise<Response> {
  if (containsForbiddenTerm(url, request)) {
    throw new NetError(
      'ERR_FORBIDDEN_TERM',
      'Request not sent: it contained a name from your medication list, which never leaves this phone.',
    );
  }
  return fetch(url, request);
}
