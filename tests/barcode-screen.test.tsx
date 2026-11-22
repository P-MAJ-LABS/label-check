/**
 * The barcode screen (spec/product.md done-list 5, flow 4) over the real DSLD adapter: twin
 * fixtures for found / not found / unreachable, the real adapter for a request src/net refuses,
 * and Remote Config switching lookups off. Jest resolves the scanner pair to its Android side.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ScanBarcodeRoute from '../src/app/check/barcode';
import { getCheckFlow, startCheck } from '../src/check';
import { LOOKUPS_OFF, NOT_FOUND, REFUSED, UNREACHABLE } from '../src/dsld';
import { BLOCK_ALL_REQUESTS, registerForbiddenTerms } from '../src/net';

jest.mock('../src/firebase/firebase', () => ({
  firebaseReady: () => Promise.reject(new Error('twin mode makes no Firebase call')),
  startFirebase: jest.fn(),
  checkAppCheckToken: jest.fn(),
  signInAnonymous: jest.fn(),
  fetchRemoteConfig: jest.fn(),
}));

let mockLookupsEnabled = true;
jest.mock('../src/firebase', () => {
  const actual = jest.requireActual<typeof import('../src/firebase')>('../src/firebase');
  return { ...actual, getConfig: () => ({ ...actual.getConfig(), dsld_lookup_enabled: mockLookupsEnabled }) };
});

type Permission = { granted: boolean; canAskAgain: boolean; status: 'granted' | 'denied' | 'undetermined' };
let mockPermission: Permission = { granted: true, canAskAgain: true, status: 'granted' };
const mockScan: { current: ((result: { data: string }) => void) | null } = { current: null };
jest.mock('expo-camera', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useCameraPermissions: () => [mockPermission, jest.fn()],
    CameraView: ({ onBarcodeScanned }: { onBarcodeScanned: (result: { data: string }) => void }) => {
      mockScan.current = onBarcodeScanned;
      return <View testID="camera" />;
    },
  };
});

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: mockPush }) }));

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

async function renderScreen(): Promise<void> {
  const tree: ReactNode = (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ScanBarcodeRoute />
    </SafeAreaProvider>
  );
  await render(tree);
}

async function typeAndLookUp(number: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText('Type the barcode number'), number);
  await fireEvent.press(screen.getByText('Look up'));
  await act(async () => undefined);
}

const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();
const savedMode = process.env.EXPO_PUBLIC_DSLD_MODE;

beforeEach(() => {
  process.env.EXPO_PUBLIC_DSLD_MODE = 'twin';
  mockLookupsEnabled = true;
  mockPermission = { granted: true, canAskAgain: true, status: 'granted' };
  mockPush.mockReset();
  fetchMock.mockReset();
  jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  startCheck();
});

afterEach(() => {
  process.env.EXPO_PUBLIC_DSLD_MODE = savedMode;
  jest.restoreAllMocks();
});

describe('barcode screen', () => {
  it('found: product, brand, ingredients and the NIH badge; Check hands them to review', async () => {
    await renderScreen();
    await typeAndLookUp('0000 0000 0001 7');
    expect(screen.getByText('Twin Vitamin K2 Plus')).toBeTruthy();
    expect(screen.getByText('Fixture Labs')).toBeTruthy();
    expect(screen.getByText('From NIH label database')).toBeTruthy();
    expect(screen.getByText('Magnesium Stearate')).toBeTruthy();

    await fireEvent.press(screen.getByText('Check these ingredients'));
    expect(mockPush).toHaveBeenCalledWith('/check/review');
    const { reading } = getCheckFlow();
    expect(reading).toMatchObject({ input: 'barcode', ranOn: 'label-database', productName: 'Twin Vitamin K2 Plus' });
    expect(reading?.ingredients).toHaveLength(3);
    expect(reading?.ingredients).toContain('Magnesium Stearate');
  });

  it('a newer check started since the lookup: its product is not written and review does not open', async () => {
    await renderScreen();
    await typeAndLookUp('0000000000017');
    startCheck();
    await fireEvent.press(screen.getByText('Check these ingredients'));
    expect(mockPush).not.toHaveBeenCalled();
    expect(getCheckFlow().reading).toBeNull();
  });

  it('a scanned barcode is looked up the same way', async () => {
    await renderScreen();
    expect(screen.getByTestId('camera')).toBeTruthy();
    await act(async () => {
      mockScan.current?.({ data: '0000000000031' });
    });
    expect(screen.getByText('Twin Plain Fish Oil')).toBeTruthy();
  });

  it('not found: says so and offers the label photo or typing', async () => {
    await renderScreen();
    await typeAndLookUp('0000000000048');
    expect(screen.getByText(NOT_FOUND)).toBeTruthy();
    expect(screen.getByText("We couldn't find this product in the NIH label database.")).toBeTruthy();
    await fireEvent.press(screen.getByText('Scan the label instead'));
    expect(mockPush).toHaveBeenLastCalledWith('/check/photo');
    await fireEvent.press(screen.getByText('Type ingredients'));
    expect(mockPush).toHaveBeenLastCalledWith('/check/type');
  });

  it('network failure: the unreachable sentence and the same two actions', async () => {
    await renderScreen();
    await typeAndLookUp('0000000000999');
    expect(screen.getByText("The NIH label database couldn't be reached right now.")).toBe(screen.getByText(UNREACHABLE));
    expect(screen.getByText('Scan the label instead')).toBeTruthy();
    expect(screen.getByText('Type ingredients')).toBeTruthy();
    expect(screen.queryByText(/ERR_/)).toBeNull();
  });

  it('a lookup src/net refuses: the privacy sentence, never a code, nothing sent', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    const unregister = registerForbiddenTerms(() => BLOCK_ALL_REQUESTS);
    try {
      await renderScreen();
      await typeAndLookUp('669439857311');
      expect(screen.getByText("Label Check didn't send this lookup to protect your medication list.")).toBe(screen.getByText(REFUSED));
      expect(screen.getByText('Scan the label instead')).toBeTruthy();
      expect(screen.queryByText(/ERR_/)).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });

  it('lookups turned off: says so and offers the same two actions, no field', async () => {
    mockLookupsEnabled = false;
    await renderScreen();
    expect(screen.getByText(LOOKUPS_OFF)).toBeTruthy();
    expect(screen.getByText('Scan the label instead')).toBeTruthy();
    expect(screen.getByText('Type ingredients')).toBeTruthy();
    expect(screen.queryByLabelText('Type the barcode number')).toBeNull();
  });

  it('a number that is not 8 to 14 digits is not looked up', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    await renderScreen();
    await typeAndLookUp('12345');
    expect(screen.getByText(/A barcode number has 8 to 14 digits/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('camera denied: plain explanation, Open settings, Type the number instead', async () => {
    mockPermission = { granted: false, canAskAgain: false, status: 'denied' };
    await renderScreen();
    expect(screen.getByText(/can't use the camera/)).toBeTruthy();
    expect(screen.getByText('Open settings')).toBeTruthy();
    await fireEvent.press(screen.getByText('Type the number instead'));
    expect(screen.queryByText('Open settings')).toBeNull();
    expect(screen.getByLabelText('Type the barcode number')).toBeTruthy();
  });
});
