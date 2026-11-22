/**
 * The AI adapter (spec/architecture.md "External services"; twins/ai.md): the only path to a
 * model. `ai` is this build's adapter: the twin in twin mode, otherwise the platform backend
 * (`ai.native.ts` over modules/label-ai, `ai.web.ts` over firebase/ai). Routing between on-device,
 * cloud and text search is src/extract's job; the model never decides interactions (constitution 2).
 */
import { errorMessage, readAiModeEnv, resolveAiMode } from '../firebase';
import { createAdapter } from './adapter';
import { AiError } from './errors';
import { twinBackend } from './twin';
import type { AiAdapter } from './types';

export type { AiAdapter, AiTarget, DownloadProgress, GenerateRequest, GenerateResult, ModelStatus } from './types';
export { AI_ERROR_CODES, AiError, type AiErrorCode, aiErrorMessage } from './errors';
export { readTwinSettings, resetTwin, twinLog, type TwinLogEntry, type TwinSettings } from './twin';

let loaded: AiAdapter | undefined;

/**
 * Picks the backend on first use, not at import. The platform backend (and with it React Native
 * Firebase or the Firebase JS SDK) is an inline `require`, so Metro still bundles it with the app,
 * and twin mode and tests never evaluate it.
 */
function load(): AiAdapter {
  if (loaded) return loaded;
  try {
    if (resolveAiMode(readAiModeEnv(), __DEV__) === 'twin') {
      loaded = createAdapter(twinBackend);
    } else {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy platform load, see above
      const platform: typeof import('./ai') = require('./ai');
      loaded = createAdapter(platform.backend);
    }
  } catch (error) {
    throw new AiError('ERR_FIREBASE_OFF', `AI adapter did not load: ${errorMessage(error)}`);
  }
  return loaded;
}

/** This build's adapter. Every method rejects with an AiError, including when the adapter cannot load. */
export const ai: AiAdapter = {
  status: async () => load().status(),
  download: async (onProgress) => load().download(onProgress),
  generate: async (request) => load().generate(request),
};
