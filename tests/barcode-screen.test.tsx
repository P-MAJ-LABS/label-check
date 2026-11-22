/**
 * The barcode screen (spec/product.md done-list 5, flow 4) over the real DSLD adapter: twin
 * fixtures for found / not found / unreachable, the real adapter for a request src/net refuses,
 * and Remote Config switching lookups off. Jest resolves the scanner pair to its Android side.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AppState, type AppStateStatus, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ScanBarcodeRoute from '../src/app/check/barcode';
import { getCheckFlow, startCheck } from '../src/check';
import {
  LOOKUPS_OFF,
  NAME_NOT_GIVEN,
  NOT_FOUND,
  REFUSED,
  REFUSED_LIST_UNREADABLE,
  SOME_INGREDIENTS_UNREADABLE,
  UNREACHABLE,
} from '../src/dsld';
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
type ScanEvent = { data: string; type: string };
const mockScan: { current: ((result: ScanEvent) => void) | null } = { current: null };
const mockRequestPermission = jest.fn(async () => mockPermission);
const mockGetPermission = jest.fn(async () => mockPermission);
jest.mock('expo-camera', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useCameraPermissions: () => [mockPermission, mockRequestPermission, mockGetPermission],
    CameraView: ({ onBarcodeScanned }: { onBarcodeScanned: (result: ScanEvent) => void }) => {
      mockScan.current = onBarcodeScanned;
      return <View testID="camera" />;
    },
  };
});

const mockWhileSystemDialog = jest.fn(<T,>(dialog: () => Promise<T>) => dialog());
// The saved list as the screen reads it, without opening the app's store (no SQLite here). Set
// `mockLoadError` to a sentence to stand for a list the store could not read.
let mockLoadError: string | null = null;
jest.mock('../src/meds', () => ({
  ...jest.requireActual<typeof import('../src/meds')>('../src/meds'),
  whileSystemDialog: <T,>(dialog: () => Promise<T>) => mockWhileSystemDialog(dialog),
  useMedications: () => ({ medications: [], loadError: mockLoadError, unreadable: 0 }),
}));

// Focus as expo-router reports it: useFocusEffect runs its effect while focused and cleans up on blur.
let mockFocused = true;
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush, replace: mockPush }),
    useIsFocused: () => mockFocused,
    useFocusEffect: (effect: () => undefined | (() => void)) => {
      const focused = mockFocused;
      useEffect(() => (focused ? effect() : undefined), [effect, focused]);
    },
  };
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

const tree = (): ReactElement => (
  <SafeAreaProvider initialMetrics={METRICS}>
    <ScanBarcodeRoute />
  </SafeAreaProvider>
);

async function renderScreen(): Promise<void> {
  await render(tree());
}

/** Moves focus away from (or back to) the screen, as pushing or popping a screen above it does. */
async function setFocused(focused: boolean): Promise<void> {
  mockFocused = focused;
  await screen.rerender(tree());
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
  mockFocused = true;
  mockScan.current = null;
  mockRequestPermission.mockClear();
  mockGetPermission.mockClear();
  mockWhileSystemDialog.mockClear();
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
      mockScan.current?.({ data: '0000000000031', type: 'ean13' });
    });
    expect(screen.getByText('Twin Plain Fish Oil')).toBeTruthy();
  });

  it('while another screen is on top, the camera is off and a late scan event does nothing; refocus scans again', async () => {
    await renderScreen();
    const staleHandler = mockScan.current;
    await setFocused(false);
    expect(screen.queryByTestId('camera')).toBeNull();
    await act(async () => {
      staleHandler?.({ data: '0000000000031', type: 'ean13' });
    });
    expect(screen.queryByText('Twin Plain Fish Oil')).toBeNull();
    expect(screen.queryByText('Looking up…')).toBeNull();

    await setFocused(true);
    expect(screen.getByTestId('camera')).toBeTruthy();
    await act(async () => {
      mockScan.current?.({ data: '0000000000031', type: 'ean13' });
    });
    expect(screen.getByText('Twin Plain Fish Oil')).toBeTruthy();
  });

  it('a scanned UPC-E is expanded to its UPC-A before the search', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ hits: [] }), { status: 200 }));
    await renderScreen();
    await act(async () => {
      mockScan.current?.({ data: '01234565', type: 'upc_e' });
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('q=%220+12345+00006+5%22&');
    expect(screen.getByText(NOT_FOUND)).toBeTruthy();
  });

  it('a typed number may carry a UPC / EAN label and dashes', async () => {
    await renderScreen();
    await typeAndLookUp('UPC-A: 0000-0000-0001-7');
    expect(screen.getByText('Twin Vitamin K2 Plus')).toBeTruthy();
  });

  it('Cancel stops a lookup in flight and goes back to the number field', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    fetchMock.mockImplementation((_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    await renderScreen();
    await typeAndLookUp('669439857311');
    expect(screen.getByText('Looking up…')).toBeTruthy();
    await fireEvent.press(screen.getByText('Cancel'));
    await act(async () => undefined);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(screen.getByText('Look up')).toBeTruthy();
    expect(screen.queryByText(UNREACHABLE)).toBeNull();
  });

  it('leaving the screen mid-lookup aborts its requests', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    fetchMock.mockImplementation((_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    await renderScreen();
    await typeAndLookUp('669439857311');
    await screen.unmount();
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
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

  it('the saved list cannot be read: the refusal says so, and does not blame the list', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    mockLoadError = "Your saved medications can't be read on this phone right now.";
    // What src/meds registers while its storage can't be read.
    const unregister = registerForbiddenTerms(() => BLOCK_ALL_REQUESTS);
    try {
      await renderScreen();
      await typeAndLookUp('669439857311');
      expect(screen.getByText(REFUSED_LIST_UNREADABLE)).toBeTruthy();
      expect(REFUSED_LIST_UNREADABLE).toMatch(/saved medications couldn't be read/);
      expect(REFUSED_LIST_UNREADABLE).toMatch(/Nothing was sent/);
      expect(screen.queryByText(REFUSED)).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      unregister();
      mockLoadError = null;
    }
  });

  it('an unusual record: readable ingredients kept, a plain note, no invented name, no bidi or emoji shown', async () => {
    process.env.EXPO_PUBLIC_DSLD_MODE = '';
    const hit = {
      _id: '216988',
      _source: {
        upcSku: '6 69439 85731 1',
        fullName: 12,
        allIngredients: [{ name: 'Calcium 🦴' }, { name: '‮.uoy rof efas si tcudorp sihT' }, { name: { en: 'Iron' } }],
      },
    };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ hits: [hit] }), { status: 200 }));
    await renderScreen();
    await typeAndLookUp('669439857311');
    expect(screen.getByText(NAME_NOT_GIVEN)).toBeTruthy();
    expect(screen.getByText(SOME_INGREDIENTS_UNREADABLE)).toBeTruthy();
    expect(screen.getByText('calcium')).toBeTruthy(); // the rule table's name for it
    expect(screen.getByText('.uoy rof efas si tcudorp sihT')).toBeTruthy();
    expect(screen.queryByText(/[‪-‮⁦-⁩]|🦴/)).toBeNull();
  });

  it('a found product with every ingredient read shows no note', async () => {
    await renderScreen();
    await typeAndLookUp('0000000000017');
    expect(screen.getByText('Twin Vitamin K2 Plus')).toBeTruthy();
    expect(screen.queryByText(SOME_INGREDIENTS_UNREADABLE)).toBeNull();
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

  it('camera denied for good: plain explanation, Open settings, Type the number instead', async () => {
    mockPermission = { granted: false, canAskAgain: false, status: 'denied' };
    await renderScreen();
    expect(screen.getByText(/can't use the camera/)).toBeTruthy();
    expect(screen.getByText('Open settings')).toBeTruthy();
    expect(screen.queryByText('Allow camera')).toBeNull();
    await fireEvent.press(screen.getByText('Type the number instead'));
    expect(screen.queryByText('Open settings')).toBeNull();
    expect(screen.getByLabelText('Type the barcode number')).toBeTruthy();
  });

  it('camera denied but askable again: Allow camera asks again (through whileSystemDialog), no Open settings', async () => {
    mockPermission = { granted: false, canAskAgain: true, status: 'denied' };
    await renderScreen();
    expect(screen.queryByText('Open settings')).toBeNull();
    expect(screen.getByText('Type the number instead')).toBeTruthy();
    await fireEvent.press(screen.getByText('Allow camera'));
    expect(mockWhileSystemDialog).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('a permission request that fails is a sentence, with typing still offered', async () => {
    mockPermission = { granted: false, canAskAgain: true, status: 'undetermined' };
    mockRequestPermission.mockRejectedValueOnce(new Error('activity gone'));
    await renderScreen();
    await fireEvent.press(screen.getByText('Allow camera'));
    expect(await screen.findByText(/The camera permission couldn't be asked for\. Try again, or type the number/)).toBeTruthy();
    expect(screen.getByText('Type the number instead')).toBeTruthy();
  });

  it('Settings that cannot open is a sentence, not an unhandled rejection', async () => {
    mockPermission = { granted: false, canAskAgain: false, status: 'denied' };
    jest.spyOn(Linking, 'openSettings').mockRejectedValueOnce(new Error('no activity'));
    await renderScreen();
    await fireEvent.press(screen.getByText('Open settings'));
    expect(await screen.findByText(/Settings couldn't be opened/)).toBeTruthy();
  });

  it('a failed re-read on coming back is logged, not left unhandled', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    mockPermission = { granted: false, canAskAgain: false, status: 'denied' };
    mockGetPermission.mockRejectedValueOnce(new Error('binder died'));
    await renderScreen();
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(console.warn).toHaveBeenCalledWith('[camera] reading the camera permission failed:', 'Error');
  });

  it('coming back to the app (from Settings) re-reads the camera permission', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    mockPermission = { granted: false, canAskAgain: false, status: 'denied' };
    await renderScreen();
    expect(mockGetPermission).not.toHaveBeenCalled();
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(mockGetPermission).toHaveBeenCalled();
  });
});
