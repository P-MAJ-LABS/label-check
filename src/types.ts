/**
 * The shared data model (spec/product.md "Data model"). Every module that passes these between
 * modules imports them from here; a module's private shapes stay in that module.
 */

/** A medication the person saved. Lives on the phone only (constitution 1), keyed by a generated id (constitution 7). */
export type StoredMedication = {
  /** Generated when saved; never derived from the name. */
  id: string;
  /** What the person chose or typed, e.g. "Coumadin (warfarin)". */
  displayName: string;
  /** RxNorm concept id of the chosen lexicon entry; null when the name is not recognised. */
  rxcui: string | null;
  /** RxNorm ingredient names, lower case. Empty when not recognised: such a medication can't be checked. */
  ingredients: string[];
  /** When it was saved, ISO 8601. */
  addedAt: string;
};

/**
 * A medication the person picked in the name search, before it is kept anywhere: a lexicon entry
 * (its label, rxcui and ingredients) or a name not in the lexicon (`rxcui` null, `ingredients` []).
 * The saved list and quick check's in-memory list both take these.
 */
export type MedicationChoice = Pick<StoredMedication, 'displayName' | 'rxcui' | 'ingredients'>;

/** One entry of the bundled RxNorm lexicon (data/rxnorm-lexicon.json), searched on the phone. */
export type LexiconEntry = {
  rxcui: string;
  name: string;
  kind: 'generic' | 'brand';
  /** RxNorm ingredient names, lower case. A generic lists itself; a brand lists its active ingredient(s). */
  ingredients: string[];
};

/** Who published a rule's source statement (constitution 12: these two only). */
export type RulePublisher = 'ODS' | 'NCCIH';

/** One cited statement from the bundled rule table (data/interactions.json). Flags come only from these (constitution 2). */
export type InteractionRule = {
  id: string;
  /** Canonical supplement ingredient name, lower case. */
  supplement: string;
  supplementSynonyms: string[];
  /** RxNorm ingredient names, lower case, that this rule covers. */
  drugIngredients: string[];
  /** The source's own words for the drugs, e.g. "warfarin and other anticoagulants". */
  drugClassLabel: string;
  /**
   * The RxClass class (MED-RT or VA) the quote's drug class was expanded through, when it was
   * (spec/product.md "Which drugs a rule covers"); null when the rule covers only drugs the quote names.
   */
  rxClassId: string | null;
  /** The source's sentence(s), verbatim. Shown unchanged. */
  sourceQuote: string;
  /** e.g. "Vitamin K: Fact Sheet for Health Professionals". */
  sourceTitle: string;
  /** https link to the ODS or NCCIH page. */
  sourceUrl: string;
  /** Date the source was retrieved, YYYY-MM-DD. */
  retrieved: string;
  publisher: RulePublisher;
};

/**
 * Where a step ran (constitution 4). `on-device` and `cloud` come from the SDK's reported inference
 * source, never assumed; `text-search` and `label-database` used no AI.
 */
export type RanOn = 'on-device' | 'cloud' | 'text-search' | 'label-database';

/** Ingredient names read from a label, and where that reading ran. */
export type ExtractedIngredients = {
  ingredients: string[];
  ranOn: RanOn;
};

/**
 * What reading label text produced (src/extract): the names, where the reading ran, and why it
 * fell back when it did. `ingredients` is in label order, without duplicates: each name is the
 * rule table's canonical supplement name when it normalises to one, otherwise as the label wrote it.
 */
export type Extraction = ExtractedIngredients & {
  /** Canonical supplement names found (a subset of `ingredients`). */
  recognised: string[];
  /** Names not in the rule table's vocabulary, as written: kept, never guessed into it. */
  unrecognised: string[];
  /**
   * Canonical supplement names that only the deterministic vocabulary scan of the full label text
   * found (the AI did not list them, or read only part of the label). Also in `ingredients` and
   * `recognised`; shown as found by text search, never as read by the AI.
   */
  foundByTextSearch: string[];
  /** How many names the AI returned that are not on the label (hallucinated or injected); dropped. */
  ungrounded: number;
  /**
   * A sentence for the person when the reading did not run as meant (on device, whole label), e.g.
   * "The on-device model isn't available on this phone, so the label was read in Google's cloud."
   * Null when the on-device model read the whole label, or when there was no text to read.
   */
  fallbackReason: string | null;
};

/** How the label's ingredients reached the check. */
export type CheckInput = 'typed' | 'photo' | 'barcode';

/** A check about to run (in memory only, never stored or sent). */
export type CheckRequest = {
  ingredients: string[];
  input: CheckInput;
  ranOn: RanOn;
};

/** One "Ask your pharmacist about …" card: a rule that matched a label ingredient and a medication. */
export type CheckFlag = {
  rule: InteractionRule;
  /** The label ingredient as the person saw it. */
  labelIngredient: string;
  /** The rule's canonical supplement name it matched. */
  supplement: string;
  medicationId: string;
  medicationName: string;
  /** The medication's RxNorm ingredient the rule names. */
  drugIngredient: string;
};

/** The outcome of a check (in memory only, never stored or sent). Flags are ordered by medication, then ingredient. */
export type CheckResult = {
  flags: CheckFlag[];
  /** Label ingredients found in the rule table's vocabulary. */
  recognised: string[];
  /** Label ingredients not in the vocabulary: listed, never guessed into it. */
  unrecognised: string[];
  /**
   * Medications that could not be checked because they have no RxNorm ingredients (saved as
   * "not recognised"). When this is non-empty, an empty `flags` must not be read as "no interactions
   * found" for these medications.
   */
  notChecked: { medicationId: string; medicationName: string }[];
};
