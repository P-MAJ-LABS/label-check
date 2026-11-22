/** The web backend over a stand-in for firebase/ai: ranOn is the response's inferenceSource, never the mode asked for. */
import { backend } from './ai.web';

const mockGenerateContent = jest.fn();
const mockGetGenerativeModel = jest.fn((_ai: unknown, _params: unknown) => ({ generateContent: mockGenerateContent }));
let mockReady: () => Promise<void> = () => Promise.resolve();

jest.mock('firebase/ai', () => ({
  getAI: jest.fn(() => ({})),
  getGenerativeModel: (ai: unknown, params: unknown) => mockGetGenerativeModel(ai, params),
  GoogleAIBackend: jest.fn(),
  InferenceMode: { ONLY_ON_DEVICE: 'only_on_device', ONLY_IN_CLOUD: 'only_in_cloud' },
  InferenceSource: { ON_DEVICE: 'on_device', IN_CLOUD: 'in_cloud' },
}));
jest.mock('../firebase/webApp', () => ({ getWebApp: () => ({ name: '[DEFAULT]' }) }));
jest.mock('../firebase/firebase', () => ({
  firebaseReady: () => mockReady(),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

const respond = (inferenceSource: string | undefined) =>
  mockGenerateContent.mockResolvedValue({ response: { inferenceSource, text: () => '{"ingredients":["Zinc"]}' } });

beforeEach(() => {
  jest.clearAllMocks();
  mockReady = () => Promise.resolve();
  Reflect.deleteProperty(globalThis, 'LanguageModel');
});

describe('web AI backend', () => {
  it('cloud: ONLY_IN_CLOUD, JSON output, label text alone as the contents, ranOn from inferenceSource', async () => {
    respond('in_cloud');
    const { signal } = new AbortController();
    const answer = await backend.call({ target: 'cloud', system: 'sys', prompt: 'Zinc 10 mg', signal });
    expect(answer).toEqual({ text: '{"ingredients":["Zinc"]}', ranOn: 'cloud' });
    expect(mockGetGenerativeModel.mock.calls[0]?.[1]).toEqual({
      mode: 'only_in_cloud',
      inCloudParams: {
        model: 'gemini-3.5-flash-lite',
        systemInstruction: 'sys',
        generationConfig: { responseMimeType: 'application/json' },
      },
    });
    // The signal reaches the SDK, so a deadline or Cancel stops the request itself.
    expect(mockGenerateContent).toHaveBeenCalledWith('Zinc 10 mg', { signal });
  });

  it('reports where it really ran, and refuses an answer with no source', async () => {
    respond('on_device');
    await expect(backend.call({ target: 'cloud', system: '', prompt: 'x' })).resolves.toMatchObject({ ranOn: 'on-device' });
    respond(undefined);
    await expect(backend.call({ target: 'cloud', system: '', prompt: 'x' })).rejects.toMatchObject({ code: 'ERR_WRONG_TARGET' });
  });

  it('never makes an on-device call unless the browser model is available', async () => {
    await expect(backend.status()).resolves.toBe('unavailable');
    await expect(backend.call({ target: 'on-device', system: '', prompt: 'x' })).rejects.toMatchObject({
      code: 'ERR_ON_DEVICE_UNAVAILABLE',
    });
    Object.defineProperty(globalThis, 'LanguageModel', {
      value: { availability: () => Promise.resolve('downloadable') },
      configurable: true,
    });
    await expect(backend.status()).resolves.toBe('downloadable');
    await expect(backend.call({ target: 'on-device', system: '', prompt: 'x' })).rejects.toMatchObject({
      code: 'ERR_ON_DEVICE_UNAVAILABLE',
    });
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('builds nothing before firebaseReady(), and says Firebase is off', async () => {
    mockReady = () => Promise.reject(new Error('Firebase is off'));
    await expect(backend.call({ target: 'cloud', system: '', prompt: 'x' })).rejects.toMatchObject({ code: 'ERR_FIREBASE_OFF' });
    expect(mockGetGenerativeModel).not.toHaveBeenCalled();
  });
});
