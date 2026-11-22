/**
 * The label photo screen (Android side) with expo-camera and the native text reader stood in for:
 * the permission states, taking a photo, "Reading label…", no text, errors as sentences, a reading
 * that lands on review, and a photo that outlives its check or its screen. The OCR adapter
 * (src/ocr), readLabel (over the AI twin) and quick check's dialog pause are real.
 * Lives here, not beside the route, because every file under src/app is a route.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { deleteAsync } from 'expo-file-system/legacy';
import { AppState, type AppStateStatus, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ScanLabelRoute from '../src/app/check/photo';
import TypeIngredientsRoute from '../src/app/check/type';
import { resetTwin, twinLog } from '../src/ai';
import { getCheckFlow, labelDraft, readLabel, startCheck } from '../src/check';
import { extractIngredients } from '../src/extract';
import { whileSystemDialog } from '../src/meds';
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
const mockGetPermission = jest.fn();
const mockTakePicture = jest.fn();
jest.mock('expo-camera', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const CameraView = forwardRef(function CameraView(props: { onMountError?: () => void }, ref) {
    useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
    return <View testID="camera" {...props} />;
  });
  return { CameraView, useCameraPermissions: () => [mockPermission, mockRequestPermission, mockGetPermission] };
});

const mockRecognizeText = jest.fn();
jest.mock('../modules/label-ai', () => ({ loadLabelAi: () => ({ recognizeText: mockRecognizeText }) }));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn(async () => undefined) }));

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockFocused = true;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useIsFocused: () => mockFocused,
}));

// The real quick-check pause, watched: every permission request must go through it.
jest.mock('../src/meds', () => {
  const actual = jest.requireActual<typeof import('../src/meds')>('../src/meds');
  return { ...actual, whileSystemDialog: jest.fn((fn: () => Promise<unknown>) => actual.whileSystemDialog(fn)) };
});

// The real extraction, with a hook that runs as it starts (to start another check meanwhile).
let mockDuringExtraction: (() => void) | null = null;
jest.mock('../src/extract', () => {
  const actual = jest.requireActual<typeof import('../src/extract')>('../src/extract');
  return {
    ...actual,
    extractIngredients: jest.fn((labelText: string, options?: import('../src/extract').ExtractOptions) => {
      mockDuringExtraction?.();
      return actual.extractIngredients(labelText, options);
    }),
  };
});

/** Settles every extraction started so far. */
async function extractionsDone() {
  await Promise.allSettled(jest.mocked(extractIngredients).mock.results.map((r) => r.value));
}

const METRICS ={ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const PHOTO = 'file:///data/user/0/app.labelcheck/cache/Camera/photo.jpg';
const LABEL = 'Supplement Facts\nVitamin K (as phytonadione) 120 mcg\nCalcium 200 mg';

async function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ScanLabelRoute />
    </SafeAreaProvider>,
  );
}

/** A text reading that finishes only when the test says so. */
function holdRecognition() {
  let finish: (value: { text: string; blocks: string[] }) => void = () => undefined;
  mockRecognizeText.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  return (text: string) => finish({ text, blocks: text.split('\n') });
}

const granted: Permission = { status: 'granted', granted: true, canAskAgain: true };

beforeEach(() => {
  jest.clearAllMocks();
  startCheck();
  mockFocused = true;
  mockDuringExtraction = null;
  mockGetPermission.mockResolvedValue(undefined);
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

  it('first time: explains why and asks through the system-dialog pause, with typing as the other way', async () => {
    mockPermission = { status: 'undetermined', granted: false, canAskAgain: true };
    mockRequestPermission.mockResolvedValue({ status: 'granted', granted: true, canAskAgain: true });
    await renderScreen();
    expect(screen.getByText(/uses the camera to photograph the ingredients/)).toBeTruthy();
    expect(screen.queryByTestId('camera')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Allow camera' }));
    expect(whileSystemDialog).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients instead' }));
    expect(mockReplace).toHaveBeenCalledWith('/check/type');
  });

  it('denied once (Android may ask again): offers Allow camera again, not Settings', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: true };
    mockRequestPermission.mockResolvedValue({ status: 'denied', granted: false, canAskAgain: false });
    await renderScreen();
    expect(screen.queryByRole('button', { name: 'Open settings' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Type ingredients instead' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Allow camera' }));
    expect(whileSystemDialog).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('denied for good: says so plainly and offers settings and typing, without a camera', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: false };
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await renderScreen();
    expect(screen.getByText(/Camera access is off for Label Check/)).toBeTruthy();
    expect(screen.queryByTestId('camera')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Allow camera' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(whileSystemDialog).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients instead' }));
    expect(mockReplace).toHaveBeenCalledWith('/check/type');
  });

  it('reads the permission again when the app comes back to the front (from Settings)', async () => {
    mockPermission = { status: 'denied', granted: false, canAskAgain: false };
    const listeners: ((state: AppStateStatus) => void)[] = [];
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove };
    });
    const view = await renderScreen();
    await act(async () => listeners.forEach((l) => l('background')));
    expect(mockGetPermission).not.toHaveBeenCalled();
    await act(async () => listeners.forEach((l) => l('active')));
    expect(mockGetPermission).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(remove).toHaveBeenCalled();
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

  it('turns the camera off while another screen is in front', async () => {
    mockFocused = false;
    await renderScreen();
    expect(screen.queryByTestId('camera')).toBeNull();
    expect(screen.getByRole('button', { name: 'Take photo' }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('takes a photo without EXIF, shows "Reading label…", deletes the photo, and lands on review', async () => {
    const finish = holdRecognition();
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText('Reading label…')).toBeTruthy();
    expect(mockTakePicture).toHaveBeenCalledWith(expect.objectContaining({ exif: false }));
    expect(mockRecognizeText).toHaveBeenCalledWith(PHOTO);
    expect(mockPush).not.toHaveBeenCalled();

    finish(LABEL);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/check/review'));
    expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true });
    const reading = getCheckFlow().reading;
    expect(reading?.input).toBe('photo');
    expect(reading?.ingredients.map((i) => i.toLowerCase()).join(' ')).toMatch(/vitamin k/);
  });

  it('a photo from a check the person has since replaced is dropped: no reading, no review, photo deleted', async () => {
    const finish = holdRecognition();
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText('Reading label…')).toBeTruthy();
    const quickList = () => [];
    await act(async () => startCheck({ kind: 'quick', read: quickList }));
    const newCheck = getCheckFlow().id;

    finish(LABEL);
    await waitFor(() => expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true }));
    expect(await screen.findByRole('button', { name: 'Take photo' })).toBeTruthy();
    expect(getCheckFlow().id).toBe(newCheck);
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('a check replaced while the label text is being extracted is dropped too (readLabel says superseded)', async () => {
    mockRecognizeText.mockResolvedValue({ text: LABEL, blocks: [] });
    mockDuringExtraction = () => startCheck();
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    await act(async () => {
      await extractionsDone();
    });
    expect(extractIngredients).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeTruthy();
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('leaving the screen while the photo is read: no navigation, no reading, photo still deleted', async () => {
    const finish = holdRecognition();
    const view = await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText('Reading label…')).toBeTruthy();
    await view.unmount();

    finish(LABEL);
    await waitFor(() => expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true }));
    await extractionsDone();
    expect(extractIngredients).not.toHaveBeenCalled();
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('Cancel while the photo is read: back to the camera; the text is never read and the photo is still deleted', async () => {
    const finish = holdRecognition();
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText('Reading label…')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeTruthy();

    finish(LABEL);
    await waitFor(() => expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true }));
    await extractionsDone();
    expect(extractIngredients).not.toHaveBeenCalled();
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('Cancel while the label text is being extracted: the reading stops and its late answer never lands', async () => {
    mockRecognizeText.mockResolvedValue({ text: LABEL, blocks: [] });
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    await waitFor(() => expect(extractIngredients).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => {
      await extractionsDone();
      // Past the twin's on-device answer (300 ms): nothing it said may land.
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeTruthy();
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('"Type ingredients instead" while reading: opens the type screen, and the reading never lands', async () => {
    mockRecognizeText.mockResolvedValue({ text: LABEL, blocks: [] });
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    await waitFor(() => expect(extractIngredients).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByRole('button', { name: 'Type ingredients instead' }));
    expect(mockReplace).toHaveBeenCalledWith('/check/type');
    await act(async () => {
      await extractionsDone();
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('another screen in front when the reading lands: review is not pushed over it', async () => {
    const finish = holdRecognition();
    const view = await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText('Reading label…')).toBeTruthy();
    mockFocused = false;
    await view.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ScanLabelRoute />
      </SafeAreaProvider>,
    );

    finish(LABEL);
    await act(async () => {
      await waitFor(() => expect(extractIngredients).toHaveBeenCalled());
      await extractionsDone();
    });
    expect(getCheckFlow().reading?.input).toBe('photo');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('no text: says so, deletes the photo, and offers Retake (back to the camera) and typing', async () => {
    mockRecognizeText.mockResolvedValue({ text: '', blocks: [] });
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText(NO_TEXT_FOUND)).toBeTruthy();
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
    expect(await screen.findByText(OCR_FAILED)).toBeTruthy();
    expect(screen.queryByText(/ERR_/)).toBeNull();
    expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true });
  });

  it('a camera that cannot take the photo is a sentence, and nothing is read', async () => {
    mockTakePicture.mockRejectedValue(new Error('Camera is not ready yet'));
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText(/The photo couldn't be taken/)).toBeTruthy();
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

// Security review M2: a photo's text can carry a patient's name, so it reaches Google's cloud only
// after the person has seen it and agreed. The AI twin records every prompt it receives.
describe("label photo screen: the photo's text goes to the cloud only after the person agrees", () => {
  const SHOWN = `Rx: Jane Doe\n${LABEL}`;
  const QUESTION = /Your phone can't read this label itself\. To read it in Google's cloud, Label Check will send the text below\./;
  const cloudPrompts = () => twinLog().filter((e) => e.target === 'cloud');

  beforeEach(() => {
    mockPermission = granted;
    resetTwin();
    process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE = 'unavailable';
    mockRecognizeText.mockResolvedValue({ text: `  ${SHOWN}  `, blocks: [] });
  });
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_AI_TWIN_ON_DEVICE;
  });

  async function photographToConsent() {
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText(QUESTION)).toBeTruthy();
  }

  it('the phone cannot read it: shows the text and asks; nothing is sent, read or navigated yet', async () => {
    await photographToConsent();
    expect(screen.getByText(/Check it doesn't include your name or other personal details\./)).toBeTruthy();
    expect(screen.getByLabelText('Text that would be sent').props.children).toBe(SHOWN);
    expect(screen.getByRole('button', { name: "Send to Google's cloud" })).toBeTruthy();
    expect(twinLog()).toEqual([]);
    expect(getCheckFlow().reading).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    expect(deleteAsync).toHaveBeenCalledWith(PHOTO, { idempotent: true });
  });

  it('Send: exactly the shown text is the one cloud prompt, and review shows a cloud reading', async () => {
    await photographToConsent();
    await fireEvent.press(screen.getByRole('button', { name: "Send to Google's cloud" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/check/review'), { timeout: 5000 });
    expect(cloudPrompts().map((e) => e.prompt)).toEqual([SHOWN]);
    expect(getCheckFlow().reading).toMatchObject({ input: 'photo', ranOn: 'cloud' });
  });

  it('Use text search instead: nothing is sent; the reading says no AI and why', async () => {
    await photographToConsent();
    await fireEvent.press(screen.getByRole('button', { name: 'Use text search instead (no AI)' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/check/review'));
    expect(twinLog()).toEqual([]);
    const reading = getCheckFlow().reading;
    expect(reading).toMatchObject({ input: 'photo', ranOn: 'text-search' });
    expect(reading?.fallbackReason).toMatch(/you chose not to send the label to Google's cloud/);
    expect(reading?.ingredients.join(' ')).toMatch(/vitamin k/i);
  });

  it('Edit text first: the type screen opens with the text in it, and nothing is sent', async () => {
    await photographToConsent();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit text first' }));
    expect(mockReplace).toHaveBeenCalledWith('/check/type');
    expect(twinLog()).toEqual([]);
    expect(labelDraft()).toBe(SHOWN);
    await screen.unmount();
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <TypeIngredientsRoute />
      </SafeAreaProvider>,
    );
    expect(screen.getByLabelText('Label ingredients').props.value).toBe(SHOWN);
  });

  it('typed text is the person\'s own: readLabel sends it without asking (unchanged)', async () => {
    expect(await readLabel(SHOWN, 'typed')).toEqual({ ok: true });
    expect(cloudPrompts().map((e) => e.prompt)).toEqual([SHOWN]);
  });

  it('a draft from a check the person has since left is not offered', async () => {
    await photographToConsent();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit text first' }));
    startCheck();
    expect(labelDraft()).toBe('');
  });
});
