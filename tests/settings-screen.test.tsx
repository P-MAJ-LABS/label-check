/**
 * The Settings screen (src/app/settings.tsx) over the real AI twin (twins/ai.md): each on-device
 * model status in plain words, the download with progress, cloud reading from Remote Config, the
 * links, and an adapter failure shown as a sentence with no error code.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ai, AiError, resetTwin } from '../src/ai';
import SettingsRoute from '../src/app/settings';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.1.0' } } }));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

let mockCloud = true;
jest.mock('../src/firebase', () => {
  const actual = jest.requireActual<typeof import('../src/firebase')>('../src/firebase');
  return { ...actual, getConfig: () => ({ ...actual.getConfig(), cloud_fallback_enabled: mockCloud }) };
});
jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

async function show() {
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <SettingsRoute />
    </SafeAreaProvider>,
  );
  await act(async () => {}); // the first status read
}

async function step(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

describe('Settings screen', () => {
  beforeEach(() => {
    resetTwin();
    mockCloud = true;
    mockPush.mockClear();
  });
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('ready: says so, offers no download, and links to the disclaimer and Sources', async () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'ready';
    await show();
    expect(screen.getByText('Ready on this phone')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    expect(screen.getByText(/^Allowed\. When the on-device model can't read a label/)).toBeTruthy();
    expect(screen.getByText('Label Check version 0.1.0')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Read the full disclaimer' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sources and credits' }));
    expect(mockPush.mock.calls).toEqual([['/welcome'], ['/sources']]);
  });

  it('unavailable with cloud reading allowed: names the cloud, then text search', async () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'unavailable';
    await show();
    expect(
      screen.getByText(
        "Not available on this phone — labels will be read in Google's cloud when allowed, otherwise by text search",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  });

  it('unavailable with cloud reading off: text search only, never the cloud; shown read-only', async () => {
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'unavailable';
    mockCloud = false;
    await show();
    expect(screen.getByText('Not available on this phone — labels will be read by text search (no AI)')).toBeTruthy();
    expect(screen.getByText('Not allowed. Labels are read on this phone, or by text search.')).toBeTruthy();
    expect(screen.queryAllByText(/^Not available.*cloud/)).toHaveLength(0);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('downloadable: Download shows progress in percent, then Ready on this phone', async () => {
    jest.useFakeTimers();
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'downloadable';
    await show();
    expect(screen.getByText('Can be downloaded')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Download' }));
    expect(screen.getByText('Downloading… 0%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    // The twin reports 0, 25, 50, 75, 100 % at 100 ms steps.
    await step(100);
    await step(100);
    expect(screen.getByText('Downloading… 50%')).toBeTruthy();
    for (let i = 0; i < 4; i++) await step(100);
    expect(screen.getByText('Ready on this phone')).toBeTruthy();
  });

  it.each([
    [true, "Meanwhile, labels will be read in Google's cloud when allowed, otherwise by text search."],
    [false, 'Meanwhile, labels will be read by text search (no AI).'],
  ])('a failed status read (cloud allowed: %s) is a sentence with the right fallback, never a code', async (cloud, tail) => {
    mockCloud = cloud;
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(ai, 'status').mockRejectedValueOnce(new AiError('ERR_STATUS_FAILED', 'SDK said 13'));
    await show();
    expect(
      screen.getByText(`The app couldn't find out whether the on-device model is ready. Try again later. ${tail}`),
    ).toBeTruthy();
    expect(screen.queryByText(/ERR_|13/)).toBeNull();
  });

  it('a download that fails says why and offers Download again', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'downloadable';
    jest.spyOn(ai, 'download').mockRejectedValueOnce(new AiError('ERR_DOWNLOAD_FAILED', 'network'));
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Download' }));
    await act(async () => {});
    expect(
      screen.getByText("The on-device model didn't finish downloading. Check your connection and try again."),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
    expect(screen.queryByText(/ERR_/)).toBeNull();
  });

  it("a download that fails with something other than an AiError says the adapter's download sentence", async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'downloadable';
    jest.spyOn(ai, 'download').mockRejectedValueOnce(new Error('socket closed'));
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Download' }));
    await act(async () => {});
    expect(screen.getByText(new AiError('ERR_DOWNLOAD_FAILED').message)).toBeTruthy();
    expect(screen.queryByText(/socket closed/)).toBeNull();
  });
});
