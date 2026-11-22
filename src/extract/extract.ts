/**
 * Label text → ingredient names (spec/architecture.md "Pipeline" steps 1-2; product.md flow 5).
 * Route: (1) on device when the model is ready; (2) otherwise, or when that fails, the cloud, only
 * when Remote Config `cloud_fallback_enabled` and the text may be sent (`CloudUse`: a photo's text
 * is sent only after the person has seen it); (3) otherwise, or when the cloud fails, the
 * deterministic splitter (`text-search`). AI failure never throws: the result says where it ran
 * and, when it fell back, why. `ranOn` is what the adapter reported, never the target asked for.
 *
 * Whatever path ran, the model can neither add nor hide a supplement: names it returns that are not
 * on the label are dropped (grounding.ts), and every vocabulary term in the full label text is
 * added by a deterministic scan.
 */
import { ai, type AiAdapter, type AiTarget } from '../ai';
import { getConfig } from '../firebase';
import { splitLabelText } from '../ingredients';
import { getVocabulary, normaliseLabelIngredient } from '../rules';
import type { Extraction, RanOn } from '../types';
import { isGrounded, labelKey, vocabularyHits } from './grounding';
import { parseIngredientAnswer, SYSTEM_INSTRUCTION } from './prompt';
import {
  asAiError,
  CLOUD_DECLINED_CLAUSE,
  CLOUD_OFF_CLAUSE,
  fallbackReason,
  failureClause,
  READ_BY_TEXT_SEARCH,
  READ_IN_CLOUD,
  statusClause,
  truncatedNote,
} from './reasons';

type Step = { ok: true; names: string[]; ranOn: AiTarget; ungrounded: number } | { ok: false; clause: string; ungrounded: number };

/**
 * One AI call. Any failure is a clause: an error, an answer that is not the JSON asked for, or one
 * with no name on the label (`label` is the full label in comparison form).
 */
async function attempt(adapter: AiAdapter, target: AiTarget, prompt: string, label: string): Promise<Step> {
  let text: string;
  let ranOn: AiTarget;
  try {
    ({ text, ranOn } = await adapter.generate({ target, system: SYSTEM_INSTRUCTION, prompt }));
  } catch (error) {
    const aiError = asAiError(error);
    // The detail is the SDK's own text; it never contains the prompt.
    console.warn(`Label reading: ${target} failed (${aiError.code}); falling back.`, aiError.detail ?? '');
    return { ok: false, clause: failureClause(target, aiError), ungrounded: 0 };
  }
  const names = parseIngredientAnswer(text);
  if (names === null) {
    console.warn(`Label reading: the ${target} answer was not the JSON asked for; falling back.`);
    return { ok: false, clause: failureClause(target, 'unusable'), ungrounded: 0 };
  }
  const grounded = names.filter((name) => isGrounded(name, label));
  const ungrounded = names.length - grounded.length;
  if (ungrounded > 0) console.warn(`Label reading: dropped ${ungrounded} ${target} name(s) not on the label.`);
  if (grounded.length === 0) return { ok: false, clause: failureClause(target, 'ungrounded'), ungrounded };
  return { ok: true, names: grounded, ranOn, ungrounded };
}

/** Why on-device was skipped, or null when the model is ready. */
async function onDeviceSkipped(adapter: AiAdapter): Promise<string | null> {
  try {
    const status = await adapter.status();
    return status === 'ready' ? null : statusClause(status);
  } catch (error) {
    console.warn('Label reading: on-device status failed; skipping on-device.', asAiError(error).detail ?? '');
    return statusClause('unknown');
  }
}

type Outcome = { names: string[]; ranOn: RanOn; reason: string | null; ungrounded: number };

/**
 * Normalises each name with the rule table's vocabulary (names that don't normalise stay as
 * written), then adds what the vocabulary scan found that the names did not.
 */
function result({ names, ranOn, reason, ungrounded }: Outcome, label: string): Extraction {
  const ingredients: string[] = [];
  const recognised: string[] = [];
  const unrecognised: string[] = [];
  const seen = new Set<string>();
  const add = (shown: string, isKnown: boolean) => {
    if (shown === '' || seen.has(shown.toLowerCase())) return false;
    seen.add(shown.toLowerCase());
    ingredients.push(shown);
    (isKnown ? recognised : unrecognised).push(shown);
    return true;
  };
  for (const name of names) {
    const canonical = normaliseLabelIngredient(name);
    add(canonical ?? name.trim(), canonical !== null);
  }
  const foundByTextSearch = vocabularyHits(label, getVocabulary()).filter((supplement) => add(supplement, true));
  return { ingredients, recognised, unrecognised, foundByTextSearch, ungrounded, ranOn, fallbackReason: reason };
}

/**
 * Whether the cloud step may send the label text.
 * - `allowed`: the person wrote the text (typed), or has agreed to send it: the cloud step runs.
 * - `ask`: the text came from somewhere the person has not read (a photo, which can carry a patient
 *   name): when the reading would reach the cloud step, nothing is sent and the answer is
 *   `CloudConsentNeeded` with the exact text the cloud would receive. Calling again with `allowed`
 *   and that text sends it; with `declined`, the reading ends in text search.
 * - `declined`: the person chose not to send it: no cloud step, text search says why.
 * The privacy guard (src/ai) applies to the cloud step whatever this says.
 */
export type CloudUse = 'allowed' | 'ask' | 'declined';

export type ExtractOptions = { cloud?: CloudUse; adapter?: AiAdapter };

/** The reading stopped before the cloud: `labelText` is exactly what the cloud step would send. */
export type CloudConsentNeeded = { needsCloudConsent: true; labelText: string };

export function needsCloudConsent(answer: Extraction | CloudConsentNeeded): answer is CloudConsentNeeded {
  return 'needsCloudConsent' in answer;
}

/**
 * Reads label text into ingredient names. Never rejects for an AI failure. With `cloud: 'ask'`
 * it may stop before the cloud step instead (`CloudConsentNeeded`); otherwise it always reads.
 */
export function extractIngredients(labelText: string, options: ExtractOptions & { cloud: 'ask' }): Promise<Extraction | CloudConsentNeeded>;
export function extractIngredients(labelText: string, options?: ExtractOptions & { cloud?: 'allowed' | 'declined' }): Promise<Extraction>;
export function extractIngredients(labelText: string, options?: ExtractOptions): Promise<Extraction | CloudConsentNeeded>;
export async function extractIngredients(
  labelText: string,
  { cloud: cloudUse = 'allowed', adapter = ai }: ExtractOptions = {},
): Promise<Extraction | CloudConsentNeeded> {
  const text = labelText.trim();
  const label = labelKey(text);
  if (text === '') return result({ names: [], ranOn: 'text-search', reason: null, ungrounded: 0 }, label);
  const config = getConfig();
  const clauses: string[] = [];
  let ungrounded = 0;

  const skipped = await onDeviceSkipped(adapter);
  if (skipped === null) {
    const cut = text.length > config.ondevice_max_chars;
    const onDevice = await attempt(adapter, 'on-device', text.slice(0, config.ondevice_max_chars), label);
    ungrounded += onDevice.ungrounded;
    if (onDevice.ok) {
      const reason = cut ? truncatedNote(config.ondevice_max_chars) : null;
      return result({ names: onDevice.names, ranOn: onDevice.ranOn, reason, ungrounded }, label);
    }
    clauses.push(onDevice.clause);
  } else {
    clauses.push(skipped);
  }

  if (config.cloud_fallback_enabled && cloudUse === 'ask') {
    // Nothing has left the phone: the person sees this text and decides.
    return { needsCloudConsent: true, labelText: text };
  }
  if (config.cloud_fallback_enabled && cloudUse === 'declined') {
    clauses.push(CLOUD_DECLINED_CLAUSE);
  } else if (config.cloud_fallback_enabled) {
    const cloud = await attempt(adapter, 'cloud', text, label);
    ungrounded += cloud.ungrounded;
    if (cloud.ok) {
      return result({ names: cloud.names, ranOn: cloud.ranOn, reason: fallbackReason(clauses, READ_IN_CLOUD), ungrounded }, label);
    }
    clauses.push(cloud.clause);
  } else {
    clauses.push(CLOUD_OFF_CLAUSE);
  }

  const reason = fallbackReason(clauses, READ_BY_TEXT_SEARCH);
  return result({ names: splitLabelText(text), ranOn: 'text-search', reason, ungrounded }, label);
}
