import { StartupError } from './errors';
import type { AiMode } from './types';

const MODES: readonly AiMode[] = ['firebase', 'twin'];

const isAiMode = (value: string): value is AiMode => (MODES as readonly string[]).includes(value);

/**
 * Decides the AI adapter mode (spec/architecture.md: "a production build refuses `twin` at
 * startup"). Unset, it is `twin` in a development build and `firebase` in every other build, so a
 * release build never runs on twins unless asked, and then it refuses to start.
 */
export function resolveAiMode(raw: string | undefined, isDev: boolean): AiMode {
  const mode = raw?.trim() || (isDev ? 'twin' : 'firebase');
  if (!isAiMode(mode)) {
    throw new StartupError(`EXPO_PUBLIC_AI_MODE is "${mode}"; expected one of: ${MODES.join(', ')}.`);
  }
  if (mode === 'twin' && !isDev) {
    throw new StartupError(
      'This release build is set to EXPO_PUBLIC_AI_MODE=twin. Twin mode is for development and tests ' +
        'only and never ships. Rebuild with EXPO_PUBLIC_AI_MODE=firebase.',
    );
  }
  return mode;
}

/** Read with the literal name so Expo inlines it at build time (.env.example documents it). */
export function readAiModeEnv(): string | undefined {
  return process.env.EXPO_PUBLIC_AI_MODE;
}
