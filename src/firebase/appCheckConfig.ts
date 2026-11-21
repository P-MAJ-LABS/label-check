import { StartupError } from './errors';
import type { AppCheckConfig, AppCheckEnv, AppCheckMode } from './types';

const MODES: readonly AppCheckMode[] = ['debug', 'production'];

const isMode = (value: string): value is AppCheckMode => (MODES as readonly string[]).includes(value);

/**
 * Decides the App Check provider from the environment (ADR 0005). Throws, never silently skips App
 * Check, when a production build lacks what its provider needs.
 *
 * The mode defaults to `debug` in a development build and to `production` otherwise, so a release
 * build uses the debug provider only when its build profile asks for it (the EAS preview profile
 * does; the owner accepts that).
 */
export function resolveAppCheckConfig(env: AppCheckEnv, platform: 'android' | 'web', isDev: boolean): AppCheckConfig {
  const raw = env.mode?.trim() || (isDev ? 'debug' : 'production');
  if (!isMode(raw)) {
    throw new StartupError(`EXPO_PUBLIC_APP_CHECK_MODE is "${raw}"; expected one of: ${MODES.join(', ')}.`);
  }
  if (raw === 'debug') return { mode: 'debug' };
  if (platform === 'android') return { mode: 'production', platform: 'android' };
  const recaptchaSiteKey = env.recaptchaSiteKey?.trim();
  if (!recaptchaSiteKey) {
    throw new StartupError(
      'App Check is in production mode on web but EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY is not set. ' +
        'Set the reCAPTCHA Enterprise site key for this build, or EXPO_PUBLIC_APP_CHECK_MODE=debug for a ' +
        'development build (see .env.example).',
    );
  }
  return { mode: 'production', platform: 'web', recaptchaSiteKey };
}

/**
 * Read with literal `process.env.EXPO_PUBLIC_…` names so Expo inlines them at build time. Inlined
 * values ship in every bundle, so nothing secret is read here: no debug token, only the public
 * reCAPTCHA site key.
 */
export function readAppCheckEnv(): AppCheckEnv {
  return {
    mode: process.env.EXPO_PUBLIC_APP_CHECK_MODE,
    recaptchaSiteKey: process.env.EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY,
  };
}
