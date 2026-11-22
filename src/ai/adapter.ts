/**
 * Turns one backend (native, web or twin) into the AiAdapter the app calls. The checks every
 * backend needs live here once:
 * - Privacy guard (constitution 1, defence in depth): a prompt whose system instruction or user
 *   text contains a registered forbidden term (a stored or quick-check medication name, src/net's
 *   registry, compared blind to case, accents, spacing and hyphenated line breaks) is refused
 *   before the backend sees it, on every target. The label text is the person's to send; their
 *   medication list never is. The system instruction holds no supplement or drug names
 *   (src/extract), so checking it costs nothing and catches any future slip.
 * - Reported source (constitution 4): an answer whose reported inference source differs from the
 *   target asked for is not used (web's ONLY_ON_DEVICE, for one, can reach the cloud by itself).
 * - Empty answers are failures, not "no ingredients".
 */
import { containsForbiddenTerm } from '../net';
import { AiError, toAiError } from './errors';
import type { AiAdapter, AiBackend, GenerateRequest, GenerateResult } from './types';

export function createAdapter(backend: AiBackend): AiAdapter {
  return {
    async status() {
      try {
        return await backend.status();
      } catch (error) {
        throw toAiError(error, 'ERR_STATUS_FAILED');
      }
    },

    async download(onProgress = () => undefined) {
      try {
        await backend.download(onProgress);
      } catch (error) {
        throw toAiError(error, 'ERR_DOWNLOAD_FAILED');
      }
    },

    async generate(request: GenerateRequest): Promise<GenerateResult> {
      if (containsForbiddenTerm('', { body: `${request.system}\n${request.prompt}` })) {
        throw new AiError('ERR_PROMPT_REFUSED', `${request.target} prompt refused before sending`);
      }
      let result: GenerateResult;
      try {
        result = await backend.call(request);
      } catch (error) {
        throw toAiError(error, 'ERR_GENERATE_FAILED');
      }
      if (result.ranOn !== request.target) {
        throw new AiError('ERR_WRONG_TARGET', `asked for ${request.target}, inference source ${result.ranOn}`);
      }
      if (result.text.trim() === '') throw new AiError('ERR_EMPTY_ANSWER', `${request.target} answered with no text`);
      return result;
    },
  };
}
