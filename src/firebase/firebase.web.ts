import type { FirebaseApp } from 'firebase/app';
import {
  type AppCheck,
  CustomProvider,
  getToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from 'firebase/app-check';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { fetchAndActivate, getRemoteConfig, getValue } from 'firebase/remote-config';

import { readAppCheckEnv, resolveAppCheckConfig } from './appCheckConfig';
import { type RemoteFetch, readRemoteOnly } from './config';
import { errorMessage } from './errors';
import type { AppCheckConfig, FirebaseStart, StepResult } from './types';
import { getWebApp } from './webApp';

declare global {
  // Read by the Firebase JS SDK when App Check initializes. Always `true` here: the SDK generates a
  // debug token per browser, keeps it in IndexedDB and prints it once for registering. A token
  // string is never set, so none can end up in a bundle (ADR 0005).
  var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined;
}

let start: FirebaseStart | undefined;
let app: FirebaseApp | undefined;
let appCheck: AppCheck | undefined;

function providerFor(config: AppCheckConfig): CustomProvider | ReCaptchaEnterpriseProvider {
  if (config.mode === 'production') {
    if (config.platform !== 'web') throw new Error(`Unexpected App Check platform: ${config.platform}`);
    return new ReCaptchaEnterpriseProvider(config.recaptchaSiteKey);
  }
  globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  // In debug mode the SDK exchanges the debug token itself and never asks the provider, so the
  // provider only has to exist; no reCAPTCHA script loads with a placeholder key.
  return new CustomProvider({
    getToken: () => Promise.reject(new Error('App Check debug mode: the SDK uses the debug token')),
  });
}

/** Installs App Check once. Firebase is `off` when the build has no EXPO_PUBLIC_FIREBASE_* config. */
export function startFirebase(): FirebaseStart {
  if (start) return start;
  const webApp = getWebApp();
  if (!webApp) {
    start = { status: 'off', reason: 'this build has no Firebase web config (EXPO_PUBLIC_FIREBASE_*)' };
    return start;
  }
  const config = resolveAppCheckConfig(readAppCheckEnv(), 'web', __DEV__);
  app = webApp;
  appCheck = initializeAppCheck(webApp, { provider: providerFor(config), isTokenAutoRefreshEnabled: true });
  start = { status: 'on', appCheck: config };
  return start;
}

/** Web App Check is fully installed when initializeAppCheck() returns. */
export function firebaseReady(): Promise<void> {
  if (start?.status === 'off') return Promise.reject(new Error(`Firebase is off: ${start.reason}`));
  return appCheck ? Promise.resolve() : Promise.reject(new Error('startFirebase() has not run'));
}

/** Asks for one App Check token, so a failure (unregistered debug token, offline) is reported, not hidden. */
export async function checkAppCheckToken(): Promise<StepResult> {
  try {
    await firebaseReady();
    if (!appCheck) return { ok: false, error: 'startFirebase() has not run' };
    await getToken(appCheck, false);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function signInAnonymous(): Promise<StepResult> {
  try {
    await firebaseReady();
    if (!app) return { ok: false, error: 'startFirebase() has not run' };
    const auth = getAuth(app);
    if (!auth.currentUser) await signInAnonymously(auth);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** Remote Config through the Firebase JS SDK; only server-sourced values are returned. */
export async function fetchRemoteConfig(): Promise<RemoteFetch> {
  await firebaseReady();
  if (!app) throw new Error('startFirebase() has not run');
  const rc = getRemoteConfig(app);
  let fetchError: string | undefined;
  try {
    await fetchAndActivate(rc);
  } catch (error) {
    // Offline or throttled: the last activated values (if any) still apply below.
    fetchError = errorMessage(error);
  }
  const raw = readRemoteOnly((key) => {
    const value = getValue(rc, key);
    return value.getSource() === 'remote' ? value.asString() : undefined;
  });
  return fetchError === undefined ? { raw } : { raw, fetchError };
}
