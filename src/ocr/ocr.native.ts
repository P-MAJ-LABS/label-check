/**
 * Android: label photo → text with ML Kit, on the phone (modules/label-ai `recognizeText`). The
 * photo is deleted as soon as it has been read, whatever the outcome: it is never kept. The text
 * goes back to the caller only; the check flow hands it to src/extract (readLabel).
 */
import { deleteAsync } from 'expo-file-system/legacy';

import { loadLabelAi } from '../../modules/label-ai';
import type { PhotoText } from './types';
import { NO_TEXT_FOUND, OCR_FAILED, PHOTO_UNREADABLE } from './wording';

/** This build can read label photos. */
export const canReadPhotos = true;

function nativeErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  return typeof error.code === 'string' ? error.code : null;
}

/** Deletes the captured photo. Already gone is fine; a failure is logged (the file is in the app's own cache). */
async function deletePhoto(uri: string): Promise<void> {
  try {
    await deleteAsync(uri, { idempotent: true });
  } catch (error) {
    console.warn('[ocr] the label photo could not be deleted:', error instanceof Error ? error.name : typeof error);
  }
}

/** Reads the text in the photo at `uri` (file:// or content://), then deletes the photo. Never rejects. */
export async function readPhotoText(uri: string): Promise<PhotoText> {
  try {
    const result = await loadLabelAi().recognizeText(uri);
    if (result.text.trim() === '') return { ok: false, reason: 'no-text', message: NO_TEXT_FOUND };
    return { ok: true, text: result.text };
  } catch (error) {
    const code = nativeErrorCode(error);
    // Never the photo's text: only the module's code, or the error's class.
    console.warn('[ocr] reading the label photo failed:', code ?? (error instanceof Error ? error.name : typeof error));
    if (code === 'ERR_IMAGE_UNREADABLE') return { ok: false, reason: 'unreadable', message: PHOTO_UNREADABLE };
    return { ok: false, reason: 'failed', message: OCR_FAILED };
  } finally {
    await deletePhoto(uri);
  }
}
