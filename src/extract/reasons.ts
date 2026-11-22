/**
 * The words for why label reading fell back (constitution 6: plain sentences the person can act
 * on). Each failed step gives a clause; the reason is the clauses, then where the reading ran:
 * "The on-device model isn't available on this phone, so the label was read in Google's cloud."
 */
import { AiError, type AiTarget, type ModelStatus } from '../ai';

/** Why the on-device step did not run, from the model's status. */
export function statusClause(status: Exclude<ModelStatus, 'ready'> | 'unknown'): string {
  switch (status) {
    case 'unavailable':
      return "the on-device model isn't available on this phone";
    case 'downloadable':
      return "the on-device model hasn't been downloaded yet (you can download it in Settings)";
    case 'downloading':
      return 'the on-device model is still downloading';
    case 'unknown':
      return "the app couldn't tell whether the on-device model is ready";
  }
}

export const CLOUD_OFF_CLAUSE = "reading labels in Google's cloud is turned off";

/** Why one AI step failed. An answer the app could not read has no error (`error` undefined). */
export function failureClause(target: AiTarget, error: AiError | undefined): string {
  switch (error?.code) {
    case 'ERR_PROMPT_REFUSED':
      return 'the label text includes a name from your medication list, which never leaves this phone';
    case 'ERR_FIREBASE_OFF':
      return "this copy of the app isn't connected to Google's AI service";
    case 'ERR_ON_DEVICE_UNAVAILABLE':
      return "the on-device model isn't available on this phone";
    case undefined:
      return target === 'on-device'
        ? "the on-device model's answer couldn't be used"
        : "the answer from Google's cloud couldn't be used";
    default:
      return target === 'on-device'
        ? "the on-device model couldn't read this label"
        : "the label couldn't be read in Google's cloud (check your connection)";
  }
}

export const READ_IN_CLOUD = "the label was read in Google's cloud";
export const READ_BY_TEXT_SEARCH = 'the ingredients were found by text search (no AI)';

/** "A, and B, so <outcome>." with repeated clauses said once; null when nothing fell back. */
export function fallbackReason(clauses: readonly string[], outcome: string): string | null {
  const unique = [...new Set(clauses)];
  if (unique.length === 0) return null;
  const sentence = `${unique.join(', and ')}, so ${outcome}.`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/** The AiError a step rejected with, so its code picks the words; anything else counts as a failed call. */
export function asAiError(error: unknown): AiError {
  return error instanceof AiError ? error : new AiError('ERR_GENERATE_FAILED', String(error));
}
