/**
 * Web backend: the Firebase JS SDK's `firebase/ai` hybrid inference (firebase 13.3.0,
 * @firebase/ai 3.1.0). On device is Chrome's built-in model (`InferenceMode.ONLY_ON_DEVICE`), the
 * cloud is `ONLY_IN_CLOUD`. `ranOn` is the response's `inferenceSource` ("on_device" /
 * "in_cloud"), never the mode asked for.
 *
 * Facts about the installed SDK this file guards against (as Pocket Builder found them):
 * - Without a `LanguageModel` global, `ONLY_ON_DEVICE` silently calls the cloud, and with a model
 *   that is only downloadable it starts the download inside the request. So an on-device call is
 *   made only after this file has read `available` itself; the adapter also rejects any answer
 *   whose reported source is not the one asked for.
 * - The on-device session drops `systemInstruction`, so for that call the instruction leads the
 *   prompt text. The cloud call keeps them apart: the user part is the label text only.
 * - `getAI()` reads App Check when it is constructed, so nothing is built before `firebaseReady()`.
 */
import type { FirebaseApp } from 'firebase/app';
import {
  type EnhancedGenerateContentResponse,
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  type LanguageModelCreateOptions,
} from 'firebase/ai';

import { firebaseReady, getConfig } from '../firebase';
import { getWebApp } from '../firebase/webApp';
import { AiError, toAiError } from './errors';
import type { AiBackend, AiTarget, DownloadProgress, GenerateRequest, GenerateResult, ModelStatus } from './types';

declare global {
  /** Chrome's Prompt API; absent in browsers without built-in AI. Only `availability` is read here. */
  var LanguageModel: { availability(options: LanguageModelCreateOptions): Promise<string> } | undefined;
}

/** English text in and out. A new object each time: the SDK keeps a reference. */
function createOptions(): LanguageModelCreateOptions {
  return {
    expectedInputs: [{ type: 'text', languages: ['en'] }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
  };
}

const STATUS: Readonly<Record<string, ModelStatus>> = {
  available: 'ready',
  downloadable: 'downloadable',
  downloading: 'downloading',
  unavailable: 'unavailable',
};

/** The web FirebaseApp once App Check is installed; ERR_FIREBASE_OFF when this build has none. */
async function readyApp(): Promise<FirebaseApp> {
  try {
    await firebaseReady();
  } catch (error) {
    throw toAiError(error, 'ERR_FIREBASE_OFF');
  }
  const app = getWebApp();
  if (!app) throw new AiError('ERR_FIREBASE_OFF', 'no web Firebase config');
  return app;
}

const onDeviceModel = (app: FirebaseApp) =>
  getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { createOptions: createOptions() },
  });

const cloudModel = (app: FirebaseApp, system: string) =>
  getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: getConfig().cloud_model,
      systemInstruction: system,
      generationConfig: { responseMimeType: 'application/json' },
    },
  });

async function readStatus(): Promise<ModelStatus> {
  const api = globalThis.LanguageModel;
  if (api === undefined) return 'unavailable';
  const availability = await api.availability(createOptions());
  const status = STATUS[availability];
  if (status === undefined) throw new AiError('ERR_STATUS_FAILED', `unknown availability "${availability}"`);
  return status;
}

/** The SDK's inference source as the app's target; undefined when it did not say. */
function reportedSource(source: InferenceSource | undefined): AiTarget | undefined {
  if (source === InferenceSource.ON_DEVICE) return 'on-device';
  if (source === InferenceSource.IN_CLOUD) return 'cloud';
  return undefined;
}

export const backend: AiBackend = {
  status: readStatus,

  // Called from a tap: Chrome needs that user activation to start a download.
  async download(onProgress: (progress: DownloadProgress) => void) {
    if (globalThis.LanguageModel === undefined) {
      throw new AiError('ERR_ON_DEVICE_UNAVAILABLE', 'no LanguageModel in this browser');
    }
    const app = await readyApp();
    await onDeviceModel(app).initializeDeviceModel((fraction) => onProgress({ fraction }));
  },

  async call({ target, system, prompt, signal }: GenerateRequest): Promise<GenerateResult> {
    if (target === 'on-device') {
      const status = await readStatus();
      if (status !== 'ready') throw new AiError('ERR_ON_DEVICE_UNAVAILABLE', `browser model ${status}`);
    }
    const app = await readyApp();
    let response: EnhancedGenerateContentResponse;
    try {
      const model = target === 'on-device' ? onDeviceModel(app) : cloudModel(app, system);
      const contents = target === 'on-device' ? `${system}\n\nLabel text:\n${prompt}` : prompt;
      // The signal stops the request (src/extract's deadline, or the person's Cancel).
      ({ response } = await model.generateContent(contents, { signal }));
    } catch (error) {
      throw toAiError(error, target === 'on-device' ? 'ERR_ON_DEVICE_REJECTED' : 'ERR_GENERATE_FAILED');
    }
    const ranOn = reportedSource(response.inferenceSource);
    if (ranOn === undefined) throw new AiError('ERR_WRONG_TARGET', 'the response carried no inference source');
    return { text: response.text(), ranOn };
  },
};
