import { getApp, getApps } from '@react-native-firebase/app';
import {
  type AppCheck,
  type AppCheckOptions,
  getToken,
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import { getAuth, signInAnonymously } from '@react-native-firebase/auth';
import { fetchAndActivate, getRemoteConfig, getValue } from '@react-native-firebase/remote-config';

import { readAppCheckEnv, resolveAppCheckConfig } from './appCheckConfig';
import { type RemoteFetch, readRemoteOnly } from './config';
import { errorMessage } from './errors';
import type { FirebaseStart, StepResult } from './types';

// Android: React Native Firebase owns the default FirebaseApp, created natively from
// google-services.json. modules/label-ai (chunk 5) shares it, and App Check is installed here once
// (never in Kotlin), so firebase-ai's calls carry the same tokens (constitution 5).
let start: FirebaseStart | undefined;
let ready: Promise<void> | undefined;
let appCheckInstance: AppCheck | undefined;

/** The App Check instance as React Native Firebase builds it: its own initializeAppCheck returns the native setup promise. */
type ConfigurableAppCheck = AppCheck & { initializeAppCheck(options: AppCheckOptions): Promise<void> };

function isConfigurable(instance: AppCheck): instance is ConfigurableAppCheck {
  return 'initializeAppCheck' in instance && typeof instance.initializeAppCheck === 'function';
}

/** Installs App Check once. Firebase is `off` when the build has no google-services.json. */
export function startFirebase(): FirebaseStart {
  if (start) return start;
  if (getApps().length === 0) {
    start = { status: 'off', reason: 'this build has no google-services.json, so no Firebase project' };
    return start;
  }
  const appCheck = resolveAppCheckConfig(readAppCheckEnv(), 'android', __DEV__);
  const provider = new ReactNativeFirebaseAppCheckProvider();
  provider.configure({
    // No debug token is passed: the native debug provider makes its own secret and logs it
    // (logcat tag DebugAppCheckProvider) for registering in the console (ADR 0005).
    android: appCheck.mode === 'debug' ? { provider: 'debug' } : { provider: 'playIntegrity' },
    isTokenAutoRefreshEnabled: true,
  });
  const options: AppCheckOptions = { provider, isTokenAutoRefreshEnabled: true };
  // The modular initializeAppCheck() returns at once and only console.warns if the native provider
  // setup fails; until setup finishes, token requests fail "provider not ready". So the instance's
  // own initializeAppCheck() is awaited for readiness (Pocket Builder's finding).
  const instance = initializeAppCheck(getApp(), options);
  appCheckInstance = instance;
  ready = isConfigurable(instance)
    ? instance.initializeAppCheck(options)
    : Promise.reject(new Error('React Native Firebase App Check has no initializeAppCheck(): cannot confirm setup'));
  start = { status: 'on', appCheck };
  return start;
}

/** Resolves once the App Check provider is installed; rejects with the reason otherwise. */
export function firebaseReady(): Promise<void> {
  if (start?.status === 'off') return Promise.reject(new Error(`Firebase is off: ${start.reason}`));
  return ready ?? Promise.reject(new Error('startFirebase() has not run'));
}

/** Asks for one App Check token, so a failure (unregistered debug token, offline) is reported, not hidden. */
export async function checkAppCheckToken(): Promise<StepResult> {
  try {
    await firebaseReady();
    if (!appCheckInstance) return { ok: false, error: 'startFirebase() has not run' };
    await getToken(appCheckInstance, false);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function signInAnonymous(): Promise<StepResult> {
  try {
    await firebaseReady();
    const auth = getAuth(getApp());
    if (!auth.currentUser) await signInAnonymously(auth);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** Remote Config on the shared default app; only server-sourced values are returned. */
export async function fetchRemoteConfig(): Promise<RemoteFetch> {
  await firebaseReady();
  const rc = getRemoteConfig(getApp());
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
