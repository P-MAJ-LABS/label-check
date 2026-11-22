/**
 * What both acknowledgement storage backends share: one small key-value interface the gate drives
 * (`storage.native.ts` on expo-sqlite's key-value store, `storage.web.ts` on localStorage). Reads
 * are synchronous so the gate knows at the first render whether to show /welcome.
 */
export type AcknowledgementStorage = {
  /** The stored value, or null when nothing is stored. Throws when the storage can't be read. */
  read(key: string): string | null;
  /** Throws when the value can't be written. */
  write(key: string, value: string): void;
};
