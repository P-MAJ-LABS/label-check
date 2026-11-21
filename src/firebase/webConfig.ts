import { StartupError } from './errors';

/** The Firebase web app config (public by design; App Check protects it, not secrecy). */
export type WebFirebaseOptions = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
};

type WebEnvName =
  | 'EXPO_PUBLIC_FIREBASE_API_KEY'
  | 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'
  | 'EXPO_PUBLIC_FIREBASE_PROJECT_ID'
  | 'EXPO_PUBLIC_FIREBASE_APP_ID'
  | 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET'
  | 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID';

/** The raw environment values, keyed by the variable that holds each. */
export type WebFirebaseEnv = Record<WebEnvName, string | undefined>;

const REQUIRED = [
  'EXPO_PUBLIC_FIREBASE_API_KEY',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_FIREBASE_APP_ID',
] as const;

/**
 * The web config, or null when none of it is set (no Firebase project yet: the app runs on bundled
 * defaults). A partial config is a mistake, so it stops startup and names what is missing.
 */
export function resolveWebFirebaseOptions(env: WebFirebaseEnv): WebFirebaseOptions | null {
  const value = (name: WebEnvName): string | undefined => env[name]?.trim() || undefined;
  const missing = REQUIRED.filter((name) => value(name) === undefined);
  if (missing.length === REQUIRED.length) return null;
  const [apiKey, authDomain, projectId, appId] = REQUIRED.map(value);
  if (!apiKey || !authDomain || !projectId || !appId) {
    throw new StartupError(
      `The Firebase web config is incomplete: ${missing.join(', ')} not set. Set all of them from the ` +
        'web app config in the Firebase console, or none to run without Firebase (see .env.example).',
    );
  }
  const storageBucket = value('EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = value('EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID');
  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
  };
}

/** Literal names so Expo inlines them at build time. */
export function readWebFirebaseEnv(): WebFirebaseEnv {
  return {
    EXPO_PUBLIC_FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    EXPO_PUBLIC_FIREBASE_APP_ID: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  };
}
