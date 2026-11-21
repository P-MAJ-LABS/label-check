/**
 * A build that is configured wrongly (a release build in twin mode, an unknown mode, a production
 * web build without its App Check key, a partial web config). Startup stops and shows this
 * message: the app never runs half-configured.
 */
export class StartupError extends Error {
  override name = 'StartupError';
}

/** A readable message from anything a promise can reject with. Never throws. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    // JSON.stringify throws on cycles and BigInt; String() does not.
    return String(error);
  }
}
