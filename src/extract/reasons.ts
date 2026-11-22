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
export const CLOUD_DECLINED_CLAUSE = "you chose not to send the label to Google's cloud";

/** A step that failed without an AiError: see `failureClause`. */
export type StepFailure = 'unusable' | 'ungrounded' | 'no-ingredients' | 'timed-out';

const ON_DEVICE_FAILURES: Record<StepFailure, string> = {
  unusable: "the on-device model's answer couldn't be used",
  ungrounded: "the on-device model listed names that aren't on the label",
  'no-ingredients': 'the on-device model found no ingredients in the text',
  'timed-out': 'the on-device model took too long to read this label',
};
const CLOUD_FAILURES: Record<StepFailure, string> = {
  unusable: "the answer from Google's cloud couldn't be used",
  ungrounded: "Google's cloud listed names that aren't on the label",
  'no-ingredients': "Google's cloud found no ingredients in the text",
  'timed-out': "Google's cloud took too long to read this label",
};

/**
 * Why one AI step failed: its error, an answer that was not the JSON asked for (`unusable`), one
 * whose names are not on the label (`ungrounded`), one that listed no names (`no-ingredients`), or
 * no answer before the step's deadline (`timed-out`).
 */
export function failureClause(target: AiTarget, error: AiError | StepFailure): string {
  if (typeof error === 'string') return (target === 'on-device' ? ON_DEVICE_FAILURES : CLOUD_FAILURES)[error];
  switch (error.code) {
    case 'ERR_PROMPT_REFUSED':
      return 'the label text includes a name from your medication list, which never leaves this phone';
    case 'ERR_MEDS_UNREADABLE':
      return "your saved medications can't be read on this phone right now, and nothing is sent to the AI until they can";
    case 'ERR_FIREBASE_OFF':
      return "this copy of the app isn't connected to Google's AI service";
    case 'ERR_ON_DEVICE_UNAVAILABLE':
      return "the on-device model isn't available on this phone";
    default:
      return target === 'on-device'
        ? "the on-device model couldn't read this label"
        : "the label couldn't be read in Google's cloud (check your connection)";
  }
}

/** When the on-device model read only the first part of a long label (the whole label was still scanned). */
export function truncatedNote(maxChars: number): string {
  return (
    `The label was too long for the on-device model, so it read the first ${String(maxChars).replace(/\B(?=(\d{3})+$)/g, ',')} ` +
    'characters on this phone; the whole label was also searched for known supplement names (no AI).'
  );
}

export const READ_IN_CLOUD ="the label was read in Google's cloud";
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
