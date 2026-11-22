/**
 * What both medication storage backends share: the interface the store core drives (one per
 * platform, `store.native.ts` on SQLite and `store.web.ts` on localStorage), the check every
 * stored record passes when it is read back, and the generated-id format (constitution 7).
 *
 * Error messages here never contain a medication name (constitution 1): they name the record by
 * its generated id only.
 */
import type { StoredMedication } from '../types';

/** One platform's storage for the medication list. Reads are synchronous; writes may not be. */
export type MedicationBackend = {
  /**
   * Every saved medication, oldest first. Synchronous so that at startup the names are known (and
   * registered as forbidden network terms) before any screen can send a request.
   */
  loadAll(): StoredMedication[];
  insert(medication: StoredMedication): Promise<void>;
  remove(id: string): Promise<void>;
  removeAll(): Promise<void>;
  /** A new random id (UUID v4), never derived from the name. */
  newId(): string;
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

/** Formats 16 random bytes as a UUID v4 (RFC 9562: version 4, variant 10). */
export function uuidV4FromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new Error(`A UUID needs 16 random bytes, got ${bytes.length}`);
  const b = Uint8Array.from(bytes);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
