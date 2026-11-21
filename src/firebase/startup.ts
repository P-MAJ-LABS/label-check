import { readAiModeEnv, resolveAiMode } from './aiMode';
import { loadConfig } from './config';
import { errorMessage } from './errors';
import { checkAppCheckToken, fetchRemoteConfig, signInAnonymous, startFirebase } from './firebase';
import type { AiMode, FirebaseStart } from './types';

/** What the root layout renders from: the app, or the reason this build refuses to start. */
export type BootOutcome = { ok: true; aiMode: AiMode; firebase: FirebaseStart } | { ok: false; message: string };

/**
 * Runs once, when the root layout's module loads, before anything renders. Decides the AI mode
 * (a release build in twin mode refuses here) and, in `firebase` mode, starts installing App Check
 * (constitution 5). Twin mode makes no Firebase calls at all. Only a misconfigured build fails;
 * a build without a Firebase project runs on bundled defaults.
 */
export function bootFirebase(rawAiMode: string | undefined = readAiModeEnv(), isDev: boolean = __DEV__): BootOutcome {
  try {
    const aiMode = resolveAiMode(rawAiMode, isDev);
    const firebase: FirebaseStart =
      aiMode === 'twin'
        ? { status: 'off', reason: 'AI twin mode (EXPO_PUBLIC_AI_MODE=twin) makes no Firebase calls' }
        : startFirebase();
    return { ok: true, aiMode, firebase };
  } catch (error) {
    console.error('[boot] Label Check refused to start:', error);
    return { ok: false, message: errorMessage(error) };
  }
}

/**
 * After first render: anonymous sign-in, one App Check token, the Remote Config fetch. Every
 * outcome is logged; none blocks the app, which works offline on bundled defaults (constitution 6).
 */
export async function startServices(boot: { aiMode: AiMode; firebase: FirebaseStart }): Promise<void> {
  console.info(`[boot] AI mode: ${boot.aiMode}.`);
  if (boot.firebase.status === 'off') {
    console.info(`[boot] Firebase is off (${boot.firebase.reason}); Remote Config uses its bundled defaults.`);
    return;
  }
  const mode = boot.firebase.appCheck.mode;
  if (mode === 'debug' && !__DEV__) {
    console.info('[boot] App Check uses the debug provider in this release build (EAS preview profile; ADR 0005).');
  }
  const token = await checkAppCheckToken();
  if (token.ok) console.info(`[boot] App Check token issued (${mode} provider).`);
  else console.warn(`[boot] App Check token not issued (${mode} provider): ${token.error}`);

  const auth = await signInAnonymous();
  if (auth.ok) console.info('[boot] Signed in anonymously.');
  else console.warn(`[boot] Anonymous sign-in failed; cloud AI may be refused: ${auth.error}`);

  try {
    const config = await loadConfig(fetchRemoteConfig);
    if (config.fetchError) console.warn(`[boot] Remote Config not fetched, using last or bundled values: ${config.fetchError}`);
    else console.info(`[boot] Remote Config fetched; from server: ${config.remoteKeys.join(', ') || 'none'}.`);
    if (config.rejected.length) console.warn(`[boot] Remote Config values rejected, defaults kept: ${config.rejected.join(', ')}`);
  } catch (error) {
    console.warn(`[boot] Remote Config unavailable, using bundled defaults: ${errorMessage(error)}`);
  }
}
