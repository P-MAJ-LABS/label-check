/**
 * The cited rule table and the matcher (constitution 2: flags come only from this table).
 * Pure code: this module never reaches the network, AI, Firebase, DSLD, OCR or extraction
 * (tests/module-seals.test.ts).
 */
import type { CheckResult, StoredMedication } from '../types';
import { matchInteractions } from './match';
import { getRuleTable } from './table';

export { getRuleTable, getVocabulary, normaliseLabelIngredient } from './table';
export { buildVocabulary, normaliseIngredient, vocabularyKey, type SupplementEntry, type Vocabulary } from './vocabulary';
export { validateRuleTable, type RuleTable, type RuleTableValidation } from './validate';
export { matchInteractions } from './match';
export { drugKey, SALT_WORDS } from './drugNames';

/** Checks label ingredients against the medications with the bundled table. */
export function checkIngredients(labelIngredients: readonly string[], medications: readonly StoredMedication[]): CheckResult {
  return matchInteractions(labelIngredients, medications, getRuleTable());
}
