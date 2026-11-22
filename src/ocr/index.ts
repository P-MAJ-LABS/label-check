/**
 * Label photo → text (spec/product.md done-list 4, flow 3). Android reads the photo on the phone
 * with ML Kit (modules/label-ai) and deletes it; the web build cannot read photos and says so.
 * `./ocr` resolves to `ocr.native.ts` or `ocr.web.ts`. Does not extract ingredients: the text goes
 * to src/extract through the check flow's `readLabel`, and nowhere else.
 */
export { canReadPhotos, readPhotoText } from './ocr';
export type { PhotoText, PhotoTextFailure } from './types';
export { NO_TEXT_FOUND, OCR_FAILED, PHOTO_UNREADABLE, PHOTOS_NEED_ANDROID } from './wording';
