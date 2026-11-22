/**
 * My medications (spec/product.md done-list 2, flow 2): the offline name search over the bundled
 * RxNorm lexicon (`lexicon.ts`) and the saved medication list (`storeCore.ts` over the platform
 * pair `store.native.ts` SQLite / `store.web.ts` localStorage). Saved names are forbidden network
 * terms from the moment the store opens (constitution 1).
 */
export { DEFAULT_SUGGESTION_LIMIT, lexiconLabel, type LexiconSuggestion, searchLexicon } from './lexicon';
export {
  type AddResult,
  canSaveUnrecognised,
  medicationStore,
  type MedicationsSnapshot,
  type MedicationStore,
  medicationTerms,
  useMedications,
} from './storeCore';
export { logMedsError } from './storeTypes';
