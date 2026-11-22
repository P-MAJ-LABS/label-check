/**
 * Every Remote Config parameter the app reads, with its bundled default (spec/architecture.md
 * "External services"). `CONFIG_DEFAULTS` is the one declaration: the parameter names in the
 * Firebase console must match these keys, the platform fetchers read exactly these keys, and a
 * missing or malformed remote value falls back to the default.
 *
 * `getConfig()` is usable from the first render and returns the defaults until `loadConfig()` has
 * fetched. With Firebase off (twin mode, no project in this build) it stays on the defaults.
 * Remote Config carries text and switches only, never medication data (constitution 1).
 */

/**
 * The first-run disclaimer (spec/product.md done-list 1): what the app does and does not do. Plain
 * text; the owner can replace it in Remote Config.
 */
const DISCLAIMER_TEXT = [
  'Label Check compares the ingredients on a supplement label with the medications you enter. It ' +
    'looks for interactions in a short list taken from NIH Office of Dietary Supplements and NCCIH ' +
    'fact sheets.',
  'It is not medical advice. It does not diagnose anything, and it never tells you a product is safe.',
  "Its list is not complete. If Label Check finds nothing, that does not mean a product is safe for " +
    'you.',
  'Always ask your pharmacist before taking a supplement with your medications.',
  'Your medication list stays on this phone.',
].join('\n\n');

export const CONFIG_DEFAULTS = {
  /** Cloud Gemini model for Firebase AI Logic when the on-device model can't run. */
  cloud_model: 'gemini-3.5-flash-lite',
  /** Whether label reading may fall back to the cloud (label text only) when on-device fails. */
  cloud_fallback_enabled: true,
  /** Whether barcode lookups in the NIH label database are offered. */
  dsld_lookup_enabled: true,
  disclaimer_text: DISCLAIMER_TEXT,
  /** Longest label text (characters) sent to the on-device model in one request. */
  ondevice_max_chars: 6000,
  /**
   * Set to true once a pharmacist has reviewed data/interactions.json (Sources screen notice).
   * A trust claim for the owner alone to make: the app cannot verify it, it only hides the
   * "not reviewed" notice. Anyone with write access to Remote Config can assert it, so only the
   * owner sets it, and only after a real review.
   */
  rules_reviewed: false,
} as const;

/**
 * The cloud models Remote Config may choose. Any other `cloud_model` is rejected (bundled default
 * kept): a console typo, or someone with console access, cannot point label text at a model this
 * build was not tested with. Adding one is an app update.
 */
export const CLOUD_MODELS: readonly string[] = [CONFIG_DEFAULTS.cloud_model, 'gemini-3.6-flash', 'gemini-3.8-flash'];

/** Bounds for `ondevice_max_chars`; a remote value outside them is clamped to the nearer bound. */
export const ONDEVICE_MAX_CHARS_RANGE = { min: 1000, max: 20000 } as const;

export type ConfigKey = keyof typeof CONFIG_DEFAULTS;

type Widen<T> = T extends number ? number : T extends string ? string : T extends boolean ? boolean : never;
export type ConfigValues = { readonly [K in ConfigKey]: Widen<(typeof CONFIG_DEFAULTS)[K]> };

// Object.keys loses the literal key type; CONFIG_DEFAULTS is a const literal, so this is exact.
export const CONFIG_KEYS = Object.keys(CONFIG_DEFAULTS) as readonly ConfigKey[];

/** Raw values a platform fetched; a key is absent when the server has no value for it. */
export type RawConfig = Partial<Record<ConfigKey, string>>;

export type ParsedConfig = {
  values: ConfigValues;
  /** Keys whose remote value was present but unusable, so the default was kept. */
  rejected: ConfigKey[];
};

/** Remote values over the defaults; anything malformed keeps its default and is listed. */
export function parseConfig(raw: RawConfig): ParsedConfig {
  const rejected: ConfigKey[] = [];
  const take = <T>(key: ConfigKey, fallback: T, parse: (text: string) => T | undefined): T => {
    const remote = raw[key];
    if (remote === undefined) return fallback;
    const parsed = parse(remote.trim());
    if (parsed !== undefined) return parsed;
    rejected.push(key);
    return fallback;
  };
  const text = (value: string) => (value === '' ? undefined : value);
  const flag = (value: string) => {
    const lower = value.toLowerCase();
    return lower === 'true' ? true : lower === 'false' ? false : undefined;
  };
  const positiveInt = (value: string) => {
    const n = Number(value);
    return value !== '' && Number.isInteger(n) && n > 0 ? n : undefined;
  };
  const model = (value: string) => (CLOUD_MODELS.includes(value) ? value : undefined);
  const maxChars = (value: string) => {
    const n = positiveInt(value);
    if (n === undefined) return undefined;
    const { min, max } = ONDEVICE_MAX_CHARS_RANGE;
    const bounded = Math.min(max, Math.max(min, n));
    if (bounded !== n) console.warn(`[config] ondevice_max_chars ${n} is outside ${min}-${max}; using ${bounded}.`);
    return bounded;
  };
  // ConfigValues requires every key, so a new parameter does not compile until it is parsed here.
  const values: ConfigValues = {
    cloud_model: take('cloud_model', CONFIG_DEFAULTS.cloud_model, model),
    cloud_fallback_enabled: take('cloud_fallback_enabled', CONFIG_DEFAULTS.cloud_fallback_enabled, flag),
    dsld_lookup_enabled: take('dsld_lookup_enabled', CONFIG_DEFAULTS.dsld_lookup_enabled, flag),
    disclaimer_text: take('disclaimer_text', CONFIG_DEFAULTS.disclaimer_text, text),
    ondevice_max_chars: take('ondevice_max_chars', CONFIG_DEFAULTS.ondevice_max_chars, maxChars),
    rules_reviewed: take('rules_reviewed', CONFIG_DEFAULTS.rules_reviewed, flag),
  };
  return { values, rejected };
}

/** What a platform's Remote Config fetch returns: server values, plus why a fetch failed. */
export type RemoteFetch = {
  raw: RawConfig;
  /** Set when fetching failed (offline, throttled); previously activated values still count. */
  fetchError?: string;
};

export type ConfigLoad = {
  /** Keys whose value now comes from the server. */
  remoteKeys: ConfigKey[];
  /** Keys the server sent in an unusable shape; their defaults were kept. */
  rejected: ConfigKey[];
  fetchError?: string;
};

let current: ConfigValues = CONFIG_DEFAULTS;
let applied = false;
const listeners = new Set<() => void>();

export function getConfig(): ConfigValues {
  return current;
}

/**
 * Whether a Remote Config load has been applied this session (fetched, or the last activated
 * values after a failed fetch). Until then `getConfig()` holds the bundled defaults, which the
 * server may still replace. With Firebase off it stays false: nothing will replace them.
 */
export function isConfigApplied(): boolean {
  return applied;
}

/** Calls `listener` each time `loadConfig()` applies values. Returns the unsubscribe. */
export function subscribeConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Applies one fetch's values over the defaults. The platform fetcher is passed in by startup. */
export async function loadConfig(fetchRemote: () => Promise<RemoteFetch>): Promise<ConfigLoad> {
  const { raw, fetchError } = await fetchRemote();
  const { values, rejected } = parseConfig(raw);
  current = values;
  applied = true;
  listeners.forEach((listener) => listener());
  const remoteKeys = CONFIG_KEYS.filter((key) => raw[key] !== undefined && !rejected.includes(key));
  return fetchError === undefined ? { remoteKeys, rejected } : { remoteKeys, rejected, fetchError };
}

/** Collects the values that came from the server; bundled defaults stay in this file only. */
export function readRemoteOnly(read: (key: ConfigKey) => string | undefined): RawConfig {
  const raw: RawConfig = {};
  for (const key of CONFIG_KEYS) {
    const value = read(key);
    if (value !== undefined) raw[key] = value;
  }
  return raw;
}
