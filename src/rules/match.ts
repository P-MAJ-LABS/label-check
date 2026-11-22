/**
 * The matcher (spec/architecture.md "Pipeline" step 3): label ingredients × stored medications →
 * flags, using only the rule table. Pure: no AI, no network, no storage. A flag exists only when a
 * rule names both the label ingredient's supplement and one of the medication's RxNorm ingredients.
 */
import type { CheckFlag, CheckResult, InteractionRule, StoredMedication } from '../types';
import { drugKey } from './drugNames';
import type { RuleTable } from './validate';
import { buildVocabulary, normaliseIngredient, type Vocabulary } from './vocabulary';

const vocabularies = new WeakMap<RuleTable, Vocabulary>();

function vocabularyOf(table: RuleTable): Vocabulary {
  let v = vocabularies.get(table);
  if (!v) {
    v = buildVocabulary(table.rules);
    vocabularies.set(table, v);
  }
  return v;
}

type Recognised = { label: string; supplement: string };

/** Splits label strings into recognised (first label per supplement kept) and unrecognised. */
function sortIngredients(labels: readonly string[], vocabulary: Vocabulary) {
  const recognised: Recognised[] = [];
  const unrecognised: string[] = [];
  const seen = new Set<string>();
  for (const raw of labels) {
    const label = raw.trim();
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    const supplement = normaliseIngredient(label, vocabulary);
    if (supplement === null) unrecognised.push(label);
    else recognised.push({ label, supplement });
  }
  return { recognised, unrecognised };
}

function byMedicationThenSupplement(a: CheckFlag, b: CheckFlag): number {
  const name = a.medicationName.localeCompare(b.medicationName, 'en', { sensitivity: 'base' });
  if (name !== 0) return name;
  if (a.medicationId !== b.medicationId) return a.medicationId < b.medicationId ? -1 : 1;
  const supplement = a.supplement.localeCompare(b.supplement, 'en');
  if (supplement !== 0) return supplement;
  return a.rule.id < b.rule.id ? -1 : a.rule.id > b.rule.id ? 1 : 0;
}

function flagsFor(med: StoredMedication, found: Recognised[], rules: readonly InteractionRule[]): CheckFlag[] {
  const flags: CheckFlag[] = [];
  // Salt-insensitive: a rule's "lithium" matches a stored "lithium carbonate" (drugNames.ts).
  const ingredients = new Map(med.ingredients.map((i) => [drugKey(i), i] as const));
  const flagged = new Set<string>();
  for (const { label, supplement } of found) {
    for (const rule of rules) {
      if (rule.supplement !== supplement || flagged.has(rule.id)) continue;
      const named = rule.drugIngredients.find((d) => ingredients.has(drugKey(d)));
      const drugIngredient = named === undefined ? undefined : ingredients.get(drugKey(named));
      if (drugIngredient === undefined) continue;
      flagged.add(rule.id);
      flags.push({ rule, labelIngredient: label, supplement, medicationId: med.id, medicationName: med.displayName, drugIngredient });
    }
  }
  return flags;
}

/**
 * Checks label ingredients (as read from the label, or already canonical) against the medications.
 * Flags are ordered by medication display name, then supplement. Medications without RxNorm
 * ingredients are listed in `notChecked`, never silently treated as having no interactions.
 */
export function matchInteractions(
  labelIngredients: readonly string[],
  medications: readonly StoredMedication[],
  table: RuleTable,
): CheckResult {
  const { recognised, unrecognised } = sortIngredients(labelIngredients, vocabularyOf(table));
  const flags: CheckFlag[] = [];
  const notChecked: CheckResult['notChecked'] = [];
  for (const med of medications) {
    if (med.ingredients.length === 0) notChecked.push({ medicationId: med.id, medicationName: med.displayName });
    else flags.push(...flagsFor(med, recognised, table.rules));
  }
  return { flags: flags.sort(byMedicationThenSupplement), recognised: recognised.map((r) => r.label), unrecognised, notChecked };
}
