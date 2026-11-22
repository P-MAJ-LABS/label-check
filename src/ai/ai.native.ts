/**
 * Android backend: modules/label-ai (Firebase AI Logic in Kotlin), one call per target. `ranOn` is
 * the module's, read from GenerateContentResponse.inferenceSource; it is never filled in from the
 * target asked for. The module builds its model on the Firebase app React Native Firebase owns,
 * so every call waits for `firebaseReady()` first (constitution 5): no Firebase project in this
 * build means no AI, on device included.
 */
import { DOWNLOAD_EVENT, loadLabelAi } from '../../modules/label-ai';
import { firebaseReady, getConfig } from '../firebase';
import { AiError, codeOf, toAiError } from './errors';
import type { AiBackend, DownloadProgress, GenerateRequest, GenerateResult, ModelStatus } from './types';

const cloudModel = () => getConfig().cloud_model;

/** Resolves once App Check is installed; rejects ERR_FIREBASE_OFF otherwise. */
async function ready(): Promise<void> {
  try {
    await firebaseReady();
  } catch (error) {
    throw toAiError(error, 'ERR_FIREBASE_OFF');
  }
}

export const backend: AiBackend = {
  async status(): Promise<ModelStatus> {
    try {
      await ready();
    } catch (error) {
      // Without a Firebase project the on-device model cannot be built: for settings, that is "unavailable".
      if (error instanceof AiError && error.code === 'ERR_FIREBASE_OFF') return 'unavailable';
      throw error;
    }
    try {
      return await loadLabelAi().status(cloudModel());
    } catch (error) {
      // No on-device extension on this phone is a status, not a failure.
      if (codeOf(error) === 'ERR_ON_DEVICE_UNAVAILABLE') return 'unavailable';
      throw toAiError(error, 'ERR_STATUS_FAILED');
    }
  },

  async download(onProgress: (progress: DownloadProgress) => void) {
    await ready();
    const module = loadLabelAi();
    let total: number | undefined;
    const subscription = module.addListener(DOWNLOAD_EVENT, (event) => {
      total = event.bytesToDownload ?? total;
      onProgress({ fraction: total ? Math.min(1, event.bytesDownloaded / total) : null });
    });
    try {
      await module.download(cloudModel());
    } catch (error) {
      throw toAiError(error, 'ERR_DOWNLOAD_FAILED');
    } finally {
      subscription.remove();
    }
  },

  async call({ target, system, prompt }: GenerateRequest): Promise<GenerateResult> {
    await ready();
    try {
      const answer = await loadLabelAi().generate(target, prompt, system, cloudModel(), target === 'cloud');
      return { text: answer.text, ranOn: answer.ranOn };
    } catch (error) {
      throw toAiError(error, 'ERR_GENERATE_FAILED');
    }
  },
};
