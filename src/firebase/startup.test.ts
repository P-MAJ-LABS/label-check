import { resolveAiMode } from './aiMode';
import { resolveAppCheckConfig } from './appCheckConfig';
import { StartupError } from './errors';
import { startFirebase } from './firebase';
import { bootFirebase } from './startup';
import { resolveWebFirebaseOptions, type WebFirebaseEnv } from './webConfig';

// The platform files need a native Firebase app or a browser; startup is tested against a stand-in.
// (Jest hoists jest.mock above the imports.)
jest.mock('./firebase', () => ({
  startFirebase: jest.fn(() => ({ status: 'on', appCheck: { mode: 'debug' } })),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

const quiet = () => jest.spyOn(console, 'error').mockImplementation(() => undefined);

describe('resolveAiMode', () => {
  it('defaults to twin in development and firebase in a release build', () => {
    expect(resolveAiMode(undefined, true)).toBe('twin');
    expect(resolveAiMode(' ', false)).toBe('firebase');
  });

  it('refuses twin mode in a release build, saying how to fix it', () => {
    expect(() => resolveAiMode('twin', false)).toThrow(StartupError);
    expect(() => resolveAiMode('twin', false)).toThrow(/EXPO_PUBLIC_AI_MODE=firebase/);
  });

  it('rejects an unknown mode instead of guessing', () => {
    expect(() => resolveAiMode('cloud', true)).toThrow(/expected one of: firebase, twin/);
  });
});

describe('bootFirebase', () => {
  beforeEach(() => jest.mocked(startFirebase).mockClear());

  it('makes no Firebase call in twin mode and runs on bundled defaults', () => {
    const outcome = bootFirebase('twin', true);
    expect(outcome).toMatchObject({ ok: true, aiMode: 'twin', firebase: { status: 'off' } });
    expect(startFirebase).not.toHaveBeenCalled();
  });

  it('starts Firebase in firebase mode', () => {
    expect(bootFirebase('firebase', false)).toEqual({
      ok: true,
      aiMode: 'firebase',
      firebase: { status: 'on', appCheck: { mode: 'debug' } },
    });
    expect(startFirebase).toHaveBeenCalledTimes(1);
  });

  it('returns a visible reason, not a crash, when a release build is in twin mode', () => {
    const error = quiet();
    const outcome = bootFirebase('twin', false);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.message).toMatch(/twin/);
    expect(startFirebase).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('returns the reason when Firebase setup is misconfigured', () => {
    const error = quiet();
    jest.mocked(startFirebase).mockImplementationOnce(() => {
      throw new StartupError('The Firebase web config is incomplete');
    });
    expect(bootFirebase('firebase', true)).toEqual({ ok: false, message: 'The Firebase web config is incomplete' });
    error.mockRestore();
  });
});

describe('resolveAppCheckConfig', () => {
  const env = (mode?: string, recaptchaSiteKey?: string) => ({ mode, recaptchaSiteKey });

  it('uses the debug provider in development and production in a release build by default', () => {
    expect(resolveAppCheckConfig(env(), 'android', true)).toEqual({ mode: 'debug' });
    expect(resolveAppCheckConfig(env(), 'android', false)).toEqual({ mode: 'production', platform: 'android' });
  });

  // The EAS preview profile asks for debug explicitly (owner accepts, ADR 0005).
  it('runs debug in a release build only when the profile asks for it', () => {
    expect(resolveAppCheckConfig(env('debug'), 'android', false)).toEqual({ mode: 'debug' });
  });

  it('refuses production on web without a reCAPTCHA Enterprise key', () => {
    expect(() => resolveAppCheckConfig(env(), 'web', false)).toThrow(/EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY/);
    expect(resolveAppCheckConfig(env(undefined, 'site'), 'web', false)).toEqual({
      mode: 'production',
      platform: 'web',
      recaptchaSiteKey: 'site',
    });
  });

  it('rejects an unknown mode', () => {
    expect(() => resolveAppCheckConfig(env('off'), 'android', true)).toThrow(/expected one of: debug, production/);
  });
});

describe('resolveWebFirebaseOptions', () => {
  const none: WebFirebaseEnv = {
    EXPO_PUBLIC_FIREBASE_API_KEY: undefined,
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: undefined,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: undefined,
    EXPO_PUBLIC_FIREBASE_APP_ID: undefined,
    EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: undefined,
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: undefined,
  };
  const full: WebFirebaseEnv = {
    ...none,
    EXPO_PUBLIC_FIREBASE_API_KEY: 'api',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'demo',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:2:web:3',
  };

  it('is null when no web config is set (Firebase off)', () => {
    expect(resolveWebFirebaseOptions(none)).toBeNull();
  });

  it('builds the options from a full config', () => {
    expect(resolveWebFirebaseOptions(full)).toEqual({
      apiKey: 'api',
      authDomain: 'demo.firebaseapp.com',
      projectId: 'demo',
      appId: '1:2:web:3',
    });
  });

  it('names what is missing from a partial config', () => {
    expect(() => resolveWebFirebaseOptions({ ...full, EXPO_PUBLIC_FIREBASE_APP_ID: ' ' })).toThrow(
      /incomplete: EXPO_PUBLIC_FIREBASE_APP_ID not set/,
    );
  });
});
