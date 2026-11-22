/**
 * The label photo screen in the web build: Jest resolves the OCR pair to its Android side, so the
 * pair is pointed at ocr.web.ts here. No camera, no permission prompt: typing or the barcode instead.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ScanLabelRoute from '../src/app/check/photo';
import { PHOTOS_NEED_ANDROID } from '../src/ocr';

// The check flow loads src/firebase, whose platform file needs a native Firebase app; nothing here calls it.
jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('no Firebase in this test')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));
jest.mock('../src/ocr/ocr', () => jest.requireActual('../src/ocr/ocr.web'));

const mockUseCameraPermissions = jest.fn();
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => mockUseCameraPermissions() }));

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: mockReplace }) }));

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

it('says label photos need the Android app, and offers typing and the barcode', async () => {
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ScanLabelRoute />
    </SafeAreaProvider>,
  );
  expect(screen.getByText(PHOTOS_NEED_ANDROID)).toBeTruthy();
  expect(mockUseCameraPermissions).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/check/type');
  await fireEvent.press(screen.getByRole('button', { name: 'Scan barcode' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/check/barcode');
});
