/**
 * The first-run gate (spec/product.md done-list 1, flow 1): until the disclaimer is acknowledged
 * once, the root layout sends every route to /welcome. The acknowledgement is kept on the phone
 * (`gate.ts` over the platform pair `storage.native.ts` expo-sqlite key-value / `storage.web.ts`
 * localStorage); /welcome records it with `acknowledgementStore().acknowledge()`.
 */
export {
  ACKNOWLEDGED_KEY,
  type AcknowledgementStore,
  acknowledgementStore,
  createAcknowledgementStore,
  type FirstRunGate,
  useFirstRunGate,
} from './gate';
export type { AcknowledgementStorage } from './storageTypes';
