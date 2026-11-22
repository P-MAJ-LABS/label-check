/**
 * The label photo screen (Android side) with expo-camera and the native text reader stood in for:
 * the permission states, taking a photo, "Reading label…", no text, errors as sentences, and a
 * reading that lands on review. The OCR adapter (src/ocr) and readLabel (over the AI twin) are real.
 * Lives here, not beside the route, because every file under src/app is a route.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { deleteAsync } from 'expo-file-system/legacy';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ScanLabelRoute from '../src/app/check/photo';
import { getCheckFlow, startCheck } from '../src/check';
import { NO_TEXT_FOUND, OCR_FAILED } from '../src/ocr';

jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

type Permission = { status: 'undetermined' | 'denied' | 'granted'; granted: boolean; canAskAgain: boolean } | null;
let mockPermission: Permission = null;
const mockRequestPermission = jest.fn();
const mockTakePicture = jest.fn();
jest.mock('expo-camera', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const CameraView = forwardRef(function CameraView(props: { onMountError?: () => void }, ref) {
    useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
    return <View testID="camera" {...props} />;
  });
  return { CameraView, useCameraPermissions: () => [mockPermission, mockRequestPermission] };
});

const mockRecognizeText = jest.fn();
jest.mock('../modules/label-ai', () => ({ loadLabelAi: () => ({ recognizeText: mockRecognizeText }) }));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn(async () => undefined) }));

const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: mockReplace }) }));

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const PHOTO = 'file:///data/user/0/app.labelcheck/cache/Camera/photo.jpg';
const LABEL = 'Supplement Facts\nVitamin K (as phytonadione) 120 mcg\nCalcium 200 mg';

async function renderScreen(wrap: (node: ReactNode) => ReactNode = (n) => n) {
  await render(<SafeAreaProvider initialMetrics={METRICS}>{wrap(<ScanLabelRoute />)}</SafeAreaProvider>);
}

const granted: Permission = { status: 'granted', granted: true, canAskAgain: true };

beforeEach(() => {
  jest.clearAllMocks();
  startCheck();
  mockTakePicture.mockResolvedValue({ uri: PHOTO, width: 3000, height: 4000 });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('label photo screen: camera permission', () => {
  it('waits while the permission is being read', async () => {
    mockPermission = null;
    await renderScreen();
    expect(screen.getByLabelText('Getting the camera ready')).toBeTruthy();
    expect(screen.queryByTestId('camera')).toBeNull();
  });

  it('first time: explains why and asks for the camera, with typing as the other way', async () => {
    mockPermission = { status: 'undetermined', granted: false, canAskAgain: true };
    mockRequestPermission.mockResolvedValue({ status: 'granted', granted: true, canAskAgain: true });
    await renderScreen();
    expect(screen.getByText(/uses the camera to photograph the ingredients/)).toBeTruthy();
    expect(screen.queryByTestId('camera')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Allow camera' }));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients instead' }));
    expect(mockReplace).toHaveBeenCalledWith('/check/type');
  });

  it('denied: says so plainly and offers settings and typing, without a camera', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: false };
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await renderScreen();
    expect(screen.getByText(/Camera access is off for Label Check/)).toBeTruthy();
    expect(screen.queryByTestId('camera')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Allow camera' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
    expect(openSettings).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients instead' }));
    expect(mockReplace).toHaveBeenCalledWith('/check/type');
  });

  it('denied, and settings cannot open: a sentence, not a crash', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: false };
    jest.spyOn(Linking, 'openSettings').mockRejectedValue(new Error('no activity'));
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
    expect(screen.getByText(/Settings couldn't be opened/)).toBeTruthy();
  });
});

describe('label photo screen: taking and reading the photo', () => {
  beforeEach(() => {
    mockPermission = granted;
  });

  it('granted: shows the camera and a shutter button at least 48 dp tall', async () => {
    await renderScreen();
    expect(screen.getByTestId('camera')).toBeTruthy();
    const shutter = screen.getByRole('button', { name: 'Take photo' });
    const style = (shutter.props as { style: { minHeight?: number }[] | { minHeight?: number } }).style;
    const flat = Array.isArray(style) ? Object.assign({}, ...style) : style;
    expect(flat.minHeight).toBeGreaterThanOrEqual(48);
  });

  it('takes a photo without EXIF, shows "Reading label…", deletes the photo, and lands on review', async () => {
    let finish: (value: { text: string; blocks: string[] }) => void = () => undefined;
    mockRecognizeText.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText('Reading label…')).toBeTruthy();
    expect(mockTakePicture).toHaveBeenCalledWith(expect.objectContaining({ exif: false }));
    expect(mockRecognizeText).toHaveBeenCalledWith(PHOTO);
    expect(mockPush).not.toHaveBeenCalled();

    finish({ text: LABEL, blocks: LABEL.split('\n') });
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/check/review'));
    expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true });
    const reading = getCheckFlow().reading;
    expect(reading?.input).toBe('photo');
    expect(reading?.ingredients.map((i) => i.toLowerCase()).join(' ')).toMatch(/vitamin k/);
  });

  it('no text: says so, deletes the photo, and offers Retake (back to the camera) and typing', async () => {
    mockRecognizeText.mockResolvedValue({ text: '', blocks: [] });
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(screen.getByText(NO_TEXT_FOUND)).toBeTruthy();
    expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true });
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Type ingredients instead' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Retake' }));
    expect(screen.getByTestId('camera')).toBeTruthy();
  });

  it('a recognition failure is a sentence, never a code, and the photo is still deleted', async () => {
    mockRecognizeText.mockRejectedValue(Object.assign(new Error('ml kit'), { code: 'ERR_OCR_FAILED' }));
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(screen.getByText(OCR_FAILED)).toBeTruthy();
    expect(screen.queryByText(/ERR_/)).toBeNull();
    expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true });
  });

  it('a camera that cannot take the photo is a sentence, and nothing is read', async () => {
    mockTakePicture.mockRejectedValue(new Error('Camera is not ready yet'));
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(screen.getByText(/The photo couldn't be taken/)).toBeTruthy();
    expect(mockRecognizeText).not.toHaveBeenCalled();
  });

  it('a camera that fails to start is a sentence with Retake and typing', async () => {
    await renderScreen();
    await act(async () => {
      const camera = screen.getByTestId('camera');
      (camera.props as { onMountError: () => void }).onMountError();
    });
    expect(screen.getByText(/The camera couldn't start/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retake' })).toBeTruthy();
  });
});
