/**
 * Web side of the acknowledgement storage pair: this browser's localStorage. `storage` is the
 * browser's localStorage unless a test passes its own.
 */
import type { AcknowledgementStorage } from './storageTypes';

export function openAcknowledgementStorage(storage: Storage = globalThis.localStorage): AcknowledgementStorage {
  return {
    read: (key) => storage.getItem(key),
    write: (key, value) => storage.setItem(key, value),
  };
}
