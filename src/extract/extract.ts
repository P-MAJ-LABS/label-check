/**
 * Label text → ingredient names (spec/architecture.md "Pipeline" steps 1-2; product.md flow 5).
 * Route: (1) on device when the model is ready; (2) otherwise, or when that fails, the cloud, only
 * when Remote Config `cloud_fallback_enabled`; (3) otherwise, or when the cloud fails, the
 * deterministic splitter (`text-search`). AI failure never throws: the result says where it ran
 * and, when it fell back, why. `ranOn` is what the adapter reported, never the target asked for.
 */
import { ai, type AiAdapter, type AiTarget } from '../ai';
import { getConfig } from '../firebase';
import { splitLabelText } from '../ingredients';
import { getVocabulary, normaliseLabelIngredient } from '../rules';
import type { Extraction, RanOn } from '../types';
import { buildSystemInstruction, parseIngredientAnswer } from './prompt';
import {
  asAiError,
  CLOUD_OFF_CLAUSE,
  fallbackReason,
  failureClause,
  READ_BY_TEXT_SEARCH,
  READ_IN_CLOUD,
  statusClause,
} from './reasons';

type Step = { ok: true; names: string[]; ranOn: AiTarget } | { ok: false; clause: string };

/** One AI call; any failure, including an answer that is not the JSON asked for, is a clause. */
async function attempt(adapter: AiAdapter, target: AiTarget, system: string, prompt: string): Promise<Step> {
  try {
    const result = await adapter.generate({ target, system, prompt });
    const names = parseIngredientAnswer(result.text);
    if (names !== null) return { ok: true, names, ranOn: result.ranOn };
    console.warn(`Label reading: the ${target} answer was not the JSON asked for; falling back.`);
    return { ok: false, clause: failureClause(target, undefined) };
  } catch (error) {
    const aiError = asAiError(error);
    // The detail is the SDK's own text; it never contains the prompt.
    console.warn(`Label reading: ${target} failed (${aiError.code}); falling back.`, aiError.detail ?? '');
    return { ok: false, clause: failureClause(target, aiError) };
  }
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

/** Normalises each name with the rule table's vocabulary; names that don't normalise stay as written. */
function sortNames(names: readonly string[], ranOn: RanOn, reason: string | null): Extraction {
  const ingredients: string[] = [];
  const recognised: string[] = [];
  const unrecognised: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const canonical = normaliseLabelIngredient(name);
    const shown = canonical ?? name.trim();
    if (shown === '' || seen.has(shown.toLowerCase())) continue;
    seen.add(shown.toLowerCase());
    ingredients.push(shown);
    (canonical === null ? unrecognised : recognised).push(shown);
  }
  return { ingredients, recognised, unrecognised, ranOn, fallbackReason: reason };
}

/** Reads label text into ingredient names. Never rejects for an AI failure. */
export async function extractIngredients(labelText: string, adapter: AiAdapter = ai): Promise<Extraction> {
  const text = labelText.trim();
  if (text === '') return sortNames([], 'text-search', null);
  const config = getConfig();
  const system = buildSystemInstruction(getVocabulary());
  const clauses: string[] = [];

  const skipped = await onDeviceSkipped(adapter);
  if (skipped === null) {
    const onDevice = await attempt(adapter, 'on-device', system, text.slice(0, config.ondevice_max_chars));
    if (onDevice.ok) return sortNames(onDevice.names, onDevice.ranOn, null);
    clauses.push(onDevice.clause);
  } else {
    clauses.push(skipped);
  }

  if (config.cloud_fallback_enabled) {
    const cloud = await attempt(adapter, 'cloud', system, text);
    if (cloud.ok) return sortNames(cloud.names, cloud.ranOn, fallbackReason(clauses, READ_IN_CLOUD));
    clauses.push(cloud.clause);
  } else {
    clauses.push(CLOUD_OFF_CLAUSE);
  }

  return sortNames(splitLabelText(text), 'text-search', fallbackReason(clauses, READ_BY_TEXT_SEARCH));
}
