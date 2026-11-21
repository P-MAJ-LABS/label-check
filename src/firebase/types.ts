/**
 * App Check provider choice (constitution 5, ADR 0005):
 * - debug: the debug provider. The SDK generates its own debug secret and prints it once (web:
 *   browser console; Android: logcat `DebugAppCheckProvider`); the owner registers it in the
 *   Firebase console. No debug token is ever read from the environment or put in a bundle.
 * - production: Play Integrity on Android, reCAPTCHA Enterprise on web.
 */
export type AppCheckMode = 'debug' | 'production';

export type AppCheckConfig =
  | { mode: 'debug' }
  | { mode: 'production'; platform: 'android' }
  | { mode: 'production'; platform: 'web'; recaptchaSiteKey: string };

/** The raw environment values App Check reads (see .env.example). */
export type AppCheckEnv = {
  mode: string | undefined;
  recaptchaSiteKey: string | undefined;
};

/** Which AI adapter the app uses (twins/ai.md). `twin` makes no Firebase calls at all. */
export type AiMode = 'firebase' | 'twin';

/**
 * What `startFirebase()` set up. `off` is a normal outcome (twin mode, or no Firebase project in
 * this build): the app runs on bundled Remote Config defaults and makes no Firebase calls.
 */
export type FirebaseStart = { status: 'on'; appCheck: AppCheckConfig } | { status: 'off'; reason: string };

/** The result of one startup step that may fail without stopping the app (offline is normal). */
export type StepResult = { ok: true } | { ok: false; error: string };
