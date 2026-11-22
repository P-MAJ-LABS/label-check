/**
 * The check flow (spec/product.md flow 5, done-list 3, 6, 7): the in-memory state one check carries
 * from an input screen through review to the result, reading label text into it, and deciding what
 * the result shows. Never stored or sent. Flags come from src/rules only.
 */
export {
  type CheckFlow,
  clearCheck,
  getCheckFlow,
  type MedicationSource,
  type Reading,
  setIngredients,
  setReading,
  startCheck,
  useCheckFlow,
} from './flow';
export { NOTHING_TO_READ, READ_FAILED, readLabel, type ReadOutcome } from './read';
export { type CheckOutcome, decideOutcome, type ListKind, useCheckOutcome } from './outcome';
export { NO_FLAGS, NONE_CHECKABLE, NOT_COMPLETE, notCheckedSentence, unrecognisedSentence } from './wording';
