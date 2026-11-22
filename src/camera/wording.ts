/**
 * The camera permission's sentences, one set for every screen that uses the camera (constitution
 * 6: plain words the person can act on). A screen says what it uses the camera for; the sentences
 * around it are the same everywhere.
 */

/** What one screen uses the camera for, in words that finish the shared sentences. */
export type CameraUse = {
  /** Finishes "Label Check uses the camera to …": "scan the barcode". */
  purpose: string;
  /** What happens to what the camera sees: "Nothing is recorded or kept." */
  kept: string;
  /** The way on without the camera, finishing "…, or …": "type the number printed under the barcode". */
  otherWay: string;
};

/** Not asked yet, or refused but askable again: why the app asks. */
export const cameraWhy = (use: CameraUse) => `Label Check uses the camera to ${use.purpose}. ${use.kept}`;

/** Refused for good: only the phone's settings can turn it on. */
export const cameraOff = (use: CameraUse) =>
  `Camera access is off for Label Check, so it can't use the camera to ${use.purpose}. ` +
  `Turn it on in your phone's settings, or ${use.otherWay}.`;

export const askFailed = (use: CameraUse) =>
  `The camera permission couldn't be asked for. Try again, or ${use.otherWay}.`;

export const SETTINGS_FAILED = "Settings couldn't be opened. Open them from your phone's home screen.";
