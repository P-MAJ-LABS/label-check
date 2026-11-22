/**
 * My medications (spec/product.md done-list 2, flow 2): the offline name search over the bundled
 * RxNorm lexicon (`lexicon.ts`) and the saved medication list (`storeCore.ts` over the platform
 * pair `store.native.ts` SQLite / `store.web.ts` localStorage). Saved names are forbidden network
 * terms from the moment the store opens (constitution 1). Quick check's list (`quick.ts`) is held in
 * memory only, its names forbidden while it holds them, and cleared when the person leaves.
 */
export { DEFAULT_SUGGESTION_LIMIT, lexiconLabel, type LexiconSuggestion, searchLexicon } from './lexicon';
export {
  type AddResult,
  canSaveUnrecognised,
  isStorageFull,
  medicationStore,
  type MedicationsSnapshot,
  type MedicationStore,
  medicationTerms,
  STORAGE_FULL,
  useMedications,
} from './storeCore';
export {
  type QuickCheckList,
  quickCheckList,
  stillInQuickCheck,
  useQuickCheckList,
  whileSystemDialog,
} from './quick';
export { logMedsError } from './storeTypes';
