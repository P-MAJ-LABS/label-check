/**
 * The shared camera permission flow with expo-camera stood in for: each permission maps to one
 * state and one sentence, asking goes through the injected system-dialog pause, the permission is
 * read again when the app comes back, and every rejection becomes a log line and a sentence
 * (never an unhandled promise).
 */
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus, Linking } from 'react-native';

import { askFailed, cameraOff, cameraWhy, type CameraUse, SETTINGS_FAILED, useCameraAccess } from './index';

type Permission = { status: 'undetermined' | 'denied' | 'granted'; granted: boolean; canAskAgain: boolean } | null;
let mockPermission: Permission = null;
const mockRequestPermission = jest.fn();
const mockGetPermission = jest.fn();
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [mockPermission, mockRequestPermission, mockGetPermission],
}));

const USE: CameraUse = { purpose: 'scan the thing', kept: 'Nothing is kept.', otherWay: 'type it instead' };
const passThrough = jest.fn((dialog: () => Promise<unknown>) => dialog());

let appStateListeners: ((state: AppStateStatus) => void)[] = [];
const removeListener = jest.fn();
let warn: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  appStateListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListeners.push(listener);
    return { remove: removeListener };
  });
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockRequestPermission.mockResolvedValue(undefined);
  mockGetPermission.mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

const render = () => renderHook(() => useCameraAccess(USE, passThrough));

describe('useCameraAccess: state and sentence', () => {
  it.each([
    [null, 'checking', null],
    [{ status: 'undetermined', granted: false, canAskAgain: true }, 'undetermined', cameraWhy(USE)],
    [{ status: 'denied', granted: false, canAskAgain: true }, 'denied-askable', cameraWhy(USE)],
    [{ status: 'denied', granted: false, canAskAgain: false }, 'denied-final', cameraOff(USE)],
    [{ status: 'granted', granted: true, canAskAgain: true }, 'granted', null],
  ] as const)('%j → %s', async (permission, state, message) => {
    mockPermission = permission;
    const { result } = await render();
    expect(result.current.state).toBe(state);
    expect(result.current.message).toBe(message);
    expect(result.current.error).toBeNull();
  });

  it('one set of sentences: what the screen uses the camera for, inside the shared words', () => {
    expect(cameraWhy(USE)).toBe('Label Check uses the camera to scan the thing. Nothing is kept.');
    expect(cameraOff(USE)).toBe(
      "Camera access is off for Label Check, so it can't use the camera to scan the thing. " +
        "Turn it on in your phone's settings, or type it instead.",
    );
    expect(askFailed(USE)).toMatch(/, or type it instead\.$/);
  });
});

describe('useCameraAccess: asking, Settings, coming back', () => {
  it('ask runs the request inside the injected system-dialog pause', async () => {
    mockPermission = { status: 'undetermined', granted: false, canAskAgain: true };
    const { result } = await render();
    await act(async () => result.current.ask());
    expect(passThrough).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('a request that rejects is logged by class and becomes a sentence', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: true };
    mockRequestPermission.mockRejectedValue(new TypeError('activity gone'));
    const { result } = await render();
    await act(async () => result.current.ask());
    expect(result.current.error).toBe(askFailed(USE));
    expect(warn).toHaveBeenCalledWith('[camera] asking for the camera failed:', 'TypeError');
  });

  it('Settings that cannot open is a sentence; the next try clears it', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: false };
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined)
      .mockRejectedValueOnce(new Error('no activity'));
    const { result } = await render();
    await act(async () => result.current.openSettings());
    expect(result.current.error).toBe(SETTINGS_FAILED);
    await act(async () => result.current.openSettings());
    expect(openSettings).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
  });

  it('reads the permission again only when the app comes back to the front; a failed read is logged', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: false };
    mockGetPermission.mockRejectedValue(new Error('binder died'));
    const { unmount } = await render();
    await act(async () => appStateListeners.forEach((l) => l('background')));
    expect(mockGetPermission).not.toHaveBeenCalled();
    await act(async () => appStateListeners.forEach((l) => l('active')));
    expect(mockGetPermission).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[camera] reading the camera permission failed:', 'Error');
    await unmount();
    expect(removeListener).toHaveBeenCalled();
  });

  it('a failure that lands after the screen has gone is still handled (logged)', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: true };
    let reject: (error: Error) => void = () => undefined;
    mockRequestPermission.mockImplementation(() => new Promise((_resolve, r) => (reject = r)));
    const { result, unmount } = await render();
    await act(async () => result.current.ask());
    await unmount();
    await act(async () => reject(new Error('late')));
    expect(warn).toHaveBeenCalledWith('[camera] asking for the camera failed:', 'Error');
  });
});
