/**
 * Web: the browser build has no on-phone text recognition, and a label photo is never sent to a
 * server to be read. The screen offers typing or the barcode instead.
 */
import type { PhotoText } from './types';
import { PHOTOS_NEED_ANDROID } from './wording';

/** This build cannot read label photos. */
export const canReadPhotos = false;

/** Always "not available on web": the web build never captures a photo. */
export async function readPhotoText(_uri: string): Promise<PhotoText> {
  return { ok: false, reason: 'unavailable', message: PHOTOS_NEED_ANDROID };
}
