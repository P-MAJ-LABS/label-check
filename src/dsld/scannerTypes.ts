/** What the barcode scanner pair (`scanner.native.tsx` / `scanner.web.tsx`) takes. */
export type BarcodeScannerProps = {
  /** The barcode's text as the camera read it, once per mount. */
  onScanned: (data: string) => void;
};
