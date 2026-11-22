import { AiError } from './errors';
import { readTwinSettings, resetTwin, twinBackend, twinLog } from './twin';

/** Stands in for the web page's `location` (Jest here has no DOM; native has no `location` either). */
function pageQuery(search: string) {
  Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true });
}

/** An in-memory stand-in for the tab's sessionStorage. */
function sessionStorageStub(): Map<string, string> {
  const items = new Map<string, string>();
  const stub = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  Object.defineProperty(globalThis, 'sessionStorage', { value: stub, configurable: true });
  return items;
}

beforeEach(() => resetTwin());
afterEach(() => {
  delete process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE;
  delete process.env.EXPO_PUBLIC_AI_TWIN_CLOUD;
  Reflect.deleteProperty(globalThis, 'location');
  Reflect.deleteProperty(globalThis, 'sessionStorage');
  Reflect.set(globalThis, '__DEV__', true);
});

describe('twin settings', () => {
  it('defaults to on-device ready and cloud ok; unknown values fall back to the defaults', () => {
    expect(readTwinSettings()).toEqual({ onDevice: 'ready', cloud: 'ok' });
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'sometimes';
    expect(readTwinSettings().onDevice).toBe('ready');
  });

  it('reads the environment', () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'unavailable';
    process.env.EXPO_PUBLIC_AI_TWIN_CLOUD = 'fail';
    expect(readTwinSettings()).toEqual({ onDevice: 'unavailable', cloud: 'fail' });
  });

  it('lets the query string override the environment in a development build', () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'ready';
    pageQuery('?twinOnDevice=downloadable&twinCloud=fail');
    expect(readTwinSettings()).toEqual({ onDevice: 'downloadable', cloud: 'fail' });
  });

  it('ignores the query string outside a development build', () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'unavailable';
    pageQuery('?twinOnDevice=ready');
    Reflect.set(globalThis, '__DEV__', false); // a release build
    expect(readTwinSettings().onDevice).toBe('unavailable');
  });
});

describe('twin overrides across in-app navigation (development web)', () => {
  it('keeps query overrides for later pages whose URL has no query', () => {
    sessionStorageStub();
    pageQuery('?twinOnDevice=unavailable&twinCloud=fail');
    expect(readTwinSettings()).toEqual({ onDevice: 'unavailable', cloud: 'fail' });
    pageQuery(''); // navigated home, then onwards
    expect(readTwinSettings()).toEqual({ onDevice: 'unavailable', cloud: 'fail' });
  });

  it('stores the overrides as the app starts (the twin module loads), before any AI call or navigation', () => {
    const stored = sessionStorageStub();
    pageQuery('?twinOnDevice=unavailable&twinCloud=fail'); // the URL the app was opened with
    jest.isolateModules(() => {
      jest.requireActual<typeof import('./twin')>('./twin'); // what src/ai's entry loads
    });
    expect(Object.fromEntries(stored)).toEqual({ 'labelCheck.twinOnDevice': 'unavailable', 'labelCheck.twinCloud': 'fail' });
    pageQuery(''); // the router navigated, dropping the query, before the first label was read
    expect(readTwinSettings()).toEqual({ onDevice: 'unavailable', cloud: 'fail' });
  });

  it('lets a new query value replace the stored one, leaving the other as stored', () => {
    sessionStorageStub();
    pageQuery('?twinOnDevice=unavailable&twinCloud=fail');
    readTwinSettings();
    pageQuery('?twinCloud=ok');
    expect(readTwinSettings()).toEqual({ onDevice: 'unavailable', cloud: 'ok' });
    pageQuery('');
    expect(readTwinSettings()).toEqual({ onDevice: 'unavailable', cloud: 'ok' });
  });

  it('clears what is stored with ?twinReset=1, back to the environment', () => {
    const stored = sessionStorageStub();
    process.env.EXPO_PUBLIC_AI_TWIN_CLOUD = 'fail';
    pageQuery('?twinOnDevice=downloadable&twinCloud=ok');
    readTwinSettings();
    pageQuery('?twinReset=1');
    expect(readTwinSettings()).toEqual({ onDevice: 'ready', cloud: 'fail' });
    expect(stored.size).toBe(0);
    pageQuery('?twinReset=1&twinCloud=ok');
    expect(readTwinSettings().cloud).toBe('ok');
  });

  it('never reads or writes storage in a release build', () => {
    const stored = sessionStorageStub();
    stored.set('labelCheck.twinOnDevice', 'unavailable');
    Reflect.set(globalThis, '__DEV__', false); // a release build
    pageQuery('?twinCloud=fail');
    expect(readTwinSettings()).toEqual({ onDevice: 'ready', cloud: 'ok' });
    expect([...stored]).toEqual([['labelCheck.twinOnDevice', 'unavailable']]);
  });
});

describe('twin backend', () => {
  it('answers with the label split into JSON, reports its target, and logs the prompt', async () => {
    const answer = await twinBackend.call({ target: 'cloud', system: 'sys', prompt: 'Zinc 10 mg, Copper 1 mg' });
    expect(answer).toEqual({ text: '{"ingredients":["Zinc","Copper"]}', ranOn: 'cloud' });
    expect(twinLog()).toEqual([{ target: 'cloud', system: 'sys', prompt: 'Zinc 10 mg, Copper 1 mg' }]);
  });

  it('rejects with the contract codes when a side is off', async () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'unavailable';
    process.env.EXPO_PUBLIC_AI_TWIN_CLOUD = 'fail';
    await expect(twinBackend.call({ target: 'on-device', system: '', prompt: 'Zinc' })).rejects.toMatchObject({
      code: 'ERR_ON_DEVICE_UNAVAILABLE',
    });
    await expect(twinBackend.call({ target: 'cloud', system: '', prompt: 'Zinc' })).rejects.toBeInstanceOf(AiError);
    await expect(twinBackend.download(() => undefined)).rejects.toMatchObject({ code: 'ERR_ON_DEVICE_UNAVAILABLE' });
  });

  it('downloads a downloadable model with progress, then reports it ready', async () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'downloadable';
    expect(await twinBackend.status()).toBe('downloadable');
    const fractions: (number | null)[] = [];
    const done = twinBackend.download(({ fraction }) => fractions.push(fraction));
    expect(await twinBackend.status()).toBe('downloading');
    await done;
    expect(fractions).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(await twinBackend.status()).toBe('ready');
  });
});
