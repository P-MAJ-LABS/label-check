import type { AroundSystemDialog } from '../camera';
import type { Symbology } from './barcode';

/** What the barcode scanner pair (`scanner.native.tsx` / `scanner.web.tsx`) takes. */
export type BarcodeScannerProps = {
  /**
   * The barcode's text as the camera read it and which symbology it said it was. Called at most
   * once per time the screen is focused, and never while it is not.
   */
  onScanned: (data: string, symbology: Symbology) => void;
  /**
   * Runs the camera permission request (a system dialog that pauses the app). The route passes
   * src/meds `whileSystemDialog`, so quick check's list survives the pause; src/dsld itself never
   * imports the medication module (tests/module-seals.test.ts).
   */
  aroundSystemDialog: AroundSystemDialog;
};
