/**
 * The bundled rule table (data/interactions.json), validated once on first use. A table that fails
 * validation is a build defect, not a runtime condition: `npm run check` (check:rules and this
 * module's tests) fails first, and the app refuses to show flags from it rather than guess.
 */
import bundled from '../../data/interactions.json';
import { validateRuleTable, type RuleTable } from './validate';
import { buildVocabulary, normaliseIngredient, type Vocabulary } from './vocabulary';

let table: RuleTable | null = null;
let vocabulary: Vocabulary | null = null;

/** The bundled table. Throws if the shipped JSON is invalid (caught by the tests before release). */
export function getRuleTable(): RuleTable {
  if (table) return table;
  const result = validateRuleTable(bundled);
  if (!result.ok) throw new Error(`data/interactions.json is invalid:\n${result.errors.join('\n')}`);
  table = result.table;
  return table;
}

/** Canonical supplement names and synonyms of the bundled table. */
export function getVocabulary(): Vocabulary {
  vocabulary ??= buildVocabulary(getRuleTable().rules);
  return vocabulary;
}

/** The canonical supplement a label ingredient names in the bundled table, or null. */
export function normaliseLabelIngredient(label: string): string | null {
  return normaliseIngredient(label, getVocabulary());
}
