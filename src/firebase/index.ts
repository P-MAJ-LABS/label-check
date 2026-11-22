/**
 * Firebase startup, App Check by mode, anonymous Auth and Remote Config (spec/architecture.md
 * "External services"). Platform files: `firebase.native.ts` (React Native Firebase, default app
 * from google-services.json) and `firebase.web.ts` (Firebase JS SDK, config from
 * EXPO_PUBLIC_FIREBASE_*; `webApp.ts` is the web-only door for other modules' `*.web.ts` adapters).
 *
 * - `bootFirebase()` runs once at app load: decides the AI mode (a release build in twin mode
 *   refuses), and in `firebase` mode starts App Check. No Firebase project → Firebase `off`.
 * - `startServices()` runs after first render: token check, anonymous sign-in, Remote Config.
 * - `firebaseReady()` resolves once App Check is installed; every Firebase call awaits it first
 *   (constitution 5). It rejects, with the reason, when Firebase is off.
 * - `getConfig()` returns the Remote Config values: bundled defaults until a fetch succeeds.
 *   `isConfigApplied()` says whether a load has been applied; `subscribeConfig()` hears each one.
 */
export { readAiModeEnv, resolveAiMode } from './aiMode';
export {
  CONFIG_DEFAULTS,
  type ConfigKey,
  type ConfigValues,
  getConfig,
  isConfigApplied,
  subscribeConfig,
} from './config';
export { errorMessage, StartupError } from './errors';
export { firebaseReady } from './firebase';
export { type BootOutcome, bootFirebase, startServices } from './startup';
export type { AiMode, AppCheckConfig, AppCheckMode, FirebaseStart } from './types';
