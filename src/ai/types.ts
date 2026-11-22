/**
 * The AI adapter contract (twins/ai.md; constitution 4, 5). One `AiBackend` per mode: the platform
 * pair `ai.native.ts` (modules/label-ai) / `ai.web.ts` (firebase/ai hybrid inference), and
 * `twin.ts`. `adapter.ts` wraps a backend into the `AiAdapter` the app calls, adding the checks
 * every backend shares (privacy guard, reported source, empty answers).
 */

/** Where one model call runs. Routing between the two is src/extract's job, not the adapter's. */
export type AiTarget = 'on-device' | 'cloud';

/** On-device model availability, as the SDK reports it. */
export type ModelStatus = 'ready' | 'downloadable' | 'downloading' | 'unavailable';

/** Download progress; `fraction` is 0..1, or null when the platform has not said how big the model is. */
export type DownloadProgress = { fraction: number | null };

export type GenerateRequest = {
  target: AiTarget;
  /** System instruction: the task only. Holds no supplement, drug, label or medication names. */
  system: string;
  /** The user part: the label text only (spec/architecture.md "Pipeline" step 2). */
  prompt: string;
  /**
   * Aborts the call (src/extract's deadline, or the person's Cancel). A backend whose SDK takes a
   * signal passes it on (web); the caller stops waiting either way, so a late answer is dropped.
   */
  signal?: AbortSignal;
};

export type GenerateResult = {
  text: string;
  /** Where the call actually ran, from the SDK's reported inference source, never from `target`. */
  ranOn: AiTarget;
};

/** What the app calls. Every method rejects with an `AiError` (errors.ts). */
export interface AiAdapter {
  status(): Promise<ModelStatus>;
  /** Downloads the on-device model; resolves when done. A generate call never starts a download. */
  download(onProgress?: (progress: DownloadProgress) => void): Promise<void>;
  /**
   * One call on `request.target`. Refused before sending when the system or prompt text contains
   * a registered forbidden term (src/net; ERR_PROMPT_REFUSED), or while the saved medication list
   * can't be read, so nothing can be checked (ERR_MEDS_UNREADABLE). Rejects ERR_WRONG_TARGET when the
   * SDK reports a different inference source than the one asked for.
   */
  generate(request: GenerateRequest): Promise<GenerateResult>;
}

/** One mode's model calls, as the SDK reports them. Only `adapter.ts` calls a backend. */
export interface AiBackend {
  status(): Promise<ModelStatus>;
  download(onProgress: (progress: DownloadProgress) => void): Promise<void>;
  /** Exactly one call on `request.target`; `ranOn` is the reported inference source. Rejects with an AiError. */
  call(request: GenerateRequest): Promise<GenerateResult>;
}
