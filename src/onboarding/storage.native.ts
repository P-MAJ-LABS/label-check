/**
 * Android side of the acknowledgement storage pair: expo-sqlite's key-value store (a SQLite file on
 * the phone; Android cloud backup is off for app data, `allowBackup: false`).
 */
import { Storage } from 'expo-sqlite/kv-store';

import type { AcknowledgementStorage } from './storageTypes';

export function openAcknowledgementStorage(): AcknowledgementStorage {
  return {
    read: (key) => Storage.getItemSync(key),
    write: (key, value) => Storage.setItemSync(key, value),
  };
}
