/**
 * The privacy proof (constitution 1 and 5; spec/product.md done-list 13): no outbound request, AI
 * prompt or log line carries a stored or quick-check medication name, brand or ingredient.
 *
 * Everything runs through the real modules: the saved store (src/meds, both storage backends),
 * quick check's list, src/net, the AI adapter and its backends (twin, Android, web), src/extract,
 * the real DSLD adapter and Firebase startup. Only the platform edges are stood in for, and each
 * records what it was handed: global `fetch`, expo-sqlite (a real in-memory SQLite) / localStorage,
 * the LabelAi native module, React Native Firebase and the Firebase JS SDK.
 *
 * Each case builds a fresh "app" (`openApp`, its own module registry), so the saved list is read
 * back from storage at open, exactly as on a phone after a restart. The captures are searched by a
 * normaliser written here, independent of src/net's, blind to case, accents, whitespace, line
 * breaks and hyphenated line breaks, plain or URL-encoded.
 *
 * The last block is static: src/net is the only code that can open a connection, and every model
 * call goes through src/ai's adapter (and so through its prompt guard).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expectNone, importsOf, REPO, shown, sourceFiles, SRC } from './source-scan';

// ---- Platform edges: each one records what crossed it. ----------------------------------------

type Capture = { edge: string; text: string };
const mockCaptured: Capture[] = [];

/** Every argument as text; objects as JSON (class instances by their own fields). */
function mockText(values: readonly unknown[]): string {
  return values
    .map((value) => {
      if (typeof value === 'string') return value;
      if (value instanceof Error) return `${value.name}: ${value.message} ${JSON.stringify(value)}`;
      try {
        return JSON.stringify(value) ?? String(value);
      } catch {
        return String(value);
      }
    })
    .join(' ');
}

function mockRecord(edge: string, values: readonly unknown[]): void {
  mockCaptured.push({ edge, text: mockText(values) });
}

/** Expo-sqlite over Node's SQLite: `null` opens a new empty database; 'open' / 'read' make that step throw. */
let mockSqlite: DatabaseSync | null = null;
let mockSqliteBroken: 'no' | 'open' | 'read' = 'no';

/** Copies a row into this realm (Jest's `instanceof Uint8Array` is per realm). */
function mockRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = ArrayBuffer.isView(value) ? Uint8Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) : value;
  }
  return out;
}

function mockOpenDatabase() {
  if (mockSqliteBroken === 'open') throw new Error('SQLiteErrorException: unable to open database file');
  mockSqlite ??= new DatabaseSync(':memory:');
  const db = mockSqlite;
  const all = (sql: string) => {
    if (mockSqliteBroken === 'read' && sql.includes('FROM medications')) throw new Error('database disk image is malformed');
    return db.prepare(sql).all().map(mockRow);
  };
  return {
    execSync: (sql: string) => db.exec(sql),
    getFirstSync: (sql: string) => all(sql)[0] ?? null,
    getAllSync: all,
    runAsync: async (sql: string, params: (string | null)[]) => db.prepare(sql).run(...params),
    withTransactionSync: (task: () => void) => {
      db.exec('BEGIN');
      try {
        task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
jest.mock('expo-sqlite', () => ({ openDatabaseSync: () => mockOpenDatabase() }));

/** The LabelAi native module (Android AI): status is settable; generate answers with a name on the clean label. */
let mockNativeStatus = 'ready';
jest.mock('../modules/label-ai', () => ({
  DOWNLOAD_EVENT: 'onDownloadProgress',
  loadLabelAi: () => ({
    status: (...args: unknown[]) => (mockRecord('label-ai status', args), Promise.resolve(mockNativeStatus)),
    download: (...args: unknown[]) => (mockRecord('label-ai download', args), Promise.resolve(null)),
    addListener: () => ({ remove: () => undefined }),
    generate: (target: string, ...rest: unknown[]) => {
      mockRecord('label-ai generate', [target, ...rest]);
      return Promise.resolve({ text: '{"ingredients":["Vitamin K"]}', ranOn: target });
    },
  }),
}));

/** A module whose every export is a function recording its arguments and returning `answers[name]` (or undefined). */
function mockSdk(edge: string, answers: Record<string, (...args: unknown[]) => unknown> = {}) {
  return new Proxy(
    {},
    {
      get: (_target, name) =>
        typeof name !== 'string' || name === '__esModule' || name === 'then' || name === 'default'
          ? undefined
          : (...args: unknown[]) => {
              mockRecord(`${edge} ${name}`, args);
              return answers[name]?.(...args);
            },
    },
  );
}

/** A class whose constructor and methods record their arguments. */
function mockSdkClass(edge: string) {
  return class {
    constructor(...args: unknown[]) {
      mockRecord(`${edge} new`, args);
    }
    configure(...args: unknown[]) {
      mockRecord(`${edge} configure`, args);
    }
  };
}

const mockApp = () => ({ name: '[DEFAULT]' });
const mockResolved = () => Promise.resolve();
const mockRemoteValue = () => ({ getSource: () => 'default', asString: () => '' });

jest.mock('@react-native-firebase/app', () => mockSdk('rnfb/app', { getApps: () => [mockApp()], getApp: mockApp }));
jest.mock('@react-native-firebase/app-check', () => ({
  ReactNativeFirebaseAppCheckProvider: mockSdkClass('rnfb/app-check provider'),
  initializeAppCheck: (...args: unknown[]) => {
    mockRecord('rnfb/app-check initializeAppCheck', args);
    return { initializeAppCheck: (...more: unknown[]) => (mockRecord('rnfb/app-check instance', more), Promise.resolve()) };
  },
  getToken: (...args: unknown[]) => (mockRecord('rnfb/app-check getToken', args), Promise.resolve({ token: 'token' })),
}));
jest.mock('@react-native-firebase/auth', () =>
  mockSdk('rnfb/auth', { getAuth: () => ({ currentUser: null }), signInAnonymously: mockResolved }),
);
jest.mock('@react-native-firebase/remote-config', () =>
  mockSdk('rnfb/remote-config', { getRemoteConfig: () => ({}), fetchAndActivate: mockResolved, getValue: mockRemoteValue }),
);

jest.mock('firebase/app', () => mockSdk('firebase/app', { getApps: () => [mockApp()], initializeApp: mockApp }));
jest.mock('firebase/app-check', () => ({
  CustomProvider: mockSdkClass('firebase/app-check CustomProvider'),
  ReCaptchaEnterpriseProvider: mockSdkClass('firebase/app-check ReCaptcha'),
  initializeAppCheck: (...args: unknown[]) => (mockRecord('firebase/app-check initializeAppCheck', args), {}),
  getToken: (...args: unknown[]) => (mockRecord('firebase/app-check getToken', args), Promise.resolve({ token: 'token' })),
}));
jest.mock('firebase/auth', () => mockSdk('firebase/auth', { getAuth: () => ({ currentUser: null }), signInAnonymously: mockResolved }));
jest.mock('firebase/remote-config', () =>
  mockSdk('firebase/remote-config', { getRemoteConfig: () => ({}), fetchAndActivate: mockResolved, getValue: mockRemoteValue }),
);
jest.mock('firebase/ai', () => ({
  InferenceMode: { ONLY_ON_DEVICE: 'only_on_device', ONLY_IN_CLOUD: 'only_in_cloud' },
  InferenceSource: { ON_DEVICE: 'on_device', IN_CLOUD: 'in_cloud' },
  GoogleAIBackend: mockSdkClass('firebase/ai GoogleAIBackend'),
  getAI: (...args: unknown[]) => (mockRecord('firebase/ai getAI', args), {}),
  getGenerativeModel: (ai: unknown, params: { mode: string }) => {
    mockRecord('firebase/ai getGenerativeModel', [params]);
    return {
      generateContent: (...args: unknown[]) => {
        mockRecord('firebase/ai generateContent', args);
        const inferenceSource = params.mode === 'only_on_device' ? 'on_device' : 'in_cloud';
        return Promise.resolve({ response: { inferenceSource, text: () => '{"ingredients":["Vitamin K"]}' } });
      },
    };
  },
}));

// ---- Opening the app ---------------------------------------------------------------------------

type App = {
  net: typeof import('../src/net');
  meds: typeof import('../src/meds');
  ai: typeof import('../src/ai');
  extract: typeof import('../src/extract');
  dsld: typeof import('../src/dsld');
  firebase: typeof import('../src/firebase');
};
type Platform = 'android' | 'web';

/** The web side of each platform pair this proof crosses (Jest resolves the native side by default). */
const WEB_SIDES = [
  ['../src/meds/store', '../src/meds/store.web'],
  ['../src/firebase/firebase', '../src/firebase/firebase.web'],
  ['../src/ai/ai', '../src/ai/ai.web'],
] as const;

/** A freshly started app: new module registry, so the saved list is read from storage now, as at launch. */
function openApp(platform: Platform): App {
  // resetModules, not isolateModules: a doMock factory's module must belong to the same registry as its importers.
  jest.resetModules();
  for (const [path, web] of WEB_SIDES) {
    if (platform === 'web') jest.doMock(path, () => jest.requireActual(web));
    else jest.dontMock(path);
  }
  // requireActual: these entry modules are never mocked; what they import resolves through the mocks above.
  const app: App = {
    net: jest.requireActual('../src/net'),
    meds: jest.requireActual('../src/meds'),
    ai: jest.requireActual('../src/ai'),
    extract: jest.requireActual('../src/extract'),
    dsld: jest.requireActual('../src/dsld'),
    firebase: jest.requireActual('../src/firebase'),
  };
  // As src/app/_layout.tsx does at load: the saved list registers its names before anything is sent.
  app.meds.medicationStore();
  captureFetch();
  return app;
}

/** localStorage for the web side: one string map that survives "restarts". */
const webStorage = new Map<string, string>();
const memoryStorage = {
  getItem: (key: string) => webStorage.get(key) ?? null,
  setItem: (key: string, value: string) => void webStorage.set(key, value),
  removeItem: (key: string) => void webStorage.delete(key),
};

/** The person's saved list, entered as MedSearch does (a suggestion, or "Save as unrecognised"), then the app restarts. */
async function saveList(platform: Platform): Promise<void> {
  const { meds } = openApp(platform);
  const pick = (query: string, name: string) => {
    const hit = meds.searchLexicon(query).find((s) => s.name === name);
    if (hit === undefined) throw new Error(`lexicon has no ${name}`);
    return { displayName: hit.label, rxcui: hit.rxcui, ingredients: hit.ingredients };
  };
  const store = meds.medicationStore();
  for (const choice of [pick('warf', 'warfarin'), pick('Lanox', 'Lanoxin'), { displayName: 'zzqx-med', rxcui: null, ingredients: [] }]) {
    await expect(store.add(choice)).resolves.toMatchObject({ status: 'added' });
  }
  expect(store.list().map((m) => m.displayName)).toEqual(['warfarin', 'Lanoxin (digoxin)', 'zzqx-med']);
}

/** Quick check's customer list (memory only), on the app that is running. */
function addQuickCheck({ meds }: App): void {
  const hit = meds.searchLexicon('sertral').find((s) => s.name === 'sertraline');
  if (hit === undefined) throw new Error('lexicon has no sertraline');
  expect(meds.quickCheckList().add({ displayName: hit.label, rxcui: hit.rxcui, ingredients: hit.ingredients })).toMatchObject({
    status: 'added',
  });
}

// ---- What must never leave, and how captures are searched --------------------------------------

/** Every saved and quick-check name, brand and ingredient in this scenario. */
const NAMES = ['warfarin', 'Lanoxin', 'digoxin', 'Lanoxin (digoxin)', 'zzqx-med', 'sertraline'];

/** Search form: decoded if URL-encoded, NFKD without marks, lower case, JSON "\n" as a break, hyphenated breaks joined, no whitespace. */
function searchable(text: string): string[] {
  const forms = [text];
  try {
    forms.push(decodeURIComponent(text.replace(/\+/g, ' ')));
  } catch {
    // Not URL-encoded text: the raw form is searched alone.
  }
  return forms.map((form) =>
    form
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/\\[nrt]/g, '\n')
      .replace(/-[ \t]*\r?\n\s*/g, '')
      .replace(/\s+/g, ''),
  );
}

/** Each capture that holds a name, as "edge: name". */
function leaks(captures: readonly Capture[]): string[] {
  return captures.flatMap(({ edge, text }) => {
    const forms = searchable(text);
    return NAMES.filter((name) => forms.some((form) => form.includes(searchable(name)[0] ?? name))).map(
      (name) => `${edge}: "${name}" in ${text.slice(0, 160)}`,
    );
  });
}

let fetchSpy: jest.SpiedFunction<typeof fetch>;
let fetchAnswers: Response[] = [];

/**
 * Stands in for the network at the global `fetch`. Installed after the app's modules load: loading
 * expo installs its own global fetch, which would otherwise replace this one.
 */
function captureFetch(): void {
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    mockRecord('fetch url', [String(input)]);
    mockRecord('fetch headers', [init?.headers ?? {}]);
    mockRecord('fetch body', [init?.body ?? '']);
    return fetchAnswers.shift() ?? new Response('{"hits":[]}', { status: 200 });
  });
}
const consoleSpies: jest.SpyInstance[] = [];
const ENV_KEYS = ['EXPO_PUBLIC_AI_MODE', 'EXPO_PUBLIC_AI_TWIN_ON_DEVICE', 'EXPO_PUBLIC_AI_TWIN_CLOUD', 'EXPO_PUBLIC_DSLD_MODE'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  mockCaptured.length = 0;
  mockSqlite = null;
  mockSqliteBroken = 'no';
  mockNativeStatus = 'ready';
  webStorage.clear();
  fetchAnswers = [];
  Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage, configurable: true });
  Reflect.deleteProperty(globalThis, 'LanguageModel');
  for (const level of ['info', 'warn', 'error'] as const) {
    consoleSpies.push(jest.spyOn(console, level).mockImplementation((...args: unknown[]) => mockRecord(`console.${level}`, args)));
  }
});

afterEach(() => {
  jest.restoreAllMocks();
  consoleSpies.length = 0;
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

/** Everything that crossed an edge, plus the twin's prompt log: none of it may hold a name. */
function expectNoNameLeft(app: App): void {
  const prompts = app.ai.twinLog().map((p) => ({ edge: `twin ${p.target} prompt`, text: `${p.prompt}\n${p.system}` }));
  expectNone(leaks([...mockCaptured, ...prompts]), 'A medication name crossed an edge of the app:');
}

const edgeCount = (prefix: string) => mockCaptured.filter((c) => c.edge.startsWith(prefix)).length;

// ---- The labels a typed check reads ------------------------------------------------------------

/** No medication name: a model may read it, and the proof checks the model really got it. */
const CLEAN_LABEL = 'Supplement Facts: Vitamin K (as phytonadione) 120 mcg, Ginkgo biloba leaf extract 60 mg.';

/** The same label, mentioning a name from the saved or quick-check list, as printed or as OCR returns it. */
const NAMED_LABELS = [
  `${CLEAN_LABEL} Do not take with Warfarin.`,
  `${CLEAN_LABEL} Do not take with War-\nfarin.`,
  `${CLEAN_LABEL} Avoid with WARFARÍN or anticoagulants.`,
  `${CLEAN_LABEL} Not for use with Lanoxin.`,
  `${CLEAN_LABEL} Ask a doctor if you take digo-\n  xin.`,
  `${CLEAN_LABEL} Contains zzqx-med.`,
  `${CLEAN_LABEL} Do not combine with SERTRALINE.`,
];

/** The named labels are refused before any model sees them, and the check completes by text search. */
async function expectNamedLabelsReadByTextSearch(app: App, modelEdge: string): Promise<void> {
  const before = edgeCount(modelEdge);
  const twinBefore = app.ai.twinLog().length;
  const results = [];
  for (const label of NAMED_LABELS) results.push(await app.extract.extractIngredients(label));
  expectNoNameLeft(app); // first: what a model received is the point
  for (const result of results) {
    expect(result.ranOn).toBe('text-search');
    expect(result.recognised).toEqual(expect.arrayContaining(['vitamin k', 'ginkgo']));
    expect(result.fallbackReason).toMatch(/name from your medication list, which never leaves this phone/);
  }
  expect(edgeCount(modelEdge)).toBe(before);
  expect(app.ai.twinLog().length).toBe(twinBefore);
}

// ---- The proof --------------------------------------------------------------------------------

describe.each<Platform>(['android', 'web'])('privacy on %s', (platform) => {
  beforeEach(() => saveList(platform));

  it('the saved list survives a restart and is what the proof protects', () => {
    const app = openApp(platform);
    expect(app.meds.medicationStore().list().map((m) => m.displayName)).toEqual(['warfarin', 'Lanoxin (digoxin)', 'zzqx-med']);
  });

  it.each([
    ['on-device ready', 'ready', 'ok', 'on-device'],
    ['on-device unavailable, cloud ok', 'unavailable', 'ok', 'cloud'],
    ['on-device unavailable, cloud fails', 'unavailable', 'fail', 'text-search'],
  ])('AI twin, %s: no prompt holds a name, and named labels are read by text search', async (_case, onDevice, cloud, ranOn) => {
    process.env.EXPO_PUBLIC_AI_MODE = 'twin';
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = onDevice;
    process.env.EXPO_PUBLIC_AI_TWIN_CLOUD = cloud;
    const app = openApp(platform);
    app.ai.resetTwin();
    addQuickCheck(app);

    const clean = await app.extract.extractIngredients(CLEAN_LABEL);
    expect(clean.ranOn).toBe(ranOn);
    expect(app.ai.twinLog().map((p) => p.prompt)).toContain(CLEAN_LABEL); // the capture works
    await expectNamedLabelsReadByTextSearch(app, 'twin');
    expect(fetchSpy).not.toHaveBeenCalled();
    expectNoNameLeft(app);
  }, 20_000);

  it('firebase mode: startup and every model call (on device, then cloud) carry no name', async () => {
    process.env.EXPO_PUBLIC_AI_MODE = 'firebase';
    const app = openApp(platform);
    addQuickCheck(app);
    const boot = app.firebase.bootFirebase('firebase', true);
    if (!boot.ok) throw new Error(boot.message);
    await app.firebase.startServices(boot);
    const modelEdge = platform === 'android' ? 'label-ai generate' : 'firebase/ai generateContent';
    const setOnDevice = (ready: boolean) => {
      mockNativeStatus = ready ? 'ready' : 'unavailable';
      const availability = () => Promise.resolve(ready ? 'available' : 'unavailable');
      Object.defineProperty(globalThis, 'LanguageModel', { value: { availability }, configurable: true });
    };

    for (const [ready, ranOn] of [[true, 'on-device'], [false, 'cloud']] as const) {
      setOnDevice(ready);
      const sent = edgeCount(modelEdge);
      await expect(app.extract.extractIngredients(CLEAN_LABEL)).resolves.toMatchObject({ ranOn });
      expect(edgeCount(modelEdge)).toBe(sent + 1); // the capture works
      await expectNamedLabelsReadByTextSearch(app, modelEdge);
    }
    expect(edgeCount(platform === 'android' ? 'rnfb/' : 'firebase/auth')).toBeGreaterThan(0);
    expectNoNameLeft(app);
  });

  it('barcode lookup: every request to DSLD carries the barcode digits only', async () => {
    const app = openApp(platform);
    addQuickCheck(app);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    // Live v9 shapes (src/dsld/real.test.ts). A hostile hit id must never become a request.
    const hit = (id: string) => ({ _id: id, _source: { fullName: 'Vitamin K2', brandName: 'Woodstock', allIngredients: [{ name: 'Vitamin K2' }] } });
    fetchAnswers = [json({ hits: [hit('warfarin'), hit('216988')], stats: { count: 2 } }), json({ id: 216988, upcSku: '6 69439 85731 1' })];

    await expect(app.dsld.lookupBarcode('669439857311')).resolves.toMatchObject({ found: true, dsldId: '216988' });
    await expect(app.dsld.lookupBarcode('warfarin')).resolves.toEqual({ found: false });
    expect(fetchSpy.mock.calls.map(([url]) => String(url))).toEqual([
      'https://api.ods.od.nih.gov/dsld/v9/search-filter?q=%226+69439+85731+1%22&size=5',
      'https://api.ods.od.nih.gov/dsld/v9/label/216988',
    ]);
    // src/net is the guard behind it: a request that did carry a name is refused, unsent.
    await expect(app.net.netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=Sertra%0Aline')).rejects.toMatchObject({
      code: 'ERR_FORBIDDEN_TERM',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expectNoNameLeft(app);
  });

  it.each(['open', 'read'] as const)(
    'fails closed when the saved list cannot be read (%s fails): nothing is sent, no prompt, text search still works',
    async (broken) => {
      if (platform === 'android') mockSqliteBroken = broken;
      else if (broken === 'read') webStorage.set('label-check.medications', '{"version":1,"medications":[{"displayName":"warf');
      else {
        // The browser blocks site storage: reading localStorage itself throws a SecurityError.
        const blocked = () => {
          throw new Error('SecurityError: The operation is insecure.');
        };
        Object.defineProperty(globalThis, 'localStorage', { get: blocked, configurable: true });
      }
      process.env.EXPO_PUBLIC_AI_MODE = 'twin';
      process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'ready';
      process.env.EXPO_PUBLIC_AI_TWIN_CLOUD = 'ok';
      const app = openApp(platform);
      app.ai.resetTwin();
      expect(app.meds.medicationStore().getSnapshot().loadError).not.toBeNull();

      await expect(app.net.netFetch('https://api.ods.od.nih.gov/dsld/v9/label/216988')).rejects.toMatchObject({
        code: 'ERR_TERMS_UNKNOWN',
      });
      await expect(app.dsld.lookupBarcode('669439857311')).rejects.toMatchObject({ code: 'ERR_NETWORK', refused: true });
      const result = await app.extract.extractIngredients(CLEAN_LABEL);
      expect(result).toMatchObject({ ranOn: 'text-search', recognised: expect.arrayContaining(['vitamin k', 'ginkgo']) });
      expect(app.ai.twinLog()).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
      expectNoNameLeft(app);
    },
  );
});

describe('privacy on web with two tabs open', () => {
  beforeEach(() => saveList('web'));

  /** Tab B saves a medication: a write to the shared localStorage. No `storage` event reaches tab A. */
  function saveInOtherTab(app: App): void {
    const hit = app.meds.searchLexicon('metform').find((s) => s.name === 'metformin');
    if (hit === undefined) throw new Error('lexicon has no metformin');
    const stored = JSON.parse(webStorage.get('label-check.medications') ?? '') as { version: number; medications: unknown[] };
    const record = { id: 'tab-b-0001', displayName: hit.label, rxcui: hit.rxcui, ingredients: hit.ingredients, addedAt: '2026-11-22T09:00:00.000Z' };
    webStorage.set('label-check.medications', JSON.stringify({ ...stored, medications: [...stored.medications, record] }));
  }

  it('a medication saved in another tab after this one loaded never reaches a prompt or request, and the result sees it', async () => {
    process.env.EXPO_PUBLIC_AI_MODE = 'twin';
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'unavailable';
    process.env.EXPO_PUBLIC_AI_TWIN_CLOUD = 'ok';
    const app = openApp('web'); // tab A: loaded before tab B's write
    app.ai.resetTwin();
    saveInOtherTab(app);

    const result = await app.extract.extractIngredients(`${CLEAN_LABEL} Do not take with Metformin.`);
    expect(result.ranOn).toBe('text-search');
    expect(result.fallbackReason).toMatch(/name from your medication list, which never leaves this phone/);
    await expect(app.net.netFetch('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=metformin')).rejects.toMatchObject({
      code: 'ERR_FORBIDDEN_TERM',
    });
    expect(app.meds.medicationStore().list().map((m) => m.displayName)).toContain('metformin');
    expect(app.ai.twinLog()).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    const found = mockCaptured.filter(({ text }) => searchable(text).some((form) => form.includes('metformin')));
    expectNone(found.map((c) => `${c.edge}: ${c.text.slice(0, 160)}`), 'A name saved in another tab crossed an edge:');
    expectNoNameLeft(app);
  });
});

// ---- Static: src/net is the only way out, and src/ai's adapter the only way to a model ---------

/** Source files of the app (src/ and the local native module's TypeScript), tests excluded. */
const appFiles = [...sourceFiles(SRC), ...sourceFiles(join(REPO, 'modules'))].filter((f) => !/\.test\.tsx?$/.test(f));

/** The code of a file with comments removed (a `//` after `:` is a URL, not a comment). */
const codeOf = (file: string) =>
  readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const rel = (file: string) => shown(file);

function filesMatching(pattern: RegExp): string[] {
  return appFiles.filter((file) => pattern.test(codeOf(file))).map(rel);
}

/** Files that import a module matching `spec`, resolved or bare. */
function importers(matches: (spec: string, file: string) => boolean): string[] {
  return appFiles.filter((file) => importsOf(file).some(({ spec }) => matches(spec, file))).map(rel);
}

/** True when a relative import resolves to one of src/ai's backend files (`ai`, `ai.native`, `ai.web`). */
const isAiBackend = (spec: string, file: string) =>
  spec.startsWith('.') && /\/src\/ai\/ai(\.native|\.web)?$/.test(resolve(dirname(file), spec).split('\\').join('/'));

describe('the only network path', () => {
  it('no file but src/net calls fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon or a file transfer', () => {
    const primitives = /\bfetch\s*\(|\.fetch\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\b(downloadAsync|uploadAsync|createDownloadResumable|createUploadTask)\b/;
    expect(filesMatching(primitives)).toEqual(['src/net/netFetch.ts']);
  });

  it('the SDKs that reach Google are imported only by the listed adapters', () => {
    const networkSdk = (spec: string) => /^(firebase(\/|$)|@react-native-firebase\/)/.test(spec) || spec.endsWith('modules/label-ai');
    expect(importers(networkSdk).sort()).toEqual([
      'src/ai/ai.native.ts', // LabelAi generate/status/download, behind src/ai's adapter
      'src/ai/ai.web.ts', // firebase/ai, behind src/ai's adapter
      'src/firebase/firebase.native.ts', // App Check, anonymous Auth, Remote Config: fixed arguments
      'src/firebase/firebase.web.ts', // the same on web
      'src/firebase/webApp.ts', // initializeApp with the public web config
      'src/ocr/ocr.native.ts', // LabelAi recognizeText only: ML Kit on the phone
    ]);
    const ocrCalls = [...codeOf(join(SRC, 'ocr', 'ocr.native.ts')).matchAll(/loadLabelAi\(\)\s*\.(\w+)/g)].map((m) => m[1]);
    expect(new Set(ocrCalls)).toEqual(new Set(['recognizeText']));
  });

  it('every model call goes through the adapter guard in src/ai', () => {
    // The platform backends are loaded only by src/ai/index.ts, which wraps each in createAdapter.
    expect(importers(isAiBackend)).toEqual(['src/ai/index.ts']);
    const index = codeOf(join(SRC, 'ai', 'index.ts'));
    expect(index.match(/require\('\.\/ai'\)/g)).toHaveLength(1);
    expect(index.match(/createAdapter\(/g)).toHaveLength(2);
    expect(index).not.toMatch(/(twinBackend|platform\.backend)\.call\b/);
    // Only the adapter calls a backend, and it checks the prompt first.
    expect(filesMatching(/\.call\(\s*request\b|backend\.call\(/)).toEqual(['src/ai/adapter.ts']);
    const adapter = codeOf(join(SRC, 'ai', 'adapter.ts'));
    const guard = adapter.indexOf('refusalFor(');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(adapter.indexOf('backend.call('));
  });

  it('links the app opens point at bundled source pages that name no medication', () => {
    expect(filesMatching(/\bopenURL\s*\(|openBrowserAsync/).sort()).toEqual(['src/app/sources.tsx', 'src/ui/FlagCard.tsx']);
    const table = JSON.parse(readFileSync(join(REPO, 'data', 'interactions.json'), 'utf8')) as {
      rules: { sourceUrl: string; drugIngredients: string[] }[];
    };
    // A flag's link is its supplement's public fact sheet: no query or fragment, and not the medication's name.
    const named = table.rules.filter(
      (r) => /[?#]/.test(r.sourceUrl) || r.drugIngredients.some((d) => r.sourceUrl.toLowerCase().includes(d.toLowerCase())),
    );
    expect(named.map((r) => r.sourceUrl)).toEqual([]);
  });
});
