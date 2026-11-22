/**
 * The Firebase AI Logic twin (twins/ai.md): the backend in twin mode (development, tests, judging).
 * It makes no Firebase call and no request. A release build never runs it (resolveAiMode refuses).
 *
 * - On-device status from EXPO_PUBLIC_AI_TWIN_ON_DEVICE (ready | unavailable | downloadable,
 *   default ready); cloud from EXPO_PUBLIC_AI_TWIN_CLOUD (ok | fail, default ok). In a development
 *   build on web, `?twinOnDevice=…&twinCloud=…` overrides both, read on every call, so a judge can
 *   switch them without rebuilding; they are kept in sessionStorage across in-app navigation until
 *   replaced or cleared with `?twinReset=1`.
 * - `generate` answers deterministically with the label splitter (src/ingredients) as
 *   `{"ingredients": [...]}`, after 300 ms on device or 800 ms in the cloud, and reports the
 *   target it ran on.
 * - Every prompt it receives is kept in `twinLog()`, so tests can prove what reached a prompt.
 */
import { splitLabelText } from '../ingredients';
import { AiError } from './errors';
import type { AiBackend, AiTarget, DownloadProgress, GenerateRequest, ModelStatus } from './types';

type TwinOnDevice = 'ready' | 'unavailable' | 'downloadable';
type TwinCloud = 'ok' | 'fail';
export type TwinSettings = { onDevice: TwinOnDevice; cloud: TwinCloud };

/** One prompt as the twin received it. */
export type TwinLogEntry = { target: AiTarget; system: string; prompt: string };

const LATENCY_MS: Record<AiTarget, number> = { 'on-device': 300, cloud: 800 };
const DOWNLOAD_STEPS = [0, 0.25, 0.5, 0.75, 1];
const DOWNLOAD_STEP_MS = 100;

const log: TwinLogEntry[] = [];
let download: 'none' | 'running' | 'done' = 'none';

const ON_DEVICE_VALUES: readonly TwinOnDevice[] = ['ready', 'unavailable', 'downloadable'];
const CLOUD_VALUES: readonly TwinCloud[] = ['ok', 'fail'];

function pick<T extends string>(allowed: readonly T[], value: string | null | undefined, fallback: T): T {
  const found = allowed.find((option) => option === value?.trim());
  return found ?? fallback;
}

/** Query parameters a tester can set on web, and where each is kept for the rest of the tab's session. */
const OVERRIDES = { twinOnDevice: 'labelCheck.twinOnDevice', twinCloud: 'labelCheck.twinCloud' } as const;
type OverrideName = keyof typeof OVERRIDES;
type Overrides = Partial<Record<OverrideName, string>>;

/** The tab's sessionStorage, or null (native, or a browser that refuses storage). */
function sessionStore(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch (error) {
    // Reading sessionStorage throws a SecurityError when the browser blocks site storage.
    console.warn('Twin: sessionStorage unavailable; query overrides last for this page only.', error);
    return null;
  }
}

/**
 * Twin overrides in a development build on web, empty elsewhere (native has no `location`). A
 * query value replaces the stored one and is kept in sessionStorage, so in-app navigation (which
 * drops the query string) keeps it; `?twinReset=1` clears what is stored.
 */
function devOverrides(): Overrides {
  if (!__DEV__) return {};
  const search = globalThis.location?.search;
  const query = new URLSearchParams(typeof search === 'string' ? search : '');
  const store = sessionStore();
  const names = Object.keys(OVERRIDES) as OverrideName[];
  if (query.get('twinReset') === '1') names.forEach((name) => store?.removeItem(OVERRIDES[name]));
  const overrides: Overrides = {};
  for (const name of names) {
    const fromQuery = query.get(name);
    if (fromQuery !== null) store?.setItem(OVERRIDES[name], fromQuery);
    const value = fromQuery ?? store?.getItem(OVERRIDES[name]) ?? null;
    if (value !== null) overrides[name] = value;
  }
  return overrides;
}

/**
 * Keeps the page's query overrides in sessionStorage now, before the person (or a judge) navigates
 * and the router drops the query string. Called once when this module loads, which is at app start:
 * Expo Router loads every route module up front, and the check routes import src/ai through
 * src/check and src/extract. Without it, an override was only kept by the first AI call, so one
 * typed on the home page was lost by the time a label was read.
 */
export function rememberTwinOverrides(): void {
  devOverrides();
}
rememberTwinOverrides();

/** The twin's configuration right now: dev web overrides (query, then session) over environment over defaults. */
export function readTwinSettings(): TwinSettings {
  const overrides = devOverrides();
  const onDevice = overrides.twinOnDevice ?? process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE;
  const cloud = overrides.twinCloud ?? process.env.EXPO_PUBLIC_AI_TWIN_CLOUD;
  return { onDevice: pick(ON_DEVICE_VALUES, onDevice, 'ready'), cloud: pick(CLOUD_VALUES, cloud, 'ok') };
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function currentStatus(): ModelStatus {
  const { onDevice } = readTwinSettings();
  if (onDevice !== 'downloadable') return onDevice;
  return download === 'done' ? 'ready' : download === 'running' ? 'downloading' : 'downloadable';
}

export const twinBackend: AiBackend = {
  status: () => Promise.resolve(currentStatus()),

  async download(onProgress: (progress: DownloadProgress) => void) {
    const status = currentStatus();
    if (status === 'ready') return;
    if (status === 'unavailable') throw new AiError('ERR_ON_DEVICE_UNAVAILABLE', 'twin: on-device unavailable');
    download = 'running';
    for (const fraction of DOWNLOAD_STEPS) {
      onProgress({ fraction });
      await wait(DOWNLOAD_STEP_MS);
    }
    download = 'done';
  },

  async call(request: GenerateRequest) {
    log.push({ target: request.target, system: request.system, prompt: request.prompt });
    await wait(LATENCY_MS[request.target]);
    if (request.target === 'on-device' && currentStatus() !== 'ready') {
      throw new AiError('ERR_ON_DEVICE_UNAVAILABLE', `twin: on-device ${currentStatus()}`);
    }
    if (request.target === 'cloud' && readTwinSettings().cloud === 'fail') {
      throw new AiError('ERR_GENERATE_FAILED', 'twin: cloud set to fail');
    }
    return { text: JSON.stringify({ ingredients: splitLabelText(request.prompt) }), ranOn: request.target };
  },
};

/** Every prompt the twin has received since the last reset, oldest first. */
export function twinLog(): readonly TwinLogEntry[] {
  return [...log];
}

/** Clears the prompt log and any finished download (tests). */
export function resetTwin(): void {
  log.length = 0;
  download = 'none';
}
