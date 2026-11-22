/**
 * Typed binding for the LabelAi native module (Android only). Kotlin source:
 * android/src/main/java/app/labelcheck/labelai/ (LabelAiModule.kt, Contract.kt, TextReader.kt).
 *
 * Only Android adapters import this file: src/ai (chunk 4) and src/ocr (chunk 8), from their
 * `*.native.ts` side. Requiring the native module on web throws, so nothing loads it at import
 * time; `loadLabelAi()` does, on first use. The string values below are shared with the Kotlin
 * `Contract` object, and tests/label-ai-contract.test.ts fails when they drift.
 */
import { NativeModule, requireNativeModule } from 'expo';

export const MODULE_NAME = 'LabelAi';
export const DOWNLOAD_EVENT = 'onDownloadProgress';

export const STATUSES = ['ready', 'downloadable', 'downloading', 'unavailable'] as const;
export type NativeStatus = (typeof STATUSES)[number];

/** One call runs on exactly one target; on-device-then-cloud is two calls, made by src/ai. */
export const TARGETS = ['on-device', 'cloud'] as const;
export type NativeTarget = (typeof TARGETS)[number];

/** Promise rejection codes (`error.code`). Every function rejects with one of these. */
export const ERROR_CODES = [
  'ERR_ON_DEVICE_UNAVAILABLE',
  'ERR_ON_DEVICE_REJECTED',
  'ERR_GENERATE_FAILED',
  'ERR_EMPTY_ANSWER',
  'ERR_STATUS_FAILED',
  'ERR_DOWNLOAD_FAILED',
  'ERR_BAD_ARGUMENT',
  /** recognizeText: the URI could not be opened or decoded as an image. */
  'ERR_IMAGE_UNREADABLE',
  /** recognizeText: ML Kit failed on a readable image. */
  'ERR_OCR_FAILED',
] as const;
export type NativeErrorCode = (typeof ERROR_CODES)[number];

export type NativeGenerateResult = {
  text: string;
  /** From GenerateContentResponse.inferenceSource: where the call actually ran, never the target asked for. */
  ranOn: NativeTarget;
};

/** A photo with no readable text resolves with `text: ''` and no blocks; it is not a rejection. */
export type NativeTextResult = {
  /** All recognised text, in ML Kit's reading order. */
  text: string;
  /** Each text block's text, in order (a block is roughly a paragraph or a column). */
  blocks: string[];
};

export type DownloadProgressEvent = {
  bytesDownloaded: number;
  /** Sent once, with the first event, when the download starts. */
  bytesToDownload?: number;
};

type LabelAiEvents = {
  [DOWNLOAD_EVENT]: (event: DownloadProgressEvent) => void;
};

/**
 * `cloudModel` is Remote Config's `cloud_model`; the on-device calls need it to build the model
 * object. `responseJson` asks the cloud model for JSON output (responseMimeType
 * application/json); the on-device model ignores it and follows the prompt.
 * `recognizeText` takes a file:// or content:// URI and never deletes the file.
 */
declare class LabelAiNative extends NativeModule<LabelAiEvents> {
  status(cloudModel: string): Promise<NativeStatus>;
  download(cloudModel: string): Promise<null>;
  generate(
    target: NativeTarget,
    prompt: string,
    system: string,
    cloudModel: string,
    responseJson: boolean,
  ): Promise<NativeGenerateResult>;
  recognizeText(imageUri: string): Promise<NativeTextResult>;
}

export type LabelAi = LabelAiNative;

export function loadLabelAi(): LabelAi {
  return requireNativeModule<LabelAiNative>(MODULE_NAME);
}
