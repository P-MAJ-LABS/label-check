/** The web side of the OCR pair: photos cannot be read in the browser build, and it says so in words. */
import { canReadPhotos, readPhotoText } from './ocr.web';
import { PHOTOS_NEED_ANDROID } from './wording';

describe('readPhotoText (web)', () => {
  it('reports that label photos are not available on the web, as a typed result', async () => {
    expect(canReadPhotos).toBe(false);
    await expect(readPhotoText('blob:anything')).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
      message: PHOTOS_NEED_ANDROID,
    });
  });
});
