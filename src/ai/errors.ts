/**
 * AI errors (constitution 6: errors reach the person as plain words they can act on). Every
 * rejection from the adapter is an `AiError`: `code` says which case it is, `message` is a sentence
 * the UI can show, `detail` is the SDK's own text for logs only (it never holds prompt text).
 */

/**
 * The twin contract's codes (twins/ai.md), which are also modules/label-ai's, plus the adapter's
 * own: ERR_STATUS_FAILED / ERR_DOWNLOAD_FAILED (model management), ERR_PROMPT_REFUSED and
 * ERR_MEDS_UNREADABLE (privacy guard: a saved name in the prompt, or a saved list it can't read), ERR_WRONG_TARGET (the SDK reported another inference source), ERR_FIREBASE_OFF (no
 * Firebase project in this build, or App Check not installed).
 */
export const AI_ERROR_CODES = [
  'ERR_ON_DEVICE_UNAVAILABLE',
  'ERR_ON_DEVICE_REJECTED',
  'ERR_GENERATE_FAILED',
  'ERR_EMPTY_ANSWER',
  'ERR_STATUS_FAILED',
  'ERR_DOWNLOAD_FAILED',
  'ERR_PROMPT_REFUSED',
  'ERR_MEDS_UNREADABLE',
  'ERR_WRONG_TARGET',
  'ERR_FIREBASE_OFF',
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

const MESSAGES: Record<AiErrorCode, string> = {
  ERR_ON_DEVICE_UNAVAILABLE: "The on-device model isn't available on this phone.",
  ERR_ON_DEVICE_REJECTED: "The on-device model couldn't read this label.",
  ERR_GENERATE_FAILED: "The AI couldn't read this label. Check your connection and try again.",
  ERR_EMPTY_ANSWER: 'The AI gave an empty answer.',
  ERR_STATUS_FAILED: "The app couldn't find out whether the on-device model is ready. Try again later.",
  ERR_DOWNLOAD_FAILED: "The on-device model didn't finish downloading. Check your connection and try again.",
  ERR_PROMPT_REFUSED:
    'The label text includes a name from your medication list, which never leaves this phone, so it was not sent to the AI.',
  ERR_MEDS_UNREADABLE: "Your saved medications can't be read on this phone right now, so nothing was sent to the AI.",
  ERR_WRONG_TARGET: 'The AI answered from somewhere other than where it was asked to run, so its answer was not used.',
  ERR_FIREBASE_OFF: "This copy of the app isn't connected to Google's AI service.",
};

/** The sentence for a code, for a screen that must say it without an `AiError` in hand. */
export function aiErrorMessage(code: AiErrorCode): string {
  return MESSAGES[code];
}

export class AiError extends Error {
  override name = 'AiError';
  constructor(
    readonly code: AiErrorCode,
    /** Logs only. Never includes prompt or label text. */
    readonly detail?: string,
  ) {
    super(MESSAGES[code]);
  }
}

const isAiErrorCode = (value: string): value is AiErrorCode => (AI_ERROR_CODES as readonly string[]).includes(value);

/** Expo rejects a native promise with a CodedException; its `code` is the Kotlin Contract code. */
export function codeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return undefined;
}

/** An `AiError` from anything a backend call rejected with; unknown codes become `fallback`. */
export function toAiError(error: unknown, fallback: AiErrorCode): AiError {
  if (error instanceof AiError) return error;
  const code = codeOf(error);
  const detail = error instanceof Error ? error.message : String(error);
  return new AiError(code !== undefined && isAiErrorCode(code) ? code : fallback, code ? `${code}: ${detail}` : detail);
}
