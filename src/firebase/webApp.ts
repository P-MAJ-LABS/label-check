import { type FirebaseApp, getApps, initializeApp } from 'firebase/app';

import { readWebFirebaseEnv, resolveWebFirebaseOptions } from './webConfig';

// Web only. Imported by `*.web.ts` files: this module's, and later the web AI adapter (src/ai,
// chunk 4), which builds `firebase/ai` on the same app.

/**
 * The default web FirebaseApp, created on first use from the EXPO_PUBLIC_FIREBASE_* config; null
 * when this build has no web config (Firebase off). Throws StartupError on a partial config.
 */
export function getWebApp(): FirebaseApp | null {
  const existing = getApps()[0];
  if (existing) return existing;
  const options = resolveWebFirebaseOptions(readWebFirebaseEnv());
  return options ? initializeApp(options) : null;
}
