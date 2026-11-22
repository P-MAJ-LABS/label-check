/** The Android backend over a stand-in for modules/label-ai (its strings are pinned by tests/label-ai-contract.test.ts). */
import { backend } from './ai.native';

const mockNative = {
  status: jest.fn(),
  download: jest.fn(),
  generate: jest.fn(),
  addListener: jest.fn(),
};
let mockReady: () => Promise<void> = () => Promise.resolve();

jest.mock('../../modules/label-ai', () => ({
  DOWNLOAD_EVENT: 'onDownloadProgress',
  loadLabelAi: () => mockNative,
}));
jest.mock('../firebase/firebase', () => ({
  firebaseReady: () => mockReady(),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

const coded = (code: string) => Object.assign(new Error(`native ${code}`), { code });

beforeEach(() => {
  jest.clearAllMocks();
  mockReady = () => Promise.resolve();
});

describe('Android AI backend', () => {
  it('reports ranOn from the module (the SDK inference source), and asks the cloud for JSON', async () => {
    mockNative.generate.mockResolvedValue({ text: '{"ingredients":[]}', ranOn: 'on-device' });
    const answer = await backend.call({ target: 'cloud', system: 'sys', prompt: 'label' });
    expect(answer.ranOn).toBe('on-device');
    expect(mockNative.generate).toHaveBeenCalledWith('cloud', 'label', 'sys', 'gemini-2.5-flash-lite', true);
    await backend.call({ target: 'on-device', system: 'sys', prompt: 'label' });
    expect(mockNative.generate).toHaveBeenLastCalledWith('on-device', 'label', 'sys', 'gemini-2.5-flash-lite', false);
  });

  it('makes no module call before firebaseReady(), and says Firebase is off', async () => {
    mockReady = () => Promise.reject(new Error('Firebase is off: no google-services.json'));
    await expect(backend.call({ target: 'cloud', system: '', prompt: 'x' })).rejects.toMatchObject({ code: 'ERR_FIREBASE_OFF' });
    await expect(backend.status()).resolves.toBe('unavailable');
    expect(mockNative.generate).not.toHaveBeenCalled();
    expect(mockNative.status).not.toHaveBeenCalled();
  });

  it('keeps the module error codes', async () => {
    mockNative.generate.mockRejectedValue(coded('ERR_ON_DEVICE_REJECTED'));
    await expect(backend.call({ target: 'on-device', system: '', prompt: 'x' })).rejects.toMatchObject({
      code: 'ERR_ON_DEVICE_REJECTED',
    });
    mockNative.status.mockRejectedValue(coded('ERR_ON_DEVICE_UNAVAILABLE'));
    await expect(backend.status()).resolves.toBe('unavailable');
  });

  it('turns download events into fractions and removes its listener', async () => {
    const remove = jest.fn();
    let emit: (event: { bytesDownloaded: number; bytesToDownload?: number }) => void = () => undefined;
    mockNative.addListener.mockImplementation((_name, listener) => {
      emit = listener;
      return { remove };
    });
    mockNative.download.mockImplementation(async () => {
      emit({ bytesDownloaded: 0, bytesToDownload: 200 });
      emit({ bytesDownloaded: 100 });
      emit({ bytesDownloaded: 200 });
      return null;
    });
    const fractions: (number | null)[] = [];
    await backend.download(({ fraction }) => fractions.push(fraction));
    expect(fractions).toEqual([0, 0.5, 1]);
    expect(mockNative.addListener).toHaveBeenCalledWith('onDownloadProgress', expect.any(Function));
    expect(remove).toHaveBeenCalled();
  });
});
