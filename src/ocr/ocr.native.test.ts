/** The Android OCR adapter over a stand-in for modules/label-ai: plain sentences, and the photo always deleted. */
import { deleteAsync } from 'expo-file-system/legacy';

import { readPhotoText } from './ocr.native';
import { NO_TEXT_FOUND, OCR_FAILED, PHOTO_UNREADABLE } from './wording';

const mockRecognizeText = jest.fn();
let mockLoadFails = false;
jest.mock('../../modules/label-ai', () => ({
  loadLabelAi: () => {
    if (mockLoadFails) throw new Error("Cannot find native module 'LabelAi'");
    return { recognizeText: mockRecognizeText };
  },
}));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn() }));

const mockDelete = jest.mocked(deleteAsync);
const URI = 'file:///data/user/0/app.labelcheck/cache/Camera/label.jpg';
const coded = (code: string) => Object.assign(new Error(`native ${code}`), { code });

beforeEach(() => {
  jest.clearAllMocks();
  mockLoadFails = false;
  mockDelete.mockResolvedValue(undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

function expectDeletedOnce() {
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(mockDelete).toHaveBeenCalledWith(URI, { idempotent: true });
}

describe('readPhotoText (Android)', () => {
  it('returns the recognised text and deletes the photo after reading it', async () => {
    let deletedBeforeReading = false;
    mockRecognizeText.mockImplementation(async () => {
      deletedBeforeReading = mockDelete.mock.calls.length > 0;
      return { text: 'Vitamin K 120 mcg\nCalcium 200 mg', blocks: ['Vitamin K 120 mcg', 'Calcium 200 mg'] };
    });
    await expect(readPhotoText(URI)).resolves.toEqual({ ok: true, text: 'Vitamin K 120 mcg\nCalcium 200 mg' });
    expect(mockRecognizeText).toHaveBeenCalledWith(URI);
    expect(deletedBeforeReading).toBe(false);
    expectDeletedOnce();
  });

  it('says no text was found for an empty or blank reading, and deletes the photo', async () => {
    for (const text of ['', '  \n ']) {
      mockDelete.mockClear();
      mockRecognizeText.mockResolvedValue({ text, blocks: [] });
      await expect(readPhotoText(URI)).resolves.toEqual({ ok: false, reason: 'no-text', message: NO_TEXT_FOUND });
      expectDeletedOnce();
    }
  });

  it('maps ERR_IMAGE_UNREADABLE to a sentence, never the code, and deletes the photo', async () => {
    mockRecognizeText.mockRejectedValue(coded('ERR_IMAGE_UNREADABLE'));
    const result = await readPhotoText(URI);
    expect(result).toEqual({ ok: false, reason: 'unreadable', message: PHOTO_UNREADABLE });
    expect(JSON.stringify(result)).not.toMatch(/ERR_/);
    expectDeletedOnce();
  });

  it.each(['ERR_OCR_FAILED', 'ERR_BAD_ARGUMENT'])('maps %s to the "could not be read" sentence and deletes the photo', async (code) => {
    mockRecognizeText.mockRejectedValue(coded(code));
    const result = await readPhotoText(URI);
    expect(result).toEqual({ ok: false, reason: 'failed', message: OCR_FAILED });
    expect(JSON.stringify(result)).not.toMatch(/ERR_/);
    expectDeletedOnce();
  });

  it('turns a missing native module into the same sentence, and still deletes the photo', async () => {
    mockLoadFails = true;
    await expect(readPhotoText(URI)).resolves.toEqual({ ok: false, reason: 'failed', message: OCR_FAILED });
    expectDeletedOnce();
  });

  it('keeps the reading when deleting fails, and logs that it failed without the text', async () => {
    const warn = jest.mocked(console.warn);
    mockRecognizeText.mockResolvedValue({ text: 'Fish oil 1000 mg', blocks: ['Fish oil 1000 mg'] });
    mockDelete.mockRejectedValue(new Error('EACCES'));
    await expect(readPhotoText(URI)).resolves.toEqual({ ok: true, text: 'Fish oil 1000 mg' });
    expect(warn).toHaveBeenCalledWith('[ocr] the label photo could not be deleted:', 'Error');
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/Fish oil/);
  });
});
