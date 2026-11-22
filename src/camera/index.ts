/**
 * Camera access (spec/product.md done-list 4 and 5): one permission flow and one set of sentences
 * for every screen that uses the camera. Knows no feature: the system-dialog pause is passed in.
 */
export {
  type AroundSystemDialog,
  type CameraAccess,
  type CameraAccessState,
  useCameraAccess,
} from './useCameraAccess';
export { askFailed, cameraOff, cameraWhy, type CameraUse, SETTINGS_FAILED } from './wording';
