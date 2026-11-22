/**
 * What both medication storage backends share: the interface the store core drives (one per
 * platform, `store.native.ts` on SQLite and `store.web.ts` on localStorage), the check every
 * stored record passes when it is read back, and the generated-id format (constitution 7).
 *
 * Error messages here never contain a medication name (constitution 1): they name the record by
 * its generated id only.
 */
import type { StoredMedication } from '../types';

/** What a load found. A bad record never hides the good ones, and its names stay forbidden. */
export type LoadResult = {
  /** The records that read back as medications, oldest first. */
  medications: StoredMedication[];
  /** How many stored records could not be read. They stay in storage until "Remove all". */
  unreadable: number;
  /** Every name-like string found in the unreadable records, kept as forbidden network terms. */
  unreadableTerms: string[];
};

/** One platform's storage for the medication list. Reads are synchronous; writes may not be. */
export type MedicationBackend = {
  /**
   * Every saved medication, record by record. Synchronous so that at startup the names are known
   * (and registered as forbidden network terms) before any screen can send a request. Throws only
   * when the storage as a whole cannot be read.
   */
  loadAll(): LoadResult;
  insert(medication: StoredMedication): Promise<void>;
  remove(id: string): Promise<void>;
  removeAll(): Promise<void>;
  /** A new random id (UUID v4), never derived from the name. */
  newId(): string;
  /**
   * Storage another copy of the app can write (web: every tab of the site shares localStorage).
   * Absent on a phone, where this app is the only writer.
   */
  shared?: {
    /**
     * True when the stored list may differ from what `loadAll` last read (another tab, or this
     * one, wrote since). Synchronous and cheap: called before every request. Throws when the
     * storage can't be read.
     */
    changedSinceLoad(): boolean;
    /** Calls `onChange` when another tab changes the list; returns the function that stops it. */
    watch(onChange: () => void): () => void;
  };
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/** Checks a record read back from storage; throws (naming only its id) when it is not a StoredMedication. */
export function parseMedication(value: unknown): StoredMedication {
  if (typeof value !== 'object' || value === null) throw new Error('Stored medication is not an object');
  const { id, displayName, rxcui, ingredients, addedAt }: Record<string, unknown> = { ...value };
  if (
    typeof id === 'string' &&
    typeof displayName === 'string' &&
    (typeof rxcui === 'string' || rxcui === null) &&
    isStringArray(ingredients) &&
    typeof addedAt === 'string'
  ) {
    return { id, displayName, rxcui, ingredients, addedAt };
  }
  throw new Error(`Stored medication ${typeof id === 'string' ? id : '(no id)'} is malformed`);
}

/** Fields that never hold a name: they are not salvaged as terms (an id or date would block too much). */
const NOT_NAMES = new Set(['id', 'rxcui', 'addedAt', 'added_at']);

/**
 * The name-like text in a record that could not be read: every string in it (JSON text taken
 * apart), outside id, rxcui and date fields, with at least 3 letters.
 */
function salvageTerms(value: unknown, key = ''): string[] {
  if (NOT_NAMES.has(key)) return [];
  if (typeof value === 'string') {
    // JSON punctuation and a brand label's "(generic)" brackets separate names.
    const pieces = [value, ...value.split(/["[\]{}(),:]+/)].map((p) => p.trim());
    return pieces.filter(hasThreeLetters);
  }
  if (Array.isArray(value)) return value.flatMap((v) => salvageTerms(v));
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([k, v]) => salvageTerms(v, k));
  }
  return [];
}

/** Reads each record on its own: good ones are kept, bad ones are counted and their names salvaged. */
export function readRecords(records: readonly unknown[], parse: (record: unknown) => StoredMedication): LoadResult {
  const result: LoadResult = { medications: [], unreadable: 0, unreadableTerms: [] };
  for (const record of records) {
    try {
      result.medications.push(parse(record));
    } catch {
      // Counted, shown to the person as a number, and logged by the store as a number: the error
      // itself may quote the record's text, so it goes nowhere.
      result.unreadable += 1;
      result.unreadableTerms.push(...salvageTerms(record));
    }
  }
  return result;
}

/** At least 3 letters (any script): the shortest name the app will keep or forbid on its own. */
export function hasThreeLetters(text: string): boolean {
  return (text.match(/\p{L}/gu) ?? []).length >= 3;
}

/**
 * Logs a medication-storage failure as a fixed description plus the error's class name only. The
 * message is never logged: parse and SQLite errors can quote stored text (constitution 1).
 */
export function logMedsError(what: string, error?: unknown): void {
  const kind = error === undefined ? '' : ` (${error instanceof Error ? error.name : typeof error})`;
  console.error(`[meds] ${what}${kind}`);
}

/** Formats 16 random bytes as a UUID v4 (RFC 9562: version 4, variant 10). */
export function uuidV4FromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new Error(`A UUID needs 16 random bytes, got ${bytes.length}`);
  const b = Uint8Array.from(bytes);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
