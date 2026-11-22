/**
 * The whole pipeline over the real AI twin (twins/ai.md), in each twin configuration, with the
 * twin's real latency. Only Remote Config is stood in for (cloud_fallback_enabled,
 * ondevice_max_chars); the adapter, privacy guard, twin, splitter and normaliser are the real ones.
 */
import { resetTwin, twinLog } from '../ai';
import { registerForbiddenTerms } from '../net';
import { extractIngredients, needsCloudConsent } from './index';

// The Firebase platform file needs a native Firebase app; twin mode never calls it.
jest.mock('../firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

let mockCloudFallback = true;
let mockMaxChars = 6000;
jest.mock('../firebase', () => {
  const actual = jest.requireActual<typeof import('../firebase')>('../firebase');
  return {
    ...actual,
    getConfig: () => ({
      ...actual.getConfig(),
      cloud_fallback_enabled: mockCloudFallback,
      ondevice_max_chars: mockMaxChars,
    }),
  };
});

const LABEL =
  'Supplement Facts: Vitamin K (as phytonadione) 120 mcg, Calcium 200 mg, Magnesium 50 mg. ' +
  'Other ingredients: cellulose, magnesium stearate.';

const EXPECTED = {
  ingredients: ['vitamin k', 'calcium', 'magnesium', 'cellulose', 'magnesium stearate'],
  recognised: ['vitamin k', 'calcium', 'magnesium'],
  unrecognised: ['cellulose', 'magnesium stearate'],
  foundByTextSearch: [],
  ungrounded: 0,
};

function twin(onDevice: string, cloud: string) {
  process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = onDevice;
  process.env.EXPO_PUBLIC_AI_TWIN_CLOUD = cloud;
}

let warn: jest.SpyInstance;
const unregister: (() => void)[] = [];

beforeEach(() => {
  resetTwin();
  mockCloudFallback = true;
  mockMaxChars = 6000;
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warn.mockRestore();
  unregister.splice(0).forEach((off) => off());
  delete process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE;
  delete process.env.EXPO_PUBLIC_AI_TWIN_CLOUD;
});

jest.setTimeout(10_000);

describe('extractIngredients over the twin', () => {
  it('on-device ready: read on this phone, no fallback, one on-device prompt', async () => {
    twin('ready', 'ok');
    const result = await extractIngredients(LABEL);
    expect(result).toEqual({ ...EXPECTED, ranOn: 'on-device', fallbackReason: null });
    expect(twinLog().map((e) => e.target)).toEqual(['on-device']);
  });

  it('on-device unavailable, cloud ok: read in the cloud, and says why', async () => {
    twin('unavailable', 'ok');
    const result = await extractIngredients(LABEL);
    expect(result).toEqual({
      ...EXPECTED,
      ranOn: 'cloud',
      fallbackReason: "The on-device model isn't available on this phone, so the label was read in Google's cloud.",
    });
    expect(twinLog().map((e) => e.target)).toEqual(['cloud']);
  });

  it('on-device unavailable, cloud fails: text search, and says why', async () => {
    twin('unavailable', 'fail');
    const result = await extractIngredients(LABEL);
    expect(result).toEqual({
      ...EXPECTED,
      ranOn: 'text-search',
      fallbackReason:
        "The on-device model isn't available on this phone, and the label couldn't be read in Google's cloud " +
        '(check your connection), so the ingredients were found by text search (no AI).',
    });
    expect(twinLog().map((e) => e.target)).toEqual(['cloud']);
  });

  it('cloud fallback disabled: never calls the cloud, text search', async () => {
    twin('unavailable', 'ok');
    mockCloudFallback = false;
    const result = await extractIngredients(LABEL);
    expect(result).toEqual({
      ...EXPECTED,
      ranOn: 'text-search',
      fallbackReason:
        "The on-device model isn't available on this phone, and reading labels in Google's cloud is turned off, " +
        'so the ingredients were found by text search (no AI).',
    });
    expect(twinLog()).toEqual([]);
  });

  it('a model not yet downloaded says so, and the cloud reads the label', async () => {
    twin('downloadable', 'ok');
    const result = await extractIngredients(LABEL);
    expect(result.ranOn).toBe('cloud');
    expect(result.fallbackReason).toBe(
      "The on-device model hasn't been downloaded yet (you can download it in Settings), so the label was read in Google's cloud.",
    );
  });

  it('sends the label text alone as the prompt, truncated for on-device only; the system part names nothing', async () => {
    twin('ready', 'ok');
    mockMaxChars = 40;
    await extractIngredients(LABEL);
    twin('unavailable', 'ok');
    await extractIngredients(LABEL);
    const [onDevice, cloud] = twinLog();
    expect(onDevice?.prompt).toBe(LABEL.slice(0, 40));
    expect(cloud?.prompt).toBe(LABEL);
    expect(cloud?.system).toContain('{"ingredients": ["name", "name"]}');
    expect(cloud?.system).not.toMatch(/vitamin|phytonadione|calcium/i);
  });

  it('a long label cut for the on-device model loses nothing, and says it was cut', async () => {
    twin('ready', 'ok');
    const filler = 'Proprietary herbal blend: chamomile flower, peppermint leaf, lemon balm, rose hips. '.repeat(140);
    const long = `Supplement Facts: Zinc 10 mg. ${filler}Vitamin K 100 mcg`;
    expect(long.length).toBeGreaterThan(11_800);
    const result = await extractIngredients(long);
    expect(twinLog()[0]?.prompt).toHaveLength(6000);
    expect(result.ranOn).toBe('on-device');
    expect(result.recognised).toEqual(expect.arrayContaining(['zinc', 'chamomile', 'vitamin k']));
    expect(result.foundByTextSearch).toEqual(['vitamin k']);
    expect(result.fallbackReason).toBe(
      'The label was too long for the on-device model, so it read the first 6,000 characters on this phone; ' +
        'the whole label was also searched for known supplement names (no AI).',
    );
  });

  it('returns nothing, without calling the AI, for empty text', async () => {
    expect(await extractIngredients('  \n ')).toEqual({
      ingredients: [],
      recognised: [],
      unrecognised: [],
      foundByTextSearch: [],
      ungrounded: 0,
      ranOn: 'text-search',
      fallbackReason: null,
    });
    expect(twinLog()).toEqual([]);
  });
});

describe('privacy: a stored medication name never reaches a prompt', () => {
  const WITH_MED = `${LABEL} Warning: if you take Warfarin, ask your doctor before use.`;

  it('control: without the name registered, the label text (and the name) reaches the cloud prompt', async () => {
    twin('unavailable', 'ok');
    await extractIngredients(WITH_MED);
    expect(twinLog().some((e) => e.target === 'cloud' && /warfarin/i.test(e.prompt))).toBe(true);
  });

  it.each([
    ['unavailable', 'ok'],
    ['ready', 'ok'],
  ])('on-device %s, cloud %s: refused before sending, read by text search', async (onDevice, cloud) => {
    unregister.push(registerForbiddenTerms(() => ['warfarin']));
    twin(onDevice, cloud);
    const result = await extractIngredients(WITH_MED);
    expect(twinLog()).toEqual([]);
    expect(result.ranOn).toBe('text-search');
    expect(result.fallbackReason).toMatch(/the label text includes a name from your medication list, which never leaves this phone/i);
    expect(result.fallbackReason).toMatch(/so the ingredients were found by text search \(no AI\)\.$/);
    expect(result.fallbackReason).not.toMatch(/warfarin/i);
    expect(result.recognised).toEqual(['vitamin k', 'calcium', 'magnesium']);
  });
});

describe("cloud: 'ask' (a photo's text): nothing reaches the cloud until the person agrees", () => {
  const PHOTO_TEXT = `  Rx for: Jane Doe\n${LABEL}\n  `;

  it('on-device unavailable: stops before the cloud with the exact text it would send; no prompt at all', async () => {
    twin('unavailable', 'ok');
    const answer = await extractIngredients(PHOTO_TEXT, { cloud: 'ask' });
    expect(answer).toEqual({ needsCloudConsent: true, labelText: PHOTO_TEXT.trim() });
    expect(twinLog()).toEqual([]);
  });

  it('after consent, the cloud prompt is exactly the text that was shown', async () => {
    twin('unavailable', 'ok');
    const answer = await extractIngredients(PHOTO_TEXT, { cloud: 'ask' });
    if (!needsCloudConsent(answer)) throw new Error('expected a consent request');
    const result = await extractIngredients(answer.labelText, { cloud: 'allowed' });
    expect(result.ranOn).toBe('cloud');
    expect(twinLog()).toEqual([expect.objectContaining({ target: 'cloud', prompt: answer.labelText })]);
  });

  it('declined: text search, no prompt, and the reason says the person chose it', async () => {
    twin('unavailable', 'ok');
    const result = await extractIngredients(LABEL, { cloud: 'declined' });
    expect(result).toEqual({
      ...EXPECTED,
      ranOn: 'text-search',
      fallbackReason:
        "The on-device model isn't available on this phone, and you chose not to send the label to Google's cloud, " +
        'so the ingredients were found by text search (no AI).',
    });
    expect(twinLog()).toEqual([]);
  });

  it('on-device ready: nothing changes, no question, read on this phone', async () => {
    twin('ready', 'ok');
    const result = await extractIngredients(LABEL, { cloud: 'ask' });
    expect(result).toEqual({ ...EXPECTED, ranOn: 'on-device', fallbackReason: null });
    expect(twinLog().map((e) => e.target)).toEqual(['on-device']);
  });

  it('cloud reading turned off: no question, text search as before', async () => {
    twin('unavailable', 'ok');
    mockCloudFallback = false;
    const result = await extractIngredients(LABEL, { cloud: 'ask' });
    expect(needsCloudConsent(result)).toBe(false);
    expect(result).toMatchObject({ ranOn: 'text-search' });
    expect(twinLog()).toEqual([]);
  });

  it('the privacy guard still applies after consent: a medication name is never sent', async () => {
    unregister.push(registerForbiddenTerms(() => ['warfarin']));
    twin('unavailable', 'ok');
    const answer = await extractIngredients(`${LABEL} Take with warfarin only if told.`, { cloud: 'ask' });
    if (!needsCloudConsent(answer)) throw new Error('expected a consent request');
    const result = await extractIngredients(answer.labelText, { cloud: 'allowed' });
    expect(twinLog()).toEqual([]);
    expect(result.ranOn).toBe('text-search');
    expect(result.fallbackReason).toMatch(/a name from your medication list/);
  });
});
