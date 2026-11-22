/**
 * Web: no camera scanning (spec/product.md "Out of scope": no camera on web). The route's typed
 * barcode field is the way in.
 */
import type { BarcodeScannerProps } from './scannerTypes';

export function BarcodeScanner(_props: BarcodeScannerProps) {
  return null;
}
